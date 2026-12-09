import {
  KAIA_LOGO_HEIGHT,
  KAIA_LOGO_HEX_FLATE,
  KAIA_LOGO_WIDTH,
} from './kaiaLogoPdf';

export interface PdfDocumentLine {
  referencia: string;
  descripcion: string;
  cantidad: number;
  pvpunitario: number;
  dtopor?: number;
  iva: number;
  pvptotal: number;
}

export interface PdfDocumentReceipt {
  numero: number;
  importe: number;
  fecha?: string;
  vencimiento: string;
  pagado: number | boolean;
  fechapago?: string | null;
}

export interface PdfInvoiceProfile {
  bankHolder?: string;
  bankName?: string;
  bankIban?: string;
  bankAlias?: string;
  studioWeb?: string;
  studioHandle?: string;
}

export interface PdfDocumentInput {
  codigo: string;
  tipodoc: string;
  modulo?: 'sales' | 'purchase';
  codserie: string;
  fecha: string;
  codpago: string;
  paymentDesc?: string;
  operacion?: string;
  editable?: number | boolean;
  subjectLabel: string;
  nombre_sujeto: string;
  cifnif: string;
  regimenSujeto?: string;
  companyName?: string;
  companyShort?: string;
  companyCif?: string;
  companyRegimen?: string;
  companyCity?: string;
  companyCountry?: string;
  companyEmail?: string;
  companyPhone?: string;
  idasiento?: number | null;
  pagada?: number | boolean;
  invoiceProfile?: PdfInvoiceProfile;
  neto: number;
  totaliva: number;
  totalrecargo: number;
  totalirpf: number;
  totalsuplidos?: number;
  total: number;
  validezDias?: number;
  observaciones?: string;
  lines: PdfDocumentLine[];
  receipts?: PdfDocumentReceipt[];
}

export interface InvoiceTemplateSummary {
  formattedFecha: string;
  formattedVence: string;
  topDocTitle: string;
  docDisplayLabel: string;
  heroTitleLine1: string;
  heroTitleLine2: string;
  dateThirdLabel: string;
  projectCardLabel: string;
  issuerCardLabel: string;
  projectName: string;
  operacionLabel: string;
  isInvoice: boolean;
  isRectificativa: boolean;
  isPurchase: boolean;
  paidAmount: number;
  balanceDue: number;
  taxLabel: string;
  taxNetAmount: number;
  leftSectionTitle: string;
  leftSectionRows: [string, string][];
  totalDocLabel: string;
  statusRowLabel: string;
  statusRowValue: string;
  heroBoxLabel: string;
  heroBoxAmount: number;
  bottomLeftTitle: string;
  bottomLeftLine1: string;
  bottomLeftLine2: string;
  bottomRightTitle: string;
  bottomRightLines: string[];
  footerNote: string;
  paymentHistoryLines: string[];
  bankHolder: string;
  bankName: string;
  bankIban: string;
  bankAlias: string;
  studioWeb: string;
  studioHandle: string;
  studioLocation: string;
}

export function formatIsoDateDMY(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const match = String(isoDate).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return String(isoDate).trim();
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function addDaysIso(isoDate: string | null | undefined, days: number): string {
  if (!isoDate) return '';
  const match = String(isoDate).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return String(isoDate).trim();
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function getOperacionLabel(operacion?: string): string {
  switch (operacion) {
    case 'INTRA_COMMUNITY':
      return 'Intracomunitaria (AIB)';
    case 'INTRA_COMMUNITY_SERVICES':
      return 'Servicios UE (ISP)';
    case 'REVERSE_CHARGE':
      return 'Inversión Sujeto Pasivo';
    case 'EXPORT':
      return 'Exportación';
    case 'IMPORT':
      return 'Importación';
    default:
      return 'Nacional estándar';
  }
}

export function computeInvoiceTemplateSummary(doc: PdfDocumentInput): InvoiceTemplateSummary {
  const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  const receipts = doc.receipts || [];
  const total = round2(Number(doc.total || 0));
  const tipo = (doc.tipodoc || 'Factura').trim();
  const isInvoice = tipo === 'Factura';
  const isRectificativa = isInvoice && doc.codserie === 'R';
  const isPurchase = doc.modulo === 'purchase' || doc.subjectLabel.toLowerCase() === 'proveedor';
  const isEditable = doc.editable === undefined ? true : Boolean(doc.editable);

  let paidAmount = 0;
  if (isInvoice) {
    if (receipts.length > 0) {
      paidAmount = round2(
        receipts.reduce((sum, r) => sum + (r.pagado ? Number(r.importe || 0) : 0), 0)
      );
    } else if (doc.pagada) {
      paidAmount = total;
    }
  }
  const balanceDue = Math.max(0, round2(total - paidAmount));

  const validezDias = Math.max(1, Number(doc.validezDias) || 30);
  const nextUnpaid = receipts.find((r) => !r.pagado);
  const lastReceipt = receipts.length > 0 ? receipts[receipts.length - 1] : undefined;
  const rawDueDate = isInvoice
    ? nextUnpaid?.vencimiento || lastReceipt?.vencimiento || doc.fecha
    : tipo === 'Presupuesto'
      ? addDaysIso(doc.fecha, validezDias)
      : doc.fecha;

  const formattedFecha = formatIsoDateDMY(doc.fecha);
  const formattedVence = formatIsoDateDMY(rawDueDate);

  let topDocTitle = 'FACTURA DEL PROYECTO';
  let docDisplayLabel = 'Factura';
  let heroTitleLine1 = 'Factura del';
  let heroTitleLine2 = 'proyecto.';
  let dateThirdLabel = 'VENCE';
  let projectCardLabel = 'PROYECTO';

  if (tipo === 'Presupuesto') {
    topDocTitle = isPurchase ? 'SOLICITUD DE PRESUPUESTO' : 'PRESUPUESTO DEL PROYECTO';
    docDisplayLabel = 'Presupuesto';
    heroTitleLine1 = 'Presupuesto del';
    heroTitleLine2 = 'proyecto.';
    dateThirdLabel = 'VÁLIDO HASTA';
    projectCardLabel = 'PROPUESTA';
  } else if (tipo === 'Pedido') {
    topDocTitle = isPurchase ? 'PEDIDO A PROVEEDOR' : 'PEDIDO DEL PROYECTO';
    docDisplayLabel = 'Pedido';
    heroTitleLine1 = isPurchase ? 'Pedido a' : 'Pedido del';
    heroTitleLine2 = isPurchase ? 'proveedor.' : 'proyecto.';
    dateThirdLabel = 'ENTREGA EST.';
    projectCardLabel = 'PEDIDO';
  } else if (tipo === 'Albaran') {
    topDocTitle = isPurchase ? 'ALBARÁN DE COMPRA' : 'ALBARÁN DE ENTREGA';
    docDisplayLabel = 'Albarán';
    heroTitleLine1 = 'Albarán de';
    heroTitleLine2 = isPurchase ? 'recepción.' : 'entrega.';
    dateThirdLabel = 'ENTREGADO EL';
    projectCardLabel = 'ENTREGA';
  } else if (isRectificativa) {
    topDocTitle = 'FACTURA RECTIFICATIVA';
    docDisplayLabel = 'Factura Rectificativa';
    heroTitleLine1 = 'Factura';
    heroTitleLine2 = 'rectificativa.';
    dateThirdLabel = 'VENCE';
    projectCardLabel = 'RECTIFICACIÓN';
  } else if (isPurchase) {
    topDocTitle = 'FACTURA DE COMPRA';
    docDisplayLabel = 'Factura';
    heroTitleLine1 = 'Factura de';
    heroTitleLine2 = 'compra.';
    dateThirdLabel = 'VENCE';
    projectCardLabel = 'OPERACIÓN';
  }

  const issuerCardLabel = isPurchase ? 'RECEPTOR' : 'EMITE';

  const projectName =
    doc.observaciones?.trim() ||
    doc.lines[0]?.descripcion?.trim() ||
    'Servicios y desarrollo técnico';

  const taxParts: string[] = [];
  if (Number(doc.totaliva || 0) !== 0) taxParts.push(`IVA ${doc.totaliva.toFixed(2)} €`);
  if (Number(doc.totalrecargo || 0) !== 0) taxParts.push(`RE ${doc.totalrecargo.toFixed(2)} €`);
  if (Number(doc.totalirpf || 0) !== 0) taxParts.push(`IRPF -${doc.totalirpf.toFixed(2)} €`);
  if (Number(doc.totalsuplidos || 0) !== 0) taxParts.push(`Supl. ${Number(doc.totalsuplidos).toFixed(2)} €`);
  const taxLabel = taxParts.length > 0 ? taxParts.join(' · ') : 'IVA / Impuestos';
  const taxNetAmount = round2(
    Number(doc.totaliva || 0) +
      Number(doc.totalrecargo || 0) +
      Number(doc.totalsuplidos || 0) -
      Number(doc.totalirpf || 0)
  );

  const paymentHistoryLines =
    isInvoice && receipts.length > 0
      ? receipts.map((r) => {
          const pct = total > 0 ? Math.round((Number(r.importe || 0) / total) * 100) : 0;
          const dateShown = formatIsoDateDMY(r.pagado && r.fechapago ? r.fechapago : r.vencimiento);
          const status = r.pagado ? 'Pagado' : 'Pendiente';
          return `Plazo #${r.numero} [${pct}%] · ${dateShown} · ${Number(r.importe || 0).toFixed(2)} € (${status})`;
        })
      : isInvoice
        ? [
            doc.pagada
              ? `Total [100%] · ${formattedFecha} · ${total.toFixed(2)} € (Pagado)`
              : `Pendiente de liquidación · Vence ${formattedVence} · ${total.toFixed(2)} €`,
          ]
        : [];

  const companyName = doc.companyName || 'FacturaScripts ERP';
  const companyShort = doc.companyShort || companyName.slice(0, 18);
  const companyCity = doc.companyCity || 'Madrid';
  const companyCountry = doc.companyCountry || 'ESP';
  const bankHolder = doc.invoiceProfile?.bankHolder || companyName;
  const bankName = doc.invoiceProfile?.bankName || 'Transferencia Bancaria SEPA';
  const bankIban = doc.invoiceProfile?.bankIban || 'ES91 2100 0418 4502 0005 1332';
  const bankAlias = doc.invoiceProfile?.bankAlias || doc.codigo;
  const paymentDesc = doc.paymentDesc || doc.codpago;
  const operacionLabel = getOperacionLabel(doc.operacion);

  let leftSectionTitle = 'DATOS PARA TRANSFERIR';
  let leftSectionRows: [string, string][] = [
    ['TITULAR', bankHolder],
    ['BANCO', bankName],
    ['IBAN / CTA.', bankIban],
    ['ALIAS / REF.', bankAlias],
  ];

  if (tipo === 'Presupuesto') {
    leftSectionTitle = 'CONDICIONES DE LA PROPUESTA';
    leftSectionRows = [
      ['FORMA PAGO', paymentDesc],
      ['VALIDEZ', `Hasta el ${formattedVence} (${validezDias} días)`],
      ['TITULAR', bankHolder],
      ['IBAN / CTA.', bankIban],
    ];
  } else if (tipo === 'Pedido') {
    leftSectionTitle = 'CONDICIONES DEL PEDIDO';
    leftSectionRows = [
      ['FORMA PAGO', paymentDesc],
      ['ESTADO', isEditable ? 'En curso / Pendiente' : 'Procesado / Facturado'],
      ['OPERACIÓN', operacionLabel],
      ['REFERENCIA', doc.codigo],
    ];
  } else if (tipo === 'Albaran') {
    leftSectionTitle = 'DATOS DE ENTREGA';
    leftSectionRows = [
      ['ENTREGA', formattedFecha],
      ['ESTADO', isEditable ? 'Pendiente de facturar' : 'Agrupado en factura'],
      ['OPERACIÓN', operacionLabel],
      ['REFERENCIA', doc.codigo],
    ];
  } else if (isPurchase) {
    leftSectionTitle = 'DATOS DE PAGO A PROVEEDOR';
    leftSectionRows = [
      ['PROVEEDOR', doc.nombre_sujeto],
      ['FORMA PAGO', paymentDesc],
      ['OPERACIÓN', operacionLabel],
      ['REFERENCIA', doc.codigo],
    ];
  }

  let totalDocLabel = 'Total documento';
  let statusRowLabel = 'Estado';
  let statusRowValue = '';
  let heroBoxLabel = 'SALDO A PAGAR';
  let heroBoxAmount = balanceDue;

  if (tipo === 'Presupuesto') {
    totalDocLabel = 'Total presupuesto';
    statusRowLabel = 'Estado propuesta';
    statusRowValue = isEditable ? 'Pendiente de aceptación' : 'Aceptado y facturado';
    heroBoxLabel = 'TOTAL PRESUPUESTADO';
    heroBoxAmount = total;
  } else if (tipo === 'Pedido') {
    totalDocLabel = 'Total pedido';
    statusRowLabel = 'Estado pedido';
    statusRowValue = isEditable ? 'En curso' : 'Facturado';
    heroBoxLabel = 'TOTAL DEL PEDIDO';
    heroBoxAmount = total;
  } else if (tipo === 'Albaran') {
    totalDocLabel = 'Total albarán';
    statusRowLabel = 'Facturación';
    statusRowValue = isEditable ? 'Pendiente de facturar' : 'Facturado';
    heroBoxLabel = 'TOTAL ALBARÁN';
    heroBoxAmount = total;
  } else if (isRectificativa) {
    totalDocLabel = 'Total rectificado';
    heroBoxLabel = 'TOTAL RECTIFICADO';
    heroBoxAmount = total;
  }

  let bottomLeftTitle = 'COMPROBANTE FISCAL ASOCIADO';
  let bottomLeftLine1 = `${doc.tipodoc.toUpperCase()} ${doc.codigo} · Serie ${doc.codserie}`;
  let bottomLeftLine2 = `Operación: ${operacionLabel}${doc.idasiento ? ` · Asiento #${doc.idasiento}` : ''}`;

  let bottomRightTitle = 'HISTORIAL DE PAGOS';
  let bottomRightLines = paymentHistoryLines;

  let footerNote =
    'Este documento detalla el trabajo realizado y el estado de los pagos. ¡Gracias por confiar en nuestro trabajo!';

  if (tipo === 'Presupuesto') {
    bottomLeftTitle = 'VALIDEZ DEL PRESUPUESTO';
    bottomLeftLine1 = `PRESUPUESTO ${doc.codigo} · Serie ${doc.codserie}`;
    bottomLeftLine2 = `Válido hasta ${formattedVence} · Operación: ${operacionLabel}`;
    bottomRightTitle = 'CONDICIONES DE ACEPTACIÓN';
    bottomRightLines = [
      `Forma de pago prevista: ${paymentDesc}`,
      isEditable
        ? 'Pendiente de aprobación · Sin validez fiscal hasta emisión de factura.'
        : 'Propuesta aceptada y convertida al siguiente documento.',
    ];
    footerNote =
      'Esta propuesta detalla el alcance, conceptos e importes estimados. No sustituye a una factura fiscal.';
  } else if (tipo === 'Pedido') {
    bottomLeftTitle = 'REFERENCIA DEL PEDIDO';
    bottomLeftLine1 = `PEDIDO ${doc.codigo} · Serie ${doc.codserie}`;
    bottomLeftLine2 = `Operación: ${operacionLabel}`;
    bottomRightTitle = 'SEGUIMIENTO DEL PEDIDO';
    bottomRightLines = [
      `Condiciones acordadas: ${paymentDesc}`,
      isEditable ? 'Listo para generar albarán o emitir factura.' : 'Pedido procesado y facturado.',
    ];
    footerNote =
      'Este documento confirma el pedido registrado y las condiciones comerciales acordadas.';
  } else if (tipo === 'Albaran') {
    bottomLeftTitle = 'DOCUMENTO DE ENTREGA (ALBARÁN)';
    bottomLeftLine1 = `ALBARÁN ${doc.codigo} · Serie ${doc.codserie}`;
    bottomLeftLine2 = `Operación: ${operacionLabel}`;
    bottomRightTitle = 'ESTADO DE ENTREGA Y FACTURACIÓN';
    bottomRightLines = [
      `Entrega registrada el ${formattedFecha}`,
      isEditable ? 'Pendiente de emitir factura definitiva.' : 'Albarán agrupado en factura.',
    ];
    footerNote =
      'Este albarán acredita la entrega de los conceptos detallados. Documento previo a la facturación.';
  } else if (isRectificativa) {
    bottomLeftTitle = 'COMPROBANTE FISCAL RECTIFICATIVO';
    bottomLeftLine1 = `FACTURA RECTIFICATIVA ${doc.codigo} · Serie ${doc.codserie}`;
    bottomRightTitle = 'HISTORIAL DE ABONO / PAGOS';
    footerNote =
      'Esta factura rectificativa ajusta los importes conforme a la normativa fiscal vigente.';
  }

  return {
    formattedFecha,
    formattedVence,
    topDocTitle,
    docDisplayLabel,
    heroTitleLine1,
    heroTitleLine2,
    dateThirdLabel,
    projectCardLabel,
    issuerCardLabel,
    projectName,
    operacionLabel,
    isInvoice,
    isRectificativa,
    isPurchase,
    paidAmount,
    balanceDue,
    taxLabel,
    taxNetAmount,
    leftSectionTitle,
    leftSectionRows,
    totalDocLabel,
    statusRowLabel,
    statusRowValue,
    heroBoxLabel,
    heroBoxAmount,
    bottomLeftTitle,
    bottomLeftLine1,
    bottomLeftLine2,
    bottomRightTitle,
    bottomRightLines,
    footerNote,
    paymentHistoryLines,
    bankHolder,
    bankName,
    bankIban,
    bankAlias,
    studioWeb:
      doc.invoiceProfile?.studioWeb ||
      (doc.companyEmail ? doc.companyEmail.split('@')[1] || 'groupkaia.com' : 'groupkaia.com'),
    studioHandle:
      doc.invoiceProfile?.studioHandle ||
      `@${companyShort.toLowerCase().replace(/[^a-z0-9]/g, '') || 'estudio'}`,
    studioLocation: `${companyCity}, ${companyCountry}`.toUpperCase(),
  };
}

function toWinAnsiBytes(text: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code === 0x20ac) {
      bytes.push(0x80); // €
    } else if (code === 0x2013) {
      bytes.push(0x96); // –
    } else if (code === 0x2014) {
      bytes.push(0x97); // —
    } else if (code >= 0x20 && code <= 0xff) {
      bytes.push(code);
    } else {
      bytes.push(0x3f);
    }
  }
  return bytes;
}

function escapePdfText(text: string): string {
  const sanitized = text.replace(/\r?\n/g, ' ').trim();
  const bytes = toWinAnsiBytes(sanitized);
  let out = '';
  for (const b of bytes) {
    if (b === 0x28 || b === 0x29 || b === 0x5c) {
      out += `\\${String.fromCharCode(b)}`;
    } else if (b >= 0x20 && b <= 0x7e) {
      out += String.fromCharCode(b);
    } else {
      out += `\\${b.toString(8).padStart(3, '0')}`;
    }
  }
  return out;
}

function truncateText(text: string, maxLen: number): string {
  const clean = text.replace(/\r?\n/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(0, maxLen - 3))}...`;
}

function estimatePdfTextWidth(text: string, size: number, bold = false): number {
  let units = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if ('iIl|!.,:; '.includes(ch)) units += 0.28;
    else if ('mwMW@'.includes(ch)) units += 0.84;
    else if (ch >= 'A' && ch <= 'Z') units += 0.67;
    else if (ch >= '0' && ch <= '9') units += 0.56;
    else if (ch === '€' || ch === '$') units += 0.56;
    else units += 0.5;
  }
  return units * size * (bold ? 1.05 : 1.0);
}

function stringToLatin1Bytes(str: string): Uint8Array {
  const arr = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i += 1) {
    arr[i] = str.charCodeAt(i) & 0xff;
  }
  return arr;
}

export function buildInvoicePdfBytes(doc: PdfDocumentInput): Uint8Array {
  const ops: string[] = [];
  const summary = computeInvoiceTemplateSummary(doc);
  const companyName = doc.companyName || 'FacturaScripts ERP';
  const companyCif = doc.companyCif || 'B12345674';
  const companyRegimen = doc.companyRegimen || 'General';
  const companyPhone = doc.companyPhone || '910 000 000';

  const setColorRgb = (r: number, g: number, b: number) => {
    ops.push(`${r} ${g} ${b} rg`);
  };

  const setStrokeRgb = (r: number, g: number, b: number) => {
    ops.push(`${r} ${g} ${b} RG`);
  };

  const drawText = (x: number, y: number, text: string, size = 10, bold = false) => {
    const font = bold ? 'F2' : 'F1';
    ops.push(`BT /${font} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdfText(text)}) Tj ET`);
  };

  const drawRightText = (rightX: number, y: number, text: string, size = 10, bold = false) => {
    const w = estimatePdfTextWidth(text, size, bold);
    drawText(rightX - w, y, text, size, bold);
  };

  const drawCenterText = (centerX: number, y: number, text: string, size = 10, bold = false) => {
    const w = estimatePdfTextWidth(text, size, bold);
    drawText(centerX - w / 2, y, text, size, bold);
  };

  const drawLine = (x1: number, y1: number, x2: number, y2: number, width = 0.6) => {
    ops.push(`${width} w ${x1} ${y1} m ${x2} ${y2} l S`);
  };

  const fillRect = (x: number, y: number, w: number, h: number, r: number, g: number, b: number) => {
    ops.push(`${r} ${g} ${b} rg ${x} ${y} ${w} ${h} re f`);
  };

  // 1. Top Utility Header Row (3 columns)
  setColorRgb(0.14, 0.14, 0.14);
  drawText(42, 796, truncateText(companyName.toUpperCase(), 28), 8, true);
  setColorRgb(0.43, 0.44, 0.45);
  drawCenterText(297.5, 796, summary.topDocTitle, 8, false);
  drawRightText(553, 796, '01 / 01', 8, false);

  // 2. Studio Logo (top-left, solo Ventas) + Studio Location (top-right)
  setColorRgb(0.43, 0.44, 0.45);
  drawRightText(553, 768, summary.studioLocation, 8, true);

  if (!summary.isPurchase) {
    const logoDrawW = 148;
    const logoDrawH = Number(((logoDrawW * KAIA_LOGO_HEIGHT) / KAIA_LOGO_WIDTH).toFixed(2));
    ops.push(`q ${logoDrawW} 0 0 ${logoDrawH} 42 742 cm /Im1 Do Q`);
  }

  // 3. Giant Editorial Title (left) + Hairline Number/Dates Table (right)
  setColorRgb(0.067, 0.067, 0.067);
  drawText(42, 682, summary.heroTitleLine1, 29, true);
  drawText(42, 651, summary.heroTitleLine2, 29, true);

  setStrokeRgb(0.84, 0.83, 0.83);
  setColorRgb(0.43, 0.44, 0.45);
  drawText(340, 697, 'N°', 8, false);
  setColorRgb(0.067, 0.067, 0.067);
  drawRightText(553, 697, doc.codigo, 10, true);
  drawLine(340, 689, 553, 689, 0.6);

  setColorRgb(0.43, 0.44, 0.45);
  drawText(340, 673, 'FECHA', 8, false);
  setColorRgb(0.067, 0.067, 0.067);
  drawRightText(553, 673, summary.formattedFecha, 10, true);
  drawLine(340, 665, 553, 665, 0.6);

  setColorRgb(0.43, 0.44, 0.45);
  drawText(340, 649, summary.dateThirdLabel, 8, false);
  setColorRgb(0.067, 0.067, 0.067);
  drawRightText(553, 649, summary.formattedVence, 10, true);
  drawLine(340, 641, 553, 641, 0.6);

  // 4. Three Gray Metadata Cards (CLIENTE/PROVEEDOR | PROYECTO/PROPUESTA | EMITE/RECEPTOR)
  const cardY = 532;
  const cardH = 84;
  const cardW = 163.5;
  const cardXs = [42, 215.75, 389.5];

  for (const cx of cardXs) {
    fillRect(cx, cardY, cardW, cardH, 0.955, 0.955, 0.955);
  }

  // Card 1: CLIENTE / PROVEEDOR
  setColorRgb(0.43, 0.44, 0.45);
  drawText(54, 597, doc.subjectLabel.toUpperCase(), 7.5, true);
  setColorRgb(0.067, 0.067, 0.067);
  drawText(54, 581, truncateText(doc.nombre_sujeto, 25), 9, true);
  setColorRgb(0.14, 0.14, 0.14);
  drawText(54, 567, `CIF / NIF ${doc.cifnif || '—'}`, 8, false);
  setColorRgb(0.43, 0.44, 0.45);
  drawText(54, 553, truncateText(`Régimen ${doc.regimenSujeto || 'General'}`, 26), 8, false);

  // Card 2: PROYECTO / PROPUESTA / PEDIDO / ENTREGA
  setColorRgb(0.43, 0.44, 0.45);
  drawText(227.75, 597, summary.projectCardLabel, 7.5, true);
  setColorRgb(0.067, 0.067, 0.067);
  drawText(227.75, 581, truncateText(summary.projectName, 25), 9, true);
  setColorRgb(0.14, 0.14, 0.14);
  drawText(227.75, 567, truncateText(`${summary.docDisplayLabel} ${doc.codigo} · Serie ${doc.codserie}`, 27), 8, false);
  setColorRgb(0.43, 0.44, 0.45);
  drawText(227.75, 553, truncateText(`${doc.paymentDesc || doc.codpago} · ${summary.operacionLabel}`, 27), 8, false);

  // Card 3: EMITE / RECEPTOR
  setColorRgb(0.43, 0.44, 0.45);
  drawText(401.5, 597, summary.issuerCardLabel, 7.5, true);
  setColorRgb(0.067, 0.067, 0.067);
  drawText(401.5, 581, truncateText(companyName, 25), 9, true);
  setColorRgb(0.14, 0.14, 0.14);
  drawText(401.5, 567, `CIF / NIF ${companyCif}`, 8, false);
  setColorRgb(0.43, 0.44, 0.45);
  drawText(401.5, 553, truncateText(`Régimen ${companyRegimen}`, 26), 8, false);

  // 5. Hairline 5-Column Items Table
  setColorRgb(0.43, 0.44, 0.45);
  drawText(42, 502, 'CONCEPTO', 7.5, true);
  drawText(152, 502, 'DETALLE', 7.5, true);
  drawRightText(400, 502, 'CANT.', 7.5, true);
  drawRightText(476, 502, 'PRECIO', 7.5, true);
  drawRightText(553, 502, 'SUBTOTAL', 7.5, true);

  setStrokeRgb(0.067, 0.067, 0.067);
  drawLine(42, 493, 553, 493, 0.9);

  let y = 474;
  const maxLines = doc.lines.length > 9 ? 11 : 9;
  const lineStep = doc.lines.length > 9 ? 19 : 22;
  const visibleLines = doc.lines.slice(0, maxLines);

  for (const line of visibleLines) {
    setColorRgb(0.067, 0.067, 0.067);
    drawText(42, y, truncateText(line.referencia || 'SERVICIO', 16), 8.5, true);

    const dtoPart = line.dtopor && line.dtopor > 0 ? ` · Dto ${line.dtopor}%` : '';
    const detailTxt = `${line.descripcion || '—'}${dtoPart} (IVA ${line.iva}%)`;
    setColorRgb(0.18, 0.18, 0.18);
    drawText(152, y, truncateText(detailTxt, 40), 8.5, false);

    setColorRgb(0.14, 0.14, 0.14);
    drawRightText(400, y, String(line.cantidad), 8.5, false);
    drawRightText(476, y, `${Number(line.pvpunitario).toFixed(2)} €`, 8.5, false);
    setColorRgb(0.067, 0.067, 0.067);
    drawRightText(553, y, `${Number(line.pvptotal).toFixed(2)} €`, 8.5, true);

    setStrokeRgb(0.88, 0.88, 0.88);
    drawLine(42, y - 7, 553, y - 7, 0.4);
    y -= lineStep;
  }

  if (doc.lines.length > maxLines) {
    setColorRgb(0.43, 0.44, 0.45);
    drawText(42, y, `... (+${doc.lines.length - maxLines} conceptos adicionales)`, 8, false);
    y -= 18;
  }

  // 6. Lower Split: Transfer Info (left) + Totals & Solid Black "SALDO A PAGAR" Box (right)
  const splitTop = Math.min(256, Math.max(226, y - 14));

  // Left: Contextual payment/delivery conditions
  setColorRgb(0.067, 0.067, 0.067);
  drawText(42, splitTop, summary.leftSectionTitle, 8, true);

  summary.leftSectionRows.forEach(([lbl, val], idx) => {
    const ry = splitTop - 18 - idx * 16;
    setColorRgb(0.43, 0.44, 0.45);
    drawText(42, ry, lbl, 7.5, true);
    setColorRgb(0.14, 0.14, 0.14);
    drawText(112, ry, truncateText(val, 34), 8.5, false);
  });

  // Right: Subtotal, Tax, Total, Status/Paid + Hero Black Box
  setColorRgb(0.43, 0.44, 0.45);
  drawText(328, splitTop, 'Subtotal (Base imp.)', 8.5, false);
  setColorRgb(0.14, 0.14, 0.14);
  drawRightText(553, splitTop, `${doc.neto.toFixed(2)} €`, 8.5, false);

  setColorRgb(0.43, 0.44, 0.45);
  drawText(328, splitTop - 15, truncateText(summary.taxLabel, 28), 8.5, false);
  setColorRgb(0.14, 0.14, 0.14);
  const taxSign = summary.taxNetAmount < 0 ? '-' : '';
  drawRightText(553, splitTop - 15, `${taxSign}${Math.abs(summary.taxNetAmount).toFixed(2)} €`, 8.5, false);

  setColorRgb(0.43, 0.44, 0.45);
  drawText(328, splitTop - 30, summary.totalDocLabel, 8.5, false);
  setColorRgb(0.067, 0.067, 0.067);
  drawRightText(553, splitTop - 30, `${doc.total.toFixed(2)} €`, 8.5, true);

  if (summary.isInvoice) {
    setColorRgb(0.43, 0.44, 0.45);
    drawText(328, splitTop - 45, 'Pagos recibidos', 8.5, false);
    setColorRgb(0.14, 0.14, 0.14);
    drawRightText(553, splitTop - 45, `- ${summary.paidAmount.toFixed(2)} €`, 8.5, false);
  } else {
    setColorRgb(0.43, 0.44, 0.45);
    drawText(328, splitTop - 45, summary.statusRowLabel, 8.5, false);
    setColorRgb(0.14, 0.14, 0.14);
    drawRightText(553, splitTop - 45, truncateText(summary.statusRowValue, 24), 8.5, false);
  }

  // Solid Jet Black Hero Box
  fillRect(328, splitTop - 104, 225, 48, 0.067, 0.067, 0.067);
  setColorRgb(0.83, 0.83, 0.83);
  drawText(340, splitTop - 71, summary.heroBoxLabel, 7.5, true);
  setColorRgb(1, 1, 1);
  drawRightText(541, splitTop - 94, `${summary.heroBoxAmount.toFixed(2)} €`, 19, true);

  // 7. Bottom Solid Rule + Contextual Fiscal/Scope Reference & Conditions/History
  setStrokeRgb(0.067, 0.067, 0.067);
  drawLine(42, 128, 553, 128, 0.9);

  setColorRgb(0.067, 0.067, 0.067);
  drawText(42, 111, summary.bottomLeftTitle, 7.5, true);
  setColorRgb(0.32, 0.32, 0.32);
  drawText(42, 97, truncateText(summary.bottomLeftLine1, 48), 8, false);
  drawText(42, 84, truncateText(summary.bottomLeftLine2, 48), 8, false);

  setColorRgb(0.067, 0.067, 0.067);
  drawText(328, 111, summary.bottomRightTitle, 7.5, true);
  setColorRgb(0.32, 0.32, 0.32);
  summary.bottomRightLines.slice(0, 2).forEach((line, idx) => {
    drawText(328, 97 - idx * 13, truncateText(line, 44), 8, false);
  });

  // 8. Footer Closing Note & Studio Contact Bar
  setColorRgb(0.43, 0.44, 0.45);
  drawText(42, 54, truncateText(summary.footerNote, 102), 7.5, false);
  drawText(42, 34, `[${summary.studioWeb}]   [${summary.studioHandle}]   [${companyPhone}]`, 7.5, false);

  const streamContent = ops.join('\n');
  const streamBytes = stringToLatin1Bytes(streamContent);

  const pageXObject = !summary.isPurchase ? ' /XObject << /Im1 7 0 R >>' : '';
  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >>${pageXObject} >> /Contents 6 0 R >>\nendobj\n`,
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
    `6 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  if (!summary.isPurchase) {
    objects.push(
      `7 0 obj\n<< /Type /XObject /Subtype /Image /Width ${KAIA_LOGO_WIDTH} /Height ${KAIA_LOGO_HEIGHT} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter [/ASCIIHexDecode /FlateDecode] /Length ${KAIA_LOGO_HEX_FLATE.length} >>\nstream\n${KAIA_LOGO_HEX_FLATE}\nendstream\nendobj\n`
    );
  }

  const header = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets: number[] = [0];
  let cursor = header.length;

  for (const obj of objects) {
    offsets.push(cursor);
    cursor += obj.length;
  }

  const xrefStart = cursor;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`];
  for (let i = 1; i <= objects.length; i += 1) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }

  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  const fullPdf = header + objects.join('') + xrefLines.join('') + trailer;
  return stringToLatin1Bytes(fullPdf);
}

export interface KaiaQuotePdfSource {
  tunombre: string;
  tucontacto: string;
  tarifa: number;
  iva: number;
  cliente: string;
  sector: string;
  objetivo: string;
  tipo: string;
  fecha: string;
  numpres: string;
  validez: number;
  mostrarHoras: 'si' | 'no';
  pago: string;
  services: Array<{ id: string; name: string; checked: boolean; hours: number }>;
  extras: Array<{ id: string; name: string; checked: boolean; price: number }>;
}

export interface KaiaQuotePdfTotals {
  subtotal: number;
  descuentoPct: number;
  descuento: number;
  baseImponible: number;
  ivaPct: number;
  iva: number;
  total: number;
}

export function buildKaiaQuotePdfDocumentInput(
  input: KaiaQuotePdfSource,
  totals: KaiaQuotePdfTotals,
  options?: { codigoOverride?: string; cifnif?: string; ciudad?: string }
): PdfDocumentInput {
  const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  const showHours = input.mostrarHoras === 'si';
  const [emisorNom] = (input.tunombre || 'GroupKaia — Diseño y Webs').split('—');
  const contacts = (input.tucontacto || '')
    .split('·')
    .map((c) => c.trim())
    .filter(Boolean);
  const emailContact = contacts.find((c) => c.includes('@')) || 'hola@groupkaia.es';
  const phoneContact = contacts.find((c) => /\d{5,}/.test(c)) || '910 000 000';
  const studioWeb = emailContact.includes('@') ? emailContact.split('@')[1] || 'groupkaia.com' : 'groupkaia.com';
  const companyClean = (emisorNom || 'GroupKaia').trim();
  const studioHandle = `@${companyClean.toLowerCase().replace(/[^a-z0-9]/g, '') || 'groupkaia'}`;

  const tariff = Number(input.tarifa) || 0;
  const discountFactor = 1 - (Number(totals.descuentoPct) || 0) / 100;
  const checkedServices = input.services.filter((s) => s.checked && s.hours > 0);
  const checkedExtras = input.extras.filter((e) => e.checked && e.price > 0);

  const lines: PdfDocumentLine[] = [
    ...checkedServices.map((s) => {
      const lineSubtotal = round2(s.hours * tariff);
      return {
        referencia: `SRV-${s.id.toUpperCase().slice(0, 8)}`,
        descripcion: s.name,
        cantidad: showHours ? s.hours : 1,
        pvpunitario: showHours ? tariff : lineSubtotal,
        dtopor: totals.descuentoPct > 0 ? totals.descuentoPct : 0,
        iva: Number(input.iva) || 0,
        pvptotal: round2(lineSubtotal * discountFactor),
      };
    }),
    ...checkedExtras.map((ex, idx) => ({
      referencia: `EXT-${String(idx + 1).padStart(2, '0')}`,
      descripcion: ex.name,
      cantidad: 1,
      pvpunitario: ex.price,
      dtopor: totals.descuentoPct > 0 ? totals.descuentoPct : 0,
      iva: Number(input.iva) || 0,
      pvptotal: round2(ex.price * discountFactor),
    })),
  ];

  const codigo = (options?.codigoOverride || input.numpres || 'PRESUPUESTO').trim();

  return {
    codigo,
    tipodoc: 'Presupuesto',
    modulo: 'sales',
    codserie: 'A',
    fecha: input.fecha,
    validezDias: Math.max(1, Number(input.validez) || 30),
    codpago: 'CONT',
    paymentDesc: input.pago || '40/40/20',
    operacion: 'NATIONAL',
    editable: 1,
    subjectLabel: 'Cliente',
    nombre_sujeto: input.cliente.trim() || 'Cliente pendiente',
    cifnif: options?.cifnif || '—',
    regimenSujeto: input.sector.trim() || 'General',
    companyName: companyClean,
    companyShort: companyClean,
    companyCif: 'B87654321',
    companyRegimen: 'General',
    companyCity: options?.ciudad || 'Madrid',
    companyCountry: 'ESP',
    companyEmail: emailContact,
    companyPhone: phoneContact,
    invoiceProfile: {
      studioWeb,
      studioHandle,
    },
    neto: totals.baseImponible,
    totaliva: totals.iva,
    totalrecargo: 0,
    totalirpf: 0,
    total: totals.total,
    observaciones: input.tipo || input.objetivo || 'Propuesta web y estudio digital',
    lines,
  };
}

export function downloadDocumentPdf(doc: PdfDocumentInput, fileName?: string): void {
  const bytes = buildInvoicePdfBytes(doc);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName || `${doc.codigo}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
