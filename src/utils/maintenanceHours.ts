import { fsRound } from './facturascriptsMath.ts';

export type IncidentChannel = 'Teléfono' | 'Email' | 'WhatsApp' | 'Remoto' | 'Presencial';
export type IncidentCategory =
  | 'Soporte técnico'
  | 'Incidencia web'
  | 'Servidor / Hosting'
  | 'Actualización'
  | 'Urgencia'
  | 'Consulta';
export type IncidentStatus = 'Resuelta' | 'En seguimiento' | 'Pendiente';
export type MaintenanceQuotaStatus = 'Disponible' | 'Cerca del límite' | 'Excedida' | 'Sin bolsa';

export interface MaintenancePlanConfig {
  codcliente: string;
  activo: boolean;
  horas_incluidas: number;
  tarifa_hora_extra: number;
  cuota_mensual: number;
  notas_plan: string;
}

export interface MaintenanceIncidentRecord {
  id: number;
  codigo: string;
  codcliente: string;
  nombre_cliente: string;
  fecha: string;
  hora_inicio: string;
  duracion_horas: number;
  canal: IncidentChannel;
  categoria: IncidentCategory;
  titulo: string;
  descripcion: string;
  tecnico: string;
  estado: IncidentStatus;
  facturable: boolean;
  visible_cliente: boolean;
}

export interface MonthlyMaintenanceSummary {
  month: string;
  horasIncluidas: number;
  tarifaHoraExtra: number;
  cuotaMensual: number;
  horasTotalesRegistradas: number;
  horasComputables: number;
  horasCortesia: number;
  horasDentroPlan: number;
  horasRestantes: number;
  horasExcedidas: number;
  porcentajeConsumo: number;
  importeExceso: number;
  importeTotalSugerido: number;
  estadoBolsa: MaintenanceQuotaStatus;
  incidentsCount: number;
  billableIncidentsCount: number;
}

export function formatHoursToHm(hoursDecimal: number): string {
  const safe = Math.max(0, Number(hoursDecimal || 0));
  const totalMinutes = Math.round(safe * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${String(m).padStart(2, '0')} min`;
}

export function hmToDecimalHours(hours: number, minutes: number): number {
  const h = Math.max(0, Math.floor(Number(hours || 0)));
  const m = Math.max(0, Math.min(59, Math.floor(Number(minutes || 0))));
  return fsRound(h + m / 60, 2);
}

export function formatMonthLabelEs(monthYYYYMM: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthYYYYMM || '').trim());
  if (!match) return monthYYYYMM || '';
  const months = [
    'Enero',
    'Febrero',
    'Marzo',
    'Abril',
    'Mayo',
    'Junio',
    'Julio',
    'Agosto',
    'Septiembre',
    'Octubre',
    'Noviembre',
    'Diciembre',
  ];
  const idx = Number(match[2]) - 1;
  return `${months[idx] || match[2]} ${match[1]}`;
}

export function calculateMonthlyMaintenanceSummary(params: {
  month: string;
  plan: Pick<MaintenancePlanConfig, 'activo' | 'horas_incluidas' | 'tarifa_hora_extra' | 'cuota_mensual'>;
  incidents: Pick<MaintenanceIncidentRecord, 'fecha' | 'duracion_horas' | 'facturable'>[];
}): MonthlyMaintenanceSummary {
  const monthPrefix = `${params.month}-`;
  const monthIncidents = params.incidents.filter(
    (inc) => inc.fecha === params.month || inc.fecha.startsWith(monthPrefix)
  );

  let horasTotalesRegistradas = 0;
  let horasComputables = 0;
  let horasCortesia = 0;
  let billableIncidentsCount = 0;

  for (const inc of monthIncidents) {
    const dur = Math.max(0, Number(inc.duracion_horas || 0));
    horasTotalesRegistradas += dur;
    if (inc.facturable) {
      horasComputables += dur;
      billableIncidentsCount += 1;
    } else {
      horasCortesia += dur;
    }
  }

  horasTotalesRegistradas = fsRound(horasTotalesRegistradas, 2);
  horasComputables = fsRound(horasComputables, 2);
  horasCortesia = fsRound(horasCortesia, 2);

  const horasIncluidas = params.plan.activo
    ? fsRound(Math.max(0, Number(params.plan.horas_incluidas || 0)), 2)
    : 0;
  const tarifaHoraExtra = fsRound(Math.max(0, Number(params.plan.tarifa_hora_extra || 0)), 2);
  const cuotaMensual = params.plan.activo
    ? fsRound(Math.max(0, Number(params.plan.cuota_mensual || 0)), 2)
    : 0;

  const horasDentroPlan = fsRound(Math.min(horasComputables, horasIncluidas), 2);
  const horasRestantes = fsRound(Math.max(0, horasIncluidas - horasComputables), 2);
  const horasExcedidas = fsRound(Math.max(0, horasComputables - horasIncluidas), 2);

  const porcentajeConsumo =
    horasIncluidas > 0
      ? fsRound((horasComputables / horasIncluidas) * 100, 1)
      : horasComputables > 0
        ? 100
        : 0;

  const importeExceso = fsRound(horasExcedidas * tarifaHoraExtra, 2);
  const importeTotalSugerido = fsRound(cuotaMensual + importeExceso, 2);

  let estadoBolsa: MaintenanceQuotaStatus = 'Disponible';
  if (!params.plan.activo && horasIncluidas === 0) {
    estadoBolsa = horasComputables > 0 ? 'Excedida' : 'Sin bolsa';
  } else if (horasExcedidas > 0) {
    estadoBolsa = 'Excedida';
  } else if (horasIncluidas > 0 && porcentajeConsumo >= 80) {
    estadoBolsa = 'Cerca del límite';
  } else if (horasIncluidas === 0) {
    estadoBolsa = 'Sin bolsa';
  }

  return {
    month: params.month,
    horasIncluidas,
    tarifaHoraExtra,
    cuotaMensual,
    horasTotalesRegistradas,
    horasComputables,
    horasCortesia,
    horasDentroPlan,
    horasRestantes,
    horasExcedidas,
    porcentajeConsumo,
    importeExceso,
    importeTotalSugerido,
    estadoBolsa,
    incidentsCount: monthIncidents.length,
    billableIncidentsCount,
  };
}

export function buildClientMaintenanceShareText(params: {
  companyName: string;
  clientName: string;
  month: string;
  summary: MonthlyMaintenanceSummary;
  incidents: MaintenanceIncidentRecord[];
}): string {
  const monthLabel = formatMonthLabelEs(params.month);
  const visibleIncidents = params.incidents
    .filter((i) => i.visible_cliente)
    .sort((a, b) => (a.fecha === b.fecha ? a.id - b.id : a.fecha.localeCompare(b.fecha)));

  const lines: string[] = [
    `INFORME MENSUAL DE MANTENIMIENTO · ${monthLabel.toUpperCase()}`,
    `Proveedor: ${params.companyName}`,
    `Cliente: ${params.clientName}`,
    '',
    `RESUMEN DE HORAS`,
    `- Horas incluidas en plan: ${params.summary.horasIncluidas.toFixed(2)} h (${formatHoursToHm(params.summary.horasIncluidas)})`,
    `- Horas computables atendidas: ${params.summary.horasComputables.toFixed(2)} h (${formatHoursToHm(params.summary.horasComputables)})`,
    `- Horas restantes del mes: ${params.summary.horasRestantes.toFixed(2)} h`,
    `- Horas adicionales fuera de bolsa: ${params.summary.horasExcedidas.toFixed(2)} h`,
  ];

  if (params.summary.horasExcedidas > 0) {
    lines.push(
      `- Importe horas adicionales (${params.summary.tarifaHoraExtra.toFixed(2)} €/h): ${params.summary.importeExceso.toFixed(2)} € (IVA no incl.)`
    );
  }

  lines.push('', `REGISTRO DETALLADO DE INCIDENCIAS (${visibleIncidents.length})`);
  if (visibleIncidents.length === 0) {
    lines.push('- Sin incidencias registradas durante este periodo.');
  } else {
    for (const inc of visibleIncidents) {
      const hourPart = `${inc.duracion_horas.toFixed(2)} h (${formatHoursToHm(inc.duracion_horas)})`;
      const billNote = inc.facturable ? '' : ' [Cortesía / Sin cargo]';
      lines.push(
        `• [${inc.fecha}] ${inc.codigo} · ${inc.titulo} — ${hourPart} (${inc.canal} / ${inc.estado})${billNote}`
      );
      if (inc.descripcion.trim()) {
        lines.push(`  Detalle: ${inc.descripcion.trim()}`);
      }
    }
  }

  return lines.join('\n');
}

export const MAINTENANCE_ALERT_THRESHOLD_PCT = 80;

export type MaintenanceAlertLevel = 'none' | 'normal' | 'warning' | 'critical';

export interface MaintenanceProgressState {
  alertLevel: MaintenanceAlertLevel;
  isNearOrOverLimit: boolean;
  barPercent: number;
  thresholdPercent: number;
  alertLabel: string;
}

export function getMaintenanceProgressState(
  summary: Pick<
    MonthlyMaintenanceSummary,
    'estadoBolsa' | 'porcentajeConsumo' | 'horasIncluidas' | 'horasRestantes' | 'horasExcedidas'
  >
): MaintenanceProgressState {
  const barPercent = Math.max(0, Math.min(100, Math.round(summary.porcentajeConsumo)));
  const thresholdPercent = summary.horasIncluidas > 0 ? MAINTENANCE_ALERT_THRESHOLD_PCT : 0;

  if (summary.estadoBolsa === 'Excedida') {
    return {
      alertLevel: 'critical',
      isNearOrOverLimit: true,
      barPercent: 100,
      thresholdPercent,
      alertLabel:
        summary.horasExcedidas > 0
          ? `Límite superado (+${summary.horasExcedidas.toFixed(2)} h)`
          : 'Sin bolsa contratada',
    };
  }

  if (summary.estadoBolsa === 'Cerca del límite') {
    return {
      alertLevel: 'warning',
      isNearOrOverLimit: true,
      barPercent,
      thresholdPercent,
      alertLabel: `Cerca del límite (${summary.horasRestantes.toFixed(2)} h restantes)`,
    };
  }

  if (summary.estadoBolsa === 'Sin bolsa') {
    return {
      alertLevel: 'none',
      isNearOrOverLimit: false,
      barPercent: 0,
      thresholdPercent: 0,
      alertLabel: 'Sin bolsa mensual',
    };
  }

  return {
    alertLevel: 'normal',
    isNearOrOverLimit: false,
    barPercent,
    thresholdPercent,
    alertLabel: `Disponible (${summary.horasRestantes.toFixed(2)} h libres)`,
  };
}

export function projectMaintenanceHoursPreview(
  summary: MonthlyMaintenanceSummary,
  additionalBillableHours: number
): MonthlyMaintenanceSummary {
  const delta = Math.max(0, Number(additionalBillableHours || 0));
  const horasComputables = fsRound(summary.horasComputables + delta, 2);
  const horasIncluidas = summary.horasIncluidas;
  const horasDentroPlan = fsRound(Math.min(horasComputables, horasIncluidas), 2);
  const horasRestantes = fsRound(Math.max(0, horasIncluidas - horasComputables), 2);
  const horasExcedidas = fsRound(Math.max(0, horasComputables - horasIncluidas), 2);
  const porcentajeConsumo =
    horasIncluidas > 0
      ? fsRound((horasComputables / horasIncluidas) * 100, 1)
      : horasComputables > 0
        ? 100
        : 0;
  const importeExceso = fsRound(horasExcedidas * summary.tarifaHoraExtra, 2);
  const importeTotalSugerido = fsRound(summary.cuotaMensual + importeExceso, 2);

  let estadoBolsa: MaintenanceQuotaStatus = 'Disponible';
  if (horasIncluidas === 0) {
    estadoBolsa = horasComputables > 0 ? 'Excedida' : 'Sin bolsa';
  } else if (horasExcedidas > 0) {
    estadoBolsa = 'Excedida';
  } else if (porcentajeConsumo >= MAINTENANCE_ALERT_THRESHOLD_PCT) {
    estadoBolsa = 'Cerca del límite';
  }

  return {
    ...summary,
    horasTotalesRegistradas: fsRound(summary.horasTotalesRegistradas + delta, 2),
    horasComputables,
    horasDentroPlan,
    horasRestantes,
    horasExcedidas,
    porcentajeConsumo,
    importeExceso,
    importeTotalSugerido,
    estadoBolsa,
  };
}

