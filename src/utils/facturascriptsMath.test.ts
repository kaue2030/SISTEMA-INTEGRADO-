import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDocument,
  calculateTarifa,
  calculateVariante,
  calculateStockDisponible,
  generateReceipts,
  calculateCustomerRisk,
  validateSpainDniNie,
  validateSpainCif,
  calcDashboardPercentage,
  validateIban,
  calculateDomainHostingSummary,
  calculateMarkupMarginPct,
  calculatePriceFromMarginEuro,
  calculatePriceFromMarginPct,
  buildDomainHostingAnalytics,
  computeNextRenewalDate,
  calculateKaiaQuoteTotal,
  type CalcDocumentInput,
} from './facturascriptsMath';
import { buildInvoicePdfBytes, computeInvoiceTemplateSummary, formatIsoDateDMY } from './invoicePdf';

function baseDoc(overrides: Partial<CalcDocumentInput> = {}): CalcDocumentInput {
  return {
    kind: 'sales',
    isSpanishCompany: true,
    companyRegimen: 'General',
    subjectRegimen: 'General',
    operacion: 'NONE',
    serieTipo: 'A',
    dtopor1: 0,
    dtopor2: 0,
    tasaconv: 1,
    taxMethod: 'classic',
    decimals: 2,
    lines: [],
    ...overrides,
  };
}

test('calculateDocument: descuento en cascada de línea + EUDiscount y método classic', () => {
  const res = calculateDocument(
    baseDoc({
      dtopor1: 10,
      dtopor2: 5,
      lines: [
        {
          id: '1',
          referencia: 'ART-01',
          cantidad: 2,
          pvpunitario: 100,
          coste: 50,
          dtopor: 10,
          dtopor2: 0,
          iva: 21,
          recargo: 5.2,
          irpf: 15,
          suplido: false,
          productType: 'normal',
        },
      ],
    })
  );

  // pvptotal = 2 * 100 * 0.9 = 180
  // EUD = 0.9 * 0.95 = 0.855 -> neto = 180 * 0.855 = 153.9
  assert.equal(res.euDiscount, 0.855);
  assert.equal(res.netosindto, 180);
  assert.equal(res.neto, 153.9);
  // subjectRegimen = General -> CalculatorModSpain anula recargo
  assert.equal(res.totalrecargo, 0);
  // totaliva = round(153.9 * 0.21) = 32.32
  assert.equal(res.totaliva, 32.32);
  // totalirpf = round(153.9 * 0.15) = 23.09
  assert.equal(res.totalirpf, 23.09);
  // total = 153.9 + 32.32 - 23.09 = 163.13
  assert.equal(res.total, 163.13);
  assert.equal(res.totalbeneficio, 53.9);
});

test('calculateDocument: método price-adjusted frente a classic', () => {
  // PVP unitario 8.26446 (con IVA 21% -> round = 10.00)
  const res = calculateDocument(
    baseDoc({
      taxMethod: 'price-adjusted',
      lines: [
        {
          id: '1',
          referencia: 'B2C',
          cantidad: 3,
          pvpunitario: 8.26446,
          coste: 4,
          dtopor: 0,
          dtopor2: 0,
          iva: 21,
          recargo: 0,
          irpf: 0,
          suplido: false,
          productType: 'normal',
        },
      ],
    })
  );
  // neto = round(3 * 8.26446) = 24.79; pvp_iva = round(10.00) = 10; totalConIva = 30; totaliva = 30 - 24.79 = 5.21
  assert.equal(res.neto, 24.79);
  assert.equal(res.totaliva, 5.21);
  assert.equal(res.total, 30);
});

test('calculateDocument: régimen REBU segunda mano divide coste a IVA 0% y grava el margen', () => {
  const res = calculateDocument(
    baseDoc({
      companyRegimen: 'BienesUsados',
      lines: [
        {
          id: '1',
          referencia: 'MOTO-USADA',
          cantidad: 1,
          pvpunitario: 1500,
          coste: 1000,
          dtopor: 0,
          dtopor2: 0,
          iva: 21,
          recargo: 0,
          irpf: 0,
          suplido: false,
          productType: 'second-hand',
        },
      ],
    })
  );
  assert.equal(res.ivaBuckets.length, 2);
  assert.equal(res.neto, 1500);
  // IVA 21% solo sobre margen de 500 -> 105
  assert.equal(res.totaliva, 105);
  assert.equal(res.total, 1605);
});

test('calculateDocument: compra intracomunitaria AIB mantiene base pero pone totaliva=0 en documento', () => {
  const res = calculateDocument(
    baseDoc({
      kind: 'purchase',
      operacion: 'INTRA_COMMUNITY',
      lines: [
        {
          id: '1',
          referencia: 'HW-DE',
          cantidad: 1,
          pvpunitario: 1000,
          coste: 1000,
          dtopor: 0,
          dtopor2: 0,
          iva: 21,
          recargo: 5.2,
          irpf: 0,
          suplido: false,
          productType: 'normal',
        },
      ],
    })
  );
  assert.equal(res.neto, 1000);
  assert.equal(res.totaliva, 0);
  assert.equal(res.totalrecargo, 0);
  assert.equal(res.total, 1000);
  assert.equal(res.ivaBuckets[0].iva, 21);
});

test('calculateDocument: suplidos exentos y ajuste de céntimo en retenciones', () => {
  const res = calculateDocument(
    baseDoc({
      lines: [
        {
          id: '1',
          referencia: 'SERV-1',
          cantidad: 1,
          pvpunitario: 10.03,
          coste: 0,
          dtopor: 0,
          dtopor2: 0,
          iva: 21,
          recargo: 0,
          irpf: 15,
          suplido: false,
          productType: 'normal',
        },
        {
          id: '2',
          referencia: 'SERV-2',
          cantidad: 1,
          pvpunitario: 20.03,
          coste: 0,
          dtopor: 0,
          dtopor2: 0,
          iva: 21,
          recargo: 0,
          irpf: 15,
          suplido: false,
          productType: 'normal',
        },
        {
          id: '3',
          referencia: 'TASA-SUPLIDO',
          cantidad: 1,
          pvpunitario: 50,
          coste: 0,
          dtopor: 0,
          dtopor2: 0,
          iva: 21,
          recargo: 0,
          irpf: 15,
          suplido: true,
          productType: 'normal',
        },
      ],
    })
  );
  assert.equal(res.totalsuplidos, 50);
  assert.equal(res.neto, 30.06);
  assert.equal(res.totalirpf, 4.51);
  assert.equal(res.retentionBuckets[0].totalirpf, 4.51);
});

test('Tarifa, Variante y Stock respetan límites y prioridad mincoste > maxpvp', () => {
  const tarifa = calculateTarifa({
    aplicar: 'pvp',
    cost: 80,
    price: 100,
    valorx: 30,
    valory: 0,
    maxpvp: true,
    mincoste: true,
  });
  // 100 - 30% = 70 < coste 80 -> mincoste sube a 80
  assert.equal(tarifa.rawPrice, 70);
  assert.equal(tarifa.finalPrice, 80);
  assert.equal(tarifa.clampedBy, 'mincoste');

  const varianteSecondHand = calculateVariante({
    coste: 100,
    precio: 150,
    margen: 0,
    iva: 21,
    productType: 'second-hand',
  });
  // 150 + (50 * 0.21) = 160.5
  assert.equal(varianteSecondHand.priceWithTax, 160.5);

  assert.equal(calculateStockDisponible(10, 14), 0);
  assert.equal(calculateStockDisponible(10, 3), 7);
});

test('ReceiptGenerator absorbe resto cuando amount <= 1.5 * partialAmount y RiskTools suma riesgo', () => {
  const receipts = generateReceipts(100, 3, 2);
  assert.deepEqual(receipts, [33.33, 33.33, 33.34]);

  const risk = calculateCustomerRisk({
    unpaidInvoicesTotal: 1200,
    paidReceiptsOnUnpaidInvoices: 400,
    editableDeliveryNotesTotal: 300,
    editableOrdersTotal: 150,
  });
  assert.equal(risk.invoicesRisk, 800);
  assert.equal(risk.totalRisk, 1250);
});

test('FiscalNumberValidator valida DNI/NIE módulo 23 y CIF módulo 10', () => {
  assert.equal(validateSpainDniNie('12345678Z').valid, true);
  assert.equal(validateSpainDniNie('X1234567L').valid, true);
  assert.equal(validateSpainDniNie('12345678A').valid, false);
  // CIF B12345674: pos1=1(*2=2->2), pos3=3(*2=6->6), pos5=5(*2=10->1), pos7=7(*2=14->5) => sumB=14; pos2=2, pos4=4, pos6=6 => sumA=12; sumC=26, digE=6, dc=4
  assert.equal(validateSpainCif('B12345674').valid, true);
  assert.equal(validateSpainCif('B1234567D').valid, true);
  assert.equal(validateSpainCif('B12345670').valid, false);
});

test('Dashboard calcDashboardPercentage y validateIban funcionan correctamente', () => {
  assert.equal(calcDashboardPercentage(150, 100), 50);
  assert.equal(calcDashboardPercentage(80, 100), -20);
  assert.equal(calcDashboardPercentage(200, 0), 100);
  assert.equal(calcDashboardPercentage(0, 0), 0);

  assert.equal(validateIban('ES91 2100 0418 4502 0005 1332').valid, true);
  assert.equal(validateIban('ES91 2100 0418 4502 0005 1333').valid, false);
});

test('buildInvoicePdfBytes genera un PDF 1.4 válido con offsets xref exactos', () => {
  const bytes = buildInvoicePdfBytes({
    codigo: 'FAC2026A1',
    tipodoc: 'Factura',
    codserie: 'A',
    fecha: '2026-12-03',
    codpago: 'TRANS',
    operacion: 'NONE',
    subjectLabel: 'Cliente',
    nombre_sujeto: 'Estudio Arquitectura Norte S.L.',
    cifnif: 'B87654321',
    companyName: 'Tecnología Ibérica S.L.',
    companyCif: 'B12345674',
    neto: 1490,
    totaliva: 312.9,
    totalrecargo: 0,
    totalirpf: 0,
    total: 1802.9,
    lines: [
      {
        referencia: 'TPV-TERM',
        descripcion: 'Terminal TPV táctil aluminio',
        cantidad: 1,
        pvpunitario: 540,
        iva: 21,
        pvptotal: 540,
      },
    ],
  });
  const text = Buffer.from(bytes).toString('latin1');
  assert.ok(text.startsWith('%PDF-1.4\n'));
  assert.ok(text.includes('FACTURA FAC2026A1'));
  assert.ok(text.includes('1802.90'));
  assert.ok(text.endsWith('%%EOF\n'));
  const startxrefMatch = text.match(/startxref\n(\d+)\n%%EOF/);
  assert.ok(startxrefMatch);
  const xrefPos = Number(startxrefMatch[1]);
  assert.equal(text.slice(xrefPos, xrefPos + 4), 'xref');
});

test('calculateDomainHostingSummary y computeNextRenewalDate calculan margen y estado de renovación', () => {
  const proximo = calculateDomainHostingSummary({
    costeCompra: 14.5,
    precioCliente: 65,
    fechaRenovacion: '2026-12-20',
    referenceDate: '2026-12-03',
  });
  assert.equal(proximo.margenEuro, 50.5);
  assert.equal(proximo.margenPct, 77.7);
  assert.equal(proximo.daysUntilRenewal, 17);
  assert.equal(proximo.renewalStatus, 'Proximo');

  const vencido = calculateDomainHostingSummary({
    costeCompra: 12,
    precioCliente: 40,
    fechaRenovacion: '2026-11-30',
    referenceDate: '2026-12-03',
  });
  assert.equal(vencido.renewalStatus, 'Vencido');

  assert.equal(computeNextRenewalDate('2026-12-03', 'Anual'), '2027-12-03');
  assert.equal(computeNextRenewalDate('2026-12-03', 'Mensual'), '2027-01-03');
});

test('calculateKaiaQuoteTotal calcula Web Corporativa + extras modulares + mantenimiento 39 €/mes', () => {
  const quote = calculateKaiaQuoteTotal({
    baseCode: 'WEB-CORP',
    extraPages: 2,
    extraLanguages: 1,
    includeBooking: true,
    includeLocalSeo: true,
    includeMaintenance: true,
    domainHostingPrice: 95,
  });
  // 750 + 160 (2 pag) + 150 (1 idioma) + 120 (reservas) + 120 (SEO) + 95 (dominio/hosting) = 1395
  assert.equal(quote.oneTimeNeto, 1395);
  assert.equal(quote.monthlyNeto, 39);
  assert.equal(quote.firstBillingNeto, 1434);
  assert.equal(quote.firstBillingIva, 301.14);
  assert.equal(quote.firstBillingTotal, 1735.14);
});

test('calculatePriceFromMarginEuro, calculatePriceFromMarginPct y calculateMarkupMarginPct recalculan PVP y margen', () => {
  assert.equal(calculateMarkupMarginPct(45, 120), 166.7);
  assert.equal(calculateMarkupMarginPct(0, 50), 0);
  assert.equal(calculatePriceFromMarginEuro(45, 60), 105);
  assert.equal(calculatePriceFromMarginEuro(45, -100), 0);
  assert.equal(calculatePriceFromMarginPct(45, 100), 90);
  assert.equal(calculatePriceFromMarginPct(12, 150), 30);
});

test('buildDomainHostingAnalytics agrupa suscripciones activas vs próximas (≤30d) vs vencidas y ordena notificaciones', () => {
  const analytics = buildDomainHostingAnalytics(
    [
      {
        id: 1,
        dominio: 'activo-largo.es',
        nombre_cliente: 'Cliente A',
        codcliente: 'CLI0001',
        tipo: 'Pack',
        proveedor: 'DonDominio',
        fecha_renovacion: '2027-04-01',
        coste_compra: 45,
        precio_cliente: 120,
        periodicidad: 'Anual',
        estado: 'Activo',
      },
      {
        id: 2,
        dominio: 'limite-30d.es',
        nombre_cliente: 'Cliente B',
        codcliente: 'CLI0002',
        tipo: 'Dominio',
        proveedor: 'DonDominio',
        fecha_renovacion: '2027-01-02',
        coste_compra: 12,
        precio_cliente: 30,
        periodicidad: 'Anual',
        estado: 'Activo',
      },
      {
        id: 3,
        dominio: 'critico-5d.com',
        nombre_cliente: 'Cliente C',
        codcliente: 'CLI0003',
        tipo: 'Hosting',
        proveedor: 'Raiola',
        fecha_renovacion: '2026-12-08',
        coste_compra: 50,
        precio_cliente: 150,
        periodicidad: 'Anual',
        estado: 'Por renovar',
      },
      {
        id: 4,
        dominio: 'caducado-4d.es',
        nombre_cliente: 'Cliente D',
        codcliente: 'CLI0004',
        tipo: 'Dominio',
        proveedor: 'Cloudflare',
        fecha_renovacion: '2026-11-29',
        coste_compra: 10,
        precio_cliente: 25,
        periodicidad: 'Anual',
        estado: 'Activo',
      },
      {
        id: 5,
        dominio: 'suspendido.es',
        nombre_cliente: 'Cliente E',
        codcliente: 'CLI0005',
        tipo: 'Pack',
        proveedor: 'OVH',
        fecha_renovacion: '2026-10-01',
        coste_compra: 40,
        precio_cliente: 100,
        periodicidad: 'Anual',
        estado: 'Suspendido',
      },
    ],
    '2026-12-03',
    30
  );

  assert.equal(analytics.totalSubscriptions, 5);
  assert.equal(analytics.activeHealthyCount, 1);
  assert.equal(analytics.expiringSoonCount, 2);
  assert.equal(analytics.overdueCount, 1);
  assert.equal(analytics.inactiveCount, 1);
  assert.equal(analytics.atRiskRevenue, 205);

  assert.equal(analytics.notifications.length, 3);
  assert.equal(analytics.notifications[0].dominio, 'caducado-4d.es');
  assert.equal(analytics.notifications[0].severity, 'vencido');
  assert.equal(analytics.notifications[1].dominio, 'critico-5d.com');
  assert.equal(analytics.notifications[1].severity, 'critico');
  assert.equal(analytics.notifications[2].dominio, 'limite-30d.es');
  assert.equal(analytics.notifications[2].severity, 'aviso');
  assert.equal(analytics.notifications[2].daysUntilRenewal, 30);

  const dominioBar = analytics.byType.find((b) => b.tipo === 'Dominio');
  assert.deepEqual(dominioBar, { tipo: 'Dominio', activas: 0, proximas: 1, vencidas: 1, total: 2 });
});

test('computeInvoiceTemplateSummary y buildInvoicePdfBytes replican plantilla ONZE con historial de pagos y saldo pendiente', () => {
  assert.equal(formatIsoDateDMY('2026-12-04'), '04/12/2026');

  const input = {
    codigo: 'FAC2026A2',
    tipodoc: 'Factura',
    codserie: 'A',
    fecha: '2026-12-04',
    codpago: 'GIRO3',
    paymentDesc: 'Giro 3 plazos (30/60/90)',
    operacion: 'NONE',
    subjectLabel: 'Cliente',
    nombre_sujeto: 'Comercial Levante Minorista',
    cifnif: '12345678Z',
    regimenSujeto: 'Recargo',
    companyName: 'Grupo KAIA Studio',
    companyShort: 'KAIA',
    companyCif: 'B12345674',
    companyRegimen: 'General',
    companyCity: 'Madrid',
    companyCountry: 'ESP',
    companyPhone: '910112233',
    idasiento: 2,
    pagada: 0,
    invoiceProfile: {
      bankHolder: 'Grupo KAIA Studio S.L.',
      bankName: 'Banco Sabadell',
      bankIban: 'ES91 2100 0418 4502 0005 1332',
      bankAlias: 'KAIA.STUDIO',
      studioWeb: 'groupkaia.com',
      studioHandle: '@groupkaia',
    },
    neto: 1000,
    totaliva: 210,
    totalrecargo: 0,
    totalirpf: 0,
    total: 1210,
    observaciones: 'Web Corporativa + Hosting UE',
    lines: [
      {
        referencia: 'WEB-CORP',
        descripcion: 'Web Corporativa Completa',
        cantidad: 1,
        pvpunitario: 1000,
        iva: 21,
        pvptotal: 1000,
      },
    ],
    receipts: [
      { numero: 1, importe: 605, vencimiento: '2026-12-04', pagado: 1, fechapago: '2026-12-04' },
      { numero: 2, importe: 605, vencimiento: '2027-01-03', pagado: 0, fechapago: null },
    ],
  };

  const summary = computeInvoiceTemplateSummary(input);
  assert.equal(summary.formattedFecha, '04/12/2026');
  assert.equal(summary.formattedVence, '03/01/2027');
  assert.equal(summary.paidAmount, 605);
  assert.equal(summary.balanceDue, 605);
  assert.equal(summary.paymentHistoryLines.length, 2);
  assert.ok(summary.paymentHistoryLines[0].includes('50%'));
  assert.ok(summary.paymentHistoryLines[0].includes('Pagado'));
  assert.ok(summary.paymentHistoryLines[1].includes('Pendiente'));

  const bytes = buildInvoicePdfBytes(input);
  const text = Buffer.from(bytes).toString('latin1');
  assert.ok(text.includes('Factura del'));
  assert.ok(text.includes('proyecto.'));
  assert.ok(text.includes('CONCEPTO'));
  assert.ok(text.includes('DETALLE'));
  assert.ok(text.includes('DATOS PARA TRANSFERIR'));
  assert.ok(text.includes('SALDO A PAGAR'));
  assert.ok(text.includes('605.00'));
  assert.ok(text.includes('COMPROBANTE FISCAL ASOCIADO'));
  assert.ok(text.includes('HISTORIAL DE PAGOS'));
  assert.ok(text.includes('groupkaia.com'));
  assert.ok(text.includes('/Im1 Do'));
  assert.ok(text.includes('/XObject << /Im1 7 0 R >>'));
  const startxrefMatch = text.match(/startxref\n(\d+)\n%%EOF/);
  assert.ok(startxrefMatch);
  const xrefPos = Number(startxrefMatch[1]);
  assert.equal(text.slice(xrefPos, xrefPos + 4), 'xref');
});

test('computeInvoiceTemplateSummary y buildInvoicePdfBytes adaptan contenido según tipo (Presupuesto, Albarán, Rectificativa y Compras sin logo)', () => {
  const quoteSummary = computeInvoiceTemplateSummary({
    codigo: 'PRE2026A1',
    tipodoc: 'Presupuesto',
    modulo: 'sales',
    codserie: 'A',
    fecha: '2026-12-04',
    codpago: 'TRANS',
    paymentDesc: 'Transferencia 30 días',
    operacion: 'NONE',
    editable: 1,
    subjectLabel: 'Cliente',
    nombre_sujeto: 'Estudio Norte S.L.',
    cifnif: 'B87654321',
    neto: 750,
    totaliva: 157.5,
    totalrecargo: 0,
    totalirpf: 0,
    total: 907.5,
    lines: [
      {
        referencia: 'WEB-CORP',
        descripcion: 'Web Corporativa Completa',
        cantidad: 1,
        pvpunitario: 750,
        iva: 21,
        pvptotal: 750,
      },
    ],
  });

  assert.equal(quoteSummary.topDocTitle, 'PRESUPUESTO DEL PROYECTO');
  assert.equal(quoteSummary.heroTitleLine1, 'Presupuesto del');
  assert.equal(quoteSummary.dateThirdLabel, 'VÁLIDO HASTA');
  assert.equal(quoteSummary.formattedVence, '03/01/2027');
  assert.equal(quoteSummary.projectCardLabel, 'PROPUESTA');
  assert.equal(quoteSummary.issuerCardLabel, 'EMITE');
  assert.equal(quoteSummary.isInvoice, false);
  assert.equal(quoteSummary.heroBoxLabel, 'TOTAL PRESUPUESTADO');
  assert.equal(quoteSummary.heroBoxAmount, 907.5);
  assert.equal(quoteSummary.bottomLeftTitle, 'VALIDEZ DEL PRESUPUESTO');
  assert.equal(quoteSummary.bottomRightTitle, 'CONDICIONES DE ACEPTACIÓN');

  const quotePdfText = Buffer.from(
    buildInvoicePdfBytes({
      codigo: 'PRE2026A1',
      tipodoc: 'Presupuesto',
      modulo: 'sales',
      codserie: 'A',
      fecha: '2026-12-04',
      codpago: 'TRANS',
      paymentDesc: 'Transferencia 30 días',
      editable: 1,
      subjectLabel: 'Cliente',
      nombre_sujeto: 'Estudio Norte S.L.',
      cifnif: 'B87654321',
      neto: 750,
      totaliva: 157.5,
      totalrecargo: 0,
      totalirpf: 0,
      total: 907.5,
      lines: [
        {
          referencia: 'WEB-CORP',
          descripcion: 'Web Corporativa Completa',
          cantidad: 1,
          pvpunitario: 750,
          iva: 21,
          pvptotal: 750,
        },
      ],
    })
  ).toString('latin1');
  assert.ok(quotePdfText.includes('Presupuesto del'));
  assert.ok(quotePdfText.includes('TOTAL PRESUPUESTADO'));
  assert.ok(quotePdfText.includes('CONDICIONES DE LA PROPUESTA'));
  assert.ok(quotePdfText.includes('/Im1 Do'));
  assert.ok(!quotePdfText.includes('SALDO A PAGAR'));

  const albaranSummary = computeInvoiceTemplateSummary({
    codigo: 'ALB2026A1',
    tipodoc: 'Albaran',
    modulo: 'sales',
    codserie: 'A',
    fecha: '2026-12-04',
    codpago: 'CONT',
    editable: 1,
    subjectLabel: 'Cliente',
    nombre_sujeto: 'Cliente Ejemplo',
    cifnif: '12345678Z',
    neto: 100,
    totaliva: 21,
    totalrecargo: 0,
    totalirpf: 0,
    total: 121,
    lines: [],
  });
  assert.equal(albaranSummary.heroTitleLine1, 'Albarán de');
  assert.equal(albaranSummary.heroTitleLine2, 'entrega.');
  assert.equal(albaranSummary.heroBoxLabel, 'TOTAL ALBARÁN');

  const purchaseRectInput = {
    codigo: 'PRV2026R1',
    tipodoc: 'Factura',
    modulo: 'purchase' as const,
    codserie: 'R',
    fecha: '2026-12-04',
    codpago: 'TRANS',
    subjectLabel: 'Proveedor',
    nombre_sujeto: 'DonDominio',
    cifnif: 'B07592544',
    neto: -20,
    totaliva: -4.2,
    totalrecargo: 0,
    totalirpf: 0,
    total: -24.2,
    lines: [],
  };
  const purchaseRectSummary = computeInvoiceTemplateSummary(purchaseRectInput);
  assert.equal(purchaseRectSummary.issuerCardLabel, 'RECEPTOR');
  assert.equal(purchaseRectSummary.heroTitleLine2, 'rectificativa.');
  assert.equal(purchaseRectSummary.heroBoxLabel, 'TOTAL RECTIFICADO');

  const purchasePdfText = Buffer.from(buildInvoicePdfBytes(purchaseRectInput)).toString('latin1');
  assert.ok(!purchasePdfText.includes('/Im1 Do'));
  assert.ok(!purchasePdfText.includes('/XObject'));
  assert.ok(!purchasePdfText.includes('7 0 obj'));
  const purchaseXrefMatch = purchasePdfText.match(/startxref\n(\d+)\n%%EOF/);
  assert.ok(purchaseXrefMatch);
  const purchaseXrefPos = Number(purchaseXrefMatch[1]);
  assert.equal(purchasePdfText.slice(purchaseXrefPos, purchaseXrefPos + 4), 'xref');
});
