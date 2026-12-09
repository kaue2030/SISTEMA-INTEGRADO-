/**
 * Implementación pura en TypeScript de las fórmulas verificadas en FacturaScripts CORE 2026.72:
 * - Core/Lib/Calculator.php
 * - Core/Mod/CalculatorModSpain.php
 * - Core/Model/Base/BusinessDocument.php
 * - Core/Model/Tarifa.php
 * - Core/Model/Variante.php
 * - Core/Model/Stock.php
 * - Core/Lib/ReceiptGenerator.php
 * - Core/Lib/FiscalNumberValidator.php
 */

export type TaxMethod = 'classic' | 'price-adjusted';
export type DocumentKind = 'sales' | 'purchase';
export type RegimenIVA =
  | 'General'
  | 'Recargo'
  | 'BienesUsados'
  | 'AgenciaViajes'
  | 'Oro'
  | 'Agrario';

export type InvoiceOperation =
  | 'NONE'
  | 'INTRA_COMMUNITY'
  | 'INTRA_COMMUNITY_SERVICES'
  | 'REVERSE_CHARGE'
  | 'EXPORT'
  | 'IMPORT';

export type ProductType = 'normal' | 'second-hand' | 'travel';

export interface CalcLineInput {
  id: string;
  referencia: string;
  cantidad: number;
  pvpunitario: number;
  coste: number;
  dtopor: number;
  dtopor2: number;
  iva: number;
  recargo: number;
  irpf: number;
  suplido: boolean;
  productType: ProductType;
  fixedTax?: boolean;
  excepcioniva?: '' | 'E2' | 'E3' | 'E4' | 'E5' | 'E6' | 'E7';
}

export interface CalcDocumentInput {
  kind: DocumentKind;
  isSpanishCompany: boolean;
  companyRegimen: RegimenIVA;
  subjectRegimen: RegimenIVA;
  operacion: InvoiceOperation;
  serieTipo: 'A' | 'R';
  dtopor1: number;
  dtopor2: number;
  tasaconv: number;
  taxMethod: TaxMethod;
  decimals?: number;
  lines: CalcLineInput[];
}

export interface IvaBucket {
  key: string;
  iva: number;
  recargo: number;
  neto: number;
  netosindto: number;
  totaliva: number;
  totalrecargo: number;
}

export interface RetentionBucket {
  irpf: number;
  neto: number;
  totalirpf: number;
}

export interface CalculatedLineResult {
  id: string;
  referencia: string;
  pvpsindto: number;
  pvptotal: number;
  docNeto: number;
  effectiveIva: number;
  effectiveRecargo: number;
  totalCoste: number;
}

export interface CalcDocumentResult {
  euDiscount: number;
  lines: CalculatedLineResult[];
  ivaBuckets: IvaBucket[];
  retentionBuckets: RetentionBucket[];
  neto: number;
  netosindto: number;
  totaliva: number;
  totalrecargo: number;
  irpfMax: number;
  totalirpf: number;
  totalsuplidos: number;
  totalcoste: number;
  totalbeneficio: number;
  total: number;
  totaleuros: number;
}

export function fsRound(value: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  // Evita imprecisión binaria IEEE-754 en multiplicaciones de coma flotante (ej. 1.005 * 100)
  return Math.round((value + Number.EPSILON * Math.sign(value)) * factor) / factor;
}

/**
 * Core/Model/Base/BusinessDocument.php (líneas 305-313)
 */
export function getEUDiscount(dtopor1: number, dtopor2: number): number {
  return ((100 - dtopor1) / 100) * ((100 - dtopor2) / 100);
}

/**
 * Core/Lib/Calculator.php (líneas 134-162, 246-276, 537-561)
 * + Core/Mod/CalculatorModSpain.php (líneas 43-380)
 */
export function calculateDocument(doc: CalcDocumentInput): CalcDocumentResult {
  const decimals = doc.decimals ?? 2;
  const euDiscount = getEUDiscount(doc.dtopor1, doc.dtopor2);

  let neto = 0;
  let netosindto = 0;
  let totaliva = 0;
  let totalrecargo = 0;
  let irpfMax = 0;
  let totalirpf = 0;
  let totalsuplidos = 0;
  let totalcoste = 0;

  const ivaMap = new Map<string, IvaBucket>();
  const retMap = new Map<number, RetentionBucket>();
  const lineResults: CalculatedLineResult[] = [];

  const ensureIvaBucket = (iva: number, recargo: number): IvaBucket => {
    const key = `${iva}|${recargo}`;
    let bucket = ivaMap.get(key);
    if (!bucket) {
      bucket = {
        key,
        iva,
        recargo,
        neto: 0,
        netosindto: 0,
        totaliva: 0,
        totalrecargo: 0,
      };
      ivaMap.set(key, bucket);
    }
    return bucket;
  };

  for (const rawLine of doc.lines) {
    // 1. calculateLine (Core/Lib/Calculator.php:134-162)
    const pvpsindto = rawLine.cantidad * rawLine.pvpunitario;
    const pvptotal = pvpsindto * ((100 - rawLine.dtopor) / 100) * ((100 - rawLine.dtopor2) / 100);

    let effectiveIva = rawLine.iva;
    let effectiveRecargo = rawLine.recargo;

    // 2. Reglas de CalculatorModSpain::apply / calculateLine
    if (doc.isSpanishCompany) {
      const esExencionDestino = rawLine.excepcioniva === 'E3' || rawLine.excepcioniva === 'E4';
      if (esExencionDestino) {
        effectiveIva = 0;
        effectiveRecargo = 0;
      } else if (doc.operacion === 'INTRA_COMMUNITY' || doc.operacion === 'INTRA_COMMUNITY_SERVICES' || doc.operacion === 'REVERSE_CHARGE') {
        if (doc.kind === 'sales') {
          effectiveIva = 0;
          effectiveRecargo = 0;
        } else {
          // En compras AIB/ISP se conserva effectiveIva en la línea para contabilidad, pero recargo=0
          effectiveRecargo = 0;
        }
      } else if (doc.kind === 'sales' && doc.operacion === 'EXPORT') {
        effectiveIva = 0;
        effectiveRecargo = 0;
      } else if (doc.kind === 'purchase' && doc.operacion === 'IMPORT') {
        effectiveIva = 0;
        effectiveRecargo = 0;
      } else if (doc.subjectRegimen === 'Oro') {
        effectiveIva = 0;
        effectiveRecargo = 0;
      } else if (doc.kind === 'purchase' && doc.subjectRegimen === 'Agrario') {
        effectiveRecargo = 0;
      } else if (doc.kind === 'purchase' && doc.companyRegimen === 'BienesUsados' && rawLine.productType === 'second-hand') {
        effectiveIva = 0;
        effectiveRecargo = 0;
      }

      if (effectiveRecargo > 0) {
        const applyRecargo =
          (doc.kind === 'sales' && doc.subjectRegimen === 'Recargo') ||
          (doc.kind === 'purchase' && (doc.companyRegimen === 'Recargo' || doc.subjectRegimen === 'Recargo'));
        if (!applyRecargo) {
          effectiveRecargo = 0;
        }
      }
    }

    const lineCoste = rawLine.cantidad * rawLine.coste;
    totalcoste += lineCoste;

    const pvpTotal = pvptotal * euDiscount;

    lineResults.push({
      id: rawLine.id,
      referencia: rawLine.referencia,
      pvpsindto,
      pvptotal,
      docNeto: pvpTotal,
      effectiveIva,
      effectiveRecargo,
      totalCoste: lineCoste,
    });

    if (pvptotal === 0) {
      continue;
    }

    if (rawLine.suplido) {
      totalsuplidos += pvpTotal;
      continue;
    }

    // IRPF
    irpfMax = Math.max(irpfMax, rawLine.irpf);
    const lineIrpf = (pvpTotal * rawLine.irpf) / 100;
    totalirpf += lineIrpf;
    if (rawLine.irpf > 0) {
      const existingRet = retMap.get(rawLine.irpf) ?? {
        irpf: rawLine.irpf,
        neto: 0,
        totalirpf: 0,
      };
      existingRet.neto += pvpTotal;
      existingRet.totalirpf += lineIrpf;
      retMap.set(rawLine.irpf, existingRet);
    }

    // REBU / Agencia de viajes en CalculatorModSpain (solo ventas)
    const isUsedGoodsSale =
      doc.isSpanishCompany &&
      doc.kind === 'sales' &&
      doc.companyRegimen === 'BienesUsados' &&
      rawLine.productType === 'second-hand';

    const isTravelSale =
      doc.isSpanishCompany &&
      doc.kind === 'sales' &&
      doc.companyRegimen === 'AgenciaViajes' &&
      rawLine.productType === 'travel';

    if (isUsedGoodsSale || isTravelSale) {
      const bucket0 = ensureIvaBucket(0, 0);
      bucket0.neto += lineCoste;
      bucket0.netosindto += lineCoste;

      const margin = pvpTotal - lineCoste;
      const bucketMargin = ensureIvaBucket(effectiveIva, effectiveRecargo);
      bucketMargin.neto += margin;
      bucketMargin.netosindto += margin;

      if (margin > 0 || doc.serieTipo === 'R') {
        bucketMargin.totaliva += (margin * effectiveIva) / 100;
        bucketMargin.totalrecargo += (margin * effectiveRecargo) / 100;
      }
      continue;
    }

    const bucket = ensureIvaBucket(effectiveIva, effectiveRecargo);
    bucket.neto += pvpTotal;
    bucket.netosindto += pvptotal;

    if (effectiveIva > 0) {
      if (doc.taxMethod === 'price-adjusted' && !rawLine.fixedTax) {
        const pvpIva = fsRound((rawLine.pvpunitario * (100 + effectiveIva)) / 100, decimals);
        const pvpTotalConIva =
          rawLine.cantidad *
          pvpIva *
          ((100 - rawLine.dtopor) / 100) *
          ((100 - rawLine.dtopor2) / 100) *
          ((100 - doc.dtopor1) / 100) *
          ((100 - doc.dtopor2) / 100);
        bucket.totaliva += fsRound(pvpTotalConIva, decimals) - fsRound(pvpTotal, decimals);
      } else {
        bucket.totaliva += rawLine.fixedTax
          ? rawLine.cantidad * effectiveIva
          : (pvpTotal * effectiveIva) / 100;
      }
    }

    if (effectiveRecargo > 0) {
      bucket.totalrecargo += rawLine.fixedTax
        ? rawLine.cantidad * effectiveRecargo
        : (pvpTotal * effectiveRecargo) / 100;
    }
  }

  // CalculatorModSpain::updateSubtotals (líneas 331-340): compensación AIB/ISP en compras
  if (
    doc.isSpanishCompany &&
    doc.kind === 'purchase' &&
    (doc.operacion === 'INTRA_COMMUNITY' ||
      doc.operacion === 'INTRA_COMMUNITY_SERVICES' ||
      doc.operacion === 'REVERSE_CHARGE')
  ) {
    for (const bucket of ivaMap.values()) {
      bucket.totaliva = 0;
      bucket.totalrecargo = 0;
    }
  }

  // Redondeo por bloque de IVA y traslado a subtotales (Calculator.php:246-257)
  const ivaBuckets: IvaBucket[] = [];
  for (const bucket of ivaMap.values()) {
    const rounded: IvaBucket = {
      ...bucket,
      neto: fsRound(bucket.neto, decimals),
      netosindto: fsRound(bucket.netosindto, decimals),
      totaliva: fsRound(bucket.totaliva, decimals),
      totalrecargo: fsRound(bucket.totalrecargo, decimals),
    };
    neto += rounded.neto;
    netosindto += rounded.netosindto;
    totaliva += rounded.totaliva;
    totalrecargo += rounded.totalrecargo;
    ivaBuckets.push(rounded);
  }

  neto = fsRound(neto, decimals);
  netosindto = fsRound(netosindto, decimals);
  totalirpf = fsRound(totalirpf, decimals);
  totaliva = fsRound(totaliva, decimals);
  totalrecargo = fsRound(totalrecargo, decimals);
  totalsuplidos = fsRound(totalsuplidos, decimals);

  // Calculator::roundRetentions (líneas 537-561)
  const retentionBuckets: RetentionBucket[] = [];
  if (totalirpf !== 0) {
    let sumRet = 0;
    let maxIdx = -1;
    let maxAbs = -1;
    for (const bucket of retMap.values()) {
      const r: RetentionBucket = {
        irpf: bucket.irpf,
        neto: fsRound(bucket.neto, decimals),
        totalirpf: fsRound(bucket.totalirpf, decimals),
      };
      sumRet += r.totalirpf;
      const idx = retentionBuckets.push(r) - 1;
      if (Math.abs(r.totalirpf) > maxAbs) {
        maxAbs = Math.abs(r.totalirpf);
        maxIdx = idx;
      }
    }
    const diff = fsRound(totalirpf - sumRet, decimals);
    if (maxIdx >= 0 && diff !== 0) {
      retentionBuckets[maxIdx].totalirpf = fsRound(retentionBuckets[maxIdx].totalirpf + diff, decimals);
    }
  }

  const totalbeneficio = fsRound(neto - totalcoste, decimals);
  const total = fsRound(neto + totalsuplidos + totaliva + totalrecargo - totalirpf, decimals);
  const totaleuros = doc.tasaconv !== 0 ? fsRound(total / doc.tasaconv, 5) : 0;

  return {
    euDiscount,
    lines: lineResults,
    ivaBuckets,
    retentionBuckets,
    neto,
    netosindto,
    totaliva,
    totalrecargo,
    irpfMax,
    totalirpf,
    totalsuplidos,
    totalcoste: fsRound(totalcoste, decimals),
    totalbeneficio,
    total,
    totaleuros,
  };
}

/**
 * Core/Model/Tarifa.php (líneas 65-95)
 */
export function calculateTarifa(params: {
  aplicar: 'coste' | 'pvp';
  cost: number;
  price: number;
  valorx: number;
  valory: number;
  maxpvp: boolean;
  mincoste: boolean;
}): { rawPrice: number; finalPrice: number; clampedBy: 'none' | 'maxpvp' | 'mincoste' } {
  let rawPrice = 0;
  if (params.aplicar === 'coste') {
    rawPrice = params.cost + (params.cost * params.valorx) / 100 + params.valory;
  } else {
    rawPrice = params.price - (params.price * params.valorx) / 100 - params.valory;
  }

  let finalPrice = rawPrice;
  let clampedBy: 'none' | 'maxpvp' | 'mincoste' = 'none';

  if (params.maxpvp && finalPrice > params.price) {
    finalPrice = params.price;
    clampedBy = 'maxpvp';
  }
  if (params.mincoste && finalPrice < params.cost) {
    finalPrice = params.cost;
    clampedBy = 'mincoste';
  }

  return {
    rawPrice: fsRound(rawPrice, 5),
    finalPrice: fsRound(finalPrice, 5),
    clampedBy,
  };
}

/**
 * Core/Model/Variante.php (líneas 271-328)
 */
export function calculateVariante(params: {
  coste: number;
  precio: number;
  margen: number;
  iva: number;
  productType: ProductType;
}): { savedPrecio: number; priceWithTax: number } {
  const savedPrecio =
    params.margen > 0
      ? fsRound((params.coste * (100 + params.margen)) / 100, 5)
      : params.precio;

  let priceWithTax: number;
  if (params.productType === 'second-hand') {
    const diff = savedPrecio - params.coste;
    priceWithTax = fsRound(savedPrecio + (diff * params.iva) / 100, 5);
  } else {
    priceWithTax = fsRound((savedPrecio * (100 + params.iva)) / 100, 5);
  }

  return { savedPrecio, priceWithTax };
}

/**
 * Core/Model/Stock.php (línea 164)
 */
export function calculateStockDisponible(cantidad: number, reservada: number): number {
  return Math.max(0, fsRound(cantidad - reservada, 4));
}

/**
 * Core/Lib/ReceiptGenerator.php (líneas 37-38, 134-144)
 */
export function generateReceipts(totalOutstanding: number, count: number, decimals = 2): number[] {
  const safeCount = Math.max(1, Math.min(100, Math.floor(count)));
  let amount = fsRound(totalOutstanding, decimals);
  if (amount <= 0) return [];

  const partialAmount = safeCount > 1 ? fsRound(amount / safeCount, decimals) : amount;
  if (partialAmount <= 0) return [amount];

  const receipts: number[] = [];
  let guard = 0;
  while (Math.abs(amount) > 0.0001 && guard < 105) {
    const receiptAmount = amount > 1.5 * partialAmount ? partialAmount : amount;
    const rounded = fsRound(receiptAmount, decimals);
    receipts.push(rounded);
    amount = fsRound(amount - rounded, decimals);
    guard++;
  }
  return receipts;
}

/**
 * Core/Lib/CustomerRiskTools.php (líneas 43-176)
 */
export function calculateCustomerRisk(params: {
  unpaidInvoicesTotal: number;
  paidReceiptsOnUnpaidInvoices: number;
  editableDeliveryNotesTotal: number;
  editableOrdersTotal: number;
}): { invoicesRisk: number; totalRisk: number } {
  const invoicesRisk =
    params.unpaidInvoicesTotal === 0
      ? 0
      : fsRound(params.unpaidInvoicesTotal - params.paidReceiptsOnUnpaidInvoices, 2);
  const totalRisk = fsRound(
    invoicesRisk + params.editableDeliveryNotesTotal + params.editableOrdersTotal,
    2
  );
  return { invoicesRisk, totalRisk };
}

/**
 * Core/Lib/FiscalNumberValidator.php (líneas 87-148)
 */
export function validateSpainDniNie(input: string): {
  valid: boolean;
  normalized: string;
  expectedLetter?: string;
  reason: string;
} {
  const normalized = input.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  if (!normalized) {
    return { valid: false, normalized, reason: 'Cadena vacía tras normalización.' };
  }
  if (normalized.length !== 9 && !(normalized.length === 8 && /^\d+$/.test(normalized))) {
    return { valid: false, normalized, reason: 'Debe tener 9 caracteres (u 8 dígitos para DNI sin letra).' };
  }
  if (!/^\d{7}$/.test(normalized.slice(1, 8))) {
    return { valid: false, normalized, reason: 'Las posiciones 2 a 8 deben ser numéricas.' };
  }
  const first = normalized[0];
  if (!/^\d$/.test(first) && !['X', 'Y', 'Z'].includes(first)) {
    return { valid: false, normalized, reason: 'El primer carácter debe ser dígito (DNI) o X/Y/Z (NIE).' };
  }
  const prefixMap: Record<string, string> = { X: '0', Y: '1', Z: '2' };
  const numericBody = (/\d/.test(first) ? first : prefixMap[first]) + normalized.slice(1, 8);
  const mod = parseInt(numericBody, 10) % 23;
  const expectedLetter = 'TRWAGMYFPDXBNJZSQVHLCKE'[mod];
  const full = normalized.length === 8 ? normalized + expectedLetter : normalized;
  const valid = full[8] === expectedLetter;
  return {
    valid,
    normalized: full,
    expectedLetter,
    reason: valid
      ? `Válido (${numericBody} mod 23 = ${mod} -> '${expectedLetter}').`
      : `Letra esperada '${expectedLetter}', recibida '${full[8]}'.`,
  };
}

function sumDigits(num: number): number {
  const s = String(num);
  let total = 0;
  for (let i = 0; i < s.length; i++) {
    total += parseInt(s[i], 10);
  }
  return total;
}

export function validateSpainCif(input: string): {
  valid: boolean;
  normalized: string;
  expectedDigit?: string;
  expectedLetter?: string;
  reason: string;
} {
  const normalized = input.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  if (normalized.length !== 9 || !/^\d{7}$/.test(normalized.slice(1, 8))) {
    return { valid: false, normalized, reason: 'Longitud debe ser 9 con 7 dígitos centrales.' };
  }
  const validPrefixes = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'N', 'P', 'Q', 'R', 'S', 'U', 'V', 'W'];
  if (!validPrefixes.includes(normalized[0])) {
    return { valid: false, normalized, reason: `Prefijo '${normalized[0]}' no válido en España.` };
  }
  const sumA =
    parseInt(normalized[2], 10) +
    parseInt(normalized[4], 10) +
    parseInt(normalized[6], 10);
  const sumB =
    sumDigits(parseInt(normalized[1], 10) * 2) +
    sumDigits(parseInt(normalized[3], 10) * 2) +
    sumDigits(parseInt(normalized[5], 10) * 2) +
    sumDigits(parseInt(normalized[7], 10) * 2);
  const sumC = sumA + sumB;
  const digE = sumC % 10;
  const dc = digE === 0 ? 0 : 10 - digE;
  const expectedDigit = String(dc);
  const expectedLetter = 'JABCDEFGHI'[dc];
  const control = normalized[8];
  const valid = control === expectedDigit || control === expectedLetter;
  return {
    valid,
    normalized,
    expectedDigit,
    expectedLetter,
    reason: valid
      ? `Válido (sumA=${sumA} + sumB=${sumB} = ${sumC}, dc=${dc} -> '${expectedDigit}' o '${expectedLetter}').`
      : `Control inválido: esperado '${expectedDigit}' o '${expectedLetter}', recibido '${control}'.`,
  };
}

/**
 * Core/Controller/Dashboard.php:433
 */
export function calcDashboardPercentage(current: number, previous: number): number {
  if (previous === 0) {
    return current > 0 ? 100 : 0;
  }
  return fsRound(((current - previous) / Math.abs(previous)) * 100, 1);
}

/**
 * Validación IBAN módulo 97 (equivalente a globalcitizen/php-iban)
 */
export function validateIban(input: string): { valid: boolean; normalized: string } {
  const normalized = input.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(normalized)) {
    return { valid: false, normalized };
  }
  const rearranged = normalized.slice(4) + normalized.slice(0, 4);
  const digits = rearranged.replace(/[A-Z]/g, (ch) => String(ch.charCodeAt(0) - 55));
  let remainder = 0;
  for (let i = 0; i < digits.length; i++) {
    remainder = (remainder * 10 + Number(digits[i])) % 97;
  }
  return { valid: remainder === 1, normalized };
}

export type DomainHostingPeriod = 'Mensual' | 'Anual' | 'Bienal';
export type DomainRenewalStatus = 'Vencido' | 'Proximo' | 'Al dia';

export function calculateDomainHostingSummary(params: {
  costeCompra: number;
  precioCliente: number;
  fechaRenovacion: string;
  referenceDate?: string;
}): {
  margenEuro: number;
  margenPct: number;
  daysUntilRenewal: number;
  renewalStatus: DomainRenewalStatus;
} {
  const coste = fsRound(Number(params.costeCompra || 0), 2);
  const precio = fsRound(Number(params.precioCliente || 0), 2);
  const margenEuro = fsRound(precio - coste, 2);
  const margenPct = precio > 0 ? fsRound((margenEuro / precio) * 100, 1) : 0;

  const refStr = params.referenceDate || new Date().toISOString().slice(0, 10);
  const refMs = Date.parse(`${refStr}T00:00:00Z`);
  const renMs = Date.parse(`${params.fechaRenovacion}T00:00:00Z`);
  const daysUntilRenewal =
    Number.isFinite(refMs) && Number.isFinite(renMs) ? Math.round((renMs - refMs) / 86400000) : 0;

  const renewalStatus: DomainRenewalStatus =
    daysUntilRenewal < 0 ? 'Vencido' : daysUntilRenewal <= 30 ? 'Proximo' : 'Al dia';

  return { margenEuro, margenPct, daysUntilRenewal, renewalStatus };
}

export function calculateMarkupMarginPct(costeCompra: number, precioCliente: number): number {
  const coste = Number(costeCompra || 0);
  const precio = Number(precioCliente || 0);
  if (coste <= 0) return 0;
  return fsRound(((precio - coste) / coste) * 100, 1);
}

export function calculatePriceFromMarginEuro(costeCompra: number, marginEuro: number): number {
  const coste = Number(costeCompra || 0);
  const margin = Number(marginEuro || 0);
  return Math.max(0, fsRound(coste + margin, 2));
}

export function calculatePriceFromMarginPct(costeCompra: number, marginPct: number): number {
  const coste = Number(costeCompra || 0);
  const pct = Number(marginPct || 0);
  if (coste <= 0) return Math.max(0, fsRound(coste, 2));
  return Math.max(0, fsRound(coste * (1 + pct / 100), 2));
}

export function computeNextRenewalDate(currentDateStr: string, periodicidad: DomainHostingPeriod): string {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(currentDateStr)
    ? new Date(`${currentDateStr}T00:00:00Z`)
    : new Date();
  if (periodicidad === 'Mensual') {
    base.setUTCMonth(base.getUTCMonth() + 1);
  } else if (periodicidad === 'Bienal') {
    base.setUTCFullYear(base.getUTCFullYear() + 2);
  } else {
    base.setUTCFullYear(base.getUTCFullYear() + 1);
  }
  return base.toISOString().slice(0, 10);
}

export interface KaiaServicePkg {
  code: 'WEB-LANDING' | 'WEB-REDISENO' | 'WEB-CORP' | 'WEB-MANT';
  name: string;
  scope: string;
  delivery: string;
  price: number;
  rangeLabel: string;
  recurringMonthly?: boolean;
}

export interface KaiaExtraOption {
  code: 'EXT-PAG' | 'EXT-IDIOMA' | 'EXT-RESERVAS' | 'EXT-CATALOGO' | 'EXT-SEOLOCAL';
  name: string;
  price: number;
  perUnitLabel: string;
}

export const KAIA_SERVICES_CATALOG: KaiaServicePkg[] = [
  {
    code: 'WEB-LANDING',
    name: 'Web Simple (Landing)',
    scope: '1 página en WordPress, diseño móvil/PC, textos claros, botón WhatsApp, formulario, SEO básico y legal básico.',
    delivery: '5–7 días hábiles',
    price: 390,
    rangeLabel: '350–450 €',
  },
  {
    code: 'WEB-REDISENO',
    name: 'Rediseño / Actualización',
    scope: 'Auditoría de errores, limpieza técnica de WordPress, modernización visual, mejora de contacto y velocidad.',
    delivery: '1–2 semanas',
    price: 400,
    rangeLabel: '300–500 €',
  },
  {
    code: 'WEB-CORP',
    name: 'Web Corporativa Completa',
    scope: '4–5 páginas (Inicio, Servicios, Nosotros, Contacto, Legal), textos comerciales, captación, SEO local, RGPD, 2 rondas de cambios y formación.',
    delivery: '2–3 semanas',
    price: 750,
    rangeLabel: '650–850 €',
  },
  {
    code: 'WEB-MANT',
    name: 'Mantenimiento Mensual (Opcional)',
    scope: 'Copias de seguridad, actualizaciones WordPress, seguridad y 30 min de pequeños cambios al mes. Sin permanencia.',
    delivery: 'Mensual',
    price: 39,
    rangeLabel: '39 €/mes',
    recurringMonthly: true,
  },
];

export const KAIA_MODULAR_EXTRAS: KaiaExtraOption[] = [
  { code: 'EXT-PAG', name: 'Página adicional', price: 80, perUnitLabel: '+80 € / pág.' },
  { code: 'EXT-IDIOMA', name: 'Idioma extra', price: 150, perUnitLabel: '+150 € / idioma' },
  { code: 'EXT-RESERVAS', name: 'Sistema de reservas', price: 120, perUnitLabel: '+120 €' },
  { code: 'EXT-CATALOGO', name: 'Catálogo simple (sin pago)', price: 180, perUnitLabel: '+180 €' },
  { code: 'EXT-SEOLOCAL', name: 'SEO Local avanzado', price: 120, perUnitLabel: '+120 €' },
];

export function calculateKaiaQuoteTotal(params: {
  baseCode: 'WEB-LANDING' | 'WEB-REDISENO' | 'WEB-CORP';
  extraPages?: number;
  extraLanguages?: number;
  includeBooking?: boolean;
  includeCatalog?: boolean;
  includeLocalSeo?: boolean;
  includeMaintenance?: boolean;
  domainHostingPrice?: number;
}): {
  basePackage: KaiaServicePkg;
  oneTimeNeto: number;
  monthlyNeto: number;
  firstBillingNeto: number;
  firstBillingIva: number;
  firstBillingTotal: number;
  lines: { referencia: string; descripcion: string; cantidad: number; pvpunitario: number; coste: number; iva: number }[];
} {
  const basePackage =
    KAIA_SERVICES_CATALOG.find((s) => s.code === params.baseCode) || KAIA_SERVICES_CATALOG[0];

  const lines: { referencia: string; descripcion: string; cantidad: number; pvpunitario: number; coste: number; iva: number }[] = [
    {
      referencia: basePackage.code,
      descripcion: `${basePackage.name} (${basePackage.delivery})`,
      cantidad: 1,
      pvpunitario: basePackage.price,
      coste: 0,
      iva: 21,
    },
  ];

  const extraPages = Math.max(0, Math.floor(params.extraPages || 0));
  if (extraPages > 0) {
    lines.push({
      referencia: 'EXT-PAG',
      descripcion: 'Extra modular: Página adicional WordPress',
      cantidad: extraPages,
      pvpunitario: 80,
      coste: 0,
      iva: 21,
    });
  }

  const extraLanguages = Math.max(0, Math.floor(params.extraLanguages || 0));
  if (extraLanguages > 0) {
    lines.push({
      referencia: 'EXT-IDIOMA',
      descripcion: 'Extra modular: Idioma adicional multi-idioma',
      cantidad: extraLanguages,
      pvpunitario: 150,
      coste: 0,
      iva: 21,
    });
  }

  if (params.includeBooking) {
    lines.push({
      referencia: 'EXT-RESERVAS',
      descripcion: 'Extra modular: Sistema de reservas online',
      cantidad: 1,
      pvpunitario: 120,
      coste: 0,
      iva: 21,
    });
  }

  if (params.includeCatalog) {
    lines.push({
      referencia: 'EXT-CATALOGO',
      descripcion: 'Extra modular: Catálogo simple (sin pasarela de pago)',
      cantidad: 1,
      pvpunitario: 180,
      coste: 0,
      iva: 21,
    });
  }

  if (params.includeLocalSeo) {
    lines.push({
      referencia: 'EXT-SEOLOCAL',
      descripcion: 'Extra modular: SEO Local avanzado (Google Business + esquema)',
      cantidad: 1,
      pvpunitario: 120,
      coste: 0,
      iva: 21,
    });
  }

  const dhPrice = fsRound(Math.max(0, Number(params.domainHostingPrice || 0)), 2);
  if (dhPrice > 0) {
    lines.push({
      referencia: 'DOM-HOST',
      descripcion: 'Alta / renovación anual Dominio + Hosting UE',
      cantidad: 1,
      pvpunitario: dhPrice,
      coste: 0,
      iva: 21,
    });
  }

  const oneTimeNeto = fsRound(
    lines.reduce((acc, l) => acc + l.cantidad * l.pvpunitario, 0),
    2
  );

  const monthlyNeto = params.includeMaintenance ? 39 : 0;
  if (params.includeMaintenance) {
    lines.push({
      referencia: 'WEB-MANT',
      descripcion: 'Mantenimiento Mensual WordPress (primer mes · sin permanencia)',
      cantidad: 1,
      pvpunitario: 39,
      coste: 0,
      iva: 21,
    });
  }

  const firstBillingNeto = fsRound(oneTimeNeto + monthlyNeto, 2);
  const firstBillingIva = fsRound(firstBillingNeto * 0.21, 2);
  const firstBillingTotal = fsRound(firstBillingNeto + firstBillingIva, 2);

  return {
    basePackage,
    oneTimeNeto,
    monthlyNeto,
    firstBillingNeto,
    firstBillingIva,
    firstBillingTotal,
    lines,
  };
}

export type SubscriptionSummaryCategory = 'activas' | 'proximas' | 'vencidas' | 'inactivas';

export interface DomainSubscriptionRecordInput {
  id: number;
  dominio: string;
  nombre_cliente: string;
  codcliente: string;
  tipo: 'Dominio' | 'Hosting' | 'Pack';
  proveedor: string;
  plan_servicio?: string;
  fecha_renovacion: string;
  coste_compra: number;
  precio_cliente: number;
  periodicidad: DomainHostingPeriod;
  estado: 'Activo' | 'Por renovar' | 'Suspendido' | 'Transferido';
}

export interface SubscriptionChartSlice {
  key: SubscriptionSummaryCategory;
  label: string;
  count: number;
  revenue: number;
  pct: number;
  color: string;
}

export interface SubscriptionByTypeBar {
  tipo: 'Pack' | 'Dominio' | 'Hosting';
  activas: number;
  proximas: number;
  vencidas: number;
  total: number;
}

export interface ExpiryNotificationItem {
  id: number;
  dominio: string;
  nombre_cliente: string;
  codcliente: string;
  tipo: 'Dominio' | 'Hosting' | 'Pack';
  proveedor: string;
  fecha_renovacion: string;
  precio_cliente: number;
  periodicidad: DomainHostingPeriod;
  daysUntilRenewal: number;
  severity: 'vencido' | 'critico' | 'aviso';
  message: string;
}

export interface DomainHostingAnalytics {
  totalSubscriptions: number;
  activeHealthyCount: number;
  expiringSoonCount: number;
  overdueCount: number;
  inactiveCount: number;
  atRiskRevenue: number;
  statusSlices: SubscriptionChartSlice[];
  byType: SubscriptionByTypeBar[];
  notifications: ExpiryNotificationItem[];
}

export function buildDomainHostingAnalytics(
  items: DomainSubscriptionRecordInput[],
  referenceDate?: string,
  alertWindowDays = 30
): DomainHostingAnalytics {
  const refStr = referenceDate || new Date().toISOString().slice(0, 10);

  let activeHealthyCount = 0;
  let activeHealthyRevenue = 0;
  let expiringSoonCount = 0;
  let expiringSoonRevenue = 0;
  let overdueCount = 0;
  let overdueRevenue = 0;
  let inactiveCount = 0;
  let inactiveRevenue = 0;

  const typeMap: Record<'Pack' | 'Dominio' | 'Hosting', SubscriptionByTypeBar> = {
    Pack: { tipo: 'Pack', activas: 0, proximas: 0, vencidas: 0, total: 0 },
    Dominio: { tipo: 'Dominio', activas: 0, proximas: 0, vencidas: 0, total: 0 },
    Hosting: { tipo: 'Hosting', activas: 0, proximas: 0, vencidas: 0, total: 0 },
  };

  const notifications: ExpiryNotificationItem[] = [];

  for (const item of items) {
    const summary = calculateDomainHostingSummary({
      costeCompra: item.coste_compra,
      precioCliente: item.precio_cliente,
      fechaRenovacion: item.fecha_renovacion,
      referenceDate: refStr,
    });
    const pvp = fsRound(Number(item.precio_cliente || 0), 2);
    const typeBucket = typeMap[item.tipo] || typeMap.Pack;

    if (item.estado === 'Suspendido' || item.estado === 'Transferido') {
      inactiveCount += 1;
      inactiveRevenue = fsRound(inactiveRevenue + pvp, 2);
      continue;
    }

    typeBucket.total += 1;
    const days = summary.daysUntilRenewal;

    if (days < 0) {
      overdueCount += 1;
      overdueRevenue = fsRound(overdueRevenue + pvp, 2);
      typeBucket.vencidas += 1;
      const absDays = Math.abs(days);
      notifications.push({
        id: item.id,
        dominio: item.dominio,
        nombre_cliente: item.nombre_cliente,
        codcliente: item.codcliente,
        tipo: item.tipo,
        proveedor: item.proveedor,
        fecha_renovacion: item.fecha_renovacion,
        precio_cliente: pvp,
        periodicidad: item.periodicidad,
        daysUntilRenewal: days,
        severity: 'vencido',
        message: `Caducado hace ${absDays} ${absDays === 1 ? 'día' : 'días'} (${item.fecha_renovacion})`,
      });
    } else if (days <= alertWindowDays) {
      expiringSoonCount += 1;
      expiringSoonRevenue = fsRound(expiringSoonRevenue + pvp, 2);
      typeBucket.proximas += 1;
      const severity: 'critico' | 'aviso' = days <= 7 ? 'critico' : 'aviso';
      const message =
        days === 0
          ? `Caduca hoy (${item.fecha_renovacion})`
          : `Caduca en ${days} ${days === 1 ? 'día' : 'días'} (${item.fecha_renovacion})`;
      notifications.push({
        id: item.id,
        dominio: item.dominio,
        nombre_cliente: item.nombre_cliente,
        codcliente: item.codcliente,
        tipo: item.tipo,
        proveedor: item.proveedor,
        fecha_renovacion: item.fecha_renovacion,
        precio_cliente: pvp,
        periodicidad: item.periodicidad,
        daysUntilRenewal: days,
        severity,
        message,
      });
    } else {
      activeHealthyCount += 1;
      activeHealthyRevenue = fsRound(activeHealthyRevenue + pvp, 2);
      typeBucket.activas += 1;
    }
  }

  notifications.sort((a, b) => a.daysUntilRenewal - b.daysUntilRenewal);

  const totalSubscriptions = items.length;
  const pct = (n: number) => (totalSubscriptions > 0 ? fsRound((n / totalSubscriptions) * 100, 1) : 0);

  const statusSlices: SubscriptionChartSlice[] = [
    {
      key: 'activas',
      label: 'Activas (al día >30d)',
      count: activeHealthyCount,
      revenue: activeHealthyRevenue,
      pct: pct(activeHealthyCount),
      color: '#A1A1AA',
    },
    {
      key: 'proximas',
      label: 'Próximas a vencer (≤30d)',
      count: expiringSoonCount,
      revenue: expiringSoonRevenue,
      pct: pct(expiringSoonCount),
      color: '#52525A',
    },
    {
      key: 'vencidas',
      label: 'Vencidas',
      count: overdueCount,
      revenue: overdueRevenue,
      pct: pct(overdueCount),
      color: '#000000',
    },
  ];

  if (inactiveCount > 0) {
    statusSlices.push({
      key: 'inactivas',
      label: 'Suspendidas / Transf.',
      count: inactiveCount,
      revenue: inactiveRevenue,
      pct: pct(inactiveCount),
      color: '#D4D4DA',
    });
  }

  return {
    totalSubscriptions,
    activeHealthyCount,
    expiringSoonCount,
    overdueCount,
    inactiveCount,
    atRiskRevenue: fsRound(expiringSoonRevenue + overdueRevenue, 2),
    statusSlices,
    byType: [typeMap.Pack, typeMap.Dominio, typeMap.Hosting],
    notifications,
  };
}



