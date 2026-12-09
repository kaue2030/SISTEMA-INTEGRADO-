import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express, { NextFunction, Request, Response } from 'express';
import mammoth from 'mammoth';
import QRCode from 'qrcode';
import { DEFAULT_HTTP_SLICE_BYTES, validateStreamingVideoSize } from './src/core/chunkedUpload';
import { registerGroupKaiaRoutes, syncKaiaProjectFoldersToDrive } from './src/core/groupKaiaRoutes';
import { GroupKaiaStore } from './src/core/groupKaiaStore';
import { sanitizeError, sanitizeLog } from './src/core/logSanitizer';
import { isFfmpegAvailable, probeMediaFromUrl, spawnFfmpegCompatStream } from './src/core/mediaTranscoder';
import { MobilePairingStore } from './src/core/mobilePairing';
import { buildDocxPreviewDocument } from './src/core/previewClassifier';
import { obscureRclonePassword } from './src/core/rcloneObscure';
import {
  isTelegramSessionRevokedError,
  PersistentSessionStore,
  sealSessionCookie,
  unsealSessionCookie,
} from './src/core/sessionStore';
import {
  createDemoStreamingData,
  DEMO_HUB_CHANNEL_ID,
  filterEligibleStreamingChannels,
  getDemoHubEntries,
  parseSeriesEpisodeInfo,
  parseVideoTitleAndMetadata,
  partitionHubEntriesForVerify,
  resolveCuratedStreamingChannels,
  resolveDemoHubEntry,
} from './src/core/streamingCatalog';
import { TelegramBridge, translateTelegramError } from './src/core/telegramBridge';
import {
  fetchTmdbDetailsWithCast,
  fetchTmdbSeasonEpisodes,
  isTmdbConfigured,
  lookupBestTmdbMatch,
  searchTmdbMatches,
  shouldPreferTmdbSynopsis,
} from './src/core/tmdbClient';
import { TransferQueueEngine } from './src/core/transferQueue';
import {
  AppSettings,
  AuthState,
  DependencyStatus,
  FileSyncState,
  HubSyncSummary,
  LogEntry,
  LogLevel,
  OpenedHubSeriesResult,
  StreamingChannel,
  StreamingHubEntry,
  StreamingMediaItem,
  TelegramAccountInfo,
  TransferStatus,
  VirtualFile,
} from './src/core/types';
import {
  createEmptyIndex,
  createSeededDemoIndex,
  DEFAULT_CHUNK_SIZE_BYTES,
  HybridChunkStorage,
  inferContentType,
  normalizePath,
  parseSingleByteRange,
  VirtualIndexEngine,
} from './src/core/virtualIndex';
import {
  buildLockResponse,
  buildPropFindResponse,
  buildPropPatchResponse,
  resourceFromFile,
  resourceFromFolder,
  WebDavResourceInfo,
} from './src/core/webDavXml';
import {
  buildRcloneConfig,
  buildWindowsLauncherBatchScript,
  buildWindowsMountPowerShellScript,
  detectWindowsMountDependencies,
  normalizeDriveLetter,
  WindowsNativeMountManager,
} from './src/core/windowsMount';
import { db, ensureErpAutoInstalled } from './src/server/db';
import { syncGroupKaiaDocumentationToDrive } from './src/server/documentManager';
import { registerErpRoutes } from './src/server/erpRoutes';
import {
  syncAllErpClientsAndDocsToTeleDisco,
  syncAllGroupKaiaToErp,
  syncKaiaFinanceDomainToErp,
  syncKaiaPaymentToErpReceipt,
  syncKaiaQuoteToErp,
} from './src/server/kaiaErpBridge';
import { resetPromptVaultToEmpty } from './src/server/promptVaultDb';
import { registerPromptVaultRoutes } from './src/server/promptVaultRoutes';
import { resetErpDatabase } from './src/server/resetData';

const PORT = Number(process.env.PORT) || 3000;
const SESSION_COOKIE_NAME = 'td_session';
const MOBILE_COOKIE_NAME = 'td_mobile';

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function getClientIpOrLocalUrls(): string[] {
  const urls: string[] = [];
  const nets = os.networkInterfaces();
  for (const ifaces of Object.values(nets)) {
    if (!ifaces) continue;
    for (const iface of ifaces) {
      if (iface.family === 'IPv4' && !iface.internal) {
        urls.push(`http://${iface.address}:${PORT}`);
      }
    }
  }
  return Array.from(new Set(urls));
}

interface UploadSession {
  id: string;
  kind: 'file' | 'streaming';
  targetPath: string;
  channelId?: number;
  title?: string;
  categories?: string[];
  year?: number;
  synopsis?: string;
  coverUrl?: string;
  backdropUrl?: string;
  fileName: string;
  contentType: string;
  totalSize: number;
  sliceSizeBytes: number;
  totalSlices: number;
  stagingPath: string;
  receivedSlices: Set<number>;
  receivedBytes: number;
  status: 'uploading' | 'processing' | 'completed' | 'failed' | 'cancelled';
  phase: 'browser' | 'telegram' | 'finalizing';
  progressPct: number;
  bytesTransferred: number;
  error?: string;
  file?: VirtualFile;
  item?: StreamingMediaItem;
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);

  const sessionStore = new PersistentSessionStore();
  const persisted = sessionStore.load();
  const kaiaStore = new GroupKaiaStore(sessionStore);
  const mobileStore = new MobilePairingStore();
  if (persisted?.mobileDevices?.length) {
    mobileStore.restoreDevices(persisted.mobileDevices);
  }

  const chunkStorage = new HybridChunkStorage();
  let indexEngine = new VirtualIndexEngine(chunkStorage, createEmptyIndex());
  const transferQueue = new TransferQueueEngine(false);
  const telegramBridge = new TelegramBridge();
  const nativeMountManager = new WindowsNativeMountManager();

  let authState: AuthState = AuthState.Disconnected;
  let isRestoringSession = false;
  let isDemoMode = false;
  let account: TelegramAccountInfo | null = null;
  let mounted = false;
  let lastAuthError: string | null = null;
  let twoFactorHint: string | null = null;
  let pendingPhoneStage: 'code' | '2fa' | null = null;
  let qrLogin: { tokenUrl: string; dataUrl: string; expiresUtc: string } | null = null;

  let apiCredentials: { apiId: number; apiHash: string } | null =
    persisted?.apiCredentials ||
    (process.env.TELEGRAM_API_ID && process.env.TELEGRAM_API_HASH
      ? { apiId: Number(process.env.TELEGRAM_API_ID), apiHash: process.env.TELEGRAM_API_HASH }
      : null);

  let webDavPassword = persisted?.webDavPassword || crypto.randomBytes(18).toString('base64url');
  let settings: AppSettings = {
    driveLetter: persisted?.settings?.driveLetter || 'T',
    autoMountOnStartup: Boolean(persisted?.settings?.autoMountOnStartup),
    startMinimized: Boolean(persisted?.settings?.startMinimized),
    cacheMaxSizeGb: persisted?.settings?.cacheMaxSizeGb || 15,
    customCacheDirectory: persisted?.settings?.customCacheDirectory ?? null,
    maxConcurrentUploads: persisted?.settings?.maxConcurrentUploads || 2,
    chunkSizeBytes: persisted?.settings?.chunkSizeBytes || DEFAULT_CHUNK_SIZE_BYTES,
    storageChannelTitle: persisted?.settings?.storageChannelTitle || 'Armazenamento',
  };

  let streamingChannels: StreamingChannel[] = [];
  let streamingItems: StreamingMediaItem[] = [];
  let selectedStreamingChannelId: number | 'all' =
    persisted?.streaming?.selectedChannelId ?? 'all';
  let enabledStreamingChannelIds: number[] | null =
    persisted?.streaming?.enabledChannelIds ?? null;
  const explicitStreamingChannelIds = new Set<number>(
    persisted?.streaming?.explicitChannelIds ?? []
  );
  const hubCache = new Map<number, StreamingHubEntry[]>();
  const hubSyncSummaries = new Map<number, HubSyncSummary>();
  const uploadSessions = new Map<string, UploadSession>();

  const logs: LogEntry[] = [];
  const addLog = (level: LogLevel, source: string, message: string) => {
    const cleanMsg = sanitizeLog(message);
    logs.push({
      timestampUtc: new Date().toISOString(),
      level,
      source,
      message: cleanMsg,
    });
    if (logs.length > 400) {
      logs.splice(0, logs.length - 400);
    }
  };

  const persistAppState = () => {
    sessionStore.save({
      apiCredentials,
      storageMode: isDemoMode ? 'demo' : authState === AuthState.Authenticated ? 'telegram' : null,
      isLoggedIn: authState === AuthState.Authenticated,
      telegramSessionString:
        authState === AuthState.Authenticated && !isDemoMode
          ? telegramBridge.exportSessionString()
          : persisted?.telegramSessionString ?? null,
      account,
      mounted,
      webDavPassword,
      settings,
      streaming: {
        selectedChannelId: selectedStreamingChannelId,
        enabledChannelIds: enabledStreamingChannelIds,
        explicitChannelIds: Array.from(explicitStreamingChannelIds),
      },
      mobileDevices: mobileStore.exportDevices(),
    });
  };

  const syncKaiaProjectFoldersOnStartup = () => {
    const state = kaiaStore.loadState();
    for (const proj of state.projects) {
      if (proj._test) continue;
      syncKaiaProjectFoldersToDrive(proj, (folderPath) => {
        if (!indexEngine.getFolder(folderPath)) {
          indexEngine.createFolder(folderPath);
        }
      });
    }
  };

  const safePublishIndexSnapshot = async () => {
    const snap = indexEngine.getSnapshot();
    if (isDemoMode) {
      sessionStore.saveEncryptedJson('demo-index.enc', snap);
      return;
    }
    if (authState === AuthState.Authenticated && telegramBridge.isConnectedAndAuthorized) {
      try {
        await telegramBridge.publishIndexSnapshot(snap);
      } catch (err) {
        addLog(LogLevel.Warning, 'Index', `Falha ao publicar índice no Telegram: ${sanitizeError(err)}`);
      }
    }
  };

  const safePublishKaiaSnapshot = async (state: ReturnType<GroupKaiaStore['loadState']>) => {
    if (!isDemoMode && authState === AuthState.Authenticated && telegramBridge.isConnectedAndAuthorized) {
      try {
        await telegramBridge.publishGroupKaiaSnapshot(state);
      } catch (err) {
        addLog(LogLevel.Warning, 'GroupKaia', `Falha ao sincronizar GroupKaia na nuvem: ${sanitizeError(err)}`);
      }
    }
  };

  const storeUploadedFile = async (
    virtualPath: string,
    buf: Buffer,
    contentType: string
  ): Promise<VirtualFile> => {
    const norm = normalizePath(virtualPath);
    if (!isDemoMode && authState === AuthState.Authenticated) {
      const chId = indexEngine.resolveChannelForPath(norm);
      const fileId = crypto.randomUUID().replace(/-/g, '');
      const chunks = await telegramBridge.uploadFileToTelegram(
        norm,
        fileId,
        buf,
        settings.chunkSizeBytes,
        chId || undefined
      );
      const file = indexEngine.registerExternalFile(norm, buf.length, contentType, chunks, fileId);
      await safePublishIndexSnapshot();
      return file;
    }
    const file = indexEngine.putFileFromBuffer(norm, buf, contentType, 512 * 1024);
    await safePublishIndexSnapshot();
    return file;
  };

  const buildDocumentManagerDeps = () => ({
    kaiaStore,
    getFile: (vp: string) => indexEngine.getFile(vp) ?? undefined,
    listChildren: (fp: string) => indexEngine.listChildren(fp),
    ensureDriveFolder: (folderPath: string) => {
      if (!indexEngine.getFolder(folderPath)) {
        indexEngine.createFolder(folderPath);
      }
    },
    storeUploadedFile,
    deleteVirtualDriveFile: (virtualPath: string) => {
      try {
        indexEngine.deletePermanently(virtualPath);
      } catch {
        // ignore missing
      }
    },
    safePublishIndexSnapshot,
    safePublishKaiaSnapshot,
    getStorageMode: () => (isDemoMode ? 'demo' : 'telegram') as 'demo' | 'telegram',
    addTeleDiscoLog: addLog,
  });

  const runStartupDocumentationAndErpSync = async () => {
    ensureErpAutoInstalled();
    const deps = buildDocumentManagerDeps();
    await syncGroupKaiaDocumentationToDrive(deps);
    await syncAllErpClientsAndDocsToTeleDisco(deps);
  };

  const buildDependencies = (): DependencyStatus => {
    const winDeps = detectWindowsMountDependencies();
    const nativeStatus = nativeMountManager.getStatus();
    return {
      runtimeName: 'TeleDisco Web Node',
      platform: winDeps.platform,
      webDavActive: mounted,
      webDavUrl: `http://127.0.0.1:${PORT}/webdav/`,
      webDavUsername: 'teledisco',
      webDavObscuredPass: obscureRclonePassword(webDavPassword),
      winFspInstalled: winDeps.winFspInstalled,
      winFspNote: winDeps.winFspNote,
      rcloneInstalled: winDeps.rcloneInstalled,
      rcloneNote: winDeps.rcloneNote,
      nativeMountSupported: winDeps.nativeMountSupported,
      nativeMountActive: nativeStatus.active,
      nativeMountPid: nativeStatus.pid,
      nativeMountLetter: nativeStatus.driveLetter,
      nativeMountError: nativeStatus.error,
    };
  };

  const buildAppState = () => {
    if (isDemoMode) {
      transferQueue.tickDemoTransfers();
    }
    const saved = sessionStore.load();
    return {
      authState,
      isRestoringSession,
      hasSavedSessionToReconnect: Boolean(saved?.telegramSessionString && saved?.apiCredentials),
      account,
      hasSavedCredentials: Boolean(apiCredentials?.apiId && apiCredentials?.apiHash),
      savedApiId: apiCredentials ? String(apiCredentials.apiId) : '',
      pendingPhoneStage,
      qrLogin,
      lastAuthError,
      twoFactorHint,
      isDemoMode,
      mounted,
      driveLetter: settings.driveLetter,
      stats: indexEngine.getStats(),
      rootFolders: indexEngine.getRootFolderSummaries(),
      trash: indexEngine.getTrashEntries(),
      queue: transferQueue.getSnapshot(),
      settings,
      dependencies: buildDependencies(),
      logs: logs.slice(-200),
    };
  };

  const setSessionCookie = (res: Response) => {
    const secret = sessionStore.getCookieSecret() || 'teledisco-dev-cookie-secret';
    const token = sealSessionCookie(
      {
        v: 1,
        apiId: apiCredentials?.apiId,
        apiHash: apiCredentials?.apiHash,
        storageMode: isDemoMode ? 'demo' : 'telegram',
        sessionString: !isDemoMode ? telegramBridge.exportSessionString() : undefined,
        storageChannelTitle: settings.storageChannelTitle,
        driveLetter: settings.driveLetter,
        issuedAt: Date.now(),
      },
      secret
    );
    res.cookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 90 * 24 * 60 * 60 * 1000,
    });
  };

  const enterDemoSession = (res?: Response) => {
    isDemoMode = true;
    authState = AuthState.Authenticated;
    pendingPhoneStage = null;
    qrLogin = null;
    twoFactorHint = null;
    lastAuthError = null;
    account = {
      userId: 999000111,
      displayName: 'Demonstração TeleDisco',
      username: 'teledisco_demo',
      maskedPhone: '+55 11 ******9000',
      isPremium: false,
      isDemo: true,
    };

    const savedDemoIdx = sessionStore.loadEncryptedJson<ReturnType<VirtualIndexEngine['getSnapshot']>>('demo-index.enc');
    indexEngine = new VirtualIndexEngine(
      chunkStorage,
      savedDemoIdx || createSeededDemoIndex(chunkStorage)
    );
    syncKaiaProjectFoldersOnStartup();
    void runStartupDocumentationAndErpSync().catch(() => {});

    const demoStream = createDemoStreamingData();
    streamingChannels = demoStream.channels;
    streamingItems = demoStream.items;
    mounted = true;

    const demoHubEntries = getDemoHubEntries(DEMO_HUB_CHANNEL_ID);
    hubCache.set(DEMO_HUB_CHANNEL_ID, demoHubEntries);
    addLog(LogLevel.Info, 'Auth', 'Modo demonstração ativado.');
    persistAppState();
    if (res) setSessionCookie(res);
  };

  const completeTelegramAuth = async (acct: TelegramAccountInfo, res?: Response) => {
    isDemoMode = false;
    account = acct;
    authState = AuthState.Authenticated;
    pendingPhoneStage = null;
    qrLogin = null;
    twoFactorHint = null;
    lastAuthError = null;

    const channelId = await telegramBridge.ensureStorageChannel(settings.storageChannelTitle);
    const cloudIdx = await telegramBridge.downloadLatestIndexSnapshot();
    indexEngine = new VirtualIndexEngine(
      chunkStorage,
      cloudIdx || createEmptyIndex(channelId)
    );
    const dedicated = await telegramBridge.discoverDedicatedFolderChannels(channelId);
    indexEngine.reconcileDedicatedChannels(dedicated);
    syncKaiaProjectFoldersOnStartup();

    const cloudKaia = await telegramBridge.downloadLatestGroupKaiaSnapshot();
    if (cloudKaia) {
      kaiaStore.mergeCloudSnapshotIfNewer(cloudKaia);
    }

    await runStartupDocumentationAndErpSync().catch(() => {});

    try {
      streamingChannels = await telegramBridge.listAvailableVideoChannels(channelId);
    } catch {
      streamingChannels = [];
    }
    mounted = true;
    addLog(LogLevel.Info, 'Auth', `Conectado ao Telegram como ${acct.displayName}.`);
    persistAppState();
    if (res) setSessionCookie(res);
  };

  const isAppAuthenticated = (): boolean =>
    authState === AuthState.Authenticated || isDemoMode;

  const isRequestAuthorized = (req: Request): boolean => {
    if (req.headers['x-teledisco-internal'] === '1' && (req.ip === '127.0.0.1' || req.ip === '::1' || req.ip === '::ffff:127.0.0.1')) {
      return true;
    }
    if (isAppAuthenticated()) return true;
    const cookies = parseCookies(req.headers.cookie);
    const mobileTok = cookies[MOBILE_COOKIE_NAME];
    if (mobileTok && mobileStore.validateDeviceSession(mobileTok)) return true;
    return false;
  };

  const requireAppAuth = (req: Request, res: Response, next: NextFunction) => {
    if (!isRequestAuthorized(req)) {
      res.status(401).json({ error: 'Sessão não autenticada no TeleDisco.' });
      return;
    }
    next();
  };

  const ensureTelegramReady = async (): Promise<boolean> => {
    if (isDemoMode) return true;
    return telegramBridge.ensureConnected();
  };

  // Restore saved session on boot
  if (persisted?.storageMode === 'demo' && persisted.isLoggedIn) {
    enterDemoSession();
  } else if (
    persisted?.storageMode === 'telegram' &&
    persisted.isLoggedIn &&
    persisted.telegramSessionString &&
    apiCredentials
  ) {
    isRestoringSession = true;
    void (async () => {
      try {
        const acct = await telegramBridge.restoreSession(
          apiCredentials!.apiId,
          apiCredentials!.apiHash,
          persisted.telegramSessionString!
        );
        await completeTelegramAuth(acct);
      } catch (err) {
        if (isTelegramSessionRevokedError(err)) {
          sessionStore.clearAuthSession(true);
        }
        lastAuthError = translateTelegramError(err);
        authState = AuthState.Disconnected;
      } finally {
        isRestoringSession = false;
      }
    })();
  }

  // Ensure Contabilidad ERP SQLite schema & defaults are initialized
  ensureErpAutoInstalled();

  app.use(express.json({ limit: '16mb' }));

  // --- Auth & State Routes ---
  app.get('/api/state', (_req, res) => {
    res.json(buildAppState());
  });

  app.post('/api/auth/credentials', (req, res) => {
    const apiId = Number(req.body?.apiId);
    const apiHash = String(req.body?.apiHash || '').trim();
    if (!Number.isInteger(apiId) || apiId <= 0 || !apiHash) {
      res.status(400).json({ error: 'Informe um API ID numérico e um API Hash válido.' });
      return;
    }
    apiCredentials = { apiId, apiHash };
    persistAppState();
    addLog(LogLevel.Info, 'Auth', 'Credenciais Telegram API salvas.');
    res.json({ ok: true, state: buildAppState() });
  });

  app.post('/api/auth/demo', async (_req, res) => {
    enterDemoSession(res);
    await runStartupDocumentationAndErpSync().catch(() => {});
    res.json({ ok: true, state: buildAppState() });
  });

  app.post('/api/auth/reconnect', async (_req, res) => {
    const saved = sessionStore.load();
    if (!saved?.telegramSessionString || !apiCredentials) {
      res.status(400).json({ error: 'Nenhuma sessão salva para reconectar.' });
      return;
    }
    try {
      isRestoringSession = true;
      const acct = await telegramBridge.restoreSession(
        apiCredentials.apiId,
        apiCredentials.apiHash,
        saved.telegramSessionString
      );
      await completeTelegramAuth(acct, res);
      res.json({ ok: true, state: buildAppState() });
    } catch (err) {
      lastAuthError = translateTelegramError(err);
      res.status(400).json({ error: lastAuthError });
    } finally {
      isRestoringSession = false;
    }
  });

  app.post('/api/auth/qr/start', async (_req, res) => {
    if (!apiCredentials) {
      res.status(400).json({ error: 'Configure seu API ID e API Hash antes de conectar.' });
      return;
    }
    try {
      lastAuthError = null;
      twoFactorHint = null;
      authState = AuthState.Connecting;
      await telegramBridge.startQrLogin(apiCredentials.apiId, apiCredentials.apiHash, {
        onQrUpdated: async (tokenUrl, expiresUtc) => {
          const dataUrl = await QRCode.toDataURL(tokenUrl, { margin: 1, width: 280 });
          qrLogin = { tokenUrl, dataUrl, expiresUtc };
          authState = AuthState.WaitingForQrScan;
        },
        onPasswordNeeded: (hint) => {
          twoFactorHint = hint || null;
          pendingPhoneStage = '2fa';
          authState = AuthState.WaitingForTwoFactorPassword;
        },
        onAuthenticated: async (acct) => {
          await completeTelegramAuth(acct);
        },
        onError: (msg) => {
          lastAuthError = msg;
          authState = AuthState.Error;
        },
      });
      res.json({ ok: true, state: buildAppState() });
    } catch (err) {
      lastAuthError = translateTelegramError(err);
      authState = AuthState.Error;
      res.status(400).json({ error: lastAuthError });
    }
  });

  app.post('/api/auth/qr/cancel', async (_req, res) => {
    await telegramBridge.cancelPendingAuth();
    qrLogin = null;
    pendingPhoneStage = null;
    authState = AuthState.Disconnected;
    res.json({ ok: true, state: buildAppState() });
  });

  app.post('/api/auth/phone/start', async (req, res) => {
    if (!apiCredentials) {
      res.status(400).json({ error: 'Configure seu API ID e API Hash antes de conectar.' });
      return;
    }
    const phone = String(req.body?.phone || '').trim();
    if (!phone) {
      res.status(400).json({ error: 'Informe o número de telefone com código do país.' });
      return;
    }
    try {
      lastAuthError = null;
      twoFactorHint = null;
      authState = AuthState.Connecting;
      await telegramBridge.startPhoneLogin(apiCredentials.apiId, apiCredentials.apiHash, phone, {
        onCodeSent: () => {
          pendingPhoneStage = 'code';
          authState = AuthState.WaitingForVerificationCode;
        },
        onPasswordNeeded: (hint) => {
          twoFactorHint = hint || null;
          pendingPhoneStage = '2fa';
          authState = AuthState.WaitingForTwoFactorPassword;
        },
        onAuthenticated: async (acct) => {
          await completeTelegramAuth(acct);
        },
        onError: (msg) => {
          lastAuthError = msg;
          authState = AuthState.Error;
        },
      });
      res.json({ ok: true, state: buildAppState() });
    } catch (err) {
      lastAuthError = translateTelegramError(err);
      authState = AuthState.Error;
      res.status(400).json({ error: lastAuthError });
    }
  });

  const handlePhoneStep = (req: Request, res: Response) => {
    const value = String(req.body?.value || '');
    if (!value.trim()) {
      res.status(400).json({ error: 'Informe o código ou senha de verificação.' });
      return;
    }
    const accepted =
      pendingPhoneStage === '2fa'
        ? telegramBridge.submitTwoFactorPassword(value)
        : telegramBridge.submitVerificationCode(value);
    if (!accepted) {
      res.status(400).json({ error: 'Nenhuma solicitação de verificação pendente.' });
      return;
    }
    res.json({ ok: true, state: buildAppState() });
  };

  app.post('/api/auth/phone/step', handlePhoneStep);
  app.post('/api/auth/phone/submit', handlePhoneStep);

  app.post('/api/auth/logout', async (req, res) => {
    const forgetCredentials = Boolean(req.body?.forgetCredentials);
    await telegramBridge.cancelPendingAuth();
    nativeMountManager.stopMount();
    isDemoMode = false;
    mounted = false;
    account = null;
    authState = AuthState.Disconnected;
    pendingPhoneStage = null;
    qrLogin = null;
    twoFactorHint = null;
    lastAuthError = null;
    streamingChannels = [];
    streamingItems = [];
    hubCache.clear();
    if (forgetCredentials) {
      apiCredentials = null;
    }
    sessionStore.clearAuthSession(!forgetCredentials);
    res.clearCookie(SESSION_COOKIE_NAME);
    res.json({ ok: true, state: buildAppState() });
  });

  app.get('/api/auth/avatar', async (_req, res) => {
    if (!isDemoMode && authState === AuthState.Authenticated) {
      try {
        const photo = await telegramBridge.downloadOwnProfilePhoto();
        if (photo) {
          res.setHeader('Content-Type', 'image/jpeg');
          res.setHeader('Cache-Control', 'private, max-age=300');
          res.send(photo);
          return;
        }
      } catch {
        // Fallback below
      }
    }
    const initial = (account?.displayName || 'T').slice(0, 1).toUpperCase();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" fill="#E50914"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#FFFFFF" font-family="sans-serif" font-size="28" font-weight="700">${initial}</text></svg>`;
    res.setHeader('Content-Type', 'image/svg+xml');
    res.send(svg);
  });

  // --- Mobile Pairing ---
  app.get('/api/mobile/devices', requireAppAuth, (req, res) => {
    res.json({
      devices: mobileStore.listDevices(),
      currentBaseUrl: `${req.protocol}://${req.get('host')}`,
      lanUrls: getClientIpOrLocalUrls(),
    });
  });

  app.post('/api/mobile/link', requireAppAuth, async (req, res) => {
    try {
      const originHeader = req.body?.baseUrl || `${req.protocol}://${req.get('host')}`;
      const created = mobileStore.createPairingLink(String(originHeader));
      const qrDataUrl = await QRCode.toDataURL(created.mobileUrl, { margin: 1, width: 240 });
      res.json({
        link: {
          id: created.id,
          pairCode: created.pairCode,
          mobileUrl: created.mobileUrl,
          qrDataUrl,
          createdAtUtc: created.createdAtUtc,
          expiresAtUtc: created.expiresAtUtc,
        },
        currentBaseUrl: String(originHeader),
        lanUrls: getClientIpOrLocalUrls(),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erro ao criar link móvel.' });
    }
  });

  app.post('/api/mobile/pair', (req, res) => {
    try {
      const result = mobileStore.redeemPairing({
        token: req.body?.token,
        code: req.body?.code,
        userAgent: req.headers['user-agent'],
      });
      if (!isAppAuthenticated()) {
        const saved = sessionStore.load();
        if (saved?.storageMode === 'demo') {
          enterDemoSession(res);
        }
      }
      persistAppState();
      res.cookie(MOBILE_COOKIE_NAME, result.sessionToken, {
        httpOnly: true,
        sameSite: 'lax',
        maxAge: 30 * 24 * 60 * 60 * 1000,
      });
      res.json({ ok: true, device: result.device, state: buildAppState() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Código de vinculação inválido.' });
    }
  });

  app.get('/api/mobile/session', (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[MOBILE_COOKIE_NAME];
    const dev = token ? mobileStore.validateDeviceSession(token) : null;
    res.json({ paired: Boolean(dev), device: dev, revoked: Boolean(token && !dev) });
  });

  app.delete('/api/mobile/devices/:deviceId', requireAppAuth, (req, res) => {
    mobileStore.revokeDevice(req.params.deviceId);
    persistAppState();
    res.json({ ok: true, devices: mobileStore.listDevices() });
  });

  // --- Mount & Windows ---
  app.post('/api/mount', requireAppAuth, (req, res) => {
    try {
      const letter = normalizeDriveLetter(req.body?.driveLetter || settings.driveLetter);
      settings = { ...settings, driveLetter: letter };
      mounted = true;
      const winDeps = detectWindowsMountDependencies();
      if (winDeps.nativeMountSupported && winDeps.rclonePath) {
        nativeMountManager.startMount({
          rclonePath: winDeps.rclonePath,
          configDir: sessionStore.getDataDir(),
          port: PORT,
          username: 'teledisco',
          obscuredPassword: obscureRclonePassword(webDavPassword),
          driveLetter: letter,
          cacheDir: settings.customCacheDirectory,
          cacheMaxSizeGb: settings.cacheMaxSizeGb,
          onLog: (lvl, msg) => addLog(lvl === 'error' ? LogLevel.Error : lvl === 'warning' ? LogLevel.Warning : LogLevel.Info, 'Mount', msg),
        });
      }
      persistAppState();
      addLog(LogLevel.Info, 'Mount', `Unidade ${letter}: montada.`);
      res.json({ ok: true, state: buildAppState() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erro ao montar.' });
    }
  });

  app.post('/api/unmount', requireAppAuth, (_req, res) => {
    mounted = false;
    nativeMountManager.stopMount();
    persistAppState();
    addLog(LogLevel.Info, 'Mount', 'Unidade desmontada.');
    res.json({ ok: true, state: buildAppState() });
  });

  app.get('/api/windows/mount-script', requireAppAuth, (_req, res) => {
    const script = buildWindowsMountPowerShellScript({
      port: PORT,
      driveLetter: settings.driveLetter,
      username: 'teledisco',
      obscuredPassword: obscureRclonePassword(webDavPassword),
      cacheMaxSizeGb: settings.cacheMaxSizeGb,
      cacheDir: settings.customCacheDirectory,
    });
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="montar-teledisco-windows.ps1"');
    res.send(script);
  });

  app.get('/api/windows/rclone-conf', requireAppAuth, (_req, res) => {
    const conf = buildRcloneConfig({
      port: PORT,
      username: 'teledisco',
      obscuredPassword: obscureRclonePassword(webDavPassword),
    });
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="rclone.conf"');
    res.send(conf);
  });

  app.get('/api/windows/launcher-bat', requireAppAuth, (_req, res) => {
    const bat = buildWindowsLauncherBatchScript({
      port: PORT,
      driveLetter: settings.driveLetter,
    });
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="iniciar-teledisco-windows.bat"');
    res.send(bat);
  });

  // --- Virtual Files & Explorer ---
  app.get('/api/files', requireAppAuth, (req, res) => {
    try {
      const currentPath = normalizePath(String(req.query.path || '/'));
      const children = indexEngine.listChildren(currentPath);
      const folder = indexEngine.getFolder(currentPath) || undefined;
      res.json({ path: currentPath, folder, ...children });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Caminho inválido.' });
    }
  });

  app.get('/api/files/search', requireAppAuth, (req, res) => {
    try {
      const query = String(req.query.q || '');
      const rootPath = req.query.path
        ? normalizePath(String(req.query.path))
        : req.query.root
          ? normalizePath(String(req.query.root))
          : '/';
      const rawType = String(req.query.type || 'all') as
        | 'all'
        | 'folders'
        | 'images'
        | 'videos'
        | 'audio'
        | 'documents'
        | 'archives';
      const scope = req.query.scope === 'folder' ? 'folder' : 'all';
      const dateFrom = req.query.dateFrom ? String(req.query.dateFrom) : undefined;
      const dateTo = req.query.dateTo ? String(req.query.dateTo) : undefined;
      const limit = Number(req.query.limit || 250);
      const out = indexEngine.searchItems({
        query,
        basePath: rootPath,
        scope,
        type: rawType,
        dateFrom,
        dateTo,
      });
      const cap = Number.isFinite(limit) && limit > 0 ? limit : 250;
      const slicedFolders = out.folders.slice(0, cap);
      const slicedFiles = out.files.slice(0, cap);
      res.json({
        query,
        folders: slicedFolders,
        files: slicedFiles,
        totalMatches: out.folders.length + out.files.length,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erro na busca.' });
    }
  });

  app.get('/api/files/meta', requireAppAuth, (req, res) => {
    try {
      const targetPath = normalizePath(String(req.query.path || ''));
      const file = indexEngine.getFile(targetPath);
      if (!file) {
        res.status(404).json({ error: 'Arquivo não encontrado.' });
        return;
      }
      res.json({ file });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Caminho inválido.' });
    }
  });

  const readFileRangeBytes = async (
    file: VirtualFile,
    start: number,
    endInclusive: number
  ): Promise<Buffer> => {
    if (isDemoMode || !file.chunks.some((c) => c.messageId > 0 && authState === AuthState.Authenticated && !isDemoMode)) {
      return indexEngine.readFileRange(file, start, endInclusive);
    }
    return telegramBridge.readRangeFromTelegram(file, start, endInclusive);
  };

  app.get('/api/files/docx-html', requireAppAuth, async (req, res) => {
    try {
      const targetPath = normalizePath(String(req.query.path || ''));
      const file = indexEngine.getFile(targetPath);
      if (!file) {
        res.status(404).json({ error: 'Arquivo não encontrado.' });
        return;
      }
      const buf = file.size > 0 ? await readFileRangeBytes(file, 0, file.size - 1) : Buffer.alloc(0);
      const result = await mammoth.convertToHtml({ buffer: buf });
      const fileName = path.posix.basename(file.path);
      const html = buildDocxPreviewDocument(result.value, fileName);
      res.json({
        html,
        warnings: result.messages.length,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Falha ao renderizar DOCX.' });
    }
  });

  app.get('/api/files/probe', requireAppAuth, async (req, res) => {
    try {
      const targetPath = normalizePath(String(req.query.path || ''));
      const file = indexEngine.getFile(targetPath);
      if (!file) {
        res.status(404).json({ error: 'Arquivo não encontrado.' });
        return;
      }
      const probe = await probeMediaFromUrl(
        `http://127.0.0.1:${PORT}/api/files/download?path=${encodeURIComponent(file.path)}`
      );
      res.json(probe);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Falha ao analisar mídia.' });
    }
  });

  app.get('/api/files/download', requireAppAuth, async (req, res) => {
    try {
      const targetPath = normalizePath(String(req.query.path || ''));
      const file = indexEngine.getFile(targetPath);
      if (!file) {
        res.status(404).json({ error: 'Arquivo não encontrado.' });
        return;
      }
      const contentType = inferContentType(file.path, file.contentType);
      const fileName = path.posix.basename(file.path);
      const isDownload = req.query.download === '1';

      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Type', contentType);
      res.setHeader(
        'Content-Disposition',
        `${isDownload ? 'attachment' : 'inline'}; filename="${encodeURIComponent(fileName)}"`
      );

      if (file.size === 0) {
        res.setHeader('Content-Length', '0');
        res.status(200).end();
        return;
      }

      const rangeHeader = req.headers.range;
      if (rangeHeader) {
        const range = parseSingleByteRange(rangeHeader, file.size);
        if (!range) {
          res.setHeader('Content-Range', `bytes */${file.size}`);
          res.status(416).end();
          return;
        }
        const chunkLen = range.end - range.start + 1;
        const data = await readFileRangeBytes(file, range.start, range.end);
        res.status(206);
        res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${file.size}`);
        res.setHeader('Content-Length', String(data.length || chunkLen));
        res.end(data);
        return;
      }

      // Limit single non-ranged response read safely in chunks
      const data = await readFileRangeBytes(file, 0, Math.min(file.size - 1, 30 * 1024 * 1024));
      res.setHeader('Content-Length', String(data.length));
      res.status(200).end(data);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erro no download.' });
    }
  });

  app.get('/api/files/stream-compat', requireAppAuth, async (req, res) => {
    try {
      const targetPath = normalizePath(String(req.query.path || ''));
      const file = indexEngine.getFile(targetPath);
      if (!file) {
        res.status(404).json({ error: 'Arquivo não encontrado.' });
        return;
      }
      if (!(await isFfmpegAvailable())) {
        res.status(501).json({ error: 'ffmpeg indisponível neste servidor.' });
        return;
      }
      const audioTrackIndex = Number(req.query.audioTrack || 0);
      const startSeconds = Number(req.query.start || 0);
      const forceVideoTranscode = req.query.forceVideo === '1';

      const child = spawnFfmpegCompatStream({
        inputUrl: `http://127.0.0.1:${PORT}/api/files/download?path=${encodeURIComponent(file.path)}`,
        audioTrackIndex: Number.isFinite(audioTrackIndex) ? audioTrackIndex : 0,
        startSeconds: Number.isFinite(startSeconds) ? startSeconds : 0,
        videoCodec: null,
        forceVideoTranscode,
      });

      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Cache-Control', 'no-store');
      child.stdout?.pipe(res);
      req.on('close', () => {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Falha na transcodificação.' });
    }
  });

  // --- Chunked Uploads ---
  app.post('/api/uploads/init', requireAppAuth, (req, res) => {
    try {
      const kind: 'file' | 'streaming' = req.body?.kind === 'streaming' ? 'streaming' : 'file';
      const fileName = String(req.body?.fileName || 'arquivo.bin').trim() || 'arquivo.bin';
      const totalSize = Math.max(0, Number(req.body?.totalSize || 0));
      const contentType = String(req.body?.contentType || 'application/octet-stream');
      const channelId = req.body?.channelId ? Number(req.body.channelId) : undefined;

      if (kind === 'streaming') {
        const check = validateStreamingVideoSize(totalSize, Boolean(account?.isPremium));
        if (!check.ok) {
          res.status(400).json({ error: check.error });
          return;
        }
      }

      const sliceSizeBytes = DEFAULT_HTTP_SLICE_BYTES;
      const totalSlices = totalSize === 0 ? 0 : Math.ceil(totalSize / sliceSizeBytes);
      const id = crypto.randomUUID().replace(/-/g, '');
      const stagingDir = path.join(os.tmpdir(), 'teledisco-uploads');
      fs.mkdirSync(stagingDir, { recursive: true });
      const stagingPath = path.join(stagingDir, `${id}.bin`);
      fs.writeFileSync(stagingPath, Buffer.alloc(0));

      const targetPathRaw = req.body?.targetPath || req.body?.path || `/${fileName}`;
      const cats = Array.isArray(req.body?.categories)
        ? req.body.categories.map(String)
        : req.body?.category
          ? [String(req.body.category)]
          : undefined;
      const yearNum = req.body?.year ? Number(req.body.year) : undefined;

      const session: UploadSession = {
        id,
        kind,
        targetPath: kind === 'file' ? normalizePath(String(targetPathRaw)) : `/${fileName}`,
        channelId,
        title: req.body?.title ? String(req.body.title) : undefined,
        categories: cats,
        year: yearNum && Number.isFinite(yearNum) ? yearNum : undefined,
        synopsis: req.body?.synopsis ? String(req.body.synopsis) : undefined,
        coverUrl: req.body?.coverUrl ? String(req.body.coverUrl) : undefined,
        backdropUrl: req.body?.backdropUrl ? String(req.body.backdropUrl) : undefined,
        fileName,
        contentType,
        totalSize,
        sliceSizeBytes,
        totalSlices,
        stagingPath,
        receivedSlices: new Set(),
        receivedBytes: 0,
        status: 'uploading',
        phase: 'browser',
        progressPct: 0,
        bytesTransferred: 0,
      };
      uploadSessions.set(id, session);
      res.json({ uploadId: id, sliceSize: sliceSizeBytes, sliceSizeBytes, totalSlices });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Falha ao iniciar upload.' });
    }
  });

  app.post(
    '/api/uploads/:id/part',
    requireAppAuth,
    express.raw({ type: 'application/octet-stream', limit: '32mb' }),
    (req, res) => {
      const session = uploadSessions.get(req.params.id);
      if (!session) {
        res.status(404).json({ error: 'Sessão de upload não encontrada.' });
        return;
      }
      if (session.status === 'cancelled') {
        res.status(409).json({ error: 'Sessão de upload cancelada.' });
        return;
      }
      const index = Number(req.query.index);
      if (!Number.isInteger(index) || index < 0 || index >= Math.max(1, session.totalSlices)) {
        res.status(400).json({ error: 'Índice de parte inválido.' });
        return;
      }
      const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const offset = index * session.sliceSizeBytes;
      const fd = fs.openSync(session.stagingPath, 'r+');
      try {
        fs.writeSync(fd, buf, 0, buf.length, offset);
      } finally {
        fs.closeSync(fd);
      }
      session.receivedSlices.add(index);
      session.receivedBytes += buf.length;
      session.bytesTransferred = Math.min(session.totalSize, session.receivedBytes);
      session.progressPct =
        session.totalSize > 0
          ? Math.min(50, Math.round((session.bytesTransferred / session.totalSize) * 50))
          : 50;
      res.json({
        uploadId: session.id,
        index,
        receivedBytes: session.receivedBytes,
      });
    }
  );

  app.post('/api/uploads/:id/complete', requireAppAuth, (req, res) => {
    const session = uploadSessions.get(req.params.id);
    if (!session) {
      res.status(404).json({ error: 'Sessão de upload não encontrada.' });
      return;
    }
    session.status = 'processing';
    session.phase = 'telegram';
    res.json({ uploadId: session.id, status: session.status });

    void (async () => {
      try {
        if (session.kind === 'file') {
          if (isDemoMode || authState !== AuthState.Authenticated) {
            const buf = fs.readFileSync(session.stagingPath);
            session.file = indexEngine.putFileFromBuffer(
              session.targetPath,
              buf,
              inferContentType(session.targetPath, session.contentType),
              512 * 1024
            );
          } else {
            const chId = indexEngine.resolveChannelForPath(session.targetPath);
            const fileId = crypto.randomUUID().replace(/-/g, '');
            const chunks = await telegramBridge.uploadFileFromPathToTelegram(
              session.targetPath,
              fileId,
              session.stagingPath,
              session.totalSize,
              settings.chunkSizeBytes,
              chId || undefined,
              (uploadedBytes) => {
                session.bytesTransferred = uploadedBytes;
                session.progressPct =
                  session.totalSize > 0
                    ? Math.min(95, 50 + Math.round((uploadedBytes / session.totalSize) * 45))
                    : 95;
              }
            );
            session.file = indexEngine.registerExternalFile(
              session.targetPath,
              session.totalSize,
              inferContentType(session.targetPath, session.contentType),
              chunks,
              fileId
            );
          }
          session.phase = 'finalizing';
          await safePublishIndexSnapshot();
          transferQueue.enqueueUpload(
            session.file.id,
            session.file.path,
            session.totalSize,
            Math.max(1, session.file.chunks.length),
            true
          );
          session.progressPct = 100;
          session.phase = 'finalizing';
          session.status = 'completed';
        } else {
          const targetChannel =
            streamingChannels.find((c) => c.id === session.channelId) || streamingChannels[0];
          if (!targetChannel) {
            throw new Error('Nenhum canal selecionado para envio no Streaming.');
          }
          const cats = session.categories?.length ? session.categories : ['Acervo Pessoal'];
          const title = session.title?.trim() || session.fileName.replace(/\.[^.]+$/, '');
          const caption = `${title} | ${cats.join(', ')} | ${session.synopsis?.trim() || 'Enviado pelo TeleDisco Streaming.'}`;
          let msgId = Math.floor(Date.now() / 1000);
          if (!isDemoMode && authState === AuthState.Authenticated) {
            msgId = await telegramBridge.uploadVideoFromPathToChannel(
              targetChannel.id,
              session.fileName,
              session.stagingPath,
              session.totalSize,
              caption,
              (uploadedBytes) => {
                session.bytesTransferred = uploadedBytes;
                session.progressPct =
                  session.totalSize > 0
                    ? Math.min(95, 50 + Math.round((uploadedBytes / session.totalSize) * 45))
                    : 95;
              }
            );
          }
          session.phase = 'finalizing';
          const parsedMeta = parseVideoTitleAndMetadata(session.fileName, caption);
          const item: StreamingMediaItem = {
            id: `${isDemoMode ? 'demo' : 'tg'}-stream-${targetChannel.id}-${msgId}`,
            channelId: targetChannel.id,
            channelTitle: targetChannel.title,
            messageId: msgId,
            title: parsedMeta.title,
            fileName: session.fileName,
            synopsis: parsedMeta.synopsis,
            category: cats[0],
            categories: cats,
            year: session.year ?? parsedMeta.year,
            durationSeconds: 0,
            sizeBytes: session.totalSize,
            contentType: session.contentType,
            resolution: parsedMeta.resolution,
            coverUrl: session.coverUrl ?? null,
            backdropUrl: session.backdropUrl ?? null,
            addedAtUtc: new Date().toISOString(),
            source: isDemoMode ? 'demo' : 'telegram',
            demoAssetPath: isDemoMode ? 'public/assets/demo-streams/horizonte.mp4' : undefined,
          };
          streamingItems.unshift(item);
          session.item = item;
          session.progressPct = 100;
          session.status = 'completed';
        }
      } catch (err) {
        session.status = 'failed';
        session.phase = 'finalizing';
        session.error = err instanceof Error ? err.message : 'Erro no processamento do upload.';
      } finally {
        try {
          if (fs.existsSync(session.stagingPath)) {
            fs.unlinkSync(session.stagingPath);
          }
        } catch {
          // ignore
        }
      }
    })();
  });

  const handleGetUploadStatus = (req: Request, res: Response) => {
    const session = uploadSessions.get(req.params.id);
    if (!session) {
      res.status(404).json({ error: 'Sessão de upload não encontrada.' });
      return;
    }
    res.json({
      status: session.status,
      phase: session.phase,
      progressPct: session.progressPct,
      bytesTransferred: session.bytesTransferred,
      totalSize: session.totalSize,
      error: session.error,
      file: session.file,
      item: session.item,
      state: session.status === 'completed' ? buildAppState() : undefined,
      catalog: session.status === 'completed' && session.kind === 'streaming' ? buildStreamingCatalogPayload() : undefined,
    });
  };

  app.get('/api/uploads/:id', requireAppAuth, handleGetUploadStatus);
  app.get('/api/uploads/:id/status', requireAppAuth, handleGetUploadStatus);

  app.delete('/api/uploads/:id', requireAppAuth, (req, res) => {
    const session = uploadSessions.get(req.params.id);
    if (session) {
      session.status = 'cancelled';
      try {
        if (fs.existsSync(session.stagingPath)) {
          fs.unlinkSync(session.stagingPath);
        }
      } catch {
        // ignore
      }
    }
    res.json({ ok: true });
  });

  app.post('/api/files/move', requireAppAuth, async (req, res) => {
    try {
      const sourcePath = normalizePath(String(req.body?.sourcePath || ''));
      const destinationPath = normalizePath(String(req.body?.destPath || req.body?.destinationPath || ''));
      const overwrite = req.body?.overwrite !== false;
      indexEngine.move(sourcePath, destinationPath, overwrite);
      await safePublishIndexSnapshot();
      res.json({ ok: true, state: buildAppState() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erro ao mover item.' });
    }
  });

  app.delete('/api/files', requireAppAuth, async (req, res) => {
    try {
      const targetPath = normalizePath(String(req.query.path || ''));
      const permanent = req.query.permanent === '1';
      if (permanent) {
        const removed = indexEngine.deletePermanently(targetPath);
        if (!isDemoMode && authState === AuthState.Authenticated && removed.chunks.length > 0) {
          await telegramBridge.deleteChunksFromTelegram(removed.chunks);
        }
      } else {
        indexEngine.deleteToTrash(targetPath);
      }
      await safePublishIndexSnapshot();
      res.json({ ok: true, state: buildAppState() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erro ao excluir.' });
    }
  });

  // --- Folders & Trash ---
  app.get('/api/folders/tree', requireAppAuth, (_req, res) => {
    res.json({ folders: indexEngine.getAllFolders() });
  });

  app.post('/api/folders', requireAppAuth, async (req, res) => {
    try {
      const folderPath = normalizePath(String(req.body?.path || ''));
      const folder = indexEngine.createFolder(folderPath);
      await safePublishIndexSnapshot();
      res.json({ folder, state: buildAppState() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erro ao criar pasta.' });
    }
  });

  app.post('/api/folders/link-channel', requireAppAuth, async (req, res) => {
    try {
      const folderPath = normalizePath(String(req.body?.path || ''));
      let channelId: number;
      if (!isDemoMode && authState === AuthState.Authenticated) {
        const created = await telegramBridge.createDedicatedFolderChannel(folderPath);
        channelId = created.channelId;
      } else {
        channelId = Math.floor(778800000 + Math.random() * 99999);
      }
      const folder = indexEngine.setFolderChannel(folderPath, channelId);
      await safePublishIndexSnapshot();
      res.json({ folder, channelId, state: buildAppState() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erro ao criar canal dedicado.' });
    }
  });

  app.post('/api/trash/:id/restore', requireAppAuth, async (req, res) => {
    const ok = indexEngine.restoreFromTrash(req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Item na lixeira não encontrado.' });
      return;
    }
    await safePublishIndexSnapshot();
    res.json({ ok: true, state: buildAppState() });
  });

  app.delete('/api/trash/:id', requireAppAuth, async (req, res) => {
    const removed = indexEngine.removeTrashEntry(req.params.id);
    if (!removed) {
      res.status(404).json({ error: 'Item na lixeira não encontrado.' });
      return;
    }
    if (!isDemoMode && authState === AuthState.Authenticated && removed.chunks.length > 0) {
      await telegramBridge.deleteChunksFromTelegram(removed.chunks);
    }
    await safePublishIndexSnapshot();
    res.json({ ok: true, state: buildAppState() });
  });

  app.post('/api/trash/empty', requireAppAuth, async (_req, res) => {
    const chunks = indexEngine.collectAllTrashChunks();
    if (!isDemoMode && authState === AuthState.Authenticated && chunks.length > 0) {
      await telegramBridge.deleteChunksFromTelegram(chunks);
    }
    const deletedCount = indexEngine.emptyTrash();
    await safePublishIndexSnapshot();
    res.json({ ok: true, removed: deletedCount, state: buildAppState() });
  });

  // --- Sync, Transfers, Options & Logs ---
  app.post('/api/sync/pull', requireAppAuth, async (_req, res) => {
    if (!isDemoMode && authState === AuthState.Authenticated) {
      const cloudIdx = await telegramBridge.downloadLatestIndexSnapshot();
      if (cloudIdx) {
        indexEngine.replaceIndex(cloudIdx);
      }
      const primary = indexEngine.getSnapshot().primaryChannelId;
      if (primary > 0) {
        const dedicated = await telegramBridge.discoverDedicatedFolderChannels(primary);
        indexEngine.reconcileDedicatedChannels(dedicated);
      }
    }
    syncKaiaProjectFoldersOnStartup();
    await runStartupDocumentationAndErpSync().catch(() => {});
    addLog(LogLevel.Info, 'Sync', 'Sincronização executada com sucesso.');
    res.json({ ok: true, state: buildAppState() });
  });

  app.post('/api/sync/rebuild', requireAppAuth, async (_req, res) => {
    if (!isDemoMode && authState === AuthState.Authenticated) {
      const primary = indexEngine.getSnapshot().primaryChannelId;
      const rebuilt = await telegramBridge.rebuildIndexFromChannel(primary);
      indexEngine.replaceIndex(rebuilt);
      await safePublishIndexSnapshot();
    } else {
      indexEngine.rebuildIndexCheck();
      await safePublishIndexSnapshot();
    }
    addLog(LogLevel.Info, 'Sync', 'Índice reconstruído.');
    res.json({ ok: true, state: buildAppState() });
  });

  app.post('/api/transfers/pause', requireAppAuth, (_req, res) => {
    transferQueue.pause();
    res.json({ ok: true, state: buildAppState() });
  });

  app.post('/api/transfers/resume', requireAppAuth, (_req, res) => {
    transferQueue.resume();
    res.json({ ok: true, state: buildAppState() });
  });

  app.post('/api/transfers/flood-wait', requireAppAuth, (req, res) => {
    const seconds = Number(req.body?.seconds || 15);
    transferQueue.triggerFloodWait(seconds);
    res.json({ ok: true, state: buildAppState() });
  });

  app.post('/api/options', requireAppAuth, (req, res) => {
    settings = {
      ...settings,
      autoMountOnStartup: Boolean(req.body?.autoMountOnStartup),
      startMinimized: Boolean(req.body?.startMinimized),
      cacheMaxSizeGb: Math.max(1, Math.min(500, Math.round(Number(req.body?.cacheMaxSizeGb || 15)))),
      customCacheDirectory: req.body?.customCacheDirectory ? String(req.body.customCacheDirectory) : null,
    };
    persistAppState();
    addLog(LogLevel.Info, 'Options', 'Opções atualizadas.');
    res.json({ ok: true, state: buildAppState() });
  });

  const handleClearLocalCache = (_req: Request, res: Response) => {
    addLog(LogLevel.Info, 'Cache', 'Cache local limpo.');
    res.json({ ok: true, state: buildAppState() });
  };
  app.post('/api/options/clear-cache', requireAppAuth, handleClearLocalCache);
  app.post('/api/cache/clear', requireAppAuth, handleClearLocalCache);

  const handleCheckDependencies = (_req: Request, res: Response) => {
    res.json({ ok: true, dependencies: buildDependencies(), state: buildAppState() });
  };
  app.post('/api/dependencies/check', requireAppAuth, handleCheckDependencies);
  app.get('/api/dependencies/check', requireAppAuth, handleCheckDependencies);

  app.post('/api/webdav/rotate-password', requireAppAuth, (_req, res) => {
    webDavPassword = crypto.randomBytes(18).toString('base64url');
    persistAppState();
    addLog(LogLevel.Info, 'WebDAV', 'Senha WebDAV rotacionada.');
    res.json({ ok: true, state: buildAppState() });
  });

  app.post('/api/logs/clear', requireAppAuth, (_req, res) => {
    logs.splice(0, logs.length);
    res.json({ ok: true, state: buildAppState() });
  });

  app.post('/api/system/reset-all', requireAppAuth, async (req, res) => {
    const confirmText = String(req.body?.confirmText || '').trim().toUpperCase();
    if (confirmText !== 'BORRAR TODO') {
      res.status(400).json({ error: 'Confirmación inválida. Escribe exactamente BORRAR TODO para borrar el sistema.' });
      return;
    }

    try {
      const actorNick = account?.username || account?.displayName || 'admin';
      const emptyKaia = kaiaStore.resetToEmpty();
      const erpResult = resetErpDatabase(db, 'operational', actorNick, { skipAuditLog: true });
      const emptyVault = resetPromptVaultToEmpty();

      const primaryChannelId = indexEngine.getSnapshot().primaryChannelId || 778899001;
      chunkStorage.clearAll();
      indexEngine = new VirtualIndexEngine(chunkStorage, createEmptyIndex(primaryChannelId));
      uploadSessions.clear();
      transferQueue.clearAll();
      hubCache.clear();
      hubSyncSummaries.clear();
      logs.splice(0, logs.length);

      await safePublishIndexSnapshot();
      await safePublishKaiaSnapshot(emptyKaia);

      res.json({
        ok: true,
        executedAt: erpResult.executedAt,
        erpDeletedCounts: erpResult.deletedCounts,
        vaultItemsCount: emptyVault.items.length,
        state: buildAppState(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error al borrar todos los datos del sistema.',
      });
    }
  });

  // --- Streaming Helper & Routes ---
  const getActiveHubChannelId = (): number | null => {
    if (selectedStreamingChannelId !== 'all') {
      if (hubCache.has(selectedStreamingChannelId) || (isDemoMode && selectedStreamingChannelId === DEMO_HUB_CHANNEL_ID)) {
        return selectedStreamingChannelId;
      }
      return null;
    }
    if (isDemoMode && streamingChannels.some((c) => c.id === DEMO_HUB_CHANNEL_ID)) {
      return DEMO_HUB_CHANNEL_ID;
    }
    for (const key of hubCache.keys()) {
      return key;
    }
    return null;
  };

  const getHubEntriesForChannel = (channelId: number): StreamingHubEntry[] => {
    let entries = hubCache.get(channelId);
    if (!entries && isDemoMode && channelId === DEMO_HUB_CHANNEL_ID) {
      entries = getDemoHubEntries(channelId);
      hubCache.set(channelId, entries);
    }
    return entries || [];
  };

  const buildStreamingCatalogPayload = () => {
    const { eligible, hiddenAdminCount } = filterEligibleStreamingChannels(streamingChannels, {
      explicitAllowedIds: explicitStreamingChannelIds,
    });
    const { availableChannels, visibleChannels } = resolveCuratedStreamingChannels(
      eligible,
      enabledStreamingChannelIds
    );
    const channelsWithCounts = visibleChannels.map((ch) => ({
      ...ch,
      isSelected: selectedStreamingChannelId === ch.id,
      itemCount: streamingItems.filter((it) => it.channelId === ch.id).length,
    }));
    const visibleIds = new Set(visibleChannels.map((c) => c.id));
    const filteredByChannel =
      selectedStreamingChannelId === 'all'
        ? streamingItems.filter((it) => visibleIds.has(it.channelId))
        : streamingItems.filter((it) => it.channelId === selectedStreamingChannelId);

    const activeHubId = getActiveHubChannelId();
    const currentHub = activeHubId !== null ? getHubEntriesForChannel(activeHubId) : [];
    const currentHubSync =
      activeHubId !== null
        ? hubSyncSummaries.get(activeHubId) || {
            totalCount: currentHub.length,
            syncedCount: currentHub.filter((e) => e.cachedEpisodeCount !== undefined && !e.resolveError).length,
            pendingCount: currentHub.filter((e) => e.cachedEpisodeCount === undefined || Boolean(e.resolveError)).length,
            errorCount: currentHub.filter((e) => Boolean(e.resolveError)).length,
            floodWaitUntilUtc: null,
            floodWaitMessage: null,
            lastSyncedAtUtc: null,
          }
        : undefined;

    return {
      channels: channelsWithCounts,
      availableChannels,
      hiddenAdminChannelCount: hiddenAdminCount,
      selectedChannelId: selectedStreamingChannelId,
      items: filteredByChannel,
      hubEntries: currentHub,
      hubSyncSummary: currentHubSync,
      tmdbConfigured: isTmdbConfigured(process.env.TMDB_API_KEY),
    };
  };

  app.get('/api/streaming/catalog', requireAppAuth, async (req, res) => {
    try {
      const refresh = req.query.refresh === '1';
      if (!isDemoMode && authState === AuthState.Authenticated && (refresh || streamingChannels.length === 0)) {
        const primary = indexEngine.getSnapshot().primaryChannelId;
        streamingChannels = await telegramBridge.listAvailableVideoChannels(primary);
        const { eligible } = filterEligibleStreamingChannels(streamingChannels, {
          explicitAllowedIds: explicitStreamingChannelIds,
        });
        const { visibleChannels } = resolveCuratedStreamingChannels(
          eligible,
          enabledStreamingChannelIds
        );
        const targetChannels =
          selectedStreamingChannelId !== 'all'
            ? visibleChannels.filter((c) => c.id === selectedStreamingChannelId)
            : visibleChannels.slice(0, 6);
        const scanned: StreamingMediaItem[] = [];
        for (const ch of targetChannels) {
          try {
            const items = await telegramBridge.scanChannelVideos(ch.id, ch.title, 80);
            scanned.push(...items);
          } catch {
            // Skip unavailable channels
          }
        }
        if (scanned.length > 0 || refresh) {
          streamingItems = scanned;
        }
      }
      res.json(buildStreamingCatalogPayload());
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao carregar catálogo.' });
    }
  });

  app.post('/api/streaming/channels/select', requireAppAuth, async (req, res) => {
    const channelId = req.body?.channelId === 'all' ? 'all' : Number(req.body?.channelId);
    selectedStreamingChannelId = channelId === 'all' || Number.isFinite(channelId) ? channelId : 'all';
    persistAppState();
    res.json(buildStreamingCatalogPayload());
  });

  app.post('/api/streaming/channels/preferences', requireAppAuth, (req, res) => {
    const raw = req.body?.enabledChannelIds;
    enabledStreamingChannelIds = Array.isArray(raw) ? raw.map(Number).filter(Number.isFinite) : null;
    if (
      selectedStreamingChannelId !== 'all' &&
      enabledStreamingChannelIds &&
      !enabledStreamingChannelIds.includes(selectedStreamingChannelId)
    ) {
      selectedStreamingChannelId = 'all';
    }
    persistAppState();
    res.json(buildStreamingCatalogPayload());
  });

  app.post('/api/streaming/channels/create', requireAppAuth, async (req, res) => {
    const title = String(req.body?.title || '').trim();
    if (!title) {
      res.status(400).json({ error: 'Informe um nome para o canal.' });
      return;
    }
    try {
      let channelId: number;
      let cleanTitle = title;
      if (!isDemoMode && authState === AuthState.Authenticated) {
        const created = await telegramBridge.createMovieChannel(title);
        channelId = created.channelId;
        cleanTitle = created.title;
      } else {
        channelId = Math.floor(8805000 + Math.random() * 90000);
      }
      explicitStreamingChannelIds.add(channelId);
      const newCh: StreamingChannel = {
        id: channelId,
        title: cleanTitle,
        description: 'Canal de streaming do usuário',
        itemCount: 0,
        isDedicatedFolderChannel: false,
        isOwnerOrAdmin: true,
        isCreator: true,
        isAdmin: true,
        isEnabled: true,
        isSelected: true,
      };
      streamingChannels.push(newCh);
      if (enabledStreamingChannelIds !== null) {
        enabledStreamingChannelIds = Array.from(new Set([...enabledStreamingChannelIds, channelId]));
      }
      selectedStreamingChannelId = channelId;
      persistAppState();
      res.json(buildStreamingCatalogPayload());
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erro ao criar canal.' });
    }
  });

  app.get('/api/streaming/hub', requireAppAuth, async (req, res) => {
    const rawChannel = String(req.query.channelId || '');
    const channelId = rawChannel === 'all' ? getActiveHubChannelId() : Number(rawChannel);
    if (!channelId || !Number.isFinite(channelId)) {
      res.json({ entries: [] });
      return;
    }
    const ch = streamingChannels.find((c) => c.id === channelId);
    if (!ch) {
      res.json({ entries: [] });
      return;
    }
    if (isDemoMode) {
      const entries = getHubEntriesForChannel(channelId);
      res.json({ channelId, channelTitle: ch.title, entries });
      return;
    }
    try {
      const entries = await telegramBridge.scanChannelHubEntries(channelId, ch.title, 80);
      hubCache.set(channelId, entries);
      res.json({ channelId, channelTitle: ch.title, entries });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao ler links da central.' });
    }
  });

  const openHubEntry = async (entryId: string, requestedChannelId?: number): Promise<OpenedHubSeriesResult> => {
    let channelId = requestedChannelId ?? getActiveHubChannelId() ?? DEMO_HUB_CHANNEL_ID;
    let list = getHubEntriesForChannel(channelId);
    let target = list.find((e) => e.id === entryId);
    if (!target) {
      for (const [cid, entries] of hubCache.entries()) {
        const hit = entries.find((e) => e.id === entryId);
        if (hit) {
          channelId = cid;
          list = entries;
          target = hit;
          break;
        }
      }
    }
    if (!target) {
      throw new Error('Entrada não encontrada na central.');
    }
    const result = isDemoMode
      ? resolveDemoHubEntry(entryId)
      : await telegramBridge.resolveAndScanHubEntry(target);
    if (!result) {
      throw new Error('Não foi possível abrir o canal vinculado.');
    }
    const existingIds = new Set(streamingItems.map((i) => i.id));
    for (const ep of result.episodes) {
      if (!existingIds.has(ep.id)) {
        streamingItems.push(ep);
      }
    }
    if (!streamingChannels.some((c) => c.id === result.resolvedChannelId)) {
      streamingChannels.push({
        id: result.resolvedChannelId,
        title: result.resolvedChannelTitle,
        description: 'Série aberta via Central',
        itemCount: result.episodes.length,
        isDedicatedFolderChannel: false,
        isSelected: false,
        isEnabled: true,
      });
    }
    if (enabledStreamingChannelIds && !enabledStreamingChannelIds.includes(result.resolvedChannelId)) {
      enabledStreamingChannelIds.push(result.resolvedChannelId);
    }
    const updatedList = list.map((e) => (e.id === entryId ? result.entry : e));
    hubCache.set(channelId, updatedList);
    return result;
  };

  app.post('/api/streaming/hub/open', requireAppAuth, async (req, res) => {
    try {
      const channelId = req.body?.channelId ? Number(req.body.channelId) : undefined;
      const entryId = String(req.body?.entryId || '');
      const result = await openHubEntry(entryId, channelId);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erro ao abrir série.' });
    }
  });

  app.post('/api/streaming/hub/open-all', requireAppAuth, async (req, res) => {
    try {
      const reqChannelId = req.body?.channelId === 'all' || !req.body?.channelId
        ? (getActiveHubChannelId() ?? DEMO_HUB_CHANNEL_ID)
        : Number(req.body.channelId);
      const allEntries = getHubEntriesForChannel(reqChannelId);
      const batchIds = Array.isArray(req.body?.batchEntryIds)
        ? req.body.batchEntryIds.map(String)
        : Array.isArray(req.body?.entryIds)
          ? req.body.entryIds.map(String)
          : undefined;
      const limit = Number.isFinite(Number(req.body?.limit)) ? Math.max(1, Number(req.body.limit)) : allEntries.length;

      const { alreadyOpen, missing } = partitionHubEntriesForVerify(allEntries, batchIds);
      const batch = missing.slice(0, limit);
      const results: OpenedHubSeriesResult[] = [];
      let floodWaitMessage: string | null = null;
      let failedCount = 0;

      for (const entry of batch) {
        try {
          results.push(await openHubEntry(entry.id, reqChannelId));
        } catch (err) {
          failedCount++;
          const msg = err instanceof Error ? err.message : 'Falha';
          if (/flood/i.test(msg)) {
            floodWaitMessage = msg;
            break;
          }
        }
      }

      const updatedEntries = getHubEntriesForChannel(reqChannelId);
      const fullPartition = partitionHubEntriesForVerify(updatedEntries);
      const remainingEntryIds = fullPartition.missing.map((e) => e.id);
      const summary: HubSyncSummary = {
        totalCount: updatedEntries.length,
        syncedCount: fullPartition.alreadyOpen.length,
        pendingCount: fullPartition.missing.length,
        errorCount: failedCount,
        floodWaitUntilUtc: null,
        floodWaitMessage,
        lastSyncedAtUtc: new Date().toISOString(),
      };
      hubSyncSummaries.set(reqChannelId, summary);

      res.json({
        openedCount: fullPartition.alreadyOpen.length,
        alreadyOpenCount: alreadyOpen.length,
        newlyOpenedCount: results.length,
        failedCount,
        missingRemainingCount: remainingEntryIds.length,
        remainingEntryIds,
        totalCount: updatedEntries.length,
        floodWaitMessage,
        entries: updatedEntries,
        results,
        catalog: buildStreamingCatalogPayload(),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erro ao sincronizar central.' });
    }
  });

  app.post('/api/streaming/hub/sync-step', requireAppAuth, async (req, res) => {
    const channelId = getActiveHubChannelId() ?? DEMO_HUB_CHANNEL_ID;
    const limit = Number.isFinite(Number(req.body?.limit)) ? Math.max(1, Number(req.body.limit)) : 2;
    const entries = getHubEntriesForChannel(channelId);
    const { scopedEntries, missing } = partitionHubEntriesForVerify(entries);
    if (missing.length === 0) {
      res.json({
        skipped: true,
        reason: 'Nenhuma série pendente na central.',
        newlyOpenedCount: 0,
        resolvedTitles: [],
        floodWaitMessage: null,
        catalog: buildStreamingCatalogPayload(),
      });
      return;
    }

    const batch = missing.slice(0, limit);
    const resolvedTitles: string[] = [];
    let floodWaitMessage: string | null = null;
    let errorCount = 0;

    for (const item of batch) {
      try {
        const opened = await openHubEntry(item.id, channelId);
        resolvedTitles.push(opened.entry.title);
      } catch (err) {
        errorCount++;
        const msg = err instanceof Error ? err.message : 'Erro';
        if (/flood/i.test(msg)) {
          floodWaitMessage = msg;
          break;
        }
      }
    }

    const updated = getHubEntriesForChannel(channelId);
    const afterPart = partitionHubEntriesForVerify(updated);
    const summary: HubSyncSummary = {
      totalCount: scopedEntries.length,
      syncedCount: afterPart.alreadyOpen.length,
      pendingCount: afterPart.missing.length,
      errorCount,
      floodWaitUntilUtc: null,
      floodWaitMessage,
      lastSyncedAtUtc: new Date().toISOString(),
    };
    hubSyncSummaries.set(channelId, summary);

    res.json({
      skipped: false,
      newlyOpenedCount: resolvedTitles.length,
      resolvedTitles,
      floodWaitMessage,
      catalog: buildStreamingCatalogPayload(),
    });
  });

  app.patch('/api/streaming/items/:id', requireAppAuth, (req, res) => {
    const idx = streamingItems.findIndex((i) => i.id === req.params.id);
    if (idx < 0) {
      res.status(404).json({ error: 'Item de streaming não encontrado.' });
      return;
    }
    const current = streamingItems[idx];
    const nextCats = Array.isArray(req.body?.categories) && req.body.categories.length > 0
      ? req.body.categories.map(String)
      : req.body?.category
        ? [String(req.body.category)]
        : current.categories;
    const updated: StreamingMediaItem = {
      ...current,
      title: req.body?.title ? String(req.body.title).trim() : current.title,
      categories: nextCats,
      category: nextCats?.[0] || current.category,
      year: req.body?.year ? Number(req.body.year) : current.year,
      synopsis: req.body?.synopsis !== undefined ? String(req.body.synopsis) : current.synopsis,
      coverUrl: req.body?.coverUrl !== undefined ? (req.body.coverUrl ? String(req.body.coverUrl) : null) : current.coverUrl,
      backdropUrl: req.body?.backdropUrl !== undefined ? (req.body.backdropUrl ? String(req.body.backdropUrl) : null) : current.backdropUrl,
      manualEdited: true,
    };
    streamingItems[idx] = updated;
    res.json({ ok: true, item: updated, catalog: buildStreamingCatalogPayload() });
  });

  app.get('/api/streaming/tmdb/search', requireAppAuth, async (req, res) => {
    const configured = isTmdbConfigured(process.env.TMDB_API_KEY);
    if (!configured) {
      res.json({ configured: false, results: [] });
      return;
    }
    try {
      const q = String(req.query.q || '');
      const year = req.query.year ? Number(req.query.year) : undefined;
      const type = req.query.type === 'movie' || req.query.type === 'tv' ? req.query.type : undefined;
      const results = await searchTmdbMatches(q, year, process.env.TMDB_API_KEY, type);
      res.json({ configured: true, results });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erro na busca TMDB.' });
    }
  });

  app.post('/api/streaming/tmdb/enrich', requireAppAuth, async (req, res) => {
    const overwriteExisting = Boolean(req.body?.overwriteExisting);
    const targetIds: string[] = Array.isArray(req.body?.itemIds) && req.body.itemIds.length > 0
      ? req.body.itemIds.map(String)
      : streamingItems.map((i) => i.id);
    const apiKey = process.env.TMDB_API_KEY;
    if (!isTmdbConfigured(apiKey)) {
      res.json({ enrichedCount: 0, catalog: buildStreamingCatalogPayload() });
      return;
    }
    let enrichedCount = 0;
    for (const id of targetIds) {
      const idx = streamingItems.findIndex((i) => i.id === id);
      if (idx < 0) continue;
      const item = streamingItems[idx];
      if (!overwriteExisting && item.tmdbId && item.coverUrl) continue;
      const match = await lookupBestTmdbMatch(item.title, item.year, apiKey);
      if (!match) continue;
      const details = await fetchTmdbDetailsWithCast(match.tmdbId, match.mediaType, apiKey);
      streamingItems[idx] = {
        ...item,
        tmdbId: match.tmdbId,
        tmdbMediaType: match.mediaType,
        coverUrl: overwriteExisting ? (match.posterUrl || item.coverUrl) : (item.coverUrl || match.posterUrl),
        backdropUrl: match.backdropUrl || item.backdropUrl,
        synopsis: shouldPreferTmdbSynopsis(item.synopsis, match.overview, item.manualEdited)
          ? match.overview
          : item.synopsis,
        categories: match.genres.length > 0 ? match.genres : item.categories,
        category: match.genres[0] || item.category,
        tmdbCast: details?.cast || item.tmdbCast,
      };
      enrichedCount++;
    }
    res.json({ enrichedCount, catalog: buildStreamingCatalogPayload() });
  });

  app.post('/api/streaming/series/enrich', requireAppAuth, async (req, res) => {
    const seriesTitle = String(req.body?.seriesTitle || '').trim();
    const itemIdSet = new Set<string>(Array.isArray(req.body?.itemIds) ? req.body.itemIds.map(String) : []);
    const seasonNumber = Number(req.body?.seasonNumber || 1);
    const tmdbId = req.body?.tmdbId ? Number(req.body.tmdbId) : undefined;
    const year = req.body?.year ? Number(req.body.year) : undefined;
    const apiKey = process.env.TMDB_API_KEY;
    if (!isTmdbConfigured(apiKey) || (!seriesTitle && itemIdSet.size === 0)) {
      res.json({ enrichedCount: 0, items: [], catalog: buildStreamingCatalogPayload() });
      return;
    }
    let resolvedId = tmdbId;
    if (!resolvedId && seriesTitle) {
      const m = await lookupBestTmdbMatch(seriesTitle, year, apiKey, 'tv');
      resolvedId = m?.tmdbId;
    }
    if (!resolvedId) {
      res.json({ enrichedCount: 0, items: [], catalog: buildStreamingCatalogPayload() });
      return;
    }
    const details = await fetchTmdbDetailsWithCast(resolvedId, 'tv', apiKey);
    const seasonData = await fetchTmdbSeasonEpisodes(resolvedId, seasonNumber, apiKey);
    let enrichedCount = 0;
    const updatedItems: StreamingMediaItem[] = [];
    const normalizedTarget = seriesTitle.toLowerCase();
    streamingItems = streamingItems.map((it) => {
      const parsed = parseSeriesEpisodeInfo(it.title, it.fileName, it.synopsis);
      const matchesSeries =
        itemIdSet.has(it.id) ||
        (normalizedTarget !== '' && (it.seriesTitle || parsed.seriesTitle).toLowerCase() === normalizedTarget);
      if (!matchesSeries) return it;
      const epNum = it.episodeNumber ?? parsed.episodeNumber;
      const epMeta = seasonData?.episodesByNumber[epNum];
      enrichedCount++;
      const nextItem: StreamingMediaItem = {
        ...it,
        tmdbId: resolvedId,
        tmdbMediaType: 'tv',
        tmdbCast: details?.cast || it.tmdbCast,
        tmdbSeasonEpisodeCount: seasonData?.expectedEpisodeCount ?? it.tmdbSeasonEpisodeCount,
        episodeTitle: epMeta?.title || it.episodeTitle,
        episodeOverview: epMeta?.overview || it.episodeOverview,
        stillUrl: epMeta?.stillUrl || it.stillUrl,
      };
      updatedItems.push(nextItem);
      return nextItem;
    });
    res.json({
      enrichedCount,
      items: updatedItems,
      catalog: buildStreamingCatalogPayload(),
    });
  });

  app.get('/api/streaming/probe/:id', requireAppAuth, async (req, res) => {
    const item = streamingItems.find((i) => i.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Vídeo não encontrado.' });
      return;
    }
    try {
      const probe = await probeMediaFromUrl(
        `http://127.0.0.1:${PORT}/api/streaming/stream/${encodeURIComponent(item.id)}`
      );
      res.json(probe);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erro no probe.' });
    }
  });

  app.get('/api/streaming/stream/:id', requireAppAuth, async (req, res) => {
    const item = streamingItems.find((i) => i.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Vídeo não encontrado.' });
      return;
    }

    if (item.source === 'demo' && item.demoAssetPath) {
      const fullPath = path.resolve(process.env.APP_RESOURCE_DIR || process.cwd(), item.demoAssetPath);
      if (!fs.existsSync(fullPath)) {
        res.status(404).json({ error: 'Arquivo de demonstração não encontrado.' });
        return;
      }
      const stat = fs.statSync(fullPath);
      const total = stat.size;
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Type', item.contentType || 'video/mp4');
      const rangeHeader = req.headers.range;
      if (rangeHeader) {
        const range = parseSingleByteRange(rangeHeader, total);
        if (!range) {
          res.setHeader('Content-Range', `bytes */${total}`);
          res.status(416).end();
          return;
        }
        res.status(206);
        res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${total}`);
        res.setHeader('Content-Length', String(range.end - range.start + 1));
        fs.createReadStream(fullPath, { start: range.start, end: range.end }).pipe(res);
        return;
      }
      res.setHeader('Content-Length', String(total));
      fs.createReadStream(fullPath).pipe(res);
      return;
    }

    // Telegram channel streaming with HTTP 206 Range
    const total = item.sizeBytes;
    const range = req.headers.range
      ? parseSingleByteRange(req.headers.range, total)
      : { start: 0, end: Math.min(total - 1, 2 * 1024 * 1024) };
    if (!range) {
      res.setHeader('Content-Range', `bytes */${total}`);
      res.status(416).end();
      return;
    }
    res.status(req.headers.range ? 206 : 200);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', item.contentType || 'video/mp4');
    if (req.headers.range) {
      res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${total}`);
    }
    res.setHeader('Content-Length', String(range.end - range.start + 1));

    const ac = new AbortController();
    req.on('close', () => ac.abort());
    try {
      await telegramBridge.streamChannelVideoRange(
        item.channelId,
        item.messageId,
        total,
        range.start,
        range.end,
        (chunk) => {
          if (!res.writableEnded) res.write(chunk);
        },
        ac.signal
      );
      if (!res.writableEnded) res.end();
    } catch {
      if (!res.writableEnded) res.end();
    }
  });

  app.get('/api/streaming/stream-compat/:id', requireAppAuth, async (req, res) => {
    const item = streamingItems.find((i) => i.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Vídeo não encontrado.' });
      return;
    }
    if (!(await isFfmpegAvailable())) {
      res.status(501).json({ error: 'ffmpeg indisponível neste servidor.' });
      return;
    }
    const audioTrackIndex = Number(req.query.audioTrack || 0);
    const startSeconds = Number(req.query.start || 0);
    const forceVideoTranscode = req.query.forceVideo === '1';

    const child = spawnFfmpegCompatStream({
      inputUrl: `http://127.0.0.1:${PORT}/api/streaming/stream/${encodeURIComponent(item.id)}`,
      audioTrackIndex: Number.isFinite(audioTrackIndex) ? audioTrackIndex : 0,
      startSeconds: Number.isFinite(startSeconds) ? startSeconds : 0,
      videoCodec: null,
      forceVideoTranscode,
    });
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Cache-Control', 'no-store');
    child.stdout?.pipe(res);
    req.on('close', () => {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
    });
  });

  app.get('/api/streaming/cover/:channelId/:messageId', requireAppAuth, async (req, res) => {
    try {
      const chId = Number(req.params.channelId);
      const msgId = Number(req.params.messageId);
      const buf = await telegramBridge.downloadMessageCover(chId, msgId);
      if (!buf) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
    } catch {
      res.status(404).end();
    }
  });

  // --- WebDAV Endpoint ---
  app.use('/webdav', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || '';
    const expected = Buffer.from(`teledisco:${webDavPassword}`).toString('base64');
    if (authHeader !== `Basic ${expected}`) {
      res.setHeader('WWW-Authenticate', 'Basic realm="TeleDisco"');
      res.status(401).end('Authentication required');
      return;
    }

    const relPath = normalizePath(decodeURIComponent(req.path || '/'));
    const method = req.method.toUpperCase();

    if (method === 'OPTIONS') {
      res.setHeader('DAV', '1, 2');
      res.setHeader('Allow', 'OPTIONS, PROPFIND, GET, HEAD, PUT, MKCOL, DELETE, MOVE, LOCK, UNLOCK, PROPPATCH');
      res.status(200).end();
      return;
    }

    if (method === 'PROPFIND') {
      const depth = String(req.headers.depth || '1');
      const folder = indexEngine.getFolder(relPath);
      const file = indexEngine.getFile(relPath);
      if (!folder && !file) {
        res.status(404).end();
        return;
      }
      const resources: WebDavResourceInfo[] = [];
      if (folder) {
        resources.push(resourceFromFolder(folder, indexEngine.getStats().totalBytes));
        if (depth !== '0') {
          const children = indexEngine.listChildren(folder.path);
          for (const cf of children.folders) resources.push(resourceFromFolder(cf));
          for (const cfile of children.files) resources.push(resourceFromFile(cfile));
        }
      } else if (file) {
        resources.push(resourceFromFile(file));
      }
      res.status(207);
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.send(buildPropFindResponse(resources, '/webdav'));
      return;
    }

    if (method === 'MKCOL') {
      indexEngine.createFolder(relPath);
      await safePublishIndexSnapshot();
      res.status(201).end();
      return;
    }

    if (method === 'GET' || method === 'HEAD') {
      const file = indexEngine.getFile(relPath);
      if (!file) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', inferContentType(file.path, file.contentType));
      res.setHeader('Content-Length', String(file.size));
      if (method === 'HEAD') {
        res.status(200).end();
        return;
      }
      const data = file.size > 0 ? await readFileRangeBytes(file, 0, file.size - 1) : Buffer.alloc(0);
      res.status(200).end(data);
      return;
    }

    if (method === 'PUT') {
      const chunks: Buffer[] = [];
      req.on('data', (d) => chunks.push(Buffer.from(d)));
      req.on('end', async () => {
        const buf = Buffer.concat(chunks);
        await storeUploadedFile(relPath, buf, inferContentType(relPath));
        res.status(201).end();
      });
      return;
    }

    if (method === 'DELETE') {
      indexEngine.deleteToTrash(relPath);
      await safePublishIndexSnapshot();
      res.status(204).end();
      return;
    }

    if (method === 'MOVE') {
      const destHeader = String(req.headers.destination || '');
      const destUrl = new URL(destHeader, `http://127.0.0.1:${PORT}`);
      const destRel = normalizePath(decodeURIComponent(destUrl.pathname.replace(/^\/webdav/, '') || '/'));
      const overwrite = String(req.headers.overwrite || 'T').toUpperCase() !== 'F';
      const existed = indexEngine.move(relPath, destRel, overwrite);
      await safePublishIndexSnapshot();
      res.status(existed ? 204 : 201).end();
      return;
    }

    if (method === 'LOCK') {
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.status(200).send(buildLockResponse(crypto.randomUUID()));
      return;
    }

    if (method === 'UNLOCK') {
      res.status(204).end();
      return;
    }

    if (method === 'PROPPATCH') {
      const isCol = Boolean(indexEngine.getFolder(relPath));
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.status(207).send(buildPropPatchResponse(relPath, isCol, '/webdav'));
      return;
    }

    res.status(405).end();
  });

  // --- Register GroupKaia, Contabilidad (ERP), and PromptVault ---
  registerGroupKaiaRoutes({
    app,
    kaiaStore,
    isAuthenticated: isAppAuthenticated,
    ensureTelegramReady,
    getFile: (vp) => indexEngine.getFile(vp) ?? undefined,
    listChildren: (fp) => indexEngine.listChildren(fp),
    storeUploadedFile,
    ensureDriveFolder: (folderPath) => {
      if (!indexEngine.getFolder(folderPath)) {
        indexEngine.createFolder(folderPath);
      }
    },
    deleteVirtualDriveFile: (virtualPath) => {
      try {
        indexEngine.deletePermanently(virtualPath);
      } catch {
        // ignore missing
      }
    },
    trashVirtualDriveFile: (virtualPath) => {
      try {
        indexEngine.deleteToTrash(virtualPath);
      } catch {
        // ignore missing
      }
    },
    safePublishIndexSnapshot,
    safePublishKaiaSnapshot,
    getConnectionContext: () => ({
      storageMode: isDemoMode ? 'demo' : 'telegram',
      driveLetter: settings.driveLetter,
      mounted,
      accountName: account?.displayName || null,
    }),
    addLog,
    onQuoteSaved: syncKaiaQuoteToErp,
    onFinanceSaved: syncKaiaFinanceDomainToErp,
    onPaymentToggled: syncKaiaPaymentToErpReceipt,
    onSyncDriveErp: syncAllGroupKaiaToErp,
    onSyncAllErpFolders: async () => syncAllErpClientsAndDocsToTeleDisco(buildDocumentManagerDeps()),
  });

  registerErpRoutes({
    app,
    kaiaStore,
    isAuthenticated: isAppAuthenticated,
    getActorNick: () => account?.username || account?.displayName || 'admin',
    getFile: (vp) => indexEngine.getFile(vp) ?? undefined,
    listChildren: (fp) => indexEngine.listChildren(fp),
    storeUploadedFile,
    ensureDriveFolder: (folderPath) => {
      if (!indexEngine.getFolder(folderPath)) {
        indexEngine.createFolder(folderPath);
      }
    },
    deleteVirtualDriveFile: (virtualPath) => {
      try {
        indexEngine.deleteToTrash(virtualPath);
      } catch {
        // ignore missing
      }
    },
    safePublishIndexSnapshot,
    safePublishKaiaSnapshot,
    getStorageMode: () => (isDemoMode ? 'demo' : 'telegram'),
    addTeleDiscoLog: addLog,
  });

  registerPromptVaultRoutes(app);

  // --- Vite Dev / Static Prod ---
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.env.APP_RESOURCE_DIR || process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

createServer().then((app) => {
  const host = process.env.HOST || '0.0.0.0';
  app.listen(PORT, host, () => {
    console.log(`TeleDisco server running on http://${host}:${PORT}`);
  });
});
