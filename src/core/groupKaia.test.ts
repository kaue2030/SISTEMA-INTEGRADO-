import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyTestDataAction,
  buildProjectFileDrivePath,
  calculatePaymentSchedule,
  calculateQuoteTotals,
  classifyErpDocDriveDestination,
  commitKaiaImport,
  daysUntilIsoDate,
  DEFAULT_KAIA_EXTRAS,
  DEFAULT_KAIA_PROFILE,
  DEFAULT_KAIA_SERVICES,
  generateNextQuoteNumber,
  KAIA_PROJECT_SECTIONS,
  KaiaPersistedState,
  KaiaProspectLead,
  KaiaQuoteInput,
  normalizeKaiaProject,
  previewKaiaImport,
  toggleFinancePayment,
  updateFinanceDetails,
  upsertQuoteProjectAndFinance,
} from './groupKaiaEngine';
import { buildContractPdfBytes } from '../utils/contractPdf';
import { buildInvoicePdfBytes, buildKaiaQuotePdfDocumentInput } from '../utils/invoicePdf';

function makeBaseState(leads: KaiaProspectLead[] = []): KaiaPersistedState {
  return {
    schemaVersion: 1,
    revision: 1,
    updatedAtUtc: '2026-12-08T10:00:00.000Z',
    leads,
    projects: [],
    finances: [],
    quotes: [],
    profile: { ...DEFAULT_KAIA_PROFILE },
    quoteCounter: 1,
  };
}

function makeSampleLead(id = 'K0001'): KaiaProspectLead {
  return {
    id,
    nombre: 'Peluquería Sol',
    direccion: 'Calle Mayor 10, Madrid',
    zona: 'Madrid',
    area: 'Centro',
    sector: 'Peluquerías y barberías',
    sector_corto: 'Peluquería',
    lat: 40.4168,
    lng: -3.7038,
    telefono: '+34 600 111 222',
    instagram: '@peluqueriasol',
    web: false,
    web_detalle: 'Sin enlace web principal',
    observacion: 'Web de citas y servicios',
    pregunta: '¿Cómo gestionáis las citas?',
    resenas: { puntuacion: 4.8, total: 55 },
    prioridad: 'A',
    maps: 'https://www.google.com/maps?cid=1001',
    estado: 'sin_contactar',
    nuevo: true,
  };
}

function makeSampleQuoteInput(cliente = 'Peluquería Sol'): KaiaQuoteInput {
  return {
    potencialId: 'K0001',
    tunombre: 'GroupKaia — Estudio',
    tucontacto: 'hola@groupkaia.es',
    tarifa: 25,
    iva: 21,
    cliente,
    sector: 'Peluquería',
    objetivo: 'Reservas online',
    tipo: 'Web corporativa (hasta 5 páginas)',
    fecha: '2026-12-08',
    numpres: '',
    plazo: '3 semanas',
    validez: 30,
    mostrarHoras: 'no',
    services: DEFAULT_KAIA_SERVICES.map((s) => ({ ...s })),
    extras: DEFAULT_KAIA_EXTRAS.map((e) => ({ ...e })),
    bonos: [],
    bonoOtro: '',
    descuentoPct: 10,
    paginas: 'Inicio, Servicios, Contacto',
    funciones: 'Formulario de cita',
    incluye: 'Diseño responsive',
    noincluye: 'Fotografías',
    pago: '40/40/20',
    adicional: 'Tarifa adicional 25 €/h',
    notas: '',
  };
}

test('calculateQuoteTotals and calculatePaymentSchedule preserve exact cents', () => {
  const input = makeSampleQuoteInput();
  // Default services sum = 42h * 25 = 1050.00; 10% discount = 105.00; base = 945.00; 21% IVA = 198.45; total = 1143.45
  const totals = calculateQuoteTotals(input);
  assert.equal(totals.horas, 42);
  assert.equal(totals.subtotal, 1050);
  assert.equal(totals.descuento, 105);
  assert.equal(totals.baseImponible, 945);
  assert.equal(totals.iva, 198.45);
  assert.equal(totals.total, 1143.45);

  const schedule = calculatePaymentSchedule(totals.total);
  assert.equal(schedule.length, 3);
  const sum = Math.round((schedule[0].importe + schedule[1].importe + schedule[2].importe) * 100) / 100;
  assert.equal(sum, totals.total);
});

test('upsertQuoteProjectAndFinance creates project, TeleDisco paths, finance 40/40/20 and protects paid installments', () => {
  const lead = makeSampleLead('K0001');
  const state = makeBaseState([lead]);
  const input = makeSampleQuoteInput('Peluquería Sol');

  const first = upsertQuoteProjectAndFinance(
    state,
    input,
    {
      pdfPath: buildProjectFileDrivePath('Peluquería Sol', 'Presupuesto', 'Presupuesto-P-2026-001.pdf'),
      pdfSize: 4096,
    },
    new Date('2026-12-08T12:00:00Z')
  );

  assert.equal(first.updatedExisting, false);
  assert.equal(first.project.id, 'cli-001');
  assert.equal(first.project.potencialId, 'K0001');
  assert.equal(first.nextState.leads[0].estado, 'presupuesto_enviado');
  assert.equal(first.project.carpeta.Presupuesto.archivos.length, 1);
  assert.equal(first.project.carpeta.Presupuesto.archivos[0].name.endsWith('.pdf'), true);
  assert.equal(first.finance.pagos[0].estado, 'pendiente');

  // Mark first installment paid on server
  const paidFinances = toggleFinancePayment(
    first.nextState.finances,
    'cli-001',
    0,
    new Date('2026-12-08T12:00:00Z')
  );
  assert.equal(paidFinances[0].pagos[0].estado, 'pagado');

  // Updating quote with different total must NOT wipe already-paid installments
  const modifiedState: KaiaPersistedState = {
    ...first.nextState,
    finances: paidFinances,
  };
  const updatedInput = { ...input, projectId: 'cli-001', numpres: 'P-2026-001', descuentoPct: 0 };
  const second = upsertQuoteProjectAndFinance(modifiedState, updatedInput, {
    pdfPath: buildProjectFileDrivePath('Peluquería Sol', 'Presupuesto', 'Presupuesto-P-2026-001.pdf'),
    pdfSize: 4200,
  });

  assert.equal(second.updatedExisting, true);
  assert.equal(second.project.carpeta.Presupuesto.archivos.length, 1);
  assert.equal(second.finance.pagos[0].estado, 'pagado');
  assert.equal(second.finance.pagos[0].importe, first.finance.pagos[0].importe);
});

test('previewKaiaImport and commitKaiaImport deduplicate KAIA & normalized leads without creating duplicates', () => {
  const existing = [makeSampleLead('K0001')];
  const rawPayload = {
    clientes: [
      {
        nombre_local: 'Peluquería Sol',
        localizacion: {
          direccion: 'Calle Mayor 10, Madrid',
          municipio: 'Madrid',
          zona_de_prospeccion: 'Centro',
          latitud: 40.4168,
          longitud: -3.7038,
        },
        telefono_formateado: '+34 600 111 222',
        fuentes: { google_maps: 'https://www.google.com/maps?cid=1001' },
        observaciones: { posible_necesidad_a_validar: 'Nueva observación actualizada' },
        prioridad: { codigo: 'A' },
      },
      {
        nombre_local: 'Taller Norte',
        localizacion: {
          direccion: 'Av. Burgos 5, Alcobendas',
          municipio: 'Alcobendas',
          zona_de_prospeccion: 'Norte',
          latitud: 40.54,
          longitud: -3.64,
        },
        telefono_formateado: '+34 699 222 333',
        prioridad: { codigo: 'B' },
      },
    ],
  };

  const preview = previewKaiaImport(existing, rawPayload);
  assert.equal(preview.totalRead, 2);
  assert.equal(preview.newLeads.length, 1);
  assert.equal(preview.newLeads[0].id, 'K0002');
  assert.equal(preview.updatedLeads.length, 1);
  assert.equal(preview.updatedLeads[0].id, 'K0001');

  const committed = commitKaiaImport(existing, rawPayload);
  assert.equal(committed.leads.length, 2);
  assert.equal(committed.leads[0].observacion, 'Nueva observación actualizada');
});

test('applyTestDataAction adds and removes only _test records while keeping real projects intact', () => {
  const realState = upsertQuoteProjectAndFinance(
    makeBaseState([makeSampleLead('K0001')]),
    makeSampleQuoteInput('Peluquería Sol'),
    {
      pdfPath: '/GroupKaia/Clientes/Peluquería Sol/Presupuesto/Presupuesto-P-2026-001.pdf',
      pdfSize: 4096,
    }
  ).nextState;

  const loaded = applyTestDataAction(realState, 'cargar');
  assert.equal(loaded.testActive, true);
  assert.equal(loaded.nextState.projects.length, 2);
  assert.equal(loaded.nextState.finances.length, 2);

  const cleared = applyTestDataAction(loaded.nextState, 'quitar');
  assert.equal(cleared.testActive, false);
  assert.equal(cleared.nextState.projects.length, 1);
  assert.equal(cleared.nextState.projects[0].nombre, 'Peluquería Sol');
  assert.equal(cleared.nextState.finances.length, 1);
});

test('buildKaiaQuotePdfDocumentInput + buildInvoicePdfBytes generates valid editorial Presupuesto PDF', () => {
  const input = { ...makeSampleQuoteInput('Clinic Sol'), numpres: 'P-2026-009', validez: 15 };
  const totals = calculateQuoteTotals(input);
  const pdfDoc = buildKaiaQuotePdfDocumentInput(input, totals);
  assert.equal(pdfDoc.tipodoc, 'Presupuesto');
  assert.equal(pdfDoc.validezDias, 15);
  assert.equal(pdfDoc.codigo, 'P-2026-009');

  const bytes = buildInvoicePdfBytes(pdfDoc);
  const pdfText = Buffer.from(bytes).toString('latin1');
  assert.equal(pdfText.startsWith('%PDF-1.4\n'), true);
  assert.equal(pdfText.includes('PRESUPUESTO DEL PROYECTO'), true);
  assert.equal(pdfText.includes('TOTAL PRESUPUESTADO'), true);
  assert.equal(pdfText.includes('V\\301LIDO HASTA') || pdfText.includes('23/12/2026'), true);
  assert.equal(pdfText.includes('xref\n') && pdfText.includes('%%EOF'), true);
});

test('daysUntilIsoDate, updateFinanceDetails, and generateNextQuoteNumber behave deterministically', () => {
  const days = daysUntilIsoDate('2026-12-18', new Date(2026, 11, 8));
  assert.equal(days, 10);

  const fin = updateFinanceDetails(
    [
      {
        cliente_id: 'cli-001',
        nombre: 'Test',
        dominio_nombre: 'pendiente de registrar',
        dominio: { proveedor: '—', coste_anual: 0, compra: '2026-12-08', renovacion: '2027-12-08' },
        hosting: { proveedor: '—', plan: 'pendiente', coste_anual: 0, renovacion: '2027-12-08' },
        pagos: [],
        accesos: [],
      },
    ],
    'cli-001',
    {
      dominio_nombre: 'test.es',
      dominio: { proveedor: 'IONOS', coste_anual: 14 },
      accesos: [{ servicio: 'WordPress', usuario: 'admin', password: 'secret' }],
    }
  );
  assert.equal(fin[0].dominio_nombre, 'test.es');
  assert.equal(fin[0].dominio.coste_anual, 14);
  assert.equal(fin[0].accesos.length, 1);

  const nextQ = generateNextQuoteNumber(1, [], 2026);
  assert.equal(nextQ.num, 'P-2026-001');
});

test('GroupKaiaStore.resetToEmpty clears leads/projects/finances/quotes and stays empty on reload', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { PersistentSessionStore } = await import('./sessionStore');
  const { GroupKaiaStore } = await import('./groupKaiaStore');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaia-reset-test-'));
  try {
    const store1 = new GroupKaiaStore(new PersistentSessionStore({ dataDir: tmpDir, secret: 'test-secret' }));
    const initial = store1.loadState();
    assert.ok(initial.leads.length > 0);

    const emptied = store1.resetToEmpty();
    assert.equal(emptied.leads.length, 0);
    assert.equal(emptied.projects.length, 0);
    assert.equal(emptied.finances.length, 0);
    assert.equal(emptied.quotes.length, 0);

    // Reload from fresh store instance: must remain 0 leads (no auto-reseed)
    const store2 = new GroupKaiaStore(new PersistentSessionStore({ dataDir: tmpDir, secret: 'test-secret' }));
    const reloaded = store2.loadState();
    assert.equal(reloaded.leads.length, 0);
    assert.equal(reloaded.projects.length, 0);
    assert.equal(reloaded.finances.length, 0);
    assert.equal(reloaded.quotes.length, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('classifyErpDocDriveDestination routes Factura, Rectificativa, Presupuesto, Albaran, Pedido and Purchase chronologically', () => {
  const fac = classifyErpDocDriveDestination({
    modulo: 'sales',
    tipodoc: 'Factura',
    codserie: 'A',
    codigo: 'FAC-2026-0001',
    fecha: '2026-12-08',
    clientName: 'Clínica Sol',
  });
  assert.equal(fac.departmentId, 'contabilidad');
  assert.equal(fac.section, 'Factura');
  assert.equal(fac.folderPath, '/GroupKaia/Clientes/Clínica Sol/Factura');
  assert.equal(fac.fileName, '2026-12-08_FAC-2026-0001.pdf');

  const rect = classifyErpDocDriveDestination({
    modulo: 'sales',
    tipodoc: 'Factura',
    codserie: 'R',
    codigo: 'R-2026-0001',
    fecha: '2026-12-09',
    clientName: 'Clínica Sol',
  });
  assert.equal(rect.section, 'Factura');
  assert.equal(rect.fileName, '2026-12-09_Rectificativa-R-2026-0001.pdf');

  const pres = classifyErpDocDriveDestination({
    modulo: 'sales',
    tipodoc: 'Presupuesto',
    codserie: 'A',
    codigo: 'PRES-2026-0003',
    fecha: '2026-12-07',
    clientName: 'Clínica Sol',
  });
  assert.equal(pres.section, 'Presupuesto');
  assert.equal(pres.folderPath, '/GroupKaia/Clientes/Clínica Sol/Presupuesto');
  assert.equal(pres.fileName, '2026-12-07_PRES-2026-0003.pdf');

  const alb = classifyErpDocDriveDestination({
    modulo: 'sales',
    tipodoc: 'Albaran',
    codserie: 'A',
    codigo: 'ALB-2026-0002',
    fecha: '2026-12-08',
    clientName: 'Clínica Sol',
  });
  assert.equal(alb.section, 'Pedidos y Albaranes');
  assert.equal(alb.folderPath, '/GroupKaia/Clientes/Clínica Sol/Pedidos y Albaranes');

  const linkedBuy = classifyErpDocDriveDestination({
    modulo: 'purchase',
    tipodoc: 'Factura',
    codserie: 'A',
    codigo: 'COMP-2026-0001',
    fecha: '2026-12-06',
    clientName: 'Clínica Sol',
  });
  assert.equal(linkedBuy.departmentId, 'compras');
  assert.equal(linkedBuy.section, 'Compras y Proveedores');
  assert.equal(linkedBuy.folderPath, '/GroupKaia/Clientes/Clínica Sol/Compras y Proveedores');
  assert.equal(linkedBuy.fileName, '2026-12-06_Compra-COMP-2026-0001.pdf');

  const generalBuy = classifyErpDocDriveDestination({
    modulo: 'purchase',
    tipodoc: 'Factura',
    codserie: 'A',
    codigo: 'COMP-2026-0002',
    fecha: '2026-12-06',
  });
  assert.equal(generalBuy.folderPath, '/GroupKaia/Contabilidad/Compras');
  assert.equal(generalBuy.fileName, '2026-12-06_COMP-2026-0002.pdf');
});

test('normalizeKaiaProject upgrades legacy projects to include all 9 department sections', () => {
  const legacy = {
    id: 'cli-legacy',
    potencialId: null,
    nombre: 'Taller Legacy',
    zona: 'Madrid',
    sector: 'Motor',
    descripcion: 'Web taller',
    virtualFolderPath: '',
    presupuesto: { num: 'P-2026-001', fecha: '2026-12-01', total: 900, objetivo: 'Web' },
    carpeta: {
      Web: { desc: 'Web custom', archivos: [] },
    } as unknown as Record<(typeof KAIA_PROJECT_SECTIONS)[number], { desc: string; archivos: [] }>,
  };

  const normalized = normalizeKaiaProject(legacy);
  assert.equal(normalized.virtualFolderPath, '/GroupKaia/Clientes/Taller Legacy');
  for (const sec of KAIA_PROJECT_SECTIONS) {
    assert.ok(normalized.carpeta[sec], `Expected section ${sec}`);
  }
  assert.equal(normalized.carpeta.Web.desc, 'Web custom');
});

test('buildContractPdfBytes generates valid multi-clause PDF documents for all contract kinds', () => {
  for (const kind of ['servicios-web', 'anexo-anticipo', 'mantenimiento-mrr', 'nda', 'custom'] as const) {
    const bytes = buildContractPdfBytes({
      kind,
      codigo: `CTR-2026-${kind}`,
      fecha: '2026-12-09',
      providerName: 'GroupKaia — Estudio Web Madrid',
      providerCif: 'B12345678',
      providerCity: 'Madrid',
      providerEmail: 'hola@groupkaia.es',
      clientName: 'Clínica Dental Sol',
      amountEur: 1200,
    });
    const text = Buffer.from(bytes).toString('latin1');
    assert.equal(text.startsWith('%PDF-1.4\n'), true);
    assert.equal(text.includes('xref\n') && text.includes('%%EOF'), true);
  }
});

