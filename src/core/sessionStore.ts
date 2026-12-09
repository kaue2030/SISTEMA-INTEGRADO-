import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AppSettings, TelegramAccountInfo } from './types';

export interface PersistedStreamingPreferences {
  selectedChannelId?: number | 'all';
  enabledChannelIds?: number[] | null;
  explicitChannelIds?: number[];
}

export interface PersistedMobileDeviceRecord {
  id: string;
  deviceName: string;
  linkedAtUtc: string;
  lastSeenAtUtc: string;
  sessionTokenHash: string;
}

export interface PersistedAppSession {
  version: number;
  updatedAtUtc: string;
  apiCredentials?: { apiId: number; apiHash: string } | null;
  storageMode?: 'demo' | 'telegram' | null;
  isLoggedIn?: boolean;
  telegramSessionString?: string | null;
  account?: TelegramAccountInfo | null;
  mounted?: boolean;
  webDavPassword?: string;
  settings?: Partial<AppSettings>;
  streaming?: PersistedStreamingPreferences;
  mobileDevices?: PersistedMobileDeviceRecord[];
}

export interface SessionCookieSnapshot {
  v: 1;
  apiId?: number;
  apiHash?: string;
  storageMode: 'demo' | 'telegram';
  sessionString?: string;
  storageChannelTitle?: string;
  driveLetter?: string;
  issuedAt: number;
}

const SESSION_SCHEMA_VERSION = 1;
const KEY_DERIVATION_SALT = 'teledisco-session-aes256-v1';

export function isTelegramSessionRevokedError(err: unknown): boolean {
  const errObj =
    typeof err === 'object' && err !== null
      ? (err as { errorMessage?: string; message?: string })
      : null;
  const msg = String(errObj?.errorMessage || (err instanceof Error ? err.message : err) || '').toUpperCase();
  return (
    msg.includes('AUTH_KEY_UNREGISTERED') ||
    msg.includes('AUTH_KEY_INVALID') ||
    msg.includes('AUTH_KEY_DUPLICATED') ||
    msg.includes('SESSION_REVOKED') ||
    msg.includes('SESSION_EXPIRED') ||
    msg.includes('USER_DEACTIVATED') ||
    msg.includes('AUTH_KEY_PERM_EMPTY')
  );
}

export function deriveAesKeyFromSecret(secret: string): Buffer {
  return crypto.scryptSync(secret, KEY_DERIVATION_SALT, 32);
}

export function encryptPayloadWithKey(plaintext: string, key: Buffer): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptPayloadWithKey(envelope: string, key: Buffer): string {
  const parts = envelope.trim().split('.');
  if (parts.length !== 3) {
    throw new Error('Formato de sessão criptografada inválido.');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, 'base64url');
  const tag = Buffer.from(tagB64, 'base64url');
  const data = Buffer.from(dataB64, 'base64url');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  return decrypted.toString('utf8');
}

export function sealSessionCookie(
  snapshot: SessionCookieSnapshot,
  secret: string
): string {
  const key = deriveAesKeyFromSecret(secret);
  return encryptPayloadWithKey(JSON.stringify(snapshot), key);
}

export function unsealSessionCookie(
  token: string,
  secret: string,
  maxAgeMs = 90 * 24 * 60 * 60 * 1000
): SessionCookieSnapshot | null {
  try {
    const key = deriveAesKeyFromSecret(secret);
    const json = decryptPayloadWithKey(token, key);
    const parsed = JSON.parse(json) as SessionCookieSnapshot;
    if (!parsed || parsed.v !== 1) return null;
    if (parsed.storageMode !== 'demo' && parsed.storageMode !== 'telegram') return null;
    if (!Number.isFinite(parsed.issuedAt) || Date.now() - parsed.issuedAt > maxAgeMs) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export class PersistentSessionStore {
  private readonly dataDir: string;
  private readonly sessionFilePath: string;
  private readonly keyFilePath: string;
  private readonly envSecret: string | undefined;
  private cachedKey: Buffer | null = null;

  constructor(options?: { dataDir?: string; secret?: string }) {
    this.dataDir = options?.dataDir
      ? path.resolve(options.dataDir)
      : path.resolve(process.cwd(), '.teledisco-data');
    this.sessionFilePath = path.join(this.dataDir, 'session.enc');
    this.keyFilePath = path.join(this.dataDir, '.master.key');
    this.envSecret = options?.secret?.trim() || process.env.TELEDISCO_SESSION_SECRET?.trim() || undefined;
  }

  private ensureDataDir(): void {
    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true, mode: 0o700 });
    }
  }

  private resolveEncryptionKey(): Buffer {
    if (this.cachedKey) return this.cachedKey;
    if (this.envSecret) {
      this.cachedKey = deriveAesKeyFromSecret(this.envSecret);
      return this.cachedKey;
    }

    this.ensureDataDir();
    if (fs.existsSync(this.keyFilePath)) {
      const existing = fs.readFileSync(this.keyFilePath, 'utf8').trim();
      const buf = Buffer.from(existing, 'base64url');
      if (buf.length === 32) {
        this.cachedKey = buf;
        return buf;
      }
    }

    const generated = crypto.randomBytes(32);
    const tmpPath = `${this.keyFilePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, generated.toString('base64url'), { mode: 0o600 });
    fs.renameSync(tmpPath, this.keyFilePath);
    try {
      fs.chmodSync(this.keyFilePath, 0o600);
    } catch {
      // Ignore chmod issues on restricted filesystems
    }
    this.cachedKey = generated;
    return generated;
  }

  getDataDir(): string {
    return this.dataDir;
  }

  getCookieSecret(): string | null {
    return this.envSecret || null;
  }

  load(): PersistedAppSession | null {
    try {
      if (!fs.existsSync(this.sessionFilePath)) {
        return null;
      }
      const key = this.resolveEncryptionKey();
      const raw = fs.readFileSync(this.sessionFilePath, 'utf8');
      const plaintext = decryptPayloadWithKey(raw, key);
      const parsed = JSON.parse(plaintext) as PersistedAppSession;
      if (!parsed || typeof parsed !== 'object') {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  save(patch: Partial<PersistedAppSession>): PersistedAppSession {
    const existing = this.load();
    const merged: PersistedAppSession = {
      ...(existing ?? {}),
      ...patch,
      version: SESSION_SCHEMA_VERSION,
      updatedAtUtc: new Date().toISOString(),
    };

    if (patch.settings && existing?.settings) {
      merged.settings = { ...existing.settings, ...patch.settings };
    }
    if (patch.streaming && existing?.streaming) {
      merged.streaming = { ...existing.streaming, ...patch.streaming };
    }

    const key = this.resolveEncryptionKey();
    const encrypted = encryptPayloadWithKey(JSON.stringify(merged), key);
    this.ensureDataDir();
    const tmpPath = `${this.sessionFilePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, encrypted, { mode: 0o600 });
    fs.renameSync(tmpPath, this.sessionFilePath);
    try {
      fs.chmodSync(this.sessionFilePath, 0o600);
    } catch {
      // Ignore chmod issues on restricted filesystems
    }
    return merged;
  }

  clearAuthSession(keepCredentials = true): PersistedAppSession | null {
    const existing = this.load();
    if (!existing) return null;
    if (!keepCredentials) {
      try {
        if (fs.existsSync(this.sessionFilePath)) {
          fs.unlinkSync(this.sessionFilePath);
        }
      } catch {
        // Ignore cleanup errors
      }
      return null;
    }

    return this.save({
      isLoggedIn: false,
      storageMode: null,
      telegramSessionString: null,
      account: null,
      mounted: false,
      mobileDevices: [],
    });
  }

  private resolveAuxFilePath(fileName: string): string {
    const safeName = path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
    return path.join(this.dataDir, safeName);
  }

  loadEncryptedJson<T>(fileName: string): T | null {
    try {
      const target = this.resolveAuxFilePath(fileName);
      if (!fs.existsSync(target)) return null;
      const key = this.resolveEncryptionKey();
      const raw = fs.readFileSync(target, 'utf8');
      const plaintext = decryptPayloadWithKey(raw, key);
      return JSON.parse(plaintext) as T;
    } catch {
      return null;
    }
  }

  saveEncryptedJson<T>(fileName: string, data: T): void {
    try {
      const target = this.resolveAuxFilePath(fileName);
      const key = this.resolveEncryptionKey();
      const encrypted = encryptPayloadWithKey(JSON.stringify(data), key);
      this.ensureDataDir();
      const tmpPath = `${target}.${process.pid}.tmp`;
      fs.writeFileSync(tmpPath, encrypted, { mode: 0o600 });
      fs.renameSync(tmpPath, target);
      try {
        fs.chmodSync(target, 0o600);
      } catch {
        // Ignore chmod issues on restricted filesystems
      }
    } catch {
      // Non-fatal auxiliary cache write error
    }
  }

  deleteAuxiliaryFile(fileName: string): void {
    try {
      const target = this.resolveAuxFilePath(fileName);
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    } catch {
      // Ignore cleanup errors
    }
  }
}
