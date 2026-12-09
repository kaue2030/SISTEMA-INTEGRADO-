import fs from 'node:fs';
import path from 'node:path';
import {
  buildProjectDriveRoot,
  buildProjectFileDrivePath,
  buildProjectSectionDrivePath,
  createEmptyProjectFolders,
  formatEur,
  formatSizeDisplay,
  GROUPKAIA_DOC_FOLDERS,
  GROUPKAIA_DOC_ROOT,
  KAIA_CLIENT_DEPARTMENTS,
  KAIA_PROJECT_SECTIONS,
  KaiaClientDepartmentSpec,
  KaiaPersistedState,
  KaiaProject,
  KaiaSectionName,
  normalizeKaiaKey,
  sanitizePathSegment,
  todayIsoLocal,
} from '../core/groupKaiaEngine.ts';
import type { GroupKaiaStore } from '../core/groupKaiaStore.ts';
import {
  KAIA_COLD_CONTACT_TEMPLATE,
  KAIA_DELIVERY_STAGES,
  KAIA_DIVISIONS,
  KAIA_FISCAL_CALENDAR,
  KAIA_FUNNEL_BENCHMARKS,
  KAIA_PLAN_IDENTITY,
  KAIA_PLAN_TARGETS_2026,
  KAIA_QA_CHECKLIST_ITEMS,
  KAIA_SEASONAL_CALENDAR,
  KAIA_SENSITIVITY_SCENARIOS,
  KAIA_SERVICE_CATALOG,
  KAIA_SLA_MATRIX,
} from '../core/kaiaBusinessPlan.ts';
import type { LogLevel, VirtualFile, VirtualFolder } from '../core/types.ts';
import { buildContractPdfBytes, type KaiaContractKind } from '../utils/contractPdf.ts';
import { addLog, db } from './db.ts';
import { getCompanyRow } from './erpService.ts';

export interface DocumentManagerDeps {
  kaiaStore: GroupKaiaStore;
  getFile: (virtualPath: string) => VirtualFile | undefined;
  listChildren: (folderPath: string) => { folders: VirtualFolder[]; files: VirtualFile[] };
  ensureDriveFolder: (folderPath: string) => void;
  storeUploadedFile: (virtualPath: string, buf: Buffer, contentType: string) => Promise<VirtualFile>;
  deleteVirtualDriveFile?: (virtualPath: string) => void;
  safePublishIndexSnapshot: () => Promise<void>;
  safePublishKaiaSnapshot: (state: KaiaPersistedState) => Promise<void>;
  getStorageMode: () => 'demo' | 'telegram';
  addTeleDiscoLog?: (level: LogLevel, source: string, message: string) => void;
}

export interface ClientDriveFileItem {
  name: string;
  virtualPath: string;
  size: number;
  sizeText: string;
  contentType: string;
  modifiedAtUtc: string;
}

export interface ClientDriveFolderSummary {
  section: KaiaSectionName;
  departmentId: KaiaClientDepartmentSpec['id'];
  departmentLabel: string;
  folderPath: string;
  description: string;
  files: ClientDriveFileItem[];
}

export interface GroupKaiaDocFolderListing {
  id: string;
  department: string;
  title: string;
  path: string;
  description: string;
  files: ClientDriveFileItem[];
}

export function ensureClientDriveFolderTree(
  ensureDriveFolder: (folderPath: string) => void,
  clientName: string
): void {
  const cleanName = clientName.trim() || 'Cliente';
  ensureDriveFolder('/GroupKaia');
  ensureDriveFolder('/GroupKaia/Clientes');
  ensureDriveFolder(buildProjectDriveRoot(cleanName));
  for (const sec of KAIA_PROJECT_SECTIONS) {
    ensureDriveFolder(buildProjectSectionDrivePath(cleanName, sec));
  }
}

export function ensureLinkedKaiaProjectForErpClient(
  kaiaStore: GroupKaiaStore,
  ensureDriveFolder: (folderPath: string) => void,
  params: {
    codcliente: string;
    nombre: string;
    ciudad?: string;
    kaia_project_id?: string;
  }
): { project: KaiaProject; created: boolean } {
  const cleanName = params.nombre.trim();
  const state = kaiaStore.loadState();
  const norm = normalizeKaiaKey(cleanName);

  const existing = state.projects.find(
    (p) =>
      (params.kaia_project_id && p.id === params.kaia_project_id) ||
      normalizeKaiaKey(p.nombre) === norm
  );

  ensureClientDriveFolderTree(ensureDriveFolder, cleanName);

  if (existing) {
    if (params.codcliente && !params.kaia_project_id) {
      db.prepare('UPDATE clientes SET kaia_project_id = ? WHERE codcliente = ?').run(
        existing.id,
        params.codcliente
      );
    }
    return { project: existing, created: false };
  }

  const maxCli = state.projects.reduce((max, p) => {
    const m = /^cli-(\d+)$/.exec(p.id);
    return m ? Math.max(max, Number(m[1])) : max;
  }, 0);
  const newId = `cli-${String(maxCli + 1).padStart(3, '0')}`;
  const today = todayIsoLocal();

  const newProject: KaiaProject = {
    id: newId,
    potencialId: null,
    nombre: cleanName,
    zona: params.ciudad?.trim() || 'Madrid',
    sector: 'Cliente ERP',
    descripcion: `Expediente comercial y documental (${params.codcliente})`,
    virtualFolderPath: buildProjectDriveRoot(cleanName),
    presupuesto: {
      num: params.codcliente || newId.toUpperCase(),
      fecha: today,
      total: 0,
      objetivo: 'Gestión documental y facturación',
    },
    carpeta: createEmptyProjectFolders(params.codcliente || newId.toUpperCase(), '0,00 €'),
  };

  kaiaStore.saveState({
    ...state,
    revision: state.revision + 1,
    projects: [...state.projects, newProject],
  });

  if (params.codcliente) {
    db.prepare('UPDATE clientes SET kaia_project_id = ? WHERE codcliente = ?').run(
      newProject.id,
      params.codcliente
    );
  }

  return { project: newProject, created: true };
}

export function listClientDriveTree(
  deps: Pick<DocumentManagerDeps, 'ensureDriveFolder' | 'listChildren'>,
  clientName: string,
  project?: KaiaProject | null
): {
  rootPath: string;
  departments: readonly KaiaClientDepartmentSpec[];
  folders: ClientDriveFolderSummary[];
} {
  ensureClientDriveFolderTree(deps.ensureDriveFolder, clientName);
  const rootPath = buildProjectDriveRoot(clientName);
  const defaults = createEmptyProjectFolders(
    project?.presupuesto?.num || '—',
    formatEur(project?.presupuesto?.total || 0, 2)
  );

  const folders: ClientDriveFolderSummary[] = [];

  for (const dept of KAIA_CLIENT_DEPARTMENTS) {
    for (const sec of dept.sections) {
      const folderPath = buildProjectSectionDrivePath(clientName, sec);
      const listing = deps.listChildren(folderPath);
      const files: ClientDriveFileItem[] = listing.files
        .map((f) => {
          const name = f.path.split('/').filter(Boolean).pop() || f.path;
          return {
            name,
            virtualPath: f.path,
            size: f.size,
            sizeText: formatSizeDisplay(f.size),
            contentType: f.contentType || 'application/octet-stream',
            modifiedAtUtc: f.modifiedUtc || f.createdUtc,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));

      folders.push({
        section: sec,
        departmentId: dept.id,
        departmentLabel: dept.label,
        folderPath,
        description: project?.carpeta?.[sec]?.desc || defaults[sec].desc,
        files,
      });
    }
  }

  return {
    rootPath,
    departments: KAIA_CLIENT_DEPARTMENTS,
    folders,
  };
}

function buildCorporativoTarifarioMd(): string {
  const lines = [
    `# ${KAIA_PLAN_IDENTITY.brand} — Identidad, Divisiones y Tarifario (${KAIA_PLAN_IDENTITY.year})`,
    '',
    `- **Titular:** ${KAIA_PLAN_IDENTITY.titular} (${KAIA_PLAN_IDENTITY.legalForm})`,
    `- **Sede:** ${KAIA_PLAN_IDENTITY.city}`,
    `- **Web y contacto:** ${KAIA_PLAN_IDENTITY.domain} · ${KAIA_PLAN_IDENTITY.email}`,
    `- **Posicionamiento:** ${KAIA_PLAN_IDENTITY.tagline}`,
    '',
    '## Estructura de Divisiones',
    ...KAIA_DIVISIONS.map(
      (d) => `- **${d.name}** (${d.weightPct} % · ${d.role}): ${d.scope}. _Regla:_ ${d.rule}`
    ),
    '',
    '## Catálogo y Tarifas Recomendadas',
    ...KAIA_SERVICE_CATALOG.map(
      (s) =>
        `- **${s.title}** [${s.division}] — PVP: **${s.recommendedPriceEur} €** (suelo ${s.floorPriceEur} € · ${s.estimatedHours} h · ${s.deliveryWindow})\n  - Incluye: ${s.includes}\n  - Excluye: ${s.excludes}\n  - Ampliación: ${s.upsell}`
    ),
    '',
    `> Ticket suelo absoluto: **${KAIA_PLAN_TARGETS_2026.floorTicketEur} €** · Tarifa suelo efectiva: **${KAIA_PLAN_TARGETS_2026.floorHourlyRateEur} €/h**.`,
  ];
  return lines.join('\n');
}

function buildComercialPlaybookMd(): string {
  return [
    '# Guía Operativa — Departamento Comercial Grupo KAIA',
    '',
    '## Verificación previa (90 segundos)',
    ...KAIA_COLD_CONTACT_TEMPLATE.verificationSteps90s.map((s, i) => `${i + 1}. ${s}`),
    '',
    '## Guion de llamada en frío (4 frases)',
    ...KAIA_COLD_CONTACT_TEMPLATE.fourSentenceScript,
    '',
    `> **Regla de cadencia:** ${KAIA_COLD_CONTACT_TEMPLATE.cadenceRules}`,
    '',
    '## Embudo Mensual Objetivo',
    ...KAIA_FUNNEL_BENCHMARKS.map(
      (b) =>
        `- **${b.step}. ${b.name}** (${b.metric}): ${b.monthlyTarget}/mes (${b.weeklyTargetLabel})${b.conversionPct ? ` · Conv. ${b.conversionPct}%` : ''}`
    ),
  ].join('\n');
}

function buildContabilidadFiscalMd(): string {
  return [
    '# Calendario Fiscal, VeriFactu y Control Económico — Grupo KAIA',
    '',
    '## Obligaciones Fiscales y RETA',
    ...KAIA_FISCAL_CALENDAR.map((f) => `- **${f.obligation}** (${f.schedule}): ${f.note}`),
    '',
    '## Parámetros de Control Año 1',
    `- Objetivo ingresos Año 1: **${KAIA_PLAN_TARGETS_2026.revenueTargetYear1Eur.toLocaleString('es-ES')} €** (${KAIA_PLAN_TARGETS_2026.targetProjectsYear1} proyectos + ${KAIA_PLAN_TARGETS_2026.targetRecurringClients} clientes MRR)`,
    `- Gasto fijo mensual base: **${KAIA_PLAN_TARGETS_2026.fixedCostMonthlyEur} €/mes** (alarma > ${KAIA_PLAN_TARGETS_2026.fixedCostAlarmEur} €/mes)`,
    `- Colchón mínimo de tesorería: **${KAIA_PLAN_TARGETS_2026.cashCushionMinEur.toLocaleString('es-ES')} €** (alarma < ${KAIA_PLAN_TARGETS_2026.cashAlarmThresholdEur.toLocaleString('es-ES')} €)`,
    `- Transición a S.L.: al superar **${KAIA_PLAN_TARGETS_2026.slTransitionMrrEur.toLocaleString('es-ES')} €/mes** MRR o **${KAIA_PLAN_TARGETS_2026.slTransitionRevenueEur.toLocaleString('es-ES')} €** anuales.`,
    '',
    '## Escenarios de Sensibilidad',
    ...KAIA_SENSITIVITY_SCENARIOS.map(
      (s) =>
        `- **${s.name}:** ${s.projectsPerMonth} proy/mes · ticket ${s.averageTicketEur} € -> ${s.annualRevenueEur.toLocaleString('es-ES')} € ingresos / ${s.annualResultEur.toLocaleString('es-ES')} € resultado`
    ),
    '',
    '## Estacionalidad',
    ...KAIA_SEASONAL_CALENDAR.map((c) => `- **${c.period}:** ${c.behavior} -> _Acción:_ ${c.action}`),
  ].join('\n');
}

function buildTecnicoQaSlaMd(): string {
  return [
    '# Protocolo Técnico, QA de Entrega y SLA — Grupo KAIA',
    '',
    '## Fases de Entrega (7 etapas)',
    ...KAIA_DELIVERY_STAGES.map((st) => `- **${st.stage}** (${st.duration}): ${st.what} · _Salida:_ ${st.exit}`),
    '',
    '## Checklist QA Obligatorio Pre-Publicación',
    ...KAIA_QA_CHECKLIST_ITEMS.map((item, idx) => `${idx + 1}. [ ] ${item}`),
    '',
    '## Matriz de Niveles de Servicio (SLA Mantenimiento MRR)',
    ...KAIA_SLA_MATRIX.map(
      (row) => `- **Prioridad ${row.level}** (respuesta máx. **${row.response}**): ${row.description}. _Ej:_ ${row.example}`
    ),
  ].join('\n');
}

function buildLegalRgpdMd(): string {
  return [
    '# Plantillas Legales Web y Cumplimiento RGPD / LOPDGDD / LSSI — Grupo KAIA',
    '',
    '## 1. Aviso Legal (Art. 10 LSSI-CE)',
    '- Incluir en el pie de página de cada proyecto web: Nombre/Razón Social del cliente, NIF/CIF, domicilio social, correo de contacto y datos registrales si es S.L.',
    '',
    '## 2. Política de Privacidad (Art. 13 RGPD y LOPDGDD 3/2018)',
    '- Responsable del tratamiento: el Cliente titular del sitio web.',
    '- Finalidad: atender solicitudes de contacto, presupuestos o reservas.',
    '- Legitimación: consentimiento expreso mediante casilla desmarcada previamente en cada formulario.',
    '- Derechos ARCO-POL: acceso, rectificación, supresión, oposición, limitación y portabilidad.',
    '',
    '## 3. Política de Cookies (Guía AEPD / LSSI)',
    '- Banner en primera capa con botones equiparables: **Aceptar todas**, **Rechazar todas** y **Configurar preferencias**.',
    '- No cargar analítica ni píxeles de terceros antes del consentimiento expreso.',
    '',
    '## 4. Encargo de Tratamiento (Art. 28 RGPD)',
    '- Grupo KAIA actúa únicamente como encargado de tratamiento para soporte, copias de seguridad y mantenimiento técnico bajo instrucciones del Cliente.',
  ].join('\n');
}

export async function syncGroupKaiaDocumentationToDrive(
  deps: DocumentManagerDeps,
  opts?: { forceOverwrite?: boolean }
): Promise<{
  createdCount: number;
  folders: GroupKaiaDocFolderListing[];
}> {
  deps.ensureDriveFolder('/GroupKaia');
  deps.ensureDriveFolder(GROUPKAIA_DOC_ROOT);
  deps.ensureDriveFolder(`${GROUPKAIA_DOC_ROOT}/Departamentos`);
  for (const folder of GROUPKAIA_DOC_FOLDERS) {
    deps.ensureDriveFolder(folder.path);
  }

  const company = getCompanyRow();
  const today = todayIsoLocal();
  let createdCount = 0;

  const ensureDocFile = async (
    virtualPath: string,
    buildContent: () => Buffer | Uint8Array | null,
    contentType: string
  ) => {
    if (!opts?.forceOverwrite && deps.getFile(virtualPath)) {
      return;
    }
    const raw = buildContent();
    if (!raw) return;
    await deps.storeUploadedFile(virtualPath, Buffer.from(raw), contentType);
    createdCount += 1;
  };

  // 1. Official Contract PDF Templates in /GroupKaia/Documentacion/Contratos
  const contractSpecs: Array<{ fileName: string; kind: KaiaContractKind; codigo: string; amount?: number; terms?: string }> = [
    {
      fileName: '01_Plantilla-Contrato-Prestacion-Servicios-Web.pdf',
      kind: 'servicios-web',
      codigo: 'PLANTILLA-CTR-WEB',
      amount: 1090,
      terms: '50 % anticipo al inicio · 50 % a la entrega final',
    },
    {
      fileName: '02_Plantilla-Anexo-V-Anticipo-50.pdf',
      kind: 'anexo-anticipo',
      codigo: 'PLANTILLA-ANEXO-V',
      amount: 1090,
      terms: 'Anticipo 50 % previo a inicio de producción',
    },
    {
      fileName: '03_Plantilla-Contrato-Mantenimiento-MRR.pdf',
      kind: 'mantenimiento-mrr',
      codigo: 'PLANTILLA-CTR-MRR',
      amount: 75,
      terms: 'Cuota mensual recurrente (bolsa 2 h/mes · respuesta 24 h)',
    },
    {
      fileName: '04_Plantilla-Acuerdo-Confidencialidad-NDA-RGPD.pdf',
      kind: 'nda',
      codigo: 'PLANTILLA-NDA-RGPD',
    },
  ];

  for (const tpl of contractSpecs) {
    await ensureDocFile(
      `/GroupKaia/Documentacion/Contratos/${tpl.fileName}`,
      () =>
        buildContractPdfBytes({
          kind: tpl.kind,
          codigo: tpl.codigo,
          fecha: today,
          providerName: company.nombre || 'Grupo KAIA',
          providerCif: company.cifnif || 'B87654321',
          providerCity: company.ciudad || 'Madrid',
          providerEmail: company.email || KAIA_PLAN_IDENTITY.email,
          providerPhone: company.telefono || '910 000 000',
          clientName: '[NOMBRE / RAZÓN SOCIAL DEL CLIENTE]',
          clientCif: '[NIF / CIF CLIENTE]',
          clientCity: 'Madrid',
          amountEur: tpl.amount,
          paymentTerms: tpl.terms,
        }),
      'application/pdf'
    );
  }

  // 2. Corporativo y Plan de Empresa
  const businessPlanAsset = path.resolve(
    process.env.APP_RESOURCE_DIR || process.cwd(),
    'public',
    'assets',
    'aistudio',
    'plan-de-empresa-grupo-kaia__3__76071732.pdf'
  );
  await ensureDocFile(
    '/GroupKaia/Documentacion/Corporativo y Plan de Empresa/Plan-de-Empresa-Grupo-KAIA-2026.pdf',
    () => (fs.existsSync(businessPlanAsset) ? fs.readFileSync(businessPlanAsset) : null),
    'application/pdf'
  );
  await ensureDocFile(
    '/GroupKaia/Documentacion/Corporativo y Plan de Empresa/Identidad-Divisiones-y-Tarifario-KAIA.md',
    () => Buffer.from(buildCorporativoTarifarioMd(), 'utf8'),
    'text/markdown; charset=utf-8'
  );

  // 3. Departamentos/Comercial
  const guidePdf = deps.kaiaStore.getGuidePdfPath();
  await ensureDocFile(
    '/GroupKaia/Documentacion/Departamentos/Comercial/KAIA_Prospeccion_Comunidad_Madrid_2026-11-25.pdf',
    () => (fs.existsSync(guidePdf) ? fs.readFileSync(guidePdf) : null),
    'application/pdf'
  );
  await ensureDocFile(
    '/GroupKaia/Documentacion/Departamentos/Comercial/Guion-Llamada-Frio-y-Embudo-Comercial.md',
    () => Buffer.from(buildComercialPlaybookMd(), 'utf8'),
    'text/markdown; charset=utf-8'
  );

  // 4. Departamentos/Contabilidad y Fiscal
  await ensureDocFile(
    '/GroupKaia/Documentacion/Departamentos/Contabilidad y Fiscal/Calendario-Fiscal-RETA-303-130-VeriFactu.md',
    () => Buffer.from(buildContabilidadFiscalMd(), 'utf8'),
    'text/markdown; charset=utf-8'
  );

  // 5. Departamentos/Tecnico y Web
  await ensureDocFile(
    '/GroupKaia/Documentacion/Departamentos/Tecnico y Web/Checklist-QA-Entrega-y-SLA.md',
    () => Buffer.from(buildTecnicoQaSlaMd(), 'utf8'),
    'text/markdown; charset=utf-8'
  );

  // 6. Legal y Fiscal
  await ensureDocFile(
    '/GroupKaia/Documentacion/Legal y Fiscal/Clausulas-RGPD-LOPDGDD-LSSI-Web.md',
    () => Buffer.from(buildLegalRgpdMd(), 'utf8'),
    'text/markdown; charset=utf-8'
  );

  if (createdCount > 0) {
    await deps.safePublishIndexSnapshot();
    deps.addTeleDiscoLog?.(
      'info' as LogLevel,
      'GroupKaia',
      `Repositorio /GroupKaia/Documentacion actualizado (${createdCount} archivos).`
    );
  }

  return {
    createdCount,
    folders: listGroupKaiaDocumentationTree(deps),
  };
}

export function listGroupKaiaDocumentationTree(
  deps: Pick<DocumentManagerDeps, 'ensureDriveFolder' | 'listChildren'>
): GroupKaiaDocFolderListing[] {
  deps.ensureDriveFolder('/GroupKaia');
  deps.ensureDriveFolder(GROUPKAIA_DOC_ROOT);
  deps.ensureDriveFolder(`${GROUPKAIA_DOC_ROOT}/Departamentos`);

  return GROUPKAIA_DOC_FOLDERS.map((spec) => {
    deps.ensureDriveFolder(spec.path);
    const listing = deps.listChildren(spec.path);
    const files: ClientDriveFileItem[] = listing.files
      .map((f) => ({
        name: f.path.split('/').filter(Boolean).pop() || f.path,
        virtualPath: f.path,
        size: f.size,
        sizeText: formatSizeDisplay(f.size),
        contentType: f.contentType || 'application/octet-stream',
        modifiedAtUtc: f.modifiedUtc || f.createdUtc,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    return {
      id: spec.id,
      department: spec.department,
      title: spec.title,
      path: spec.path,
      description: spec.description,
      files,
    };
  });
}

export async function generateClientContractToTeleDisco(
  deps: DocumentManagerDeps,
  params: {
    codcliente: string;
    kind: KaiaContractKind;
    title?: string;
    scopeSummary?: string;
    amountEur?: number;
    paymentTerms?: string;
    durationLabel?: string;
    fecha?: string;
  }
): Promise<{
  virtualPath: string;
  fileName: string;
  sizeBytes: number;
  codigo: string;
}> {
  const client = db
    .prepare('SELECT * FROM clientes WHERE codcliente = ?')
    .get(params.codcliente) as Record<string, unknown> | undefined;
  if (!client) {
    throw new Error('Cliente no encontrado.');
  }

  const clientName = String(client.nombre);
  const { project } = ensureLinkedKaiaProjectForErpClient(deps.kaiaStore, deps.ensureDriveFolder, {
    codcliente: params.codcliente,
    nombre: clientName,
    ciudad: String(client.ciudad || 'Madrid'),
    kaia_project_id: String(client.kaia_project_id || ''),
  });

  const company = getCompanyRow();
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(params.fecha || ''))
    ? String(params.fecha)
    : todayIsoLocal();

  const kindTagMap: Record<KaiaContractKind, string> = {
    'servicios-web': 'Contrato-Servicios-Web',
    'anexo-anticipo': 'Anexo-V-Anticipo-50',
    'mantenimiento-mrr': 'Contrato-Mantenimiento-MRR',
    nda: 'Acuerdo-NDA-RGPD',
    custom: sanitizePathSegment(params.title || 'Contrato-Personalizado', 'Contrato'),
  };

  const seqSuffix = String(Date.now()).slice(-4);
  const codigo = `CTR-${fecha.slice(0, 4)}-${seqSuffix}`;
  const fileName = `${fecha}_${kindTagMap[params.kind]}_${sanitizePathSegment(params.codcliente, 'CLI')}.pdf`;
  const virtualPath = buildProjectFileDrivePath(clientName, 'Contratos', fileName);

  const pdfBytes = buildContractPdfBytes({
    kind: params.kind,
    codigo,
    fecha,
    title: params.title,
    providerName: company.nombre || 'Grupo KAIA',
    providerCif: company.cifnif || 'B87654321',
    providerCity: company.ciudad || 'Madrid',
    providerEmail: company.email || KAIA_PLAN_IDENTITY.email,
    providerPhone: company.telefono || '910 000 000',
    clientName,
    clientCif: String(client.cifnif || ''),
    clientCity: String(client.ciudad || 'Madrid'),
    clientEmail: String(client.email || ''),
    scopeSummary: params.scopeSummary,
    amountEur: params.amountEur,
    paymentTerms: params.paymentTerms,
    durationLabel: params.durationLabel,
  });

  const buf = Buffer.from(pdfBytes);
  await deps.storeUploadedFile(virtualPath, buf, 'application/pdf');

  // Also link into KaiaProject.carpeta.Contratos
  const state = deps.kaiaStore.loadState();
  const pIdx = state.projects.findIndex((p) => p.id === project.id);
  if (pIdx >= 0) {
    const targetProj = state.projects[pIdx];
    const sec = targetProj.carpeta.Contratos ?? { desc: 'Contratos y NDA', archivos: [] };
    const nextArchivos = [
      ...sec.archivos.filter((f) => f.name !== fileName),
      {
        name: fileName,
        sizeText: formatSizeDisplay(buf.length),
        sizeBytes: buf.length,
        dateText: new Date().toLocaleDateString('es-ES'),
        virtualPath,
        syncedToTelegram: deps.getStorageMode() === 'telegram',
      },
    ].sort((a, b) => a.name.localeCompare(b.name));

    const nextProjects = state.projects.map((p, idx) =>
      idx === pIdx
        ? {
            ...p,
            carpeta: {
              ...p.carpeta,
              Contratos: {
                ...sec,
                archivos: nextArchivos,
              },
            },
          }
        : p
    );

    const saved = deps.kaiaStore.saveState({
      ...state,
      revision: state.revision + 1,
      projects: nextProjects,
    });
    await deps.safePublishKaiaSnapshot(saved);
  }

  await deps.safePublishIndexSnapshot();
  addLog('audit', 'notice', `Contrato ${codigo} (${fileName}) archivado en carpeta Contratos de ${clientName}.`);

  return {
    virtualPath,
    fileName,
    sizeBytes: buf.length,
    codigo,
  };
}

export async function generateDocumentationContractToTeleDisco(
  deps: DocumentManagerDeps,
  params: {
    folderPath?: string;
    kind: KaiaContractKind;
    title: string;
    clientName?: string;
    scopeSummary?: string;
    amountEur?: number;
    paymentTerms?: string;
    durationLabel?: string;
  }
): Promise<{
  virtualPath: string;
  fileName: string;
  sizeBytes: number;
  codigo: string;
}> {
  const allowedFolder =
    GROUPKAIA_DOC_FOLDERS.find((f) => f.path === params.folderPath)?.path ||
    '/GroupKaia/Documentacion/Contratos';
  deps.ensureDriveFolder('/GroupKaia');
  deps.ensureDriveFolder(GROUPKAIA_DOC_ROOT);
  deps.ensureDriveFolder(`${GROUPKAIA_DOC_ROOT}/Departamentos`);
  deps.ensureDriveFolder(allowedFolder);

  const company = getCompanyRow();
  const fecha = todayIsoLocal();
  const codigo = `DOC-${fecha.slice(0, 4)}-${String(Date.now()).slice(-4)}`;
  const slug = sanitizePathSegment(params.title || 'Documento-Grupo-KAIA', 'Documento').replace(/\s+/g, '-');
  const fileName = `${fecha}_${slug}.pdf`;
  const virtualPath = `${allowedFolder}/${fileName}`;

  const pdfBytes = buildContractPdfBytes({
    kind: params.kind,
    codigo,
    fecha,
    title: params.title,
    providerName: company.nombre || 'Grupo KAIA',
    providerCif: company.cifnif || 'B87654321',
    providerCity: company.ciudad || 'Madrid',
    providerEmail: company.email || KAIA_PLAN_IDENTITY.email,
    providerPhone: company.telefono || '910 000 000',
    clientName: params.clientName?.trim() || '[DESTINATARIO / CLIENTE]',
    clientCity: 'Madrid',
    scopeSummary: params.scopeSummary,
    amountEur: params.amountEur,
    paymentTerms: params.paymentTerms,
    durationLabel: params.durationLabel,
  });

  const buf = Buffer.from(pdfBytes);
  await deps.storeUploadedFile(virtualPath, buf, 'application/pdf');
  await deps.safePublishIndexSnapshot();

  return {
    virtualPath,
    fileName,
    sizeBytes: buf.length,
    codigo,
  };
}
