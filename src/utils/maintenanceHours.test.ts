import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildClientMaintenanceShareText,
  calculateMonthlyMaintenanceSummary,
  formatHoursToHm,
  formatMonthLabelEs,
  getMaintenanceProgressState,
  hmToDecimalHours,
  projectMaintenanceHoursPreview,
  type MaintenanceIncidentRecord,
} from './maintenanceHours';
import { buildMaintenanceReportPdfBytes } from './maintenanceReportPdf';

test('formatHoursToHm y hmToDecimalHours convierten horas decimales y HH:MM', () => {
  assert.equal(formatHoursToHm(1.5), '1 h 30 min');
  assert.equal(formatHoursToHm(0.5), '30 min');
  assert.equal(formatHoursToHm(2), '2 h');
  assert.equal(hmToDecimalHours(1, 30), 1.5);
  assert.equal(hmToDecimalHours(0, 45), 0.75);
  assert.equal(formatMonthLabelEs('2026-12'), 'Diciembre 2026');
});

test('calculateMonthlyMaintenanceSummary detecta exceso de horas al final de mes y excluye cortesía', () => {
  const summary = calculateMonthlyMaintenanceSummary({
    month: '2026-12',
    plan: {
      activo: true,
      horas_incluidas: 4,
      tarifa_hora_extra: 55,
      cuota_mensual: 120,
    },
    incidents: [
      { fecha: '2026-12-02', duracion_horas: 2.0, facturable: true },
      { fecha: '2026-12-10', duracion_horas: 1.5, facturable: true },
      { fecha: '2026-12-18', duracion_horas: 1.75, facturable: true },
      { fecha: '2026-12-20', duracion_horas: 0.5, facturable: false },
      { fecha: '2026-11-28', duracion_horas: 3.0, facturable: true },
    ],
  });

  assert.equal(summary.incidentsCount, 4);
  assert.equal(summary.billableIncidentsCount, 3);
  assert.equal(summary.horasTotalesRegistradas, 5.75);
  assert.equal(summary.horasComputables, 5.25);
  assert.equal(summary.horasCortesia, 0.5);
  assert.equal(summary.horasDentroPlan, 4);
  assert.equal(summary.horasRestantes, 0);
  assert.equal(summary.horasExcedidas, 1.25);
  assert.equal(summary.porcentajeConsumo, 131.3);
  assert.equal(summary.importeExceso, 68.75);
  assert.equal(summary.importeTotalSugerido, 188.75);
  assert.equal(summary.estadoBolsa, 'Excedida');
});

test('calculateMonthlyMaintenanceSummary marca cerca del límite (>=80%) y disponible', () => {
  const nearLimit = calculateMonthlyMaintenanceSummary({
    month: '2026-12',
    plan: {
      activo: true,
      horas_incluidas: 2,
      tarifa_hora_extra: 45,
      cuota_mensual: 39,
    },
    incidents: [{ fecha: '2026-12-04', duracion_horas: 1.75, facturable: true }],
  });

  assert.equal(nearLimit.porcentajeConsumo, 87.5);
  assert.equal(nearLimit.horasRestantes, 0.25);
  assert.equal(nearLimit.horasExcedidas, 0);
  assert.equal(nearLimit.importeExceso, 0);
  assert.equal(nearLimit.estadoBolsa, 'Cerca del límite');

  const ok = calculateMonthlyMaintenanceSummary({
    month: '2026-12',
    plan: {
      activo: true,
      horas_incluidas: 6,
      tarifa_hora_extra: 60,
      cuota_mensual: 200,
    },
    incidents: [{ fecha: '2026-12-04', duracion_horas: 1.5, facturable: true }],
  });
  assert.equal(ok.estadoBolsa, 'Disponible');
  assert.equal(ok.horasRestantes, 4.5);
});

test('buildClientMaintenanceShareText omite incidencias internas (visible_cliente=false) y lista el log cronológico', () => {
  const incidents: MaintenanceIncidentRecord[] = [
    {
      id: 1,
      codigo: 'INC-2026-0001',
      codcliente: 'CLI0001',
      nombre_cliente: 'Estudio Norte S.L.',
      fecha: '2026-12-04',
      hora_inicio: '10:00',
      duracion_horas: 1.5,
      canal: 'Teléfono',
      categoria: 'Incidencia web',
      titulo: 'Error 500 en checkout',
      descripcion: 'Ajuste de plugin de pagos y limpieza de caché.',
      tecnico: 'admin',
      estado: 'Resuelta',
      facturable: true,
      visible_cliente: true,
    },
    {
      id: 2,
      codigo: 'INC-2026-0002',
      codcliente: 'CLI0001',
      nombre_cliente: 'Estudio Norte S.L.',
      fecha: '2026-12-05',
      hora_inicio: '12:00',
      duracion_horas: 0.5,
      canal: 'Remoto',
      categoria: 'Soporte técnico',
      titulo: 'Nota interna de despliegue',
      descripcion: 'No enviar al cliente.',
      tecnico: 'admin',
      estado: 'Resuelta',
      facturable: false,
      visible_cliente: false,
    },
  ];

  const summary = calculateMonthlyMaintenanceSummary({
    month: '2026-12',
    plan: { activo: true, horas_incluidas: 1, tarifa_hora_extra: 50, cuota_mensual: 50 },
    incidents,
  });

  const text = buildClientMaintenanceShareText({
    companyName: 'Grupo KAIA',
    clientName: 'Estudio Norte S.L.',
    month: '2026-12',
    summary,
    incidents,
  });

  assert.ok(text.includes('DICIEMBRE 2026'));
  assert.ok(text.includes('INC-2026-0001'));
  assert.ok(!text.includes('INC-2026-0002'));
  assert.ok(text.includes('25.00 €'));
});

test('buildMaintenanceReportPdfBytes genera un PDF multipágina válido con offsets xref exactos', () => {
  const incidents: MaintenanceIncidentRecord[] = Array.from({ length: 11 }, (_, idx) => ({
    id: idx + 1,
    codigo: `INC-2026-${String(idx + 1).padStart(4, '0')}`,
    codcliente: 'CLI0001',
    nombre_cliente: 'Estudio Arquitectura Norte S.L.',
    fecha: `2026-12-${String(idx + 1).padStart(2, '0')}`,
    hora_inicio: '10:00',
    duracion_horas: 0.5,
    canal: 'Teléfono',
    categoria: 'Soporte técnico',
    titulo: `Incidencia técnica #${idx + 1}`,
    descripcion: 'Revisión y resolución aplicada.',
    tecnico: 'admin',
    estado: 'Resuelta',
    facturable: true,
    visible_cliente: true,
  }));

  const summary = calculateMonthlyMaintenanceSummary({
    month: '2026-12',
    plan: { activo: true, horas_incluidas: 4, tarifa_hora_extra: 55, cuota_mensual: 120 },
    incidents,
  });

  const bytes = buildMaintenanceReportPdfBytes({
    companyName: 'Grupo KAIA Studio',
    companyCif: 'B12345674',
    clientCode: 'CLI0001',
    clientName: 'Estudio Arquitectura Norte S.L.',
    clientCif: 'B87654321',
    month: '2026-12',
    generatedAt: '2026-12-28',
    summary,
    incidents,
  });

  const text = Buffer.from(bytes).toString('latin1');
  assert.ok(text.startsWith('%PDF-1.4\n'));
  assert.ok(text.includes('INFORME MENSUAL DE MANTENIMIENTO'));
  assert.ok(text.includes('/Count 2'));
  assert.ok(text.includes('INC-2026-0011'));
  assert.ok(text.endsWith('%%EOF\n'));
  const startxrefMatch = text.match(/startxref\n(\d+)\n%%EOF/);
  assert.ok(startxrefMatch);
  const xrefPos = Number(startxrefMatch[1]);
  assert.equal(text.slice(xrefPos, xrefPos + 4), 'xref');
});

test('getMaintenanceProgressState activa alerta roja en Cerca del límite (>=80%) y Excedida', () => {
  const nearLimit = calculateMonthlyMaintenanceSummary({
    month: '2026-12',
    plan: { activo: true, horas_incluidas: 5, tarifa_hora_extra: 50, cuota_mensual: 100 },
    incidents: [{ fecha: '2026-12-03', duracion_horas: 4.25, facturable: true }],
  });
  const nearProgress = getMaintenanceProgressState(nearLimit);
  assert.equal(nearProgress.alertLevel, 'warning');
  assert.equal(nearProgress.isNearOrOverLimit, true);
  assert.equal(nearProgress.barPercent, 85);
  assert.equal(nearProgress.thresholdPercent, 80);

  const ok = calculateMonthlyMaintenanceSummary({
    month: '2026-12',
    plan: { activo: true, horas_incluidas: 5, tarifa_hora_extra: 50, cuota_mensual: 100 },
    incidents: [{ fecha: '2026-12-03', duracion_horas: 2.0, facturable: true }],
  });
  const okProgress = getMaintenanceProgressState(ok);
  assert.equal(okProgress.alertLevel, 'normal');
  assert.equal(okProgress.isNearOrOverLimit, false);
  assert.equal(okProgress.barPercent, 40);

  const projected = projectMaintenanceHoursPreview(ok, 2.5);
  const projectedProgress = getMaintenanceProgressState(projected);
  assert.equal(projected.porcentajeConsumo, 90);
  assert.equal(projected.estadoBolsa, 'Cerca del límite');
  assert.equal(projectedProgress.alertLevel, 'warning');
  assert.equal(projectedProgress.isNearOrOverLimit, true);

  const exceeded = projectMaintenanceHoursPreview(ok, 4.0);
  const exceededProgress = getMaintenanceProgressState(exceeded);
  assert.equal(exceeded.estadoBolsa, 'Excedida');
  assert.equal(exceededProgress.alertLevel, 'critical');
  assert.equal(exceededProgress.isNearOrOverLimit, true);
  assert.equal(exceededProgress.barPercent, 100);
});


