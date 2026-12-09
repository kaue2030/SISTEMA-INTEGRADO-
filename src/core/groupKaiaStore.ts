import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_KAIA_PROFILE,
  KaiaPersistedState,
  KaiaProspectLead,
  normalizeKaiaProject,
} from './groupKaiaEngine';
import { PersistentSessionStore } from './sessionStore';

const STATE_ENC_FILE = 'groupkaia-state.enc';

export class GroupKaiaStore {
  private readonly seedDir: string;
  private readonly sessionStore: PersistentSessionStore;
  private cachedLogoDataUri: string | null = null;
  private stateCache: KaiaPersistedState | null = null;

  constructor(sessionStore: PersistentSessionStore, seedDir?: string) {
    this.sessionStore = sessionStore;
    this.seedDir = seedDir
      ? path.resolve(seedDir)
      : path.resolve(process.cwd(), 'server-data', 'groupkaia');
  }

  getGuidePdfPath(): string {
    return path.join(this.seedDir, 'KAIA_Prospeccion_Comunidad_Madrid_2026-11-25.pdf');
  }

  loadLogoDataUri(): string {
    if (this.cachedLogoDataUri !== null) {
      return this.cachedLogoDataUri;
    }
    try {
      const logoPath = path.join(this.seedDir, 'logo-kaia.png');
      if (fs.existsSync(logoPath)) {
        const b64 = fs.readFileSync(logoPath).toString('base64');
        this.cachedLogoDataUri = `data:image/png;base64,${b64}`;
        return this.cachedLogoDataUri;
      }
    } catch {
      // Ignore logo read errors and fall back cleanly
    }
    this.cachedLogoDataUri = '';
    return '';
  }

  loadSeedLeads(): KaiaProspectLead[] {
    try {
      const seedPath = path.join(this.seedDir, 'clientes.json');
      if (!fs.existsSync(seedPath)) {
        return [];
      }
      const raw = fs.readFileSync(seedPath, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as KaiaProspectLead[]) : [];
    } catch {
      return [];
    }
  }

  loadState(): KaiaPersistedState {
    if (this.stateCache) {
      return this.stateCache;
    }

    const loaded = this.sessionStore.loadEncryptedJson<KaiaPersistedState>(STATE_ENC_FILE);
    if (loaded && Array.isArray(loaded.leads)) {
      const normalized: KaiaPersistedState = {
        schemaVersion: loaded.schemaVersion || 1,
        revision: Number.isFinite(loaded.revision) ? loaded.revision : 1,
        updatedAtUtc: loaded.updatedAtUtc || new Date().toISOString(),
        leads: loaded.leads,
        projects: Array.isArray(loaded.projects) ? loaded.projects.map(normalizeKaiaProject) : [],
        finances: Array.isArray(loaded.finances) ? loaded.finances : [],
        quotes: Array.isArray(loaded.quotes) ? loaded.quotes : [],
        profile: {
          ...DEFAULT_KAIA_PROFILE,
          ...(loaded.profile || {}),
        },
        quoteCounter:
          Number.isFinite(loaded.quoteCounter) && loaded.quoteCounter > 0
            ? loaded.quoteCounter
            : 1,
      };
      this.stateCache = normalized;
      return normalized;
    }

    const initial: KaiaPersistedState = {
      schemaVersion: 1,
      revision: 1,
      updatedAtUtc: new Date().toISOString(),
      leads: this.loadSeedLeads(),
      projects: [],
      finances: [],
      quotes: [],
      profile: { ...DEFAULT_KAIA_PROFILE },
      quoteCounter: 1,
    };
    this.saveState(initial);
    return initial;
  }

  saveState(next: KaiaPersistedState): KaiaPersistedState {
    const stamped: KaiaPersistedState = {
      ...next,
      projects: Array.isArray(next.projects) ? next.projects.map(normalizeKaiaProject) : [],
      schemaVersion: 1,
      updatedAtUtc: new Date().toISOString(),
    };
    this.sessionStore.saveEncryptedJson(STATE_ENC_FILE, stamped);
    this.stateCache = stamped;
    return stamped;
  }

  resetToEmpty(): KaiaPersistedState {
    const currentRev = this.stateCache?.revision || this.loadState().revision || 1;
    return this.saveState({
      schemaVersion: 1,
      revision: currentRev + 1,
      updatedAtUtc: new Date().toISOString(),
      leads: [],
      projects: [],
      finances: [],
      quotes: [],
      profile: { ...DEFAULT_KAIA_PROFILE },
      quoteCounter: 1,
    });
  }

  mergeCloudSnapshotIfNewer(cloud: KaiaPersistedState | null): {
    merged: boolean;
    state: KaiaPersistedState;
  } {
    const local = this.loadState();
    if (!cloud || !Array.isArray(cloud.leads)) {
      return { merged: false, state: local };
    }

    const localHasWork =
      local.projects.length > 0 ||
      local.finances.length > 0 ||
      local.quotes.length > 0 ||
      local.leads.some((l) => l.estado !== 'sin_contactar');

    const cloudRev = Number(cloud.revision) || 0;
    const localRev = Number(local.revision) || 0;

    if (!localHasWork || cloudRev > localRev) {
      const normalized: KaiaPersistedState = {
        schemaVersion: 1,
        revision: Math.max(cloudRev, localRev),
        updatedAtUtc: cloud.updatedAtUtc || new Date().toISOString(),
        leads: cloud.leads.length > 0 ? cloud.leads : local.leads,
        projects: Array.isArray(cloud.projects) ? cloud.projects.map(normalizeKaiaProject) : [],
        finances: Array.isArray(cloud.finances) ? cloud.finances : [],
        quotes: Array.isArray(cloud.quotes) ? cloud.quotes : [],
        profile: { ...DEFAULT_KAIA_PROFILE, ...(cloud.profile || {}) },
        quoteCounter:
          Number.isFinite(cloud.quoteCounter) && cloud.quoteCounter > 0
            ? cloud.quoteCounter
            : 1,
      };
      this.saveState(normalized);
      return { merged: true, state: normalized };
    }

    return { merged: false, state: local };
  }
}
