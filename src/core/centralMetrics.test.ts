import assert from 'node:assert/strict';
import test from 'node:test';
import type { AppStatePayload, GroupKaiaStatePayload } from '../api/client';
import {
  computeCentralMetrics,
  formatCompactEur,
  getCalloutsForLens,
} from './centralMetrics';
import { AuthState } from './types';
import type { VaultSnapshot } from './promptVaultTypes';

function buildMinimalAppState(): AppStatePayload {
  return {
    authState: AuthState.Authenticated,
    account: {
      userId: 1,
      displayName: 'GroupKaia',
      isPremium: false,
      isDemo: true,
    },
    hasSavedCredentials: false,
    savedApiId: '',
    pendingPhoneStage: null,
    qrLogin: null,
    isDemoMode: true,
    mounted: true,
    driveLetter: 'T',
    stats: {
      folderCount: 6,
      fileCount: 8,
      trashCount: 0,
      totalBytes: 4_724_464_025,
      revision: 1,
      updatedAtUtc: '2026-12-08T10:00:00Z',
    },
    rootFolders: [],
    trash: [],
    queue: {
      isPaused: false,
      floodWaitUntilUtc: null,
      activeCount: 0,
      queuedCount: 0,
      completedCount: 0,
      failedCount: 0,
      jobs: [],
    },
    settings: {
      driveLetter: 'T',
      autoMountOnStartup: true,
      startMinimized: false,
      cacheMaxSizeGb: 4,
      customCacheDirectory: null,
      maxConcurrentUploads: 3,
      chunkSizeBytes: 8 * 1024 * 1024,
      storageChannelTitle: 'Armazenamento',
    },
    dependencies: {
      runtimeName: 'Node.js',
      platform: 'linux',
      webDavActive: true,
      webDavUrl: 'http://localhost:3000/webdav',
      webDavUsername: 'local',
      webDavObscuredPass: '***',
      winFspInstalled: false,
      winFspNote: 'n/a',
      rcloneInstalled: false,
      rcloneNote: 'n/a',
    },
    logs: [],
  };
}

test('computeCentralMetrics aggregates GroupKaia, finances, vault, and storage accurately', () => {
  const appState = buildMinimalAppState();
  const kaiaState = {
    profile: { estudio: 'Central GroupKaia' },
    leads: [
      { id: 'l1', prioridad: 'A', estado: 'cliente' },
      { id: 'l2', prioridad: 'A', estado: 'sin_contactar' },
      { id: 'l3', prioridad: 'B', estado: 'interesado' },
    ],
    projects: [{ id: 'p1' }, { id: 'p2' }],
    quotes: [{ id: 'q1' }],
    finances: [
      {
        cliente_id: 'c1',
        nombre: 'Acme',
        dominio_nombre: 'acme.es',
        pagos: [
          { concepto: 'Anticipo', importe: 800, estado: 'pagado' },
          { concepto: 'Entrega', importe: 200, estado: 'pendiente' },
        ],
        dominio: { renovacion: new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10) },
      },
    ],
  } as unknown as GroupKaiaStatePayload;

  const vault = {
    workspaces: [],
    columns: [],
    voices: [{ id: 'v1' }, { id: 'v2' }],
    items: [
      { id: 'i1', usageCount: 10 },
      { id: 'i2', usageCount: 5 },
    ],
  } as unknown as VaultSnapshot;

  const summary = computeCentralMetrics(appState, kaiaState, vault);

  assert.equal(summary.activeProjectsCount, 2);
  assert.equal(summary.clientsCount, 1);
  assert.equal(summary.leadsTotal, 3);
  assert.equal(summary.priorityACount, 2);
  assert.equal(summary.totalCollectedEur, 800);
  assert.equal(summary.totalPendingEur, 200);
  assert.equal(summary.collectionRatePct, 80);
  assert.equal(summary.collectionStatus, 'Óptimo');
  assert.equal(summary.renewalAlertsCount, 1);
  assert.equal(summary.renewalRiskLevel, 1);
  assert.equal(summary.vaultItemsCount, 2);
  assert.equal(summary.vaultVoicesCount, 2);
  assert.equal(summary.vaultTotalUses, 15);
  assert.equal(summary.storageFilesCount, 8);
  assert.equal(summary.pulseSlots.length, 5);
  assert.equal(summary.planRevenueTargetEur, 28700);
  assert.equal(summary.planProjectsTargetYear1, 20);
  assert.equal(summary.planFixedCostMonthlyEur, 215.64);
  assert.equal(summary.planBreakEvenProjectsPerMonth, 0.2);
  assert.equal(summary.planGrossMarginPct, 98.3);
});

test('getCalloutsForLens switches cleanly between general, finanzas, and nube lenses', () => {
  const appState = buildMinimalAppState();
  const summary = computeCentralMetrics(appState, null, null);

  assert.equal(formatCompactEur(1500), '1.5k €');
  assert.equal(formatCompactEur(450), '450 €');

  const gen = getCalloutsForLens('general', summary);
  const fin = getCalloutsForLens('finanzas', summary);
  const nube = getCalloutsForLens('nube', summary);

  assert.equal(gen.length, 4);
  assert.equal(fin.length, 4);
  assert.equal(nube.length, 4);
  assert.equal(gen[2].targetSection, 'GroupKaia');
  assert.equal(fin[2].targetSection, 'Contabilidad');
  assert.equal(nube[2].targetSection, 'Unidade');
});
