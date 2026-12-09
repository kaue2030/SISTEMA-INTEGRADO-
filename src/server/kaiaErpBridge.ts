import {
  buildProjectDriveRoot,
  buildProjectFileDrivePath,
  buildProjectSectionDrivePath,
  classifyErpDocDriveDestination,
  KAIA_PROJECT_SECTIONS,
  KaiaClientDepartmentSpec,
  KaiaFinanceRecord,
  KaiaPersistedState,
  KaiaProject,
  KaiaProspectLead,
  KaiaQuoteInput,
  KaiaQuoteRecord,
  KaiaSectionName,
  formatSizeDisplay,
  sanitizePathSegment,
  todayIsoLocal,
} from '../core/groupKaiaEngine.ts';
import type { GroupKaiaStore } from '../core/groupKaiaStore.ts';
import type { LogLevel } from '../core/types.ts';
import { calculateDocument, fsRound, type RegimenIVA } from '../utils/facturascriptsMath.ts';
import { buildInvoicePdfBytes } from '../utils/invoicePdf.ts';
import { buildMaintenanceReportPdfBytes } from '../utils/maintenanceReportPdf.ts';
import { addLog, db, getMeta, isInstalled } from './db.ts';
import {
  ensureClientDriveFolderTree,
  ensureLinkedKaiaProjectForErpClient,
  type DocumentManagerDeps,
} from './documentManager.ts';
import {
  buildMaintenanceOverview,
  createDocumentTransaction,
  enrichDocuments,
  getCompanyRow,
  getInvoiceProfile,
  mapIncidentRows,
  type CreateDocLinePayload,
} from './erpService.ts';

export type TeleDiscoDriveBridgeDeps = DocumentManagerDeps;

export function ensureErpClientForKaia(params: {
  nombre: string;
  projectId?: string;
  lead?: KaiaProspectLead;
  cifnif?: string;
  email?: string;
  telefono?: string;
  ciudad?: string;
}): string {
  const cleanName = params.nombre.trim();
  if (!cleanName) {
    throw new Error('Nombre de cliente vacío para sincronización ERP.');
  }

  let existing: { codcliente: string; kaia_project_id: string; telefono: string; ciudad: string; email: string } | undefined;
  if (params.projectId) {
    existing = db
      .prepare('SELECT codcliente, kaia_project_id, telefono, ciudad, email FROM clientes WHERE kaia_project_id = ? LIMIT 1')
      .get(params.projectId) as typeof existing;
  }
  if (!existing) {
    existing = db
      .prepare('SELECT codcliente, kaia_project_id, telefono, ciudad, email FROM clientes WHERE LOWER(TRIM(nombre)) = LOWER(TRIM(?)) LIMIT 1')
      .get(cleanName) as typeof existing;
  }

  if (existing) {
    const nextProjectId = existing.kaia_project_id || params.projectId || '';
    const nextPhone = existing.telefono || params.telefono || params.lead?.telefono || '';
    const nextCity = existing.ciudad || params.ciudad || params.lead?.zona || '';
    const nextEmail = existing.email || params.email || '';
    db.prepare(
      'UPDATE clientes SET kaia_project_id = ?, telefono = ?, ciudad = ?, email = ? WHERE codcliente = ?'
    ).run(nextProjectId, nextPhone, nextCity, nextEmail, existing.codcliente);
    return existing.codcliente;
  }

  let seqRow = db.prepare("SELECT COUNT(*) AS cnt FROM clientes WHERE codcliente LIKE 'KAIA%'").get() as { cnt: number };
  let seq = Number(seqRow.cnt || 0) + 1;
  let codcliente = `KAIA${String(seq).padStart(3, '0')}`;
  while (db.prepare('SELECT codcliente FROM clientes WHERE codcliente = ?').get(codcliente)) {
    seq += 1;
    codcliente = `KAIA${String(seq).padStart(3, '0')}`;
  }

  db.prepare(
    `INSERT INTO clientes (
      codcliente, nombre, cifnif, regimeniva, codtarifa, codpago, riesgomax, email, telefono, ciudad, kaia_project_id
    ) VALUES (?, ?, ?, 'General', '', 'TRANS', 5000, ?, ?, ?, ?)`
  ).run(
    codcliente,
    cleanName,
    (params.cifnif || 'PENDIENTE').trim().toUpperCase(),
    (params.email || '').trim(),
    (params.telefono || params.lead?.telefono || '').trim(),
    (params.ciudad || params.lead?.zona || 'Madrid').trim(),
    params.projectId || ''
  );

  addLog('audit', 'notice', `Cliente ${codcliente} (${cleanName}) creado automáticamente desde GroupKaia.`);
  return codcliente;
}

export function buildErpLinesFromKaiaQuote(input: KaiaQuoteInput): CreateDocLinePayload[] {
  const tarifa = Math.max(0, Number(input.tarifa) || 0);
  const iva = Math.max(0, Number(input.iva) || 0);
  const lines: CreateDocLinePayload[] = [];

  for (const srv of input.services || []) {
    if (!srv.checked || !(Number(srv.hours) > 0)) continue;
    lines.push({
      referencia: 'SRV-KAIA',
      descripcion: `${srv.name}${srv.desc ? ` · ${srv.desc}` : ''}`,
      cantidad: fsRound(Number(srv.hours), 2),
      pvpunitario: fsRound(tarifa, 2),
      coste: 0,
      dtopor: 0,
      dtopor2: 0,
      iva,
      recargo: 0,
      irpf: 0,
      suplido: false,
      productType: 'normal',
    });
  }

  for (const ex of input.extras || []) {
    if (!ex.checked || !(Number(ex.price) > 0)) continue;
    lines.push({
      referencia: 'EXT-KAIA',
      descripcion: `Extra: ${ex.name}`,
      cantidad: 1,
      pvpunitario: fsRound(Number(ex.price), 2),
      coste: 0,
      dtopor: 0,
      dtopor2: 0,
      iva,
      recargo: 0,
      irpf: 0,
      suplido: false,
      productType: 'normal',
    });
  }

  return lines;
}

export function syncKaiaQuoteToErp(params: {
  input: KaiaQuoteInput;
  project: KaiaProject;
  quote: KaiaQuoteRecord;
  lead?: KaiaProspectLead;
  codcliente?: string;
}): { iddoc: number; codigo: string; codcliente: string } | null {
  const lines = buildErpLinesFromKaiaQuote(params.input);
  if (lines.length === 0) {
    return null;
  }

  const codcliente =
    params.codcliente &&
    db.prepare('SELECT codcliente FROM clientes WHERE codcliente = ?').get(params.codcliente)
      ? (() => {
          db.prepare(
            "UPDATE clientes SET kaia_project_id = CASE WHEN kaia_project_id = '' THEN ? ELSE kaia_project_id END WHERE codcliente = ?"
          ).run(params.project.id, params.codcliente!);
          return params.codcliente!;
        })()
      : ensureErpClientForKaia({
          nombre: params.project.nombre,
          projectId: params.project.id,
          lead: params.lead,
        });

  const bonosList = [
    ...(params.input.bonos || []),
    ...(params.input.bonoOtro?.trim() ? [params.input.bonoOtro.trim()] : []),
  ];
  const obsParts = [
    `Ficha KAIA ${params.quote.num}`,
    params.input.tipo ? `Proyecto: ${params.input.tipo}` : '',
    params.input.objetivo ? `Objetivo: ${params.input.objetivo}` : '',
    bonosList.length > 0 ? `Bonos: ${bonosList.join(', ')}` : '',
    params.input.notas ? `Notas: ${params.input.notas}` : '',
  ].filter(Boolean);
  const observaciones = obsParts.join(' · ');

  const existing = db
    .prepare(
      "SELECT iddoc, codigo, editable FROM documentos WHERE modulo = 'sales' AND tipodoc = 'Presupuesto' AND kaia_quote_num = ? ORDER BY iddoc DESC LIMIT 1"
    )
    .get(params.quote.num) as { iddoc: number; codigo: string; editable: number } | undefined;

  if (existing && existing.editable === 1) {
    const company = getCompanyRow();
    const subject = db.prepare('SELECT * FROM clientes WHERE codcliente = ?').get(codcliente) as Record<string, unknown>;
    const taxMethod = (getMeta('tax_method', 'classic') as 'classic' | 'price-adjusted') || 'classic';
    const calcRes = calculateDocument({
      kind: 'sales',
      isSpanishCompany: company.codpais === 'ESP',
      companyRegimen: company.regimeniva,
      subjectRegimen: String(subject.regimeniva || 'General') as RegimenIVA,
      operacion: 'NONE',
      serieTipo: 'A',
      dtopor1: Number(params.input.descuentoPct || 0),
      dtopor2: 0,
      tasaconv: 1,
      taxMethod,
      decimals: 2,
      lines: lines.map((l, idx) => ({
        id: String(idx + 1),
        referencia: l.referencia,
        cantidad: l.cantidad,
        pvpunitario: l.pvpunitario,
        coste: Number(l.coste ?? 0),
        dtopor: Number(l.dtopor ?? 0),
        dtopor2: Number(l.dtopor2 ?? 0),
        iva: Number(l.iva ?? 21),
        recargo: Number(l.recargo ?? 0),
        irpf: Number(l.irpf ?? 0),
        suplido: Boolean(l.suplido),
        productType: l.productType ?? 'normal',
      })),
    });

    db.exec('BEGIN');
    try {
      db.prepare(
        `UPDATE documentos SET
          fecha = ?, codsujeto = ?, nombre_sujeto = ?, cifnif = ?, regimen_sujeto = ?,
          dtopor1 = ?, netosindto = ?, neto = ?, totaliva = ?, totalrecargo = ?,
          totalirpf = ?, totalsuplidos = ?, totalcoste = ?, totalbeneficio = ?, total = ?,
          observaciones = ?, kaia_project_id = ?
         WHERE iddoc = ?`
      ).run(
        params.quote.fecha || todayIsoLocal(),
        codcliente,
        String(subject.nombre),
        String(subject.cifnif || ''),
        String(subject.regimeniva || 'General'),
        Number(params.input.descuentoPct || 0),
        calcRes.netosindto,
        calcRes.neto,
        calcRes.totaliva,
        calcRes.totalrecargo,
        calcRes.totalirpf,
        calcRes.totalsuplidos,
        calcRes.totalcoste,
        calcRes.totalbeneficio,
        calcRes.total,
        observaciones,
        params.project.id,
        existing.iddoc
      );

      db.prepare('DELETE FROM lineas_documentos WHERE iddoc = ?').run(existing.iddoc);
      const insertLine = db.prepare(
        `INSERT INTO lineas_documentos (
          iddoc, orden, referencia, descripcion, cantidad, pvpunitario, coste, dtopor, dtopor2, iva, recargo, irpf, suplido, product_type, pvpsindto, pvptotal
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      lines.forEach((rawLine, idx) => {
        const comp = calcRes.lines[idx];
        insertLine.run(
          existing.iddoc,
          idx + 1,
          rawLine.referencia,
          rawLine.descripcion,
          rawLine.cantidad,
          rawLine.pvpunitario,
          Number(rawLine.coste ?? 0),
          Number(rawLine.dtopor ?? 0),
          Number(rawLine.dtopor2 ?? 0),
          comp.effectiveIva,
          comp.effectiveRecargo,
          Number(rawLine.irpf ?? 0),
          rawLine.suplido ? 1 : 0,
          rawLine.productType ?? 'normal',
          fsRound(comp.pvpsindto, 2),
          fsRound(comp.pvptotal, 2)
        );
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    return { iddoc: existing.iddoc, codigo: existing.codigo, codcliente };
  }

  const created = createDocumentTransaction({
    modulo: 'sales',
    tipodoc: 'Presupuesto',
    codserie: 'A',
    codsujeto: codcliente,
    operacion: 'NONE',
    codpago: 'TRANS',
    dtopor1: Number(params.input.descuentoPct || 0),
    observaciones,
    kaiaQuoteNum: params.quote.num,
    kaiaProjectId: params.project.id,
    customFecha: params.quote.fecha,
    lines,
  });

  return { iddoc: created.iddoc, codigo: created.codigo, codcliente };
}

export function syncKaiaFinanceDomainToErp(finance: KaiaFinanceRecord, project?: KaiaProject): void {
  if (finance._test) return;
  const domainName = String(finance.dominio_nombre || '').trim().toLowerCase();
  if (!domainName) return;

  const codcliente = ensureErpClientForKaia({
    nombre: finance.nombre || project?.nombre || finance.cliente_id,
    projectId: finance.cliente_id,
    ciudad: project?.zona || 'Madrid',
  });

  const existing = db
    .prepare('SELECT id, precio_cliente FROM dominios_hosting WHERE codcliente = ? AND LOWER(dominio) = ? LIMIT 1')
    .get(codcliente, domainName) as { id: number; precio_cliente: number } | undefined;

  const hasHosting = Boolean(finance.hosting?.plan?.trim() || finance.hosting?.proveedor?.trim() || (finance.hosting?.coste_anual ?? 0) > 0);
  const tipo = hasHosting ? 'Pack' : 'Dominio';
  const proveedor = [finance.dominio?.proveedor, finance.hosting?.proveedor]
    .filter((v, i, arr) => v && v.trim() && arr.indexOf(v) === i)
    .join(' + ') || 'DonDominio';
  const planServicio = finance.hosting?.plan || 'Registro y DNS';
  const today = todayIsoLocal();
  const fechaCompra = /^\d{4}-\d{2}-\d{2}$/.test(String(finance.dominio?.compra || ''))
    ? String(finance.dominio.compra)
    : today;
  const fechaRenovacion = /^\d{4}-\d{2}-\d{2}$/.test(String(finance.dominio?.renovacion || ''))
    ? String(finance.dominio.renovacion)
    : /^\d{4}-\d{2}-\d{2}$/.test(String(finance.hosting?.renovacion || ''))
      ? String(finance.hosting.renovacion)
      : today;
  const costeCompra = fsRound(
    Math.max(0, Number(finance.dominio?.coste_anual || 0) + Number(finance.hosting?.coste_anual || 0)),
    2
  );
  const defaultClientPrice = costeCompra > 0 ? fsRound(costeCompra * 1.45, 2) : 0;

  if (existing) {
    db.prepare(
      `UPDATE dominios_hosting SET
        nombre_cliente = ?, tipo = ?, proveedor = ?, plan_servicio = ?,
        fecha_compra = ?, fecha_renovacion = ?, coste_compra = ?
       WHERE id = ?`
    ).run(finance.nombre, tipo, proveedor, planServicio, fechaCompra, fechaRenovacion, costeCompra, existing.id);
  } else {
    db.prepare(
      `INSERT INTO dominios_hosting (
        codcliente, nombre_cliente, tipo, dominio, proveedor, codproveedor, plan_servicio,
        fecha_compra, fecha_renovacion, coste_compra, precio_cliente, periodicidad, titularidad,
        autorenovar, estado, notas_tecnicas, codigo_factura_compra, codigo_factura_venta, created_at
      ) VALUES (?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, 'Anual', 'Cliente', 1, 'Activo', 'Sincronizado desde GroupKaia Finanzas', '', '', ?)`
    ).run(
      codcliente,
      finance.nombre,
      tipo,
      domainName,
      proveedor,
      planServicio,
      fechaCompra,
      fechaRenovacion,
      costeCompra,
      defaultClientPrice,
      new Date().toISOString()
    );
  }
}

export async function syncErpDomainToKaia(
  deps: TeleDiscoDriveBridgeDeps,
  params: {
    codcliente: string;
    dominio: string;
    proveedor: string;
    plan_servicio: string;
    fecha_compra: string;
    fecha_renovacion: string;
    coste_compra: number;
  }
): Promise<void> {
  const client = db
    .prepare('SELECT kaia_project_id, nombre FROM clientes WHERE codcliente = ?')
    .get(params.codcliente) as { kaia_project_id: string; nombre: string } | undefined;
  if (!client) return;

  const state = deps.kaiaStore.loadState();
  const finIdx = state.finances.findIndex(
    (f) =>
      (client.kaia_project_id && f.cliente_id === client.kaia_project_id) ||
      f.nombre.trim().toLowerCase() === client.nombre.trim().toLowerCase()
  );
  if (finIdx < 0) return;

  const currentFin = state.finances[finIdx];
  const updatedFin: KaiaFinanceRecord = {
    ...currentFin,
    dominio_nombre: params.dominio,
    dominio: {
      ...currentFin.dominio,
      proveedor: params.proveedor || currentFin.dominio.proveedor,
      compra: params.fecha_compra || currentFin.dominio.compra,
      renovacion: params.fecha_renovacion || currentFin.dominio.renovacion,
      coste_anual: fsRound(params.coste_compra, 2),
    },
    hosting: {
      ...currentFin.hosting,
      plan: params.plan_servicio || currentFin.hosting.plan,
      renovacion: params.fecha_renovacion || currentFin.hosting.renovacion,
    },
  };
  const nextFinances = state.finances.map((f, idx) => (idx === finIdx ? updatedFin : f));
  const saved = deps.kaiaStore.saveState({
    ...state,
    revision: state.revision + 1,
    finances: nextFinances,
  });
  await deps.safePublishKaiaSnapshot(saved);
}

export async function syncErpReceiptToKaiaFinance(
  deps: TeleDiscoDriveBridgeDeps,
  iddoc: number,
  receiptNumber: number,
  paid: boolean
): Promise<void> {
  const doc = db
    .prepare('SELECT kaia_project_id, codsujeto, nombre_sujeto FROM documentos WHERE iddoc = ?')
    .get(iddoc) as { kaia_project_id: string; codsujeto: string; nombre_sujeto: string } | undefined;
  if (!doc) return;

  const client = db
    .prepare('SELECT kaia_project_id FROM clientes WHERE codcliente = ?')
    .get(doc.codsujeto) as { kaia_project_id: string } | undefined;
  const projectId = doc.kaia_project_id || client?.kaia_project_id || '';

  const state = deps.kaiaStore.loadState();
  const finIdx = state.finances.findIndex(
    (f) =>
      (projectId && f.cliente_id === projectId) ||
      f.nombre.trim().toLowerCase() === doc.nombre_sujeto.trim().toLowerCase()
  );
  if (finIdx < 0) return;

  const fin = state.finances[finIdx];
  const targetIdx = receiptNumber - 1;
  if (targetIdx < 0 || targetIdx >= fin.pagos.length) return;

  const today = todayIsoLocal();
  const nextPagos = fin.pagos.map((p, idx) =>
    idx === targetIdx
      ? {
          ...p,
          estado: (paid ? 'pagado' : 'pendiente') as 'pagado' | 'pendiente',
          fecha: paid ? p.fecha || today : null,
        }
      : p
  );
  const nextFinances = state.finances.map((f, idx) => (idx === finIdx ? { ...f, pagos: nextPagos } : f));
  const saved = deps.kaiaStore.saveState({
    ...state,
    revision: state.revision + 1,
    finances: nextFinances,
  });
  await deps.safePublishKaiaSnapshot(saved);
}

export function syncKaiaPaymentToErpReceipt(clienteId: string, pagoIndex: number, paid: boolean): void {
  const doc = db
    .prepare(
      "SELECT iddoc, codigo FROM documentos WHERE modulo = 'sales' AND tipodoc = 'Factura' AND kaia_project_id = ? ORDER BY iddoc DESC LIMIT 1"
    )
    .get(clienteId) as { iddoc: number; codigo: string } | undefined;
  if (!doc) return;

  const rec = db
    .prepare('SELECT idrecibo FROM recibos WHERE iddoc = ? AND numero = ?')
    .get(doc.iddoc, pagoIndex + 1) as { idrecibo: number } | undefined;
  if (!rec) return;

  const today = todayIsoLocal();
  db.prepare('UPDATE recibos SET pagado = ?, fechapago = ? WHERE idrecibo = ?').run(
    paid ? 1 : 0,
    paid ? today : null,
    rec.idrecibo
  );
  const pending = db
    .prepare('SELECT COUNT(*) AS cnt FROM recibos WHERE iddoc = ? AND pagado = 0')
    .get(doc.iddoc) as { cnt: number };
  db.prepare('UPDATE documentos SET pagada = ? WHERE iddoc = ?').run(Number(pending.cnt) === 0 ? 1 : 0, doc.iddoc);
}

export function syncAllGroupKaiaToErp(state: KaiaPersistedState): {
  clientsSynced: number;
  quotesSynced: number;
  domainsSynced: number;
} {
  let clientsSynced = 0;
  let quotesSynced = 0;
  let domainsSynced = 0;

  for (const proj of state.projects) {
    if (proj._test) continue;
    const lead = proj.potencialId ? state.leads.find((l) => l.id === proj.potencialId) : undefined;
    ensureErpClientForKaia({
      nombre: proj.nombre,
      projectId: proj.id,
      lead,
      ciudad: proj.zona || 'Madrid',
    });
    clientsSynced += 1;
  }

  for (const q of state.quotes) {
    const proj = state.projects.find((p) => p.id === q.projectId);
    if (!proj || proj._test) continue;
    const lead = q.potencialId ? state.leads.find((l) => l.id === q.potencialId) : undefined;
    const res = syncKaiaQuoteToErp({ input: q.input, project: proj, quote: q, lead });
    if (res) quotesSynced += 1;
  }

  for (const fin of state.finances) {
    if (fin._test) continue;
    if (fin.dominio_nombre) {
      const proj = state.projects.find((p) => p.id === fin.cliente_id);
      syncKaiaFinanceDomainToErp(fin, proj);
      domainsSynced += 1;
    }
  }

  return { clientsSynced, quotesSynced, domainsSynced };
}

function attachVirtualFileToKaiaProject(
  deps: TeleDiscoDriveBridgeDeps,
  params: {
    projectId?: string;
    clientName: string;
    section: KaiaSectionName;
    fileName: string;
    virtualPath: string;
    sizeBytes: number;
  }
): KaiaPersistedState | null {
  const current = deps.kaiaStore.loadState();
  const cleanName = params.clientName.trim().toLowerCase();
  const pIdx = current.projects.findIndex(
    (p) =>
      (params.projectId && p.id === params.projectId) ||
      p.nombre.trim().toLowerCase() === cleanName
  );
  if (pIdx < 0) return null;

  const targetProj = current.projects[pIdx];
  const currentSec = targetProj.carpeta[params.section] ?? { desc: '', archivos: [] };
  const nextFiles = currentSec.archivos.filter((f) => f.name !== params.fileName);
  nextFiles.push({
    name: params.fileName,
    sizeText: formatSizeDisplay(params.sizeBytes),
    sizeBytes: params.sizeBytes,
    dateText: new Date().toLocaleDateString('es-ES'),
    virtualPath: params.virtualPath,
    syncedToTelegram: deps.getStorageMode() === 'telegram',
  });
  nextFiles.sort((a, b) => a.name.localeCompare(b.name));

  const nextProjects = current.projects.map((p, idx) =>
    idx === pIdx
      ? {
          ...p,
          carpeta: {
            ...p.carpeta,
            [params.section]: {
              ...currentSec,
              archivos: nextFiles,
            },
          },
        }
      : p
  );

  return deps.kaiaStore.saveState({
    ...current,
    revision: current.revision + 1,
    projects: nextProjects,
  });
}

export async function archiveErpDocumentPdfToTeleDisco(
  deps: TeleDiscoDriveBridgeDeps,
  iddoc: number,
  opts?: { skipPublish?: boolean }
): Promise<{
  virtualPath: string;
  fileName: string;
  section: KaiaSectionName;
  departmentId: KaiaClientDepartmentSpec['id'];
  departmentLabel: string;
  sizeBytes: number;
  linkedProject: boolean;
}> {
  const row = db.prepare('SELECT * FROM documentos WHERE iddoc = ?').get(iddoc) as Record<string, unknown> | undefined;
  if (!row) {
    throw new Error('Documento no encontrado.');
  }
  const enriched = enrichDocuments([row])[0] as Record<string, unknown>;
  const company = getCompanyRow();
  const invoiceProfile = getInvoiceProfile();
  const isPurchase = String(enriched.modulo) === 'purchase';

  const pdfBytes = buildInvoicePdfBytes({
    codigo: String(enriched.codigo),
    tipodoc: String(enriched.tipodoc),
    modulo: isPurchase ? 'purchase' : 'sales',
    codserie: String(enriched.codserie || 'A'),
    fecha: String(enriched.fecha),
    codpago: String(enriched.codpago || 'CONT'),
    paymentDesc: String(enriched.paymentDesc || enriched.codpago || 'Contado'),
    operacion: String(enriched.operacion || 'NONE'),
    editable: Number(enriched.editable),
    subjectLabel: isPurchase ? 'Proveedor' : 'Cliente',
    nombre_sujeto: String(enriched.nombre_sujeto),
    cifnif: String(enriched.cifnif || ''),
    regimenSujeto: String(enriched.regimen_sujeto || 'General'),
    companyName: company.nombre,
    companyShort: company.nombrecorto,
    companyCif: company.cifnif,
    companyRegimen: company.regimeniva,
    companyCity: company.ciudad,
    companyCountry: company.codpais,
    companyEmail: company.email,
    companyPhone: company.telefono,
    idasiento: enriched.idasiento ? Number(enriched.idasiento) : null,
    pagada: Number(enriched.pagada),
    invoiceProfile,
    neto: Number(enriched.neto || 0),
    totaliva: Number(enriched.totaliva || 0),
    totalrecargo: Number(enriched.totalrecargo || 0),
    totalirpf: Number(enriched.totalirpf || 0),
    totalsuplidos: Number(enriched.totalsuplidos || 0),
    total: Number(enriched.total || 0),
    observaciones: String(enriched.observaciones || ''),
    lines: (enriched.lines as Record<string, unknown>[]).map((l) => ({
      referencia: String(l.referencia || ''),
      descripcion: String(l.descripcion || ''),
      cantidad: Number(l.cantidad || 0),
      pvpunitario: Number(l.pvpunitario || 0),
      dtopor: Number(l.dtopor || 0),
      iva: Number(l.iva || 21),
      pvptotal: Number(l.pvptotal || 0),
    })),
    receipts: (enriched.receipts as Record<string, unknown>[]).map((r) => ({
      numero: Number(r.numero || 1),
      importe: Number(r.importe || 0),
      fecha: r.fecha ? String(r.fecha) : undefined,
      vencimiento: String(r.vencimiento || enriched.fecha),
      pagado: Number(r.pagado || 0),
      fechapago: r.fechapago ? String(r.fechapago) : null,
    })),
  });

  const clientName = isPurchase
    ? String(enriched.nombre_cliente_relacionado || '').trim()
    : String(enriched.nombre_sujeto || 'Cliente').trim();

  const dest = classifyErpDocDriveDestination({
    modulo: isPurchase ? 'purchase' : 'sales',
    tipodoc: String(enriched.tipodoc),
    codserie: String(enriched.codserie || 'A'),
    codigo: String(enriched.codigo),
    fecha: String(enriched.fecha),
    clientName,
  });

  deps.ensureDriveFolder('/GroupKaia');
  let ensuredProjectId = String(enriched.kaia_project_id || '') || undefined;
  if (clientName) {
    const linked = ensureLinkedKaiaProjectForErpClient(deps.kaiaStore, deps.ensureDriveFolder, {
      codcliente: isPurchase
        ? String(enriched.codcliente_relacionado || '')
        : String(enriched.codsujeto || ''),
      nombre: clientName,
      kaia_project_id: ensuredProjectId,
    });
    ensuredProjectId = linked.project.id;
    ensureClientDriveFolderTree(deps.ensureDriveFolder, clientName);
  } else {
    deps.ensureDriveFolder('/GroupKaia/Contabilidad');
    deps.ensureDriveFolder('/GroupKaia/Contabilidad/Compras');
  }

  const virtualPath = `${dest.folderPath}/${dest.fileName}`;
  const buf = Buffer.from(pdfBytes);
  await deps.storeUploadedFile(virtualPath, buf, 'application/pdf');

  let linkedProject = false;
  if (clientName) {
    const savedState = attachVirtualFileToKaiaProject(deps, {
      projectId: ensuredProjectId,
      clientName,
      section: dest.section,
      fileName: dest.fileName,
      virtualPath,
      sizeBytes: buf.length,
    });
    if (savedState) {
      linkedProject = true;
      if (!opts?.skipPublish) {
        await deps.safePublishKaiaSnapshot(savedState);
      }
    }
  }

  if (!opts?.skipPublish) {
    await deps.safePublishIndexSnapshot();
  }
  deps.addTeleDiscoLog?.(
    'info' as LogLevel,
    'Contabilidad',
    `PDF ${dest.fileName} archivado en TeleDisco (${virtualPath}).`
  );

  return {
    virtualPath,
    fileName: dest.fileName,
    section: dest.section,
    departmentId: dest.departmentId,
    departmentLabel: dest.departmentLabel,
    sizeBytes: buf.length,
    linkedProject,
  };
}

export async function syncAllErpClientsAndDocsToTeleDisco(
  deps: TeleDiscoDriveBridgeDeps
): Promise<{ clientsFiled: number; docsArchived: number }> {
  if (!isInstalled()) {
    return { clientsFiled: 0, docsArchived: 0 };
  }

  const clientRows = db
    .prepare('SELECT codcliente, nombre, ciudad, kaia_project_id FROM clientes ORDER BY codcliente ASC')
    .all() as Array<{ codcliente: string; nombre: string; ciudad: string; kaia_project_id: string }>;

  let clientsFiled = 0;
  for (const c of clientRows) {
    if (!c.nombre?.trim()) continue;
    ensureLinkedKaiaProjectForErpClient(deps.kaiaStore, deps.ensureDriveFolder, {
      codcliente: c.codcliente,
      nombre: c.nombre,
      ciudad: c.ciudad,
      kaia_project_id: c.kaia_project_id,
    });
    clientsFiled += 1;
  }

  const docRows = db
    .prepare(
      'SELECT iddoc, modulo, tipodoc, codserie, codigo, fecha, nombre_sujeto, codcliente_relacionado FROM documentos ORDER BY fecha ASC, iddoc ASC'
    )
    .all() as Array<{
    iddoc: number;
    modulo: string;
    tipodoc: string;
    codserie: string;
    codigo: string;
    fecha: string;
    nombre_sujeto: string;
    codcliente_relacionado: string;
  }>;

  const clientNameByCode = new Map<string, string>();
  for (const c of clientRows) {
    clientNameByCode.set(c.codcliente, c.nombre);
  }

  let docsArchived = 0;
  for (const d of docRows) {
    const isPurchase = d.modulo === 'purchase';
    const clientName = isPurchase
      ? d.codcliente_relacionado
        ? clientNameByCode.get(d.codcliente_relacionado) || ''
        : ''
      : d.nombre_sujeto;
    const dest = classifyErpDocDriveDestination({
      modulo: isPurchase ? 'purchase' : 'sales',
      tipodoc: d.tipodoc,
      codserie: d.codserie,
      codigo: d.codigo,
      fecha: d.fecha,
      clientName,
    });
    const virtualPath = `${dest.folderPath}/${dest.fileName}`;
    if (deps.getFile(virtualPath)) continue;

    await archiveErpDocumentPdfToTeleDisco(deps, Number(d.iddoc), { skipPublish: true });
    docsArchived += 1;
  }

  if (clientsFiled > 0 || docsArchived > 0) {
    await deps.safePublishIndexSnapshot();
    await deps.safePublishKaiaSnapshot(deps.kaiaStore.loadState());
  }

  return { clientsFiled, docsArchived };
}

export async function archiveMaintenanceReportToTeleDisco(
  deps: TeleDiscoDriveBridgeDeps,
  params: { codcliente: string; mes: string; observacionesCierre?: string }
): Promise<{ virtualPath: string; fileName: string; sizeBytes: number; linkedProject: boolean }> {
  const overview = buildMaintenanceOverview(params.mes, params.codcliente);
  const clientEntry = overview.clientsSummary[0];
  if (!clientEntry) {
    throw new Error('Cliente no encontrado.');
  }

  const company = getCompanyRow();
  const profile = getInvoiceProfile();
  const clientIncidents = mapIncidentRows(
    db
      .prepare('SELECT * FROM incidencias_mantenimiento WHERE substr(fecha, 1, 7) = ? AND codcliente = ? ORDER BY fecha ASC, id ASC')
      .all(params.mes, params.codcliente) as Record<string, unknown>[]
  );

  const pdfBytes = buildMaintenanceReportPdfBytes({
    companyName: company.nombre,
    companyCif: company.cifnif,
    companyCity: company.ciudad,
    companyCountry: company.codpais,
    companyPhone: company.telefono,
    companyEmail: company.email,
    studioWeb: profile.studioWeb,
    studioHandle: profile.studioHandle,
    clientCode: clientEntry.codcliente,
    clientName: clientEntry.nombre,
    clientCif: clientEntry.cifnif,
    clientEmail: clientEntry.email,
    month: params.mes,
    generatedAt: todayIsoLocal(),
    summary: clientEntry.summary,
    incidents: clientIncidents,
    observacionesCierre: params.observacionesCierre ?? clientEntry.report.observaciones_cierre,
    codigoFacturaExceso: clientEntry.report.codigo_factura_exceso,
  });

  const fileName = `Informe-Horas-${sanitizePathSegment(params.mes, 'mes')}-${sanitizePathSegment(clientEntry.codcliente, 'cli')}.pdf`;
  deps.ensureDriveFolder('/GroupKaia');
  deps.ensureDriveFolder('/GroupKaia/Clientes');
  deps.ensureDriveFolder(buildProjectDriveRoot(clientEntry.nombre));
  for (const sec of KAIA_PROJECT_SECTIONS) {
    deps.ensureDriveFolder(buildProjectSectionDrivePath(clientEntry.nombre, sec));
  }

  const virtualPath = buildProjectFileDrivePath(clientEntry.nombre, 'Observaciones', fileName);
  const buf = Buffer.from(pdfBytes);
  await deps.storeUploadedFile(virtualPath, buf, 'application/pdf');

  const clientRow = db
    .prepare('SELECT kaia_project_id FROM clientes WHERE codcliente = ?')
    .get(params.codcliente) as { kaia_project_id: string } | undefined;

  let linkedProject = false;
  const savedState = attachVirtualFileToKaiaProject(deps, {
    projectId: clientRow?.kaia_project_id || undefined,
    clientName: clientEntry.nombre,
    section: 'Observaciones',
    fileName,
    virtualPath,
    sizeBytes: buf.length,
  });
  if (savedState) {
    linkedProject = true;
    await deps.safePublishKaiaSnapshot(savedState);
  }

  await deps.safePublishIndexSnapshot();
  return {
    virtualPath,
    fileName,
    sizeBytes: buf.length,
    linkedProject,
  };
}
