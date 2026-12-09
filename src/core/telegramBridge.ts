import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import bigInt from 'big-integer';
import { Api, TelegramClient, sessions } from 'telegram';
import { CustomFile } from 'telegram/client/uploads.js';
import { Logger, LogLevel } from 'telegram/extensions/Logger.js';
import { computeTelegramChunkPlan, getEffectiveTelegramChunkSize } from './chunkedUpload';
import { sanitizeError, sanitizeLog } from './logSanitizer';
import {
  FileChunkRef,
  FileSyncState,
  OpenedHubSeriesResult,
  StreamingChannel,
  StreamingHubEntry,
  StreamingMediaItem,
  TelegramAccountInfo,
  VirtualFile,
  VirtualIndex,
} from './types';
import {
  cleanHubEntryTitle,
  extractChannelIntroSeriesMeta,
  extractTelegramUrls,
  formatEpisodeLabel,
  isGenericEpisodeOnlyTitle,
  isVideoFilename,
  parseSeriesEpisodeInfo,
  parseVideoTitleAndMetadata,
  pickBestStreamingCaption,
} from './streamingCatalog';
import { KaiaPersistedState } from './groupKaiaEngine';
import { createEmptyIndex, getParentPath, normalizePath } from './virtualIndex';

export interface QrLoginCallbacks {
  onQrUpdated: (tokenUrl: string, expiresUtc: string) => Promise<void> | void;
  onPasswordNeeded: (hint: string) => void;
  onAuthenticated: (account: TelegramAccountInfo) => Promise<void> | void;
  onError: (message: string, fatal: boolean) => void;
}

export interface PhoneLoginCallbacks {
  onCodeSent: (isCodeViaApp: boolean) => void;
  onPasswordNeeded: (hint: string) => void;
  onAuthenticated: (account: TelegramAccountInfo) => Promise<void> | void;
  onError: (message: string, fatal: boolean) => void;
}

export function groupChunkMessagesByChannel(chunks: FileChunkRef[]): Map<number, number[]> {
  const byChannel = new Map<number, Set<number>>();
  for (const chunk of chunks) {
    if (!Number.isInteger(chunk.messageId) || chunk.messageId <= 0) {
      continue;
    }
    const chId = Number.isInteger(chunk.channelId) && chunk.channelId > 0 ? chunk.channelId : 0;
    let set = byChannel.get(chId);
    if (!set) {
      set = new Set<number>();
      byChannel.set(chId, set);
    }
    set.add(chunk.messageId);
  }
  const result = new Map<number, number[]>();
  for (const [chId, ids] of byChannel.entries()) {
    result.set(chId, Array.from(ids));
  }
  return result;
}

export interface IndexCandidateLike {
  id: number;
  message?: string;
  fileName?: string;
}

export function pickLatestIndexMessage<T extends IndexCandidateLike>(candidates: T[]): T | null {
  let best: T | null = null;
  for (const item of candidates) {
    const msgText = item.message || '';
    const isTdIndexCaption = msgText.startsWith('TDINDEX1');
    const isIndexDoc = item.fileName === 'teledisco-index.json.gz';
    if ((isTdIndexCaption || isIndexDoc) && (!best || item.id > best.id)) {
      best = item;
    }
  }
  return best;
}

export function pickLatestGroupKaiaMessage<T extends IndexCandidateLike>(candidates: T[]): T | null {
  let best: T | null = null;
  for (const item of candidates) {
    const msgText = item.message || '';
    const isKaiaCaption = msgText.startsWith('TDKAIA1');
    const isKaiaDoc = item.fileName === 'teledisco-groupkaia.json.gz';
    if ((isKaiaCaption || isKaiaDoc) && (!best || item.id > best.id)) {
      best = item;
    }
  }
  return best;
}

const DEDICATED_CHANNEL_TITLE_PREFIX = 'TeleDisco · ';
const DEDICATED_CHANNEL_ABOUT_PREFIX = 'TeleDisco — Canal dedicado da pasta ';

export function resolveDedicatedFolderPath(title: string, about?: string): string | null {
  const cleanAbout = (about || '').trim();
  if (cleanAbout.startsWith(DEDICATED_CHANNEL_ABOUT_PREFIX)) {
    const rawAboutPath = cleanAbout.slice(DEDICATED_CHANNEL_ABOUT_PREFIX.length).trim();
    if (rawAboutPath) {
      try {
        const norm = normalizePath(rawAboutPath);
        if (norm !== '/') return norm;
      } catch {
        // Fall back to title parsing
      }
    }
  }

  const cleanTitle = (title || '').trim();
  if (!cleanTitle.startsWith(DEDICATED_CHANNEL_TITLE_PREFIX)) {
    return null;
  }
  const folderName = cleanTitle
    .slice(DEDICATED_CHANNEL_TITLE_PREFIX.length)
    .replace(/[\\/]/g, '-')
    .trim();
  if (!folderName || folderName === '.' || folderName === '..') {
    return null;
  }
  try {
    const norm = normalizePath(`/${folderName}`);
    return norm === '/' ? null : norm;
  } catch {
    return null;
  }
}

export function translateTelegramError(err: unknown): string {
  const errObj =
    typeof err === 'object' && err !== null
      ? (err as { errorMessage?: string; message?: string })
      : null;
  const raw = errObj?.errorMessage || (err instanceof Error ? err.message : String(err));
  const msg = raw || 'Erro desconhecido do Telegram.';

  if (msg.includes('API_ID_INVALID')) {
    return 'API ID ou API Hash inválido. Verifique os dados em my.telegram.org.';
  }
  if (msg.includes('PHONE_NUMBER_INVALID')) {
    return 'Número de telefone inválido. Use o formato internacional, ex.: +55 11 90000-0000.';
  }
  if (msg.includes('PHONE_CODE_INVALID')) {
    return 'Código de verificação inválido. Confira o código recebido no Telegram.';
  }
  if (msg.includes('PHONE_CODE_EXPIRED')) {
    return 'O código de verificação expirou. Solicite um novo código.';
  }
  if (msg.includes('PASSWORD_HASH_INVALID')) {
    return 'Senha 2FA incorreta. Tente novamente.';
  }
  if (
    msg.includes('FLOOD_WAIT') ||
    msg.includes('FLOOD_PREMIUM_WAIT') ||
    /\bFLOOD\b/i.test(msg)
  ) {
    const match = msg.match(/FLOOD(?:_PREMIUM)?_WAIT_(\d+)/);
    const errSecs =
      typeof (errObj as { seconds?: unknown } | null)?.seconds === 'number'
        ? (errObj as { seconds: number }).seconds
        : null;
    const secs = match ? match[1] : errSecs ? String(errSecs) : 'alguns';
    return `Telegram solicitou aguardar ${secs}s (FLOOD_WAIT). Tente novamente em instantes.`;
  }
  if (msg.includes('AUTH_TOKEN_EXPIRED')) {
    return 'QR Code expirado. Gere um novo QR Code e escaneie novamente.';
  }

  return sanitizeLog(raw);
}

export class TelegramBridge {
  private client: TelegramClient | null = null;
  private activeAuthToken = 0;
  private pendingCodeResolve: ((code: string) => void) | null = null;
  private pendingCodeReject: ((err: Error) => void) | null = null;
  private pendingPassResolve: ((pwd: string) => void) | null = null;
  private pendingPassReject: ((err: Error) => void) | null = null;
  private cachedChannelEntity: Api.Channel | null = null;
  private readonly channelEntities = new Map<number, Api.Channel>();
  private readonly videoMediaCache = new Map<
    string,
    { media: NonNullable<Api.Message['media']>; cachedAt: number }
  >();
  private readonly videoBlockCache = new Map<string, Buffer>();
  private cachedProfilePhoto: Buffer | null | undefined = undefined;

  get isConnectedAndAuthorized(): boolean {
    return Boolean(this.client?.connected && this.cachedChannelEntity);
  }

  get hasAuthorizedClient(): boolean {
    return Boolean(this.client && this.cachedChannelEntity);
  }

  getClient(): TelegramClient | null {
    return this.client;
  }

  exportSessionString(): string {
    if (!this.client) return '';
    try {
      const saved = this.client.session.save();
      return typeof saved === 'string' ? saved : '';
    } catch {
      return '';
    }
  }

  private createClient(apiId: number, apiHash: string, sessionStr = ''): TelegramClient {
    const logger = new Logger(LogLevel.WARN);
    const client = new TelegramClient(new sessions.StringSession(sessionStr), apiId, apiHash, {
      connectionRetries: 5,
      reconnectRetries: 20,
      requestRetries: 5,
      retryDelay: 1000,
      autoReconnect: true,
      timeout: 15,
      useWSS: true,
      deviceModel: 'TeleDisco Web',
      systemVersion: 'Linux Web',
      appVersion: '1.0.0',
      baseLogger: logger,
    });
    return client;
  }

  async ensureConnected(): Promise<boolean> {
    if (!this.client) return false;
    if (this.client.connected) return true;
    try {
      await this.client.connect();
      return Boolean(this.client.connected);
    } catch {
      return false;
    }
  }

  async restoreSession(
    apiId: number,
    apiHash: string,
    sessionString: string
  ): Promise<TelegramAccountInfo> {
    const cleanSession = sessionString.trim();
    if (!cleanSession) {
      throw new Error('AUTH_KEY_UNREGISTERED: Sessão salva vazia.');
    }

    await this.cancelPendingAuth();
    const myToken = this.activeAuthToken;
    const client = this.createClient(apiId, apiHash, cleanSession);
    this.client = client;

    try {
      await client.connect();
      if (myToken !== this.activeAuthToken) {
        throw new Error('AUTH_USER_CANCEL');
      }

      const authorized = await client.checkAuthorization();
      if (!authorized) {
        throw new Error('AUTH_KEY_UNREGISTERED: Sessão do Telegram expirada ou revogada.');
      }

      const me = await client.getMe();
      if (!me) {
        throw new Error('AUTH_KEY_UNREGISTERED: Não foi possível validar a conta salva.');
      }
      return this.extractAccountInfo(me);
    } catch (err) {
      if (this.client === client) {
        this.client = null;
      }
      try {
        await client.disconnect();
      } catch {
        // Ignore cleanup errors
      }
      try {
        await client.destroy();
      } catch {
        // Ignore cleanup errors
      }
      throw err;
    }
  }

  async cancelPendingAuth(): Promise<void> {
    this.activeAuthToken += 1;

    if (this.pendingCodeReject) {
      this.pendingCodeReject(new Error('AUTH_USER_CANCEL'));
      this.pendingCodeReject = null;
      this.pendingCodeResolve = null;
    }
    if (this.pendingPassReject) {
      this.pendingPassReject(new Error('AUTH_USER_CANCEL'));
      this.pendingPassReject = null;
      this.pendingPassResolve = null;
    }

    const old = this.client;
    this.client = null;
    this.cachedChannelEntity = null;
    this.channelEntities.clear();
    this.videoMediaCache.clear();
    this.videoBlockCache.clear();
    this.cachedProfilePhoto = undefined;
    if (old) {
      try {
        await old.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      try {
        await old.destroy();
      } catch {
        // Ignore destroy errors
      }
    }
  }

  submitVerificationCode(code: string): boolean {
    if (!this.pendingCodeResolve) return false;
    const resolve = this.pendingCodeResolve;
    this.pendingCodeResolve = null;
    this.pendingCodeReject = null;
    resolve(code.trim());
    return true;
  }

  submitTwoFactorPassword(password: string): boolean {
    if (!this.pendingPassResolve) return false;
    const resolve = this.pendingPassResolve;
    this.pendingPassResolve = null;
    this.pendingPassReject = null;
    resolve(password);
    return true;
  }

  async startQrLogin(
    apiId: number,
    apiHash: string,
    callbacks: QrLoginCallbacks
  ): Promise<{ tokenUrl: string; expiresUtc: string }> {
    await this.cancelPendingAuth();
    const myToken = this.activeAuthToken;
    const client = this.createClient(apiId, apiHash);
    this.client = client;

    await client.connect();
    if (myToken !== this.activeAuthToken) {
      throw new Error('AUTH_USER_CANCEL');
    }

    let firstQrResolved = false;
    let resolveFirstQr!: (data: { tokenUrl: string; expiresUtc: string }) => void;
    let rejectFirstQr!: (err: Error) => void;
    const firstQrPromise = new Promise<{ tokenUrl: string; expiresUtc: string }>((res, rej) => {
      resolveFirstQr = res;
      rejectFirstQr = rej;
    });

    // Run full QR login flow in background so polling / 2FA / DC migration work seamlessly
    void (async () => {
      try {
        const user = await client.signInUserWithQrCode(
          { apiId, apiHash },
          {
            qrCode: async ({ token, expires }) => {
              if (myToken !== this.activeAuthToken) {
                throw new Error('AUTH_USER_CANCEL');
              }
              const b64Url = Buffer.from(token).toString('base64url');
              const tokenUrl = `tg://login?token=${b64Url}`;
              const expiresUtc = new Date(expires * 1000).toISOString();
              await callbacks.onQrUpdated(tokenUrl, expiresUtc);
              if (!firstQrResolved) {
                firstQrResolved = true;
                resolveFirstQr({ tokenUrl, expiresUtc });
              }
            },
            password: async (hint) => {
              if (myToken !== this.activeAuthToken) {
                throw new Error('AUTH_USER_CANCEL');
              }
              callbacks.onPasswordNeeded(hint || '');
              return await new Promise<string>((res, rej) => {
                this.pendingPassResolve = res;
                this.pendingPassReject = rej;
              });
            },
            onError: async (err) => {
              if (myToken !== this.activeAuthToken || err.message === 'AUTH_USER_CANCEL') {
                return true;
              }
              const rawMsg = (err as { errorMessage?: string }).errorMessage || err.message || '';
              const retryable = rawMsg.includes('PASSWORD_HASH_INVALID');
              const friendly = translateTelegramError(err);
              if (!firstQrResolved) {
                firstQrResolved = true;
                callbacks.onError(friendly, true);
                rejectFirstQr(new Error(friendly));
                return true;
              }
              callbacks.onError(friendly, !retryable);
              return !retryable;
            },
          }
        );

        if (myToken !== this.activeAuthToken) return;
        const account = this.extractAccountInfo(user);
        await callbacks.onAuthenticated(account);
      } catch (err) {
        if (myToken !== this.activeAuthToken) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('AUTH_USER_CANCEL')) return;
        const friendly = translateTelegramError(err);
        if (!firstQrResolved) {
          firstQrResolved = true;
          callbacks.onError(friendly, true);
          rejectFirstQr(new Error(friendly));
        } else {
          callbacks.onError(friendly, true);
        }
      }
    })();

    return await firstQrPromise;
  }

  async startPhoneLogin(
    apiId: number,
    apiHash: string,
    phoneNumber: string,
    callbacks: PhoneLoginCallbacks
  ): Promise<{ isCodeViaApp: boolean }> {
    await this.cancelPendingAuth();
    const myToken = this.activeAuthToken;
    const client = this.createClient(apiId, apiHash);
    this.client = client;

    await client.connect();
    if (myToken !== this.activeAuthToken) {
      throw new Error('AUTH_USER_CANCEL');
    }

    let firstStepSettled = false;
    let resolveFirstStep!: (info: { isCodeViaApp: boolean }) => void;
    let rejectFirstStep!: (err: Error) => void;
    const firstStepPromise = new Promise<{ isCodeViaApp: boolean }>((res, rej) => {
      resolveFirstStep = res;
      rejectFirstStep = rej;
    });

    void (async () => {
      try {
        const user = await client.signInUser(
          { apiId, apiHash },
          {
            phoneNumber,
            phoneCode: async (isCodeViaApp) => {
              if (myToken !== this.activeAuthToken) {
                throw new Error('AUTH_USER_CANCEL');
              }
              callbacks.onCodeSent(Boolean(isCodeViaApp));
              if (!firstStepSettled) {
                firstStepSettled = true;
                resolveFirstStep({ isCodeViaApp: Boolean(isCodeViaApp) });
              }
              return await new Promise<string>((res, rej) => {
                this.pendingCodeResolve = res;
                this.pendingCodeReject = rej;
              });
            },
            password: async (hint) => {
              if (myToken !== this.activeAuthToken) {
                throw new Error('AUTH_USER_CANCEL');
              }
              callbacks.onPasswordNeeded(hint || '');
              return await new Promise<string>((res, rej) => {
                this.pendingPassResolve = res;
                this.pendingPassReject = rej;
              });
            },
            onError: async (err) => {
              if (myToken !== this.activeAuthToken || err.message === 'AUTH_USER_CANCEL') {
                return true;
              }
              const rawMsg = (err as { errorMessage?: string }).errorMessage || err.message || '';
              const retryable =
                rawMsg.includes('PHONE_CODE_INVALID') || rawMsg.includes('PASSWORD_HASH_INVALID');
              const friendly = translateTelegramError(err);
              if (!firstStepSettled) {
                firstStepSettled = true;
                callbacks.onError(friendly, true);
                rejectFirstStep(new Error(friendly));
                return true;
              }
              callbacks.onError(friendly, !retryable);
              return !retryable;
            },
          }
        );

        if (myToken !== this.activeAuthToken) return;
        const account = this.extractAccountInfo(user);
        await callbacks.onAuthenticated(account);
      } catch (err) {
        if (myToken !== this.activeAuthToken) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('AUTH_USER_CANCEL')) return;
        const friendly = translateTelegramError(err);
        if (!firstStepSettled) {
          firstStepSettled = true;
          callbacks.onError(friendly, true);
          rejectFirstStep(new Error(friendly));
        } else {
          callbacks.onError(friendly, true);
        }
      }
    })();

    return await firstStepPromise;
  }

  private extractAccountInfo(userObj: Api.TypeUser): TelegramAccountInfo {
    const u = userObj as Api.User;
    const displayName =
      [u.firstName, u.lastName].filter(Boolean).join(' ').trim() ||
      u.username ||
      `Usuário ${u.id.toString()}`;
    const maskedPhone = u.phone ? sanitizeLog('+' + u.phone.replace(/^\+/, '')) : undefined;
    return {
      userId: Number(u.id.toString()),
      displayName,
      username: u.username || undefined,
      maskedPhone,
      isPremium: Boolean(u.premium),
      isDemo: false,
    };
  }

  async downloadOwnProfilePhoto(): Promise<Buffer | null> {
    if (this.cachedProfilePhoto !== undefined) {
      return this.cachedProfilePhoto;
    }
    if (!this.client) return null;
    try {
      const buf = await this.client.downloadProfilePhoto('me', { isBig: false });
      const photo = Buffer.isBuffer(buf) && buf.length > 0 ? buf : null;
      this.cachedProfilePhoto = photo;
      return photo;
    } catch {
      this.cachedProfilePhoto = null;
      return null;
    }
  }

  async ensureStorageChannel(title: string): Promise<number> {
    if (!this.client) throw new Error('Cliente Telegram não conectado.');

    const dialogs = await this.client.getDialogs({ limit: 200 });
    for (const d of dialogs) {
      const entity = d.entity;
      if (entity instanceof Api.Channel && !entity.username) {
        const idNum = Number(entity.id.toString());
        this.channelEntities.set(idNum, entity);
        if (entity.title === title && !this.cachedChannelEntity) {
          this.cachedChannelEntity = entity;
        }
      }
    }

    if (this.cachedChannelEntity) {
      return Number(this.cachedChannelEntity.id.toString());
    }

    const res = await this.client.invoke(
      new Api.channels.CreateChannel({
        title,
        about: 'TeleDisco — Armazenamento privado criptografado por conta',
        broadcast: true,
      })
    );

    const chats = (res as { chats?: Api.TypeChat[] }).chats ?? [];
    const created = chats.find((c): c is Api.Channel => c instanceof Api.Channel);
    if (!created) {
      throw new Error('Telegram não retornou o canal privado criado.');
    }
    const createdId = Number(created.id.toString());
    this.cachedChannelEntity = created;
    this.channelEntities.set(createdId, created);
    return createdId;
  }

  async createDedicatedFolderChannel(folderPath: string): Promise<{ channelId: number; title: string }> {
    if (!this.client) throw new Error('Cliente Telegram não conectado.');
    const folderName = folderPath.split('/').filter(Boolean).pop() || 'Pasta';
    const title = `TeleDisco · ${folderName}`.slice(0, 120);

    const res = await this.client.invoke(
      new Api.channels.CreateChannel({
        title,
        about: `TeleDisco — Canal dedicado da pasta ${folderPath}`,
        broadcast: true,
      })
    );
    const chats = (res as { chats?: Api.TypeChat[] }).chats ?? [];
    const created = chats.find((c): c is Api.Channel => c instanceof Api.Channel);
    if (!created) {
      throw new Error('Telegram não retornou o canal privado da pasta.');
    }
    const channelId = Number(created.id.toString());
    this.channelEntities.set(channelId, created);
    return { channelId, title };
  }

  private async resolveChannelEntity(channelId?: number): Promise<Api.Channel> {
    if (!this.client) throw new Error('Cliente Telegram não conectado.');
    if (channelId && this.channelEntities.has(channelId)) {
      return this.channelEntities.get(channelId)!;
    }
    if (channelId) {
      const dialogs = await this.client.getDialogs({ limit: 150 });
      for (const d of dialogs) {
        if (d.entity instanceof Api.Channel) {
          const idNum = Number(d.entity.id.toString());
          this.channelEntities.set(idNum, d.entity);
        }
      }
      if (this.channelEntities.has(channelId)) {
        return this.channelEntities.get(channelId)!;
      }
    }
    if (this.cachedChannelEntity) {
      return this.cachedChannelEntity;
    }
    throw new Error('Canal privado do Telegram não inicializado.');
  }

  async discoverDedicatedFolderChannels(primaryChannelId: number): Promise<
    Array<{ channelId: number; folderPath: string; title: string; entity: Api.Channel }>
  > {
    if (!this.client) return [];
    const dialogs = await this.client.getDialogs({ limit: 200 });
    const candidates: Api.Channel[] = [];

    for (const d of dialogs) {
      const entity = d.entity;
      if (!(entity instanceof Api.Channel) || entity.username) continue;
      const idNum = Number(entity.id.toString());
      this.channelEntities.set(idNum, entity);
      if (idNum === primaryChannelId) continue;
      if ((entity.title || '').trim().startsWith(DEDICATED_CHANNEL_TITLE_PREFIX)) {
        candidates.push(entity);
      }
    }

    const discovered: Array<{
      channelId: number;
      folderPath: string;
      title: string;
      entity: Api.Channel;
    }> = [];

    for (const entity of candidates) {
      const idNum = Number(entity.id.toString());
      let about = '';
      try {
        const fullRes = await this.client.invoke(
          new Api.channels.GetFullChannel({ channel: entity })
        );
        about = (fullRes.fullChat as { about?: string } | undefined)?.about || '';
      } catch {
        // Fallback to channel title if GetFullChannel fails or is rate-limited
      }
      const folderPath = resolveDedicatedFolderPath(entity.title || '', about);
      if (folderPath) {
        discovered.push({
          channelId: idNum,
          folderPath,
          title: entity.title || `Canal ${idNum}`,
          entity,
        });
      }
    }

    return discovered;
  }

  async downloadLatestIndexSnapshot(): Promise<VirtualIndex | null> {
    if (!this.client || !this.cachedChannelEntity) return null;

    const toCandidate = (m: Api.Message) => {
      let fileName: string | undefined;
      if (m.media instanceof Api.MessageMediaDocument && m.media.document instanceof Api.Document) {
        const fnameAttr = m.media.document.attributes.find(
          (a): a is Api.DocumentAttributeFilename => a instanceof Api.DocumentAttributeFilename
        );
        fileName = fnameAttr?.fileName;
      }
      return {
        id: m.id,
        message: m.message || '',
        fileName,
        raw: m,
      };
    };

    const candidates: Array<ReturnType<typeof toCandidate>> = [];

    try {
      const pinned = await this.client.getMessages(this.cachedChannelEntity, {
        filter: new Api.InputMessagesFilterPinned(),
        limit: 10,
      });
      for (const m of pinned as unknown as Api.Message[]) {
        if (m && m.media) candidates.push(toCandidate(m));
      }
    } catch {
      // Fallback to recent history
    }

    try {
      const recent = await this.client.getMessages(this.cachedChannelEntity, { limit: 50 });
      for (const m of recent as unknown as Api.Message[]) {
        if (m && m.media) candidates.push(toCandidate(m));
      }
    } catch {
      // Ignore if recent fetch failed and rely on pinned candidates
    }

    const best = pickLatestIndexMessage(candidates);
    if (!best) return null;

    const buf = await this.client.downloadMedia(best.raw);
    if (!Buffer.isBuffer(buf)) return null;

    const jsonStr = zlib.gunzipSync(buf).toString('utf8');
    const parsed = JSON.parse(jsonStr) as VirtualIndex;
    return parsed;
  }

  async publishIndexSnapshot(index: VirtualIndex): Promise<void> {
    if (!this.client || !this.cachedChannelEntity) return;

    const jsonBytes = Buffer.from(JSON.stringify(index), 'utf8');
    const gzBytes = zlib.gzipSync(jsonBytes);
    const file = new CustomFile('teledisco-index.json.gz', gzBytes.length, '', gzBytes);
    const caption = `TDINDEX1|rev=${index.revision}|files=${Object.keys(index.files).length}`;

    const sent = await this.client.sendFile(this.cachedChannelEntity, {
      file,
      forceDocument: true,
      caption,
      silent: true,
    });

    try {
      await this.client.pinMessage(this.cachedChannelEntity, sent.id, { notify: false });
    } catch {
      // Pin may hit FLOOD_WAIT on rapid updates; snapshot remains in channel history
    }
  }

  async downloadLatestGroupKaiaSnapshot(): Promise<KaiaPersistedState | null> {
    if (!this.client || !this.cachedChannelEntity) return null;

    const toCandidate = (m: Api.Message) => {
      let fileName: string | undefined;
      if (m.media instanceof Api.MessageMediaDocument && m.media.document instanceof Api.Document) {
        const fnameAttr = m.media.document.attributes.find(
          (a): a is Api.DocumentAttributeFilename => a instanceof Api.DocumentAttributeFilename
        );
        fileName = fnameAttr?.fileName;
      }
      return {
        id: m.id,
        message: m.message || '',
        fileName,
        raw: m,
      };
    };

    const candidates: Array<ReturnType<typeof toCandidate>> = [];

    try {
      const pinned = await this.client.getMessages(this.cachedChannelEntity, {
        filter: new Api.InputMessagesFilterPinned(),
        limit: 10,
      });
      for (const m of pinned as unknown as Api.Message[]) {
        if (m && m.media) candidates.push(toCandidate(m));
      }
    } catch {
      // Fallback to recent history
    }

    try {
      const recent = await this.client.getMessages(this.cachedChannelEntity, { limit: 60 });
      for (const m of recent as unknown as Api.Message[]) {
        if (m && m.media) candidates.push(toCandidate(m));
      }
    } catch {
      // Ignore if recent fetch failed
    }

    const best = pickLatestGroupKaiaMessage(candidates);
    if (!best) return null;

    const buf = await this.client.downloadMedia(best.raw);
    if (!Buffer.isBuffer(buf)) return null;

    const jsonStr = zlib.gunzipSync(buf).toString('utf8');
    return JSON.parse(jsonStr) as KaiaPersistedState;
  }

  async publishGroupKaiaSnapshot(state: KaiaPersistedState): Promise<void> {
    if (!this.client || !this.cachedChannelEntity) return;

    const jsonBytes = Buffer.from(JSON.stringify(state), 'utf8');
    const gzBytes = zlib.gzipSync(jsonBytes);
    const file = new CustomFile('teledisco-groupkaia.json.gz', gzBytes.length, '', gzBytes);
    const caption = `TDKAIA1|rev=${state.revision}|proj=${state.projects.length}|leads=${state.leads.length}`;

    const sent = await this.client.sendFile(this.cachedChannelEntity, {
      file,
      forceDocument: true,
      caption,
      silent: true,
    });

    try {
      await this.client.pinMessage(this.cachedChannelEntity, sent.id, { notify: false });
    } catch {
      // Pin may hit FLOOD_WAIT on rapid updates; snapshot remains in channel history
    }
  }

  async uploadFileToTelegram(
    virtualPath: string,
    fileId: string,
    data: Buffer,
    chunkSizeBytes: number,
    targetChannelId?: number
  ): Promise<FileChunkRef[]> {
    if (!this.client) {
      throw new Error('Canal privado do Telegram não inicializado.');
    }
    const targetEntity = await this.resolveChannelEntity(targetChannelId);
    if (data.length === 0) {
      return [];
    }

    const channelId = Number(targetEntity.id.toString());
    const effectiveChunkSize = getEffectiveTelegramChunkSize(chunkSizeBytes);
    const totalChunks = Math.ceil(data.length / effectiveChunkSize);
    const baseName = virtualPath.split('/').filter(Boolean).pop() || fileId;
    const chunks: FileChunkRef[] = [];

    for (let i = 0; i < totalChunks; i++) {
      const offset = i * effectiveChunkSize;
      const slice = data.subarray(offset, Math.min(data.length, offset + effectiveChunkSize));
      const chunkName =
        totalChunks === 1
          ? baseName
          : `${baseName}.part${String(i + 1).padStart(3, '0')}of${String(totalChunks).padStart(3, '0')}`;
      const caption = `TD1|id=${fileId}|idx=${i}|tot=${totalChunks}|off=${offset}|len=${slice.length}|path=${virtualPath.slice(0, 750)}`;
      const sha256 = crypto.createHash('sha256').update(slice).digest('hex');

      const customFile = new CustomFile(chunkName, slice.length, '', slice);
      const sent = await this.client.sendFile(targetEntity, {
        file: customFile,
        forceDocument: true,
        caption,
        silent: true,
        workers: 4,
      });

      const doc =
        sent.media instanceof Api.MessageMediaDocument && sent.media.document instanceof Api.Document
          ? sent.media.document
          : null;

      chunks.push({
        index: i,
        channelId,
        messageId: sent.id,
        documentId: doc ? Number(doc.id.toString()) : sent.id,
        offset,
        length: slice.length,
        sha256,
      });
    }

    return chunks;
  }

  async uploadFileFromPathToTelegram(
    virtualPath: string,
    fileId: string,
    stagingPath: string,
    totalSize: number,
    chunkSizeBytes: number,
    targetChannelId?: number,
    onProgress?: (uploadedBytes: number, chunkIndex: number, totalChunks: number) => void
  ): Promise<FileChunkRef[]> {
    if (!this.client) {
      throw new Error('Canal privado do Telegram não inicializado.');
    }
    const targetEntity = await this.resolveChannelEntity(targetChannelId);
    if (totalSize <= 0) {
      return [];
    }

    const channelId = Number(targetEntity.id.toString());
    const effectiveChunkSize = getEffectiveTelegramChunkSize(chunkSizeBytes);
    const baseName = virtualPath.split('/').filter(Boolean).pop() || fileId;
    const plan = computeTelegramChunkPlan(totalSize, baseName, effectiveChunkSize);
    const chunks: FileChunkRef[] = [];

    const hashFileRange = async (filePath: string, start: number, endInclusive: number): Promise<string> => {
      const hash = crypto.createHash('sha256');
      await new Promise<void>((resolve, reject) => {
        const rs = fs.createReadStream(filePath, { start, end: endInclusive });
        rs.on('data', (d) => hash.update(d));
        rs.on('error', reject);
        rs.on('end', () => resolve());
      });
      return hash.digest('hex');
    };

    const copySliceWithHash = async (
      srcPath: string,
      destPath: string,
      start: number,
      endInclusive: number
    ): Promise<string> => {
      const hash = crypto.createHash('sha256');
      await new Promise<void>((resolve, reject) => {
        const rs = fs.createReadStream(srcPath, { start, end: endInclusive });
        const ws = fs.createWriteStream(destPath);
        rs.on('data', (d) => hash.update(d));
        rs.on('error', reject);
        ws.on('error', reject);
        ws.on('finish', () => resolve());
        rs.pipe(ws);
      });
      return hash.digest('hex');
    };

    for (const part of plan) {
      let uploadPath = stagingPath;
      let isTempPart = false;
      let sha256 = '';

      if (plan.length === 1) {
        sha256 = await hashFileRange(stagingPath, 0, totalSize - 1);
      } else {
        uploadPath = path.join(path.dirname(stagingPath), `tgchunk-${part.index}.bin`);
        isTempPart = true;
        sha256 = await copySliceWithHash(
          stagingPath,
          uploadPath,
          part.offset,
          part.offset + part.length - 1
        );
      }

      try {
        const caption = `TD1|id=${fileId}|idx=${part.index}|tot=${part.totalChunks}|off=${part.offset}|len=${part.length}|path=${virtualPath.slice(0, 750)}`;
        const customFile = new CustomFile(part.chunkName, part.length, uploadPath);
        const sent = await this.client.sendFile(targetEntity, {
          file: customFile,
          forceDocument: true,
          caption,
          silent: true,
          workers: 4,
          progressCallback: (ratio: number) => {
            if (onProgress) {
              const clamped = Math.max(0, Math.min(1, ratio));
              const uploaded = part.offset + Math.round(part.length * clamped);
              onProgress(uploaded, part.index, part.totalChunks);
            }
          },
        });

        const doc =
          sent.media instanceof Api.MessageMediaDocument && sent.media.document instanceof Api.Document
            ? sent.media.document
            : null;

        chunks.push({
          index: part.index,
          channelId,
          messageId: sent.id,
          documentId: doc ? Number(doc.id.toString()) : sent.id,
          offset: part.offset,
          length: part.length,
          sha256,
        });

        if (onProgress) {
          onProgress(part.offset + part.length, part.index + 1, part.totalChunks);
        }
      } finally {
        if (isTempPart) {
          try {
            fs.unlinkSync(uploadPath);
          } catch {
            // Ignore temp cleanup failure
          }
        }
      }
    }

    return chunks;
  }

  async readRangeFromTelegram(
    file: VirtualFile,
    start: number,
    endInclusive: number
  ): Promise<Buffer> {
    if (!this.client) {
      throw new Error('Cliente Telegram não conectado.');
    }
    if (file.size === 0) return Buffer.alloc(0);

    const orderedChunks = [...file.chunks].sort((a, b) => a.offset - b.offset);
    const parts: Buffer[] = [];

    for (const chunk of orderedChunks) {
      const chunkStart = chunk.offset;
      const chunkEnd = chunk.offset + chunk.length - 1;
      if (chunkEnd < start) continue;
      if (chunkStart > endInclusive) break;

      const intersectStart = Math.max(start, chunkStart);
      const intersectEnd = Math.min(endInclusive, chunkEnd);
      const localStart = intersectStart - chunkStart;
      const localLength = intersectEnd - intersectStart + 1;

      const chunkEntity = await this.resolveChannelEntity(chunk.channelId);
      const msgs = await this.client.getMessages(chunkEntity, {
        ids: [chunk.messageId],
      });
      const msg = msgs[0];
      if (!msg || !msg.media) {
        throw new Error(`Mensagem ${chunk.messageId} do arquivo não encontrada no canal.`);
      }

      // Download aligned slice using iterDownload
      const alignedOffset = Math.floor(localStart / 4096) * 4096;
      const endTarget = localStart + localLength;
      const downloadedParts: Buffer[] = [];
      let fetched = 0;

      for await (const block of this.client.iterDownload({
        file: msg.media,
        offset: bigInt(alignedOffset),
        requestSize: 512 * 1024,
      })) {
        downloadedParts.push(block);
        fetched += block.length;
        if (alignedOffset + fetched >= endTarget) {
          break;
        }
      }

      const combined = Buffer.concat(downloadedParts);
      const relativeOffset = localStart - alignedOffset;
      parts.push(combined.subarray(relativeOffset, relativeOffset + localLength));
    }

    return Buffer.concat(parts);
  }

  async deleteChunksFromTelegram(chunks: FileChunkRef[]): Promise<{ deletedCount: number; failedCount: number }> {
    if (!this.client) {
      throw new Error('Cliente Telegram não conectado.');
    }
    const grouped = groupChunkMessagesByChannel(chunks);
    let deletedCount = 0;
    let failedCount = 0;

    for (const [channelId, messageIds] of grouped.entries()) {
      if (messageIds.length === 0) continue;
      try {
        const entity = await this.resolveChannelEntity(channelId > 0 ? channelId : undefined);
        await this.client.deleteMessages(entity, messageIds, { revoke: true });
        deletedCount += messageIds.length;
      } catch {
        failedCount += messageIds.length;
      }
    }

    return { deletedCount, failedCount };
  }

  async rebuildIndexFromChannel(channelId: number): Promise<VirtualIndex> {
    if (!this.client || !this.cachedChannelEntity) {
      throw new Error('Cliente Telegram não conectado.');
    }

    const index = createEmptyIndex(channelId);
    const grouped = new Map<string, { path: string; chunks: FileChunkRef[]; size: number; dateUtc: string }>();

    const scanChannelEntity = async (
      entity: Api.Channel,
      scanChannelId: number,
      defaultBaseFolder: string
    ) => {
      for await (const msg of this.client!.iterMessages(entity, { limit: 1000 })) {
        if (!msg || !msg.media) continue;
        const text = msg.message || '';
        if (text.startsWith('TDINDEX1')) continue;

        if (!(msg.media instanceof Api.MessageMediaDocument) || !(msg.media.document instanceof Api.Document)) {
          continue;
        }

        const doc = msg.media.document;
        const fnameAttr = doc.attributes.find(
          (a): a is Api.DocumentAttributeFilename => a instanceof Api.DocumentAttributeFilename
        );
        if (fnameAttr?.fileName === 'teledisco-index.json.gz') continue;

        const dateIso = new Date((msg.date || Math.floor(Date.now() / 1000)) * 1000).toISOString();
        const docSize = Number(doc.size.toString());

        if (text.startsWith('TD1|')) {
          const meta: Record<string, string> = {};
          for (const part of text.split('|').slice(1)) {
            const eq = part.indexOf('=');
            if (eq > 0) {
              meta[part.slice(0, eq)] = part.slice(eq + 1);
            }
          }
          const fileId = meta.id || `msg-${scanChannelId}-${msg.id}`;
          const fallbackName = fnameAttr?.fileName || fileId;
          const rawPath =
            meta.path ||
            (defaultBaseFolder === '/' ? `/${fallbackName}` : `${defaultBaseFolder}/${fallbackName}`);
          const normPath = normalizePath(rawPath);
          const chunkIdx = Number(meta.idx ?? 0);
          const offset = Number(meta.off ?? 0);
          const len = Number(meta.len ?? docSize);

          const existing = grouped.get(fileId) || { path: normPath, chunks: [], size: 0, dateUtc: dateIso };
          existing.chunks.push({
            index: chunkIdx,
            channelId: scanChannelId,
            messageId: msg.id,
            documentId: Number(doc.id.toString()),
            offset,
            length: len,
          });
          existing.size = Math.max(existing.size, offset + len);
          grouped.set(fileId, existing);
        } else {
          const fileName = fnameAttr?.fileName || `arquivo-${msg.id}`;
          const normPath = normalizePath(
            defaultBaseFolder === '/' ? `/${fileName}` : `${defaultBaseFolder}/${fileName}`
          );
          const fileId = `legacy-${scanChannelId}-${msg.id}`;
          grouped.set(fileId, {
            path: normPath,
            size: docSize,
            dateUtc: dateIso,
            chunks: [
              {
                index: 0,
                channelId: scanChannelId,
                messageId: msg.id,
                documentId: Number(doc.id.toString()),
                offset: 0,
                length: docSize,
              },
            ],
          });
        }
      }
    };

    const ensureFolderWithParents = (folderPath: string, linkedChannelId: number | null) => {
      const now = new Date().toISOString();
      let current = normalizePath(folderPath);
      let isLeaf = true;
      while (current !== '/') {
        const key = current.toLowerCase();
        if (!index.folders[key]) {
          index.folders[key] = {
            path: current,
            createdUtc: now,
            modifiedUtc: now,
            linkedChannelId: isLeaf ? linkedChannelId : null,
          };
        } else if (isLeaf && linkedChannelId !== null && !index.folders[key].linkedChannelId) {
          index.folders[key].linkedChannelId = linkedChannelId;
        }
        isLeaf = false;
        current = getParentPath(current);
      }
    };

    await scanChannelEntity(this.cachedChannelEntity, channelId, '/');

    const dedicatedChannels = await this.discoverDedicatedFolderChannels(channelId);
    for (const ch of dedicatedChannels) {
      ensureFolderWithParents(ch.folderPath, ch.channelId);
      await scanChannelEntity(ch.entity, ch.channelId, ch.folderPath);
    }

    for (const [id, entry] of grouped.entries()) {
      entry.chunks.sort((a, b) => a.index - b.index);
      let parent = getParentPath(entry.path);
      while (parent !== '/') {
        if (!index.folders[parent.toLowerCase()]) {
          index.folders[parent.toLowerCase()] = {
            path: parent,
            createdUtc: entry.dateUtc,
            modifiedUtc: entry.dateUtc,
            linkedChannelId: null,
          };
        }
        parent = getParentPath(parent);
      }

      index.files[entry.path.toLowerCase()] = {
        id,
        path: entry.path,
        size: entry.size,
        contentType: 'application/octet-stream',
        createdUtc: entry.dateUtc,
        modifiedUtc: entry.dateUtc,
        etag: crypto.randomUUID().replace(/-/g, ''),
        syncState: FileSyncState.Synced,
        chunks: entry.chunks,
      };
    }

    index.revision = 1;
    return index;
  }

  async listAvailableVideoChannels(primaryChannelId: number): Promise<StreamingChannel[]> {
    if (!this.client) return [];
    const dialogs = await this.client.getDialogs({ limit: 150 });
    const channels: StreamingChannel[] = [];
    for (const d of dialogs) {
      const entity = d.entity;
      if (entity instanceof Api.Channel) {
        const idNum = Number(entity.id.toString());
        this.channelEntities.set(idNum, entity);
        if (idNum === primaryChannelId) continue;
        const isCreator = Boolean(entity.creator);
        const isAdmin = Boolean(entity.adminRights);
        const isDedicatedFolderChannel = (entity.title || '').startsWith('TeleDisco ·');
        channels.push({
          id: idNum,
          title: entity.title || `Canal ${idNum}`,
          description: entity.username ? `@${entity.username}` : 'Canal privado do Telegram',
          itemCount: 0,
          isDedicatedFolderChannel,
          isCreator,
          isAdmin,
          isOwnerOrAdmin: isCreator || isAdmin || isDedicatedFolderChannel,
          isSelected: false,
        });
      }
    }
    return channels;
  }

  async createMovieChannel(title: string): Promise<{ channelId: number; title: string }> {
    if (!this.client) throw new Error('Cliente Telegram não conectado.');
    const cleanTitle = title.trim().slice(0, 120) || 'TeleDisco · Cinema';
    const res = await this.client.invoke(
      new Api.channels.CreateChannel({
        title: cleanTitle,
        about: 'Canal de streaming pessoal no TeleDisco',
        broadcast: true,
      })
    );
    const chats = (res as { chats?: Api.TypeChat[] }).chats ?? [];
    const created = chats.find((c): c is Api.Channel => c instanceof Api.Channel);
    if (!created) {
      throw new Error('Telegram não retornou o canal criado.');
    }
    const channelId = Number(created.id.toString());
    this.channelEntities.set(channelId, created);
    return { channelId, title: created.title || cleanTitle };
  }

  private extractExtraUrlsFromMessage(msg: Api.Message): string[] {
    const urls: string[] = [];
    if (Array.isArray(msg.entities)) {
      for (const ent of msg.entities) {
        if (ent instanceof Api.MessageEntityTextUrl && ent.url) {
          urls.push(ent.url);
        }
      }
    }
    if (msg.replyMarkup instanceof Api.ReplyInlineMarkup) {
      for (const row of msg.replyMarkup.rows) {
        for (const btn of row.buttons) {
          if (btn instanceof Api.KeyboardButtonUrl && btn.url) {
            urls.push(btn.url);
          } else if (btn instanceof Api.KeyboardButtonWebView && btn.url) {
            urls.push(btn.url);
          } else if (btn instanceof Api.KeyboardButtonSimpleWebView && btn.url) {
            urls.push(btn.url);
          }
        }
      }
    }
    return urls;
  }

  private extractStreamingItemsFromMessages(
    rawMessagesInput: Api.Message[],
    defaultChannelId: number,
    defaultChannelTitle: string,
    forcedSeriesTitle?: string
  ): StreamingMediaItem[] {
    const rawMessages = [...rawMessagesInput].sort((a, b) => a.id - b.id);
    const recentPhotosByGroup = new Map<string, { messageId: number; channelId: number; caption: string }>();

    const resolveMsgChannelId = (m: Api.Message): number => {
      if (m.peerId instanceof Api.PeerChannel) {
        return Number(m.peerId.channelId.toString());
      }
      return defaultChannelId;
    };

    for (const msg of rawMessages) {
      if (msg.media instanceof Api.MessageMediaPhoto && msg.groupedId) {
        recentPhotosByGroup.set(msg.groupedId.toString(), {
          messageId: msg.id,
          channelId: resolveMsgChannelId(msg),
          caption: msg.message || '',
        });
      }
    }

    const isVideoDocMessage = (m: Api.Message): boolean => {
      if (!(m.media instanceof Api.MessageMediaDocument) || !(m.media.document instanceof Api.Document)) {
        return false;
      }
      const d = m.media.document;
      const fn = d.attributes.find(
        (a): a is Api.DocumentAttributeFilename => a instanceof Api.DocumentAttributeFilename
      )?.fileName;
      const va = d.attributes.find(
        (a): a is Api.DocumentAttributeVideo => a instanceof Api.DocumentAttributeVideo
      );
      return Boolean(va || isVideoFilename(fn || '', d.mimeType || ''));
    };

    const items: StreamingMediaItem[] = [];
    let lastSeriesContext: { seriesTitle: string; lastMsgId: number } | null = null;

    for (let idx = 0; idx < rawMessages.length; idx++) {
      const msg = rawMessages[idx];
      if (!(msg.media instanceof Api.MessageMediaDocument) || !(msg.media.document instanceof Api.Document)) {
        continue;
      }
      const doc = msg.media.document;
      const fnameAttr = doc.attributes.find(
        (a): a is Api.DocumentAttributeFilename => a instanceof Api.DocumentAttributeFilename
      );
      const videoAttr = doc.attributes.find(
        (a): a is Api.DocumentAttributeVideo => a instanceof Api.DocumentAttributeVideo
      );
      const fileName = fnameAttr?.fileName || `video-${msg.id}.mp4`;
      const mimeType = doc.mimeType || 'video/mp4';

      if (!videoAttr && !isVideoFilename(fileName, mimeType)) {
        continue;
      }

      const msgChannelId = resolveMsgChannelId(msg);
      const groupKey = msg.groupedId ? msg.groupedId.toString() : null;
      const groupedPhoto = groupKey ? recentPhotosByGroup.get(groupKey) : undefined;

      let pairedPhoto: { messageId: number; channelId: number; caption: string } | undefined = groupedPhoto;
      let pairedTextCaption = '';
      if (!pairedPhoto) {
        for (let back = idx - 1; back >= Math.max(0, idx - 3); back--) {
          const prev = rawMessages[back];
          if (!prev || msg.id - prev.id > 5 || isVideoDocMessage(prev)) {
            break;
          }
          if (prev.media instanceof Api.MessageMediaPhoto) {
            pairedPhoto = {
              messageId: prev.id,
              channelId: resolveMsgChannelId(prev),
              caption: prev.message || '',
            };
            break;
          }
          if (!prev.media && prev.message && !pairedTextCaption) {
            pairedTextCaption = prev.message;
          }
        }
      }

      const bestCaption = pickBestStreamingCaption(
        msg.message || '',
        pairedPhoto?.caption || pairedTextCaption
      );

      const dateIso = new Date((msg.date || Math.floor(Date.now() / 1000)) * 1000).toISOString();
      const fallbackYear = new Date(dateIso).getUTCFullYear();
      const parsed = parseVideoTitleAndMetadata(fileName, bestCaption, fallbackYear);
      const epInfo = parseSeriesEpisodeInfo(parsed.title, fileName, parsed.synopsis);

      let resolution = parsed.resolution;
      if (!resolution && videoAttr?.w) {
        if (videoAttr.w >= 3800) resolution = '4K';
        else if (videoAttr.w >= 1900) resolution = '1080p';
        else if (videoAttr.w >= 1260) resolution = '720p';
      }

      const hasEmbeddedThumb = Array.isArray(doc.thumbs) && doc.thumbs.length > 0;
      const thumbChannelId = pairedPhoto?.channelId ?? msgChannelId;
      const thumbMessageId = pairedPhoto?.messageId ?? (hasEmbeddedThumb ? msg.id : undefined);
      const coverUrl = thumbMessageId ? `/api/streaming/cover/${thumbChannelId}/${thumbMessageId}` : null;
      const backdropUrl = coverUrl;

      const id = `tg-${msgChannelId}-${msg.id}`;
      const draftItem: StreamingMediaItem = {
        id,
        channelId: msgChannelId,
        channelTitle: defaultChannelTitle,
        messageId: msg.id,
        title: parsed.title,
        fileName,
        synopsis: parsed.synopsis,
        category: parsed.category,
        categories: parsed.categories,
        year: parsed.year,
        durationSeconds: videoAttr?.duration ?? 0,
        sizeBytes: Number(doc.size.toString()),
        contentType: mimeType.startsWith('video/') ? mimeType : 'video/mp4',
        resolution,
        coverUrl,
        backdropUrl,
        addedAtUtc: dateIso,
        source: 'telegram',
        hasTelegramThumb: Boolean(thumbMessageId),
        thumbChannelId,
        thumbMessageId,
      };

      const introMeta = extractChannelIntroSeriesMeta(draftItem);
      if (introMeta?.canonicalTitle) {
        lastSeriesContext = {
          seriesTitle: introMeta.canonicalTitle,
          lastMsgId: msg.id,
        };
      }

      let resolvedSeriesTitle: string | undefined = forcedSeriesTitle;
      if (!resolvedSeriesTitle && !introMeta && epInfo.isEpisode) {
        if (!isGenericEpisodeOnlyTitle(epInfo.seriesTitle)) {
          resolvedSeriesTitle = epInfo.seriesTitle;
          lastSeriesContext = {
            seriesTitle: epInfo.seriesTitle,
            lastMsgId: msg.id,
          };
        } else if (
          lastSeriesContext &&
          msg.id - lastSeriesContext.lastMsgId <= 45
        ) {
          resolvedSeriesTitle = lastSeriesContext.seriesTitle;
          lastSeriesContext.lastMsgId = msg.id;
        } else {
          resolvedSeriesTitle = epInfo.seriesTitle;
        }
      }

      const seasonNumber =
        !introMeta && epInfo.isEpisode
          ? epInfo.seasonNumber
          : forcedSeriesTitle
            ? 1
            : undefined;
      const episodeNumber =
        !introMeta && epInfo.isEpisode && epInfo.episodeNumber > 0
          ? epInfo.episodeNumber
          : forcedSeriesTitle
            ? items.length + 1
            : undefined;

      items.push({
        ...draftItem,
        seriesTitle: resolvedSeriesTitle,
        seasonNumber,
        episodeNumber,
        episodeLabel:
          seasonNumber !== undefined && episodeNumber !== undefined
            ? formatEpisodeLabel(seasonNumber, episodeNumber)
            : undefined,
      });
    }

    return items.reverse();
  }

  async scanChannelVideos(
    channelId: number,
    channelTitle: string,
    limit = 200
  ): Promise<StreamingMediaItem[]> {
    if (!this.client) throw new Error('Cliente Telegram não conectado.');
    const entity = await this.resolveChannelEntity(channelId);
    const rawMessages: Api.Message[] = [];
    for await (const msg of this.client.iterMessages(entity, { limit })) {
      if (msg) rawMessages.push(msg);
    }
    return this.extractStreamingItemsFromMessages(rawMessages, channelId, channelTitle);
  }

  async scanChannelHubEntries(
    channelId: number,
    channelTitle: string,
    limit = 200
  ): Promise<StreamingHubEntry[]> {
    if (!this.client) throw new Error('Cliente Telegram não conectado.');
    const entity = await this.resolveChannelEntity(channelId);
    const selfUsername = entity.username?.toLowerCase() || '';
    const rawMessages: Api.Message[] = [];

    for await (const msg of this.client.iterMessages(entity, { limit })) {
      if (msg) rawMessages.push(msg);
    }

    rawMessages.sort((a, b) => a.id - b.id);
    const entries: StreamingHubEntry[] = [];

    for (let idx = 0; idx < rawMessages.length; idx++) {
      const msg = rawMessages[idx];
      const text = msg.message || '';
      const extraUrls = this.extractExtraUrlsFromMessage(msg);
      const rawLinks = extractTelegramUrls(text, extraUrls);
      if (rawLinks.length === 0) continue;

      // Filter out bare self-links back to the hub channel itself
      const candidates = rawLinks.filter(
        (lnk) => !(lnk.linkKind === 'username' && selfUsername && lnk.username?.toLowerCase() === selfUsername)
      );
      if (candidates.length === 0) continue;

      // Prefer deep links (invite / message anchor) over bare channel footers
      const primaryLink =
        candidates.find((l) => l.linkKind !== 'username') ?? candidates[0];

      let coverMsgId: number | undefined;
      let photoCaption = '';
      if (msg.media instanceof Api.MessageMediaPhoto) {
        coverMsgId = msg.id;
        photoCaption = text;
      } else {
        for (let back = idx - 1; back >= Math.max(0, idx - 2); back--) {
          const prev = rawMessages[back];
          if (!prev || msg.id - prev.id > 4) break;
          if (prev.media instanceof Api.MessageMediaPhoto) {
            coverMsgId = prev.id;
            photoCaption = prev.message || '';
            break;
          }
        }
      }

      const captionForTitle = text || photoCaption;
      const fallbackTitle = primaryLink.username
        ? `@${primaryLink.username}${primaryLink.targetMessageId ? ` #${primaryLink.targetMessageId}` : ''}`
        : 'Canal vinculado';
      const title = cleanHubEntryTitle(captionForTitle, fallbackTitle);
      const cleanSynopsis = captionForTitle
        .replace(/(?:https?:\/\/)?(?:t\.me|telegram\.me|telegram\.dog)\/\S+/gi, '')
        .replace(/tg:\/\/\S+/gi, '')
        .replace(/\s{2,}/g, ' ')
        .trim()
        .slice(0, 240);

      const dateIso = new Date((msg.date || Math.floor(Date.now() / 1000)) * 1000).toISOString();
      entries.push({
        id: `hub-${channelId}-${msg.id}`,
        hubChannelId: channelId,
        hubChannelTitle: channelTitle,
        messageId: msg.id,
        title,
        synopsis: cleanSynopsis || `Canal vinculado via ${channelTitle}.`,
        coverUrl: coverMsgId ? `/api/streaming/cover/${channelId}/${coverMsgId}` : null,
        targetUrl: primaryLink.normalizedUrl,
        linkKind: primaryLink.linkKind,
        inviteHash: primaryLink.inviteHash,
        username: primaryLink.username,
        targetChannelShortId: primaryLink.targetChannelShortId,
        targetMessageId: primaryLink.targetMessageId,
        addedAtUtc: dateIso,
      });
    }

    return entries.reverse();
  }

  private async resolveHubTargetEntity(entry: StreamingHubEntry): Promise<Api.Channel> {
    if (!this.client) throw new Error('Cliente Telegram não conectado.');

    if (entry.resolvedChannelId && this.channelEntities.has(entry.resolvedChannelId)) {
      return this.channelEntities.get(entry.resolvedChannelId)!;
    }

    if (entry.linkKind === 'invite' && entry.inviteHash) {
      const checkRes = await this.client.invoke(
        new Api.messages.CheckChatInvite({ hash: entry.inviteHash })
      );
      if (checkRes instanceof Api.ChatInviteAlready && checkRes.chat instanceof Api.Channel) {
        const chId = Number(checkRes.chat.id.toString());
        this.channelEntities.set(chId, checkRes.chat);
        return checkRes.chat;
      }

      try {
        const joinedRes = await this.client.invoke(
          new Api.messages.ImportChatInvite({ hash: entry.inviteHash })
        );
        const chats = (joinedRes as { chats?: Api.TypeChat[] }).chats ?? [];
        const joinedChannel = chats.find((c): c is Api.Channel => c instanceof Api.Channel);
        if (joinedChannel) {
          const chId = Number(joinedChannel.id.toString());
          this.channelEntities.set(chId, joinedChannel);
          return joinedChannel;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('USER_ALREADY_PARTICIPANT')) {
          const recheck = await this.client.invoke(
            new Api.messages.CheckChatInvite({ hash: entry.inviteHash })
          );
          if (recheck instanceof Api.ChatInviteAlready && recheck.chat instanceof Api.Channel) {
            const chId = Number(recheck.chat.id.toString());
            this.channelEntities.set(chId, recheck.chat);
            return recheck.chat;
          }
        }
        if (msg.includes('INVITE_REQUEST_SENT')) {
          throw new Error(
            'Solicitação de entrada enviada no Telegram. Aguarde a aprovação do canal para assistir.'
          );
        }
        throw err;
      }
      throw new Error('O link de convite não apontou para um canal válido.');
    }

    if (entry.username) {
      const resolved = await this.client.getEntity(entry.username);
      if (resolved instanceof Api.Channel) {
        const chId = Number(resolved.id.toString());
        this.channelEntities.set(chId, resolved);
        return resolved;
      }
      throw new Error(`@${entry.username} não é um canal de vídeos do Telegram.`);
    }

    if (entry.targetChannelShortId) {
      if (this.channelEntities.has(entry.targetChannelShortId)) {
        return this.channelEntities.get(entry.targetChannelShortId)!;
      }
      try {
        return await this.resolveChannelEntity(entry.targetChannelShortId);
      } catch {
        const resolved = await this.client.getEntity(bigInt(`-100${entry.targetChannelShortId}`));
        if (resolved instanceof Api.Channel) {
          const chId = Number(resolved.id.toString());
          this.channelEntities.set(chId, resolved);
          return resolved;
        }
      }
    }

    throw new Error('Não foi possível identificar o canal de destino deste link.');
  }

  async resolveAndScanHubEntry(
    entry: StreamingHubEntry,
    depth = 0
  ): Promise<OpenedHubSeriesResult> {
    if (!this.client) throw new Error('Cliente Telegram não conectado.');

    const targetEntity = await this.resolveHubTargetEntity(entry);
    const resolvedChannelId = Number(targetEntity.id.toString());
    const resolvedChannelTitle = targetEntity.title || entry.title;

    // 1. Direct channel link (invite or username): scan full episode list in that channel
    if (entry.linkKind === 'invite' || entry.linkKind === 'username') {
      const episodes = await this.scanChannelVideos(resolvedChannelId, resolvedChannelTitle, 250);
      const normalizedEpisodes = episodes.map((ep, idx) => ({
        ...ep,
        seriesTitle: ep.seriesTitle || entry.title,
        seasonNumber: ep.seasonNumber ?? 1,
        episodeNumber: ep.episodeNumber ?? episodes.length - idx,
        episodeLabel:
          ep.episodeLabel || formatEpisodeLabel(ep.seasonNumber ?? 1, ep.episodeNumber ?? episodes.length - idx),
      }));
      return {
        entry: {
          ...entry,
          cachedEpisodeCount: normalizedEpisodes.length,
          resolvedChannelId,
          resolvedChannelTitle,
        },
        resolvedChannelId,
        resolvedChannelTitle,
        episodes: normalizedEpisodes,
      };
    }

    // 2. Post-anchored link (e.g. t.me/doramasaleatorio/335 or t.me/c/123456/812)
    const targetMsgId = entry.targetMessageId!;
    const anchorList = await this.client.getMessages(targetEntity, { ids: [targetMsgId] });
    const anchorMsg = anchorList[0];

    // 2a. Check if the anchor post itself redirects to a dedicated series channel (t.me/+... or @series)
    if (anchorMsg && depth < 1) {
      const nestedLinks = extractTelegramUrls(
        anchorMsg.message || '',
        this.extractExtraUrlsFromMessage(anchorMsg)
      ).filter((lnk) => lnk.normalizedUrl.toLowerCase() !== entry.targetUrl.toLowerCase());
      const redirectLink = nestedLinks.find(
        (lnk) => lnk.linkKind === 'invite' || lnk.linkKind === 'username'
      );
      if (redirectLink) {
        return this.resolveAndScanHubEntry(
          {
            ...entry,
            targetUrl: redirectLink.normalizedUrl,
            linkKind: redirectLink.linkKind,
            inviteHash: redirectLink.inviteHash,
            username: redirectLink.username,
            targetChannelShortId: redirectLink.targetChannelShortId,
            targetMessageId: redirectLink.targetMessageId,
          },
          depth + 1
        );
      }
    }

    const collectedMessages: Api.Message[] = [];
    if (anchorMsg) {
      collectedMessages.push(anchorMsg);
    }

    // 2b. Check discussion-thread replies under this post (very common for index posts)
    try {
      const repliesRes = await this.client.invoke(
        new Api.messages.GetReplies({
          peer: targetEntity,
          msgId: targetMsgId,
          offsetId: 0,
          offsetDate: 0,
          addOffset: 0,
          limit: 100,
          maxId: 0,
          minId: 0,
          hash: bigInt(0),
        })
      );
      const replyChats = (repliesRes as { chats?: Api.TypeChat[] }).chats ?? [];
      for (const chat of replyChats) {
        if (chat instanceof Api.Channel) {
          this.channelEntities.set(Number(chat.id.toString()), chat);
        }
      }
      const replyMsgs = ((repliesRes as { messages?: Api.TypeMessage[] }).messages ?? []).filter(
        (m): m is Api.Message => m instanceof Api.Message
      );
      collectedMessages.push(...replyMsgs);
    } catch {
      // Channel may not have a linked discussion group; ignore cleanly
    }

    let episodes = this.extractStreamingItemsFromMessages(
      collectedMessages,
      resolvedChannelId,
      resolvedChannelTitle,
      entry.title
    );

    // 2c. Fallback: scan consecutive messages immediately following targetMsgId until next poster card
    if (episodes.length === 0) {
      const forwardMsgs: Api.Message[] = [];
      for await (const m of this.client.iterMessages(targetEntity, {
        minId: Math.max(0, targetMsgId - 1),
        maxId: targetMsgId + 65,
        limit: 65,
        reverse: true,
      })) {
        if (m) forwardMsgs.push(m);
      }
      forwardMsgs.sort((a, b) => a.id - b.id);

      const slice: Api.Message[] = [];
      for (const m of forwardMsgs) {
        if (m.id < targetMsgId) continue;
        if (
          m.id > targetMsgId &&
          m.media instanceof Api.MessageMediaPhoto &&
          (!anchorMsg?.groupedId ||
            !m.groupedId ||
            anchorMsg.groupedId.toString() !== m.groupedId.toString()) &&
          extractTelegramUrls(m.message || '', this.extractExtraUrlsFromMessage(m)).length > 0
        ) {
          break;
        }
        slice.push(m);
      }
      episodes = this.extractStreamingItemsFromMessages(
        slice,
        resolvedChannelId,
        resolvedChannelTitle,
        entry.title
      );
    }

    return {
      entry: {
        ...entry,
        cachedEpisodeCount: episodes.length,
        resolvedChannelId,
        resolvedChannelTitle,
      },
      resolvedChannelId,
      resolvedChannelTitle,
      episodes,
    };
  }

  async downloadMessageCover(channelId: number, messageId: number): Promise<Buffer | null> {
    if (!this.client) return null;
    const entity = await this.resolveChannelEntity(channelId);
    const msgs = await this.client.getMessages(entity, { ids: [messageId] });
    const msg = msgs[0];
    if (!msg || !msg.media) return null;

    if (msg.media instanceof Api.MessageMediaPhoto) {
      const buf = await this.client.downloadMedia(msg);
      return Buffer.isBuffer(buf) ? buf : null;
    }

    if (msg.media instanceof Api.MessageMediaDocument && msg.media.document instanceof Api.Document) {
      const thumbs = msg.media.document.thumbs;
      if (thumbs && thumbs.length > 0) {
        const bestThumb = thumbs[thumbs.length - 1];
        const buf = await this.client.downloadMedia(msg, { thumb: bestThumb });
        return Buffer.isBuffer(buf) ? buf : null;
      }
    }
    return null;
  }

  private async resolveVideoMedia(
    channelId: number,
    messageId: number,
    forceRefresh = false
  ): Promise<NonNullable<Api.Message['media']>> {
    if (!this.client) {
      throw new Error('Cliente Telegram não conectado.');
    }
    const cacheKey = `${channelId}:${messageId}`;
    const cached = this.videoMediaCache.get(cacheKey);
    if (!forceRefresh && cached && Date.now() - cached.cachedAt < 600_000) {
      return cached.media;
    }

    const entity = await this.resolveChannelEntity(channelId);
    const msgs = await this.client.getMessages(entity, { ids: [messageId] });
    const msg = msgs[0];
    if (!msg || !msg.media) {
      throw new Error(`Vídeo ${messageId} não encontrado no canal.`);
    }
    if (this.videoMediaCache.size >= 40) {
      const oldestKey = this.videoMediaCache.keys().next().value;
      if (oldestKey !== undefined) this.videoMediaCache.delete(oldestKey);
    }
    this.videoMediaCache.set(cacheKey, { media: msg.media, cachedAt: Date.now() });
    return msg.media;
  }

  private setCachedVideoBlock(key: string, data: Buffer): void {
    if (this.videoBlockCache.has(key)) {
      this.videoBlockCache.delete(key);
    } else if (this.videoBlockCache.size >= 36) {
      const oldest = this.videoBlockCache.keys().next().value;
      if (oldest !== undefined) this.videoBlockCache.delete(oldest);
    }
    this.videoBlockCache.set(key, data);
  }

  async streamChannelVideoRange(
    channelId: number,
    messageId: number,
    totalSize: number,
    start: number,
    endInclusive: number,
    onChunk: (chunk: Buffer) => Promise<void> | void,
    signal?: AbortSignal
  ): Promise<void> {
    if (!this.client) {
      throw new Error('Cliente Telegram não conectado.');
    }
    if (totalSize <= 0 || endInclusive < start) return;

    const safeStart = Math.max(0, start);
    const safeEnd = Math.min(totalSize - 1, endInclusive);
    const totalWanted = safeEnd - safeStart + 1;
    const requestSize = totalWanted <= 256 * 1024 ? 128 * 1024 : 512 * 1024;
    const firstBlockOffset = Math.floor(safeStart / requestSize) * requestSize;

    // Serve any leading cached blocks immediately (makes ffprobe/ffmpeg seeks instant)
    let cursorBlockOffset = firstBlockOffset;
    let emittedBytes = 0;
    while (cursorBlockOffset <= safeEnd) {
      if (signal?.aborted) return;
      const blockKey = `${channelId}:${messageId}:${requestSize}:${cursorBlockOffset}`;
      const cachedBlock = this.videoBlockCache.get(blockKey);
      if (!cachedBlock) break;
      // Refresh LRU position
      this.videoBlockCache.delete(blockKey);
      this.videoBlockCache.set(blockKey, cachedBlock);

      const sliceStart = Math.max(0, safeStart - cursorBlockOffset);
      const sliceEnd = Math.min(cachedBlock.length, safeEnd - cursorBlockOffset + 1);
      if (sliceEnd > sliceStart) {
        const piece = cachedBlock.subarray(sliceStart, sliceEnd);
        await onChunk(piece);
        emittedBytes += piece.length;
      }
      if (cachedBlock.length < requestSize) {
        return;
      }
      cursorBlockOffset += cachedBlock.length;
    }

    if (cursorBlockOffset > safeEnd) return;

    const streamFromTelegram = async (media: NonNullable<Api.Message['media']>): Promise<void> => {
      let currentBlockOffset = cursorBlockOffset;

      for await (const block of this.client!.iterDownload({
        file: media,
        offset: bigInt(cursorBlockOffset),
        requestSize,
      })) {
        if (signal?.aborted) break;
        if (block.length === 0) break;

        if (block.length <= 512 * 1024) {
          this.setCachedVideoBlock(
            `${channelId}:${messageId}:${requestSize}:${currentBlockOffset}`,
            Buffer.from(block)
          );
        }

        const sliceStart = Math.max(0, safeStart - currentBlockOffset);
        const sliceEnd = Math.min(block.length, safeEnd - currentBlockOffset + 1);
        if (sliceEnd > sliceStart) {
          const piece = block.subarray(sliceStart, sliceEnd);
          await onChunk(piece);
          emittedBytes += piece.length;
        }

        currentBlockOffset += block.length;
        if (currentBlockOffset > safeEnd || block.length < requestSize) {
          break;
        }
      }
    };

    const media = await this.resolveVideoMedia(channelId, messageId, false);
    try {
      await streamFromTelegram(media);
    } catch (err) {
      const msgText = err instanceof Error ? err.message : String(err);
      if (msgText.includes('FILE_REFERENCE') && emittedBytes === 0 && !signal?.aborted) {
        const refreshed = await this.resolveVideoMedia(channelId, messageId, true);
        await streamFromTelegram(refreshed);
        return;
      }
      throw err;
    }
  }

  async readChannelVideoRange(
    channelId: number,
    messageId: number,
    totalSize: number,
    start: number,
    endInclusive: number,
    signal?: AbortSignal
  ): Promise<Buffer> {
    const parts: Buffer[] = [];
    await this.streamChannelVideoRange(
      channelId,
      messageId,
      totalSize,
      start,
      endInclusive,
      (chunk) => {
        parts.push(Buffer.from(chunk));
      },
      signal
    );
    return Buffer.concat(parts);
  }

  async uploadVideoToChannel(
    channelId: number,
    fileName: string,
    data: Buffer,
    caption: string
  ): Promise<number> {
    if (!this.client) {
      throw new Error('Cliente Telegram não conectado.');
    }
    const entity = await this.resolveChannelEntity(channelId);
    const customFile = new CustomFile(fileName, data.length, '', data);
    const sent = await this.client.sendFile(entity, {
      file: customFile,
      supportsStreaming: true,
      caption,
      silent: true,
      workers: 4,
    });
    return sent.id;
  }

  async uploadVideoFromPathToChannel(
    channelId: number,
    fileName: string,
    stagingPath: string,
    totalSize: number,
    caption: string,
    onProgress?: (uploadedBytes: number) => void
  ): Promise<number> {
    if (!this.client) {
      throw new Error('Cliente Telegram não conectado.');
    }
    const entity = await this.resolveChannelEntity(channelId);
    const customFile = new CustomFile(fileName, totalSize, stagingPath);
    const sent = await this.client.sendFile(entity, {
      file: customFile,
      supportsStreaming: true,
      caption,
      silent: true,
      workers: 4,
      progressCallback: (ratio: number) => {
        if (onProgress) {
          const clamped = Math.max(0, Math.min(1, ratio));
          onProgress(Math.round(totalSize * clamped));
        }
      },
    });
    return sent.id;
  }
}
