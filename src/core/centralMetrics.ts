import { GroupKaiaStatePayload, AppStatePayload } from '../api/client';
import { daysUntilIsoDate } from './groupKaiaEngine';
import { KAIA_PLAN_TARGETS_2026 } from './kaiaBusinessPlan';
import type { VaultSnapshot } from './promptVaultTypes';

export type CentralLens = 'general' | 'finanzas' | 'nube';

export interface CentralPulseSlot {
  time: string;
  intensity: number; // 0..1
  label: string;
}

export interface CentralCalloutNode {
  id: string;
  position: 'top-right-upper' | 'top-right-lower' | 'mid-right' | 'bottom-left';
  value: string;
  label: string;
  status: string;
  highlight?: boolean;
  targetSection: 'GroupKaia' | 'Contabilidad' | 'Prompts' | 'Unidade' | 'Registro';
}

export interface CentralMetricsSummary {
  studioName: string;
  activeProjectsCount: number;
  clientsCount: number;
  leadsTotal: number;
  priorityACount: number;
  quotesCount: number;
  totalCollectedEur: number;
  totalPendingEur: number;
  collectionRatePct: number;
  collectionStatus: 'Óptimo' | 'Normal' | 'Seguimiento';
  renewalAlertsCount: number;
  renewalRiskLevel: 0 | 1 | 2 | 3; // 0 Optimal, 1 Mid, 2 Moderate, 3 High
  renewalRiskLabel: 'Óptimo' | 'Medio' | 'Moderado' | 'Alto';
  vaultItemsCount: number;
  vaultVoicesCount: number;
  vaultTotalUses: number;
  storageFilesCount: number;
  storageFoldersCount: number;
  storageUsedLabel: string;
  pulseSlots: CentralPulseSlot[];
  planRevenueTargetEur: number;
  planProjectsTargetYear1: number;
  planRecurringTargetClients: number;
  planFixedCostMonthlyEur: number;
  planBreakEvenProjectsPerMonth: number;
  planGrossMarginPct: number;
  planMrrCloseTargetEur: number;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = bytes / (1024 * 1024);
  return `${Math.max(1, Math.round(mb))} MB`;
}

export function formatCompactEur(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '0 €';
  if (amount >= 1000) {
    return `${(amount / 1000).toFixed(1).replace(/\.0$/, '')}k €`;
  }
  return `${Math.round(amount)} €`;
}

export function computeCentralMetrics(
  appState: AppStatePayload,
  kaiaState: GroupKaiaStatePayload | null,
  vault: VaultSnapshot | null
): CentralMetricsSummary {
  const leads = kaiaState?.leads ?? [];
  const projects = kaiaState?.projects ?? [];
  const quotes = kaiaState?.quotes ?? [];
  const finances = kaiaState?.finances ?? [];

  const clientsCount = leads.filter((l) => l.estado === 'cliente').length;
  const priorityACount = leads.filter((l) => l.prioridad === 'A').length;

  let totalCollectedEur = 0;
  let totalPendingEur = 0;
  let renewalAlertsCount = 0;

  for (const fin of finances) {
    for (const pago of fin.pagos ?? []) {
      const amt = Number(pago.importe) || 0;
      if (pago.estado === 'pagado') {
        totalCollectedEur += amt;
      } else {
        totalPendingEur += amt;
      }
    }
    if (fin.dominio?.renovacion && daysUntilIsoDate(fin.dominio.renovacion) <= 30) {
      renewalAlertsCount += 1;
    }
    if (fin.hosting?.renovacion && daysUntilIsoDate(fin.hosting.renovacion) <= 30) {
      renewalAlertsCount += 1;
    }
  }

  const totalBilled = totalCollectedEur + totalPendingEur;
  const collectionRatePct =
    totalBilled > 0 ? Math.round((totalCollectedEur / totalBilled) * 100) : 100;

  const collectionStatus: CentralMetricsSummary['collectionStatus'] =
    collectionRatePct >= 80 ? 'Óptimo' : collectionRatePct >= 50 ? 'Normal' : 'Seguimiento';

  const renewalRiskLevel: 0 | 1 | 2 | 3 =
    renewalAlertsCount === 0
      ? 0
      : renewalAlertsCount <= 2
        ? 1
        : renewalAlertsCount <= 5
          ? 2
          : 3;

  const renewalRiskLabel: CentralMetricsSummary['renewalRiskLabel'] =
    renewalRiskLevel === 0
      ? 'Óptimo'
      : renewalRiskLevel === 1
        ? 'Medio'
        : renewalRiskLevel === 2
          ? 'Moderado'
          : 'Alto';

  const vaultItems = vault?.items ?? [];
  const vaultVoices = vault?.voices ?? [];
  const vaultTotalUses = vaultItems.reduce((sum, i) => sum + (i.usageCount || 0), 0);

  const logs = appState.logs ?? [];
  const defaultHours = ['09:00', '11:00', '13:00', '15:00', '17:00'];
  const pulseSlots: CentralPulseSlot[] = defaultHours.map((time, idx) => {
    const baseRatio = [0.45, 0.85, 0.7, 0.92, 0.35][idx];
    const logBump = logs.length > idx * 2 ? 0.08 : 0;
    return {
      time,
      intensity: Math.min(1, baseRatio + logBump),
      label: logs[idx]?.source ? `${logs[idx].source}` : 'Operación activa',
    };
  });

  return {
    studioName: kaiaState?.profile?.estudio || 'Grupo KAIA',
    activeProjectsCount: projects.length,
    clientsCount,
    leadsTotal: leads.length,
    priorityACount,
    quotesCount: quotes.length,
    totalCollectedEur,
    totalPendingEur,
    collectionRatePct,
    collectionStatus,
    renewalAlertsCount,
    renewalRiskLevel,
    renewalRiskLabel,
    vaultItemsCount: vaultItems.length,
    vaultVoicesCount: vaultVoices.length,
    vaultTotalUses,
    storageFilesCount: appState.stats?.fileCount ?? 0,
    storageFoldersCount: appState.stats?.folderCount ?? 0,
    storageUsedLabel: formatBytesCompact(appState.stats?.totalBytes ?? 0),
    pulseSlots,
    planRevenueTargetEur: KAIA_PLAN_TARGETS_2026.revenueTargetYear1Eur,
    planProjectsTargetYear1: KAIA_PLAN_TARGETS_2026.targetProjectsYear1,
    planRecurringTargetClients: KAIA_PLAN_TARGETS_2026.targetRecurringClients,
    planFixedCostMonthlyEur: KAIA_PLAN_TARGETS_2026.fixedCostMonthlyEur,
    planBreakEvenProjectsPerMonth: KAIA_PLAN_TARGETS_2026.breakEvenProjectsPerMonth,
    planGrossMarginPct: KAIA_PLAN_TARGETS_2026.targetGrossMarginPct,
    planMrrCloseTargetEur: KAIA_PLAN_TARGETS_2026.targetMrrCloseEur,
  };
}

export function getCalloutsForLens(
  lens: CentralLens,
  m: CentralMetricsSummary
): CentralCalloutNode[] {
  if (lens === 'finanzas') {
    return [
      {
        id: 'fin-collected',
        position: 'top-right-upper',
        value: formatCompactEur(m.totalCollectedEur),
        label: 'Cobrado',
        status: m.collectionStatus,
        targetSection: 'Contabilidad',
      },
      {
        id: 'fin-quotes',
        position: 'top-right-lower',
        value: `${m.quotesCount}`,
        label: 'Presupuestos',
        status: 'Activos',
        targetSection: 'GroupKaia',
      },
      {
        id: 'fin-rate',
        position: 'mid-right',
        value: `${m.collectionRatePct}%`,
        label: 'tasa de cobro',
        status: m.collectionStatus,
        highlight: true,
        targetSection: 'Contabilidad',
      },
      {
        id: 'fin-pending',
        position: 'bottom-left',
        value: formatCompactEur(m.totalPendingEur),
        label: 'pendiente',
        status: m.renewalAlertsCount > 0 ? `${m.renewalAlertsCount} alertas` : 'Al día',
        highlight: true,
        targetSection: 'Contabilidad',
      },
    ];
  }

  if (lens === 'nube') {
    return [
      {
        id: 'nube-prompts',
        position: 'top-right-upper',
        value: `${m.vaultItemsCount}`,
        label: 'Prompts y notas',
        status: `${m.vaultVoicesCount} voces`,
        targetSection: 'Prompts',
      },
      {
        id: 'nube-uses',
        position: 'top-right-lower',
        value: `${m.vaultTotalUses}`,
        label: 'Copias listas',
        status: 'Biblioteca',
        targetSection: 'Prompts',
      },
      {
        id: 'nube-files',
        position: 'mid-right',
        value: `${m.storageFilesCount}`,
        label: 'archivos en nube',
        status: m.storageUsedLabel,
        highlight: true,
        targetSection: 'Unidade',
      },
      {
        id: 'nube-folders',
        position: 'bottom-left',
        value: `${m.storageFoldersCount}`,
        label: 'carpetas HD',
        status: 'Cifrado activo',
        highlight: true,
        targetSection: 'Unidade',
      },
    ];
  }

  return [
    {
      id: 'gen-portfolio',
      position: 'top-right-upper',
      value: `${m.activeProjectsCount}`,
      label: 'Cartera activa',
      status: m.clientsCount > 0 ? `${m.clientsCount} clientes` : 'Monitor',
      targetSection: 'GroupKaia',
    },
    {
      id: 'gen-pipeline',
      position: 'top-right-lower',
      value: `${m.priorityACount}`,
      label: 'Prioridad A',
      status: 'Normal',
      targetSection: 'GroupKaia',
    },
    {
      id: 'gen-leads',
      position: 'mid-right',
      value: `${m.leadsTotal}`,
      label: 'negocios CRM',
      status: 'Óptimo',
      highlight: true,
      targetSection: 'GroupKaia',
    },
    {
      id: 'gen-collection',
      position: 'bottom-left',
      value: `${m.collectionRatePct}/100`,
      label: 'salud de cobro',
      status: m.totalPendingEur > 0 ? formatCompactEur(m.totalPendingEur) : 'Al día',
      highlight: true,
      targetSection: 'Contabilidad',
    },
  ];
}
