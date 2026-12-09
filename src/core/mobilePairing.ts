import crypto from 'node:crypto';
import { PairedMobileDevice } from './types';

const PAIR_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface StoredPairingRecord {
  id: string;
  tokenHash: string;
  pairCode: string;
  mobileUrl: string;
  createdAtUtc: string;
  expiresAtMs: number;
  expiresAtUtc: string;
  consumed: boolean;
}

export interface StoredDeviceRecord extends PairedMobileDevice {
  sessionTokenHash: string;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function normalizePairCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function generatePairCode(): string {
  let chars = '';
  const bytes = crypto.randomBytes(8);
  for (let i = 0; i < 8; i++) {
    chars += PAIR_CODE_ALPHABET[bytes[i] % PAIR_CODE_ALPHABET.length];
  }
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

export function sanitizeBaseUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('URL base inválida para gerar link móvel.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Somente URLs http:// ou https:// são permitidas.');
  }
  parsed.hash = '';
  parsed.search = '';
  return parsed.toString().replace(/\/+$/, '');
}

export function buildMobilePairUrl(baseUrl: string, token: string): string {
  const cleanBase = sanitizeBaseUrl(baseUrl);
  const url = new URL(`${cleanBase}/`);
  url.searchParams.set('pair', token);
  return url.toString();
}

export function parseDeviceLabel(userAgent?: string): string {
  const ua = (userAgent || '').trim();
  if (!ua) return 'Celular conectado';

  let osLabel = 'Dispositivo móvel';
  if (/iPhone/i.test(ua)) osLabel = 'iPhone';
  else if (/iPad/i.test(ua)) osLabel = 'iPad';
  else if (/Android/i.test(ua)) osLabel = 'Android';
  else if (/Windows/i.test(ua)) osLabel = 'Windows';
  else if (/Macintosh|Mac OS/i.test(ua)) osLabel = 'Mac';
  else if (/Linux/i.test(ua)) osLabel = 'Linux';

  let browserLabel = 'Navegador';
  if (/Edg\//i.test(ua)) browserLabel = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browserLabel = 'Chrome';
  else if (/Firefox\//i.test(ua)) browserLabel = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browserLabel = 'Safari';

  return `${osLabel} · ${browserLabel}`;
}

export class MobilePairingStore {
  private readonly pendingLinks = new Map<string, StoredPairingRecord>();
  private readonly devices = new Map<string, StoredDeviceRecord>();

  private pruneExpiredLinks(nowMs = Date.now()): void {
    for (const [id, rec] of this.pendingLinks.entries()) {
      if (rec.consumed || rec.expiresAtMs <= nowMs) {
        this.pendingLinks.delete(id);
      }
    }
  }

  createPairingLink(baseUrl: string, ttlMs = 10 * 60_000): {
    id: string;
    token: string;
    pairCode: string;
    mobileUrl: string;
    createdAtUtc: string;
    expiresAtUtc: string;
  } {
    const nowMs = Date.now();
    this.pruneExpiredLinks(nowMs);

    const id = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    const token = crypto.randomBytes(24).toString('base64url');
    const pairCode = generatePairCode();
    const mobileUrl = buildMobilePairUrl(baseUrl, token);
    const createdAtUtc = new Date(nowMs).toISOString();
    const expiresAtMs = nowMs + Math.max(30_000, ttlMs);
    const expiresAtUtc = new Date(expiresAtMs).toISOString();

    this.pendingLinks.set(id, {
      id,
      tokenHash: sha256Hex(token),
      pairCode,
      mobileUrl,
      createdAtUtc,
      expiresAtMs,
      expiresAtUtc,
      consumed: false,
    });

    return {
      id,
      token,
      pairCode,
      mobileUrl,
      createdAtUtc,
      expiresAtUtc,
    };
  }

  redeemPairing(input: {
    token?: string;
    code?: string;
    userAgent?: string;
  }): { device: PairedMobileDevice; sessionToken: string } {
    const nowMs = Date.now();
    this.pruneExpiredLinks(nowMs);

    const rawToken = (input.token || '').trim();
    const rawCode = normalizePairCode(input.code || '');

    if (!rawToken && !rawCode) {
      throw new Error('Informe o link ou o código de vinculação.');
    }

    let matched: StoredPairingRecord | null = null;
    if (rawToken) {
      const providedHashBuf = Buffer.from(sha256Hex(rawToken), 'hex');
      for (const rec of this.pendingLinks.values()) {
        if (rec.consumed || rec.expiresAtMs <= nowMs) continue;
        const storedBuf = Buffer.from(rec.tokenHash, 'hex');
        if (
          storedBuf.length === providedHashBuf.length &&
          crypto.timingSafeEqual(storedBuf, providedHashBuf)
        ) {
          matched = rec;
          break;
        }
      }
    } else if (rawCode) {
      for (const rec of this.pendingLinks.values()) {
        if (rec.consumed || rec.expiresAtMs <= nowMs) continue;
        if (normalizePairCode(rec.pairCode) === rawCode) {
          matched = rec;
          break;
        }
      }
    }

    if (!matched) {
      throw new Error('Link ou código inválido, já utilizado ou expirado. Gere um novo link.');
    }

    matched.consumed = true;
    this.pendingLinks.delete(matched.id);

    const sessionToken = crypto.randomBytes(32).toString('base64url');
    const nowIso = new Date(nowMs).toISOString();
    const deviceId = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    const device: StoredDeviceRecord = {
      id: deviceId,
      deviceName: parseDeviceLabel(input.userAgent),
      linkedAtUtc: nowIso,
      lastSeenAtUtc: nowIso,
      sessionTokenHash: sha256Hex(sessionToken),
    };

    this.devices.set(deviceId, device);
    return {
      device: {
        id: device.id,
        deviceName: device.deviceName,
        linkedAtUtc: device.linkedAtUtc,
        lastSeenAtUtc: device.lastSeenAtUtc,
      },
      sessionToken,
    };
  }

  validateDeviceSession(sessionToken: string | undefined): PairedMobileDevice | null {
    if (!sessionToken || !sessionToken.trim()) return null;
    const providedHashBuf = Buffer.from(sha256Hex(sessionToken.trim()), 'hex');
    for (const device of this.devices.values()) {
      const storedBuf = Buffer.from(device.sessionTokenHash, 'hex');
      if (
        storedBuf.length === providedHashBuf.length &&
        crypto.timingSafeEqual(storedBuf, providedHashBuf)
      ) {
        device.lastSeenAtUtc = new Date().toISOString();
        return {
          id: device.id,
          deviceName: device.deviceName,
          linkedAtUtc: device.linkedAtUtc,
          lastSeenAtUtc: device.lastSeenAtUtc,
        };
      }
    }
    return null;
  }

  listDevices(): PairedMobileDevice[] {
    return Array.from(this.devices.values()).map((d) => ({
      id: d.id,
      deviceName: d.deviceName,
      linkedAtUtc: d.linkedAtUtc,
      lastSeenAtUtc: d.lastSeenAtUtc,
    }));
  }

  revokeDevice(deviceId: string): boolean {
    return this.devices.delete(deviceId);
  }

  exportDevices(): StoredDeviceRecord[] {
    return Array.from(this.devices.values()).map((d) => ({ ...d }));
  }

  restoreDevices(devices: StoredDeviceRecord[]): void {
    this.devices.clear();
    for (const d of devices) {
      if (d && d.id && d.sessionTokenHash) {
        this.devices.set(d.id, { ...d });
      }
    }
  }

  clearAll(): void {
    this.pendingLinks.clear();
    this.devices.clear();
  }
}
