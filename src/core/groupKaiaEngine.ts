export type KaiaProspectStatus =
  | 'sin_contactar'
  | 'contactado'
  | 'interesado'
  | 'presupuesto_enviado'
  | 'cliente'
  | 'descartado';

export type KaiaSectionName =
  | 'Factura'
  | 'Presupuesto'
  | 'Pedidos y Albaranes'
  | 'Compras y Proveedores'
  | 'Contratos'
  | 'Web'
  | 'Logo y estudio de marca'
  | 'Observaciones'
  | 'Guía de edición';

export const KAIA_PROJECT_SECTIONS: readonly KaiaSectionName[] = [
  'Factura',
  'Presupuesto',
  'Pedidos y Albaranes',
  'Compras y Proveedores',
  'Contratos',
  'Web',
  'Logo y estudio de marca',
  'Observaciones',
  'Guía de edición',
] as const;

export interface KaiaClientDepartmentSpec {
  id: 'contabilidad' | 'compras' | 'legal' | 'produccion';
  label: string;
  description: string;
  sections: readonly KaiaSectionName[];
}

export const KAIA_CLIENT_DEPARTMENTS: readonly KaiaClientDepartmentSpec[] = [
  {
    id: 'contabilidad',
    label: 'Contabilidad y Ventas',
    description: 'Facturas, presupuestos, pedidos y albaranes guardados automáticamente por orden cronológico.',
    sections: ['Factura', 'Presupuesto', 'Pedidos y Albaranes'],
  },
  {
    id: 'compras',
    label: 'Compras y Proveedores',
    description: 'Facturas de proveedores, dominios y costes imputados al expediente del cliente.',
    sections: ['Compras y Proveedores'],
  },
  {
    id: 'legal',
    label: 'Contratos y Legal',
    description: 'Contratos de servicios, anexos de anticipo 50 %, NDA y cláusulas RGPD.',
    sections: ['Contratos'],
  },
  {
    id: 'produccion',
    label: 'Producción, Marca y Entregas',
    description: 'Web, identidad visual, informes de mantenimiento y guía de edición del cliente.',
    sections: ['Web', 'Logo y estudio de marca', 'Observaciones', 'Guía de edición'],
  },
] as const;

export const GROUPKAIA_DOC_ROOT = '/GroupKaia/Documentacion';

export interface GroupKaiaDocFolderSpec {
  id: 'contratos' | 'corporativo' | 'comercial' | 'contabilidad' | 'tecnico' | 'legal';
  department: string;
  title: string;
  path: string;
  description: string;
}

export const GROUPKAIA_DOC_FOLDERS: readonly GroupKaiaDocFolderSpec[] = [
  {
    id: 'contratos',
    department: 'Legal y Contratación',
    title: 'Contratos y Anexos',
    path: '/GroupKaia/Documentacion/Contratos',
    description: 'Plantillas oficiales de contrato web, Anexo V anticipo 50 %, mantenimiento MRR y NDA.',
  },
  {
    id: 'corporativo',
    department: 'Dirección y Estrategia',
    title: 'Corporativo y Plan de Empresa',
    path: '/GroupKaia/Documentacion/Corporativo y Plan de Empresa',
    description: 'Plan de empresa Grupo KAIA, estructura de divisiones y tarifario recomendado.',
  },
  {
    id: 'comercial',
    department: 'Depto. Comercial',
    title: 'Comercial y Prospección',
    path: '/GroupKaia/Documentacion/Departamentos/Comercial',
    description: 'Guía de prospección en Madrid, guion de contacto en frío y embudo comercial.',
  },
  {
    id: 'contabilidad',
    department: 'Depto. Contabilidad y Fiscal',
    title: 'Contabilidad y Fiscalidad',
    path: '/GroupKaia/Documentacion/Departamentos/Contabilidad y Fiscal',
    description: 'Calendario fiscal RETA, Modelos 303/130/390, criterios VeriFactu y cobros.',
  },
  {
    id: 'tecnico',
    department: 'Depto. Técnico y Web',
    title: 'Técnico, QA y Entregas',
    path: '/GroupKaia/Documentacion/Departamentos/Tecnico y Web',
    description: 'Checklist QA de entrega, matriz SLA de incidencias y protocolo de traspaso.',
  },
  {
    id: 'legal',
    department: 'Depto. Legal y RGPD',
    title: 'Cláusulas Legales y RGPD',
    path: '/GroupKaia/Documentacion/Legal y Fiscal',
    description: 'Textos tipo RGPD, LOPDGDD, LSSI-CE y avisos legales para sitios web.',
  },
] as const;

export const KAIA_STATUS_LABELS: Record<KaiaProspectStatus, string> = {
  sin_contactar: 'Sin contactar',
  contactado: 'Contactado',
  interesado: 'Interesado',
  presupuesto_enviado: 'Presupuesto enviado',
  cliente: 'Cliente',
  descartado: 'Descartado',
};

export interface KaiaLeadReviews {
  puntuacion: number;
  total: number | null;
}

export interface KaiaProspectLead {
  id: string;
  nombre: string;
  direccion: string;
  zona: string;
  area: string;
  sector: string;
  sector_corto: string;
  lat: number;
  lng: number;
  telefono: string | null;
  instagram: string | null;
  web: boolean;
  web_detalle: string | null;
  observacion: string | null;
  pregunta: string | null;
  resenas: KaiaLeadReviews | null;
  prioridad: 'A' | 'B';
  maps: string | null;
  estado: KaiaProspectStatus;
  nuevo: boolean;
}

export interface KaiaProjectFileEntry {
  name: string;
  sizeText: string;
  sizeBytes: number;
  dateText: string;
  virtualPath: string;
  syncedToTelegram?: boolean;
}

export interface KaiaProjectSection {
  desc: string;
  archivos: KaiaProjectFileEntry[];
}

export interface KaiaProject {
  id: string;
  _test?: boolean;
  potencialId?: string | null;
  nombre: string;
  zona: string;
  sector: string;
  descripcion: string;
  virtualFolderPath: string;
  presupuesto: {
    num: string;
    fecha: string;
    total: number;
    objetivo: string;
  };
  carpeta: Record<KaiaSectionName, KaiaProjectSection>;
}

export interface KaiaPaymentInstallment {
  concepto: string;
  importe: number;
  fecha: string | null;
  estado: 'pendiente' | 'pagado';
}

export interface KaiaAccessEntry {
  servicio: string;
  usuario: string;
  password: string;
  notas?: string;
}

export interface KaiaFinanceRecord {
  cliente_id: string;
  _test?: boolean;
  nombre: string;
  dominio_nombre: string;
  dominio: {
    proveedor: string;
    coste_anual: number;
    compra: string;
    renovacion: string;
  };
  hosting: {
    proveedor: string;
    plan: string;
    coste_anual: number;
    compra?: string;
    renovacion: string;
  };
  pagos: KaiaPaymentInstallment[];
  accesos: KaiaAccessEntry[];
}

export interface KaiaQuoteServiceLine {
  id: string;
  name: string;
  desc: string;
  checked: boolean;
  hours: number;
}

export interface KaiaQuoteExtraLine {
  id: string;
  name: string;
  checked: boolean;
  price: number;
}

export interface KaiaQuoteInput {
  potencialId?: string | null;
  projectId?: string | null;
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
  plazo: string;
  validez: number;
  mostrarHoras: 'si' | 'no';
  services: KaiaQuoteServiceLine[];
  extras: KaiaQuoteExtraLine[];
  bonos: string[];
  bonoOtro: string;
  descuentoPct: number;
  paginas: string;
  funciones: string;
  incluye: string;
  noincluye: string;
  pago: string;
  adicional: string;
  notas: string;
}

export interface KaiaQuoteTotals {
  horas: number;
  subtotal: number;
  descuentoPct: number;
  descuento: number;
  baseImponible: number;
  ivaPct: number;
  iva: number;
  total: number;
}

export interface KaiaQuoteRecord {
  num: string;
  projectId: string;
  potencialId: string | null;
  cliente: string;
  fecha: string;
  total: number;
  createdAtUtc: string;
  updatedAtUtc: string;
  input: KaiaQuoteInput;
  totals: KaiaQuoteTotals;
}

export interface KaiaStudioProfile {
  estudio: string;
  tunombre: string;
  tucontacto: string;
  tarifa: number;
  iva: number;
}

export interface KaiaPersistedState {
  schemaVersion: number;
  revision: number;
  updatedAtUtc: string;
  leads: KaiaProspectLead[];
  projects: KaiaProject[];
  finances: KaiaFinanceRecord[];
  quotes: KaiaQuoteRecord[];
  profile: KaiaStudioProfile;
  quoteCounter: number;
}

export interface KaiaImportAmbiguity {
  incomingName: string;
  matchedId: string;
  matchedName: string;
  reason: 'phone' | 'name_zone';
}

export interface KaiaImportPreview {
  totalRead: number;
  newLeads: KaiaProspectLead[];
  updatedLeads: Array<{ id: string; nombre: string; changedFields: string[] }>;
  unchangedCount: number;
  ambiguousMatches: KaiaImportAmbiguity[];
  skippedInvalidCount: number;
}

export const DEFAULT_KAIA_SERVICES: KaiaQuoteServiceLine[] = [
  {
    id: 'analisis',
    name: 'Reunión y análisis del negocio y la marca',
    desc: 'Objetivos, público, logo, colores, tipografías, coherencia',
    checked: true,
    hours: 3,
  },
  {
    id: 'refs',
    name: 'Búsqueda de referencias y moodboard',
    desc: 'Pinterest + desglose de la dirección visual',
    checked: true,
    hours: 3,
  },
  {
    id: 'identidad',
    name: 'Paleta, tipografías y estilo aplicado a la web',
    desc: 'Sistema visual coherente con la marca',
    checked: true,
    hours: 4,
  },
  {
    id: 'estructura',
    name: 'Estructura y planificación de páginas',
    desc: 'Mapa del sitio, secciones y llamadas a la acción',
    checked: true,
    hours: 3,
  },
  {
    id: 'diseno',
    name: 'Diseño y montaje de la web',
    desc: 'Maquetación y construcción de las páginas',
    checked: true,
    hours: 14,
  },
  {
    id: 'anim',
    name: 'Animaciones e interacciones',
    desc: 'Entradas, hover, transiciones sencillas',
    checked: true,
    hours: 4,
  },
  {
    id: 'wp',
    name: 'Preparación / integración en WordPress',
    desc: 'Tema o paquete listo para instalar, instalación si se acuerda',
    checked: true,
    hours: 5,
  },
  {
    id: 'pruebas',
    name: 'Pruebas, correcciones y publicación',
    desc: 'Móvil, ordenador, enlaces, formularios, ajustes',
    checked: true,
    hours: 4,
  },
  {
    id: 'guia',
    name: 'Guía personalizada + formación básica',
    desc: 'PDF/vídeo para editar textos, imágenes y contacto',
    checked: true,
    hours: 2,
  },
];

export const DEFAULT_KAIA_EXTRAS: KaiaQuoteExtraLine[] = [
  { id: 'textos', name: 'Redacción de textos de la web', checked: false, price: 150 },
  { id: 'fotos', name: 'Selección / edición de fotografías', checked: false, price: 100 },
  { id: 'logo', name: 'Ajuste o rediseño del logo', checked: false, price: 250 },
  { id: 'tradu', name: 'Traducción a otro idioma', checked: false, price: 120 },
  { id: 'tienda', name: 'Tienda online / reservas / funciones extra', checked: false, price: 600 },
  { id: 'mant', name: 'Mantenimiento mensual (cuota aparte)', checked: false, price: 60 },
];

export const KAIA_PACKAGE_HOURS: Record<'landing' | 'web' | 'full', Record<string, number>> = {
  landing: {
    analisis: 2,
    refs: 2,
    identidad: 2,
    estructura: 2,
    diseno: 8,
    anim: 2,
    wp: 4,
    pruebas: 3,
    guia: 1,
  },
  web: {
    analisis: 3,
    refs: 3,
    identidad: 4,
    estructura: 3,
    diseno: 14,
    anim: 4,
    wp: 5,
    pruebas: 4,
    guia: 2,
  },
  full: {
    analisis: 4,
    refs: 4,
    identidad: 6,
    estructura: 4,
    diseno: 20,
    anim: 8,
    wp: 8,
    pruebas: 6,
    guia: 3,
  },
};

export const KAIA_BONOS_OPTIONS = [
  'Vídeo breve de entrega / tutorial',
  'Checklist SEO técnico básico',
  'Checklist de lanzamiento',
  '7 días para correcciones técnicas menores',
] as const;

export const DEFAULT_KAIA_PROFILE: KaiaStudioProfile = {
  estudio: 'Estudio Web Madrid',
  tunombre: 'GroupKaia — Diseño y Webs',
  tucontacto: 'hola@groupkaia.es · Madrid',
  tarifa: 25,
  iva: 21,
};

const SECTORES_CORTOS: Record<string, string> = {
  'Peluquerías y barberías': 'Peluquería',
  'Talleres y automoción': 'Taller',
  'Academias y formación': 'Academia',
  'Estética y belleza': 'Estética',
  'Comercio de moda': 'Moda',
  Restauración: 'Restaurante',
  'Medicina estética': 'Medicina',
  'Fisioterapia y bienestar': 'Fisio',
  'Servicios para mascotas': 'Mascotas',
  'Servicios técnicos': 'Técnico',
};

const UPDATABLE_LEAD_FIELDS: Array<keyof KaiaProspectLead> = [
  'telefono',
  'instagram',
  'web_detalle',
  'observacion',
  'pregunta',
  'resenas',
  'prioridad',
  'direccion',
  'lat',
  'lng',
  'area',
  'sector',
  'sector_corto',
  'maps',
  'zona',
];

export function roundCents(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatEur(value: number, decimals = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  return (
    safe.toLocaleString('es-ES', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }) + ' €'
  );
}

export function formatSizeDisplay(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '1 KB';
  const kb = bytes / 1024;
  if (kb >= 1024) {
    return `${(kb / 1024).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(kb))} KB`;
}

export function todayIsoLocal(now = new Date()): string {
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

export function formatDateEs(isoOrDisplay: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec((isoOrDisplay || '').trim());
  if (!match) return isoOrDisplay || '—';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function daysUntilIsoDate(targetIso: string, now = new Date()): number {
  const targetMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec((targetIso || '').trim());
  if (!targetMatch) return 9999;
  const targetMidnight = Date.UTC(
    Number(targetMatch[1]),
    Number(targetMatch[2]) - 1,
    Number(targetMatch[3])
  );
  const todayMidnight = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((targetMidnight - todayMidnight) / 86_400_000);
}

export function addOneYearIso(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec((isoDate || '').trim());
  if (!match) return isoDate;
  const nextYear = Number(match[1]) + 1;
  return `${nextYear}-${match[2]}-${match[3]}`;
}

export function normalizeKaiaKey(s: string | null | undefined): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

export function extractPhoneDigits(s: string | null | undefined): string {
  return String(s || '').replace(/\D/g, '');
}

export function sanitizePathSegment(raw: string, fallback = 'item'): string {
  const cleaned = String(raw || '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return fallback;
  }
  return cleaned;
}

export function buildProjectDriveRoot(projectName: string): string {
  return `/GroupKaia/Clientes/${sanitizePathSegment(projectName, 'Cliente')}`;
}

export function buildProjectSectionDrivePath(
  projectName: string,
  section: KaiaSectionName
): string {
  return `${buildProjectDriveRoot(projectName)}/${sanitizePathSegment(section, 'Documentos')}`;
}

export function buildProjectFileDrivePath(
  projectName: string,
  section: KaiaSectionName,
  fileName: string
): string {
  return `${buildProjectSectionDrivePath(projectName, section)}/${sanitizePathSegment(fileName, 'archivo')}`;
}

export function createEmptyProjectFolders(
  numPres: string,
  totalText: string
): Record<KaiaSectionName, KaiaProjectSection> {
  return {
    Factura: {
      desc: 'Facturas emitidas y rectificativas ordenadas cronológicamente',
      archivos: [],
    },
    Presupuesto: {
      desc: `Ficha ${numPres} · total ${totalText} (IVA incl.)`,
      archivos: [],
    },
    'Pedidos y Albaranes': {
      desc: 'Pedidos confirmados y albaranes de entrega',
      archivos: [],
    },
    'Compras y Proveedores': {
      desc: 'Facturas de compra y gastos de proveedor vinculados al cliente',
      archivos: [],
    },
    Contratos: {
      desc: 'Contratos de prestación de servicios, anexos de anticipo y NDA',
      archivos: [],
    },
    Web: {
      desc: 'Archivo del proyecto, paquete WordPress y accesos',
      archivos: [],
    },
    'Logo y estudio de marca': {
      desc: 'Material del logo, moodboard, paleta y tipografías',
      archivos: [],
    },
    Observaciones: {
      desc: 'Necesidades detectadas, informes de mantenimiento y acuerdos',
      archivos: [],
    },
    'Guía de edición': {
      desc: 'PDF y vídeo para que el cliente edite su web',
      archivos: [],
    },
  };
}

export function normalizeProjectCarpeta(
  carpeta: Partial<Record<KaiaSectionName, KaiaProjectSection>> | undefined,
  numPres = '—',
  totalText = '0,00 €'
): Record<KaiaSectionName, KaiaProjectSection> {
  const defaults = createEmptyProjectFolders(numPres, totalText);
  const out = {} as Record<KaiaSectionName, KaiaProjectSection>;
  for (const sec of KAIA_PROJECT_SECTIONS) {
    const existing = carpeta?.[sec];
    const archivos = Array.isArray(existing?.archivos)
      ? [...existing.archivos].sort((a, b) => a.name.localeCompare(b.name))
      : [];
    out[sec] = {
      desc: existing?.desc?.trim() ? existing.desc : defaults[sec].desc,
      archivos,
    };
  }
  return out;
}

export function normalizeKaiaProject(project: KaiaProject): KaiaProject {
  return {
    ...project,
    virtualFolderPath: project.virtualFolderPath || buildProjectDriveRoot(project.nombre),
    carpeta: normalizeProjectCarpeta(
      project.carpeta,
      project.presupuesto?.num || '—',
      formatEur(project.presupuesto?.total || 0, 2)
    ),
  };
}

export function classifyErpDocDriveDestination(params: {
  modulo: 'sales' | 'purchase';
  tipodoc: string;
  codserie?: string;
  codigo: string;
  fecha?: string;
  clientName?: string;
}): {
  departmentId: KaiaClientDepartmentSpec['id'];
  departmentLabel: string;
  section: KaiaSectionName;
  folderPath: string;
  fileName: string;
} {
  const cleanClient = String(params.clientName || '').trim();
  const datePrefix = /^\d{4}-\d{2}-\d{2}/.test(String(params.fecha || '').trim())
    ? String(params.fecha).trim().slice(0, 10)
    : todayIsoLocal();
  const safeCodigo = sanitizePathSegment(params.codigo, 'documento');

  if (params.modulo === 'purchase') {
    if (cleanClient) {
      return {
        departmentId: 'compras',
        departmentLabel: 'Compras y Proveedores',
        section: 'Compras y Proveedores',
        folderPath: buildProjectSectionDrivePath(cleanClient, 'Compras y Proveedores'),
        fileName: `${datePrefix}_Compra-${safeCodigo}.pdf`,
      };
    }
    return {
      departmentId: 'compras',
      departmentLabel: 'Contabilidad · Compras',
      section: 'Compras y Proveedores',
      folderPath: '/GroupKaia/Contabilidad/Compras',
      fileName: `${datePrefix}_${safeCodigo}.pdf`,
    };
  }

  let section: KaiaSectionName = 'Factura';
  if (params.tipodoc === 'Presupuesto') {
    section = 'Presupuesto';
  } else if (params.tipodoc === 'Pedido' || params.tipodoc === 'Albaran') {
    section = 'Pedidos y Albaranes';
  }

  const isRect = section === 'Factura' && String(params.codserie || '').toUpperCase() === 'R';
  const fileName = isRect
    ? `${datePrefix}_Rectificativa-${safeCodigo}.pdf`
    : `${datePrefix}_${safeCodigo}.pdf`;

  const resolvedClient = cleanClient || 'Cliente';
  return {
    departmentId: 'contabilidad',
    departmentLabel: 'Contabilidad y Ventas',
    section,
    folderPath: buildProjectSectionDrivePath(resolvedClient, section),
    fileName,
  };
}

export function calculateQuoteTotals(
  input: Pick<KaiaQuoteInput, 'tarifa' | 'iva' | 'descuentoPct' | 'services' | 'extras'>
): KaiaQuoteTotals {
  const tarifa = Math.max(0, Number(input.tarifa) || 0);
  const ivaPct = Math.max(0, Number(input.iva) || 0);
  const descuentoPct = Math.min(100, Math.max(0, Number(input.descuentoPct) || 0));

  let horas = 0;
  let subtotal = 0;

  for (const s of input.services) {
    const h = Math.max(0, Number(s.hours) || 0);
    if (s.checked && h > 0) {
      horas += h;
      subtotal = roundCents(subtotal + roundCents(h * tarifa));
    }
  }

  for (const ex of input.extras) {
    const price = Math.max(0, Number(ex.price) || 0);
    if (ex.checked && price > 0) {
      subtotal = roundCents(subtotal + price);
    }
  }

  const descuento = roundCents((subtotal * descuentoPct) / 100);
  const baseImponible = roundCents(Math.max(0, subtotal - descuento));
  const iva = roundCents((baseImponible * ivaPct) / 100);
  const total = roundCents(baseImponible + iva);

  return {
    horas: roundCents(horas),
    subtotal,
    descuentoPct,
    descuento,
    baseImponible,
    ivaPct,
    iva,
    total,
  };
}

export function calculatePaymentSchedule(total: number): KaiaPaymentInstallment[] {
  const safeTotal = roundCents(Math.max(0, Number(total) || 0));
  const p1 = roundCents(safeTotal * 0.4);
  const p2 = roundCents(safeTotal * 0.4);
  const p3 = roundCents(Math.max(0, safeTotal - p1 - p2));
  return [
    { concepto: '40% firma', importe: p1, fecha: null, estado: 'pendiente' },
    { concepto: '40% diseño aprobado', importe: p2, fecha: null, estado: 'pendiente' },
    { concepto: '20% publicación', importe: p3, fecha: null, estado: 'pendiente' },
  ];
}

export function generateNextQuoteNumber(
  quoteCounter: number,
  existingQuotes: KaiaQuoteRecord[],
  year = new Date().getFullYear()
): { num: string; nextCounter: number } {
  const used = new Set(existingQuotes.map((q) => q.num.trim().toUpperCase()));
  let counter = Math.max(1, Math.floor(quoteCounter || 1));
  while (counter < 99999) {
    const candidate = `P-${year}-${String(counter).padStart(3, '0')}`;
    if (!used.has(candidate.toUpperCase())) {
      return { num: candidate, nextCounter: counter };
    }
    counter++;
  }
  return { num: `P-${year}-${Date.now()}`, nextCounter: counter + 1 };
}

export function convertRawKaiaLead(raw: Record<string, unknown>): Partial<KaiaProspectLead> {
  if (typeof raw.nombre_local === 'string') {
    const loc = (raw.localizacion as Record<string, unknown> | undefined) ?? {};
    const res = (raw.resenas_google as Record<string, unknown> | undefined) ?? {};
    const obs = (raw.observaciones as Record<string, unknown> | undefined) ?? {};
    const web = (raw.web as Record<string, unknown> | undefined) ?? {};
    const igObj = (raw.instagram as Record<string, unknown> | undefined) ?? {};
    const prioObj = (raw.prioridad as Record<string, unknown> | undefined) ?? {};
    const fuentes = (raw.fuentes as Record<string, unknown> | undefined) ?? {};

    const sector = String(raw.sector || 'Servicios');
    const punt = typeof res.puntuacion === 'number' ? res.puntuacion : null;
    const totalRes = typeof res.numero_resenas === 'number' ? res.numero_resenas : null;
    const prioridad = prioObj.codigo === 'A' ? 'A' : 'B';

    return {
      nombre: raw.nombre_local.trim(),
      direccion: String(loc.direccion || ''),
      zona: String(loc.municipio || ''),
      area: String(loc.zona_de_prospeccion || ''),
      sector,
      sector_corto: SECTORES_CORTOS[sector] || sector,
      lat: typeof loc.latitud === 'number' ? loc.latitud : 40.4168,
      lng: typeof loc.longitud === 'number' ? loc.longitud : -3.7038,
      telefono: typeof raw.telefono_formateado === 'string' ? raw.telefono_formateado : null,
      instagram: typeof igObj.usuario === 'string' ? igObj.usuario : null,
      web: false,
      web_detalle: typeof web.estado_en_maps === 'string' ? web.estado_en_maps : null,
      observacion:
        typeof obs.posible_necesidad_a_validar === 'string'
          ? obs.posible_necesidad_a_validar
          : null,
      pregunta:
        typeof obs.pregunta_de_diagnostico === 'string'
          ? obs.pregunta_de_diagnostico
          : null,
      resenas: punt !== null ? { puntuacion: punt, total: totalRes } : null,
      prioridad,
      maps: typeof fuentes.google_maps === 'string' ? fuentes.google_maps : null,
      estado: 'sin_contactar',
      nuevo: prioridad === 'A',
    };
  }

  const nombre = typeof raw.nombre === 'string' ? raw.nombre.trim() : '';
  const sector = typeof raw.sector === 'string' ? raw.sector : 'Servicios';
  const prioridad = raw.prioridad === 'A' ? 'A' : 'B';
  const validStatuses: KaiaProspectStatus[] = [
    'sin_contactar',
    'contactado',
    'interesado',
    'presupuesto_enviado',
    'cliente',
    'descartado',
  ];
  const estado = validStatuses.includes(raw.estado as KaiaProspectStatus)
    ? (raw.estado as KaiaProspectStatus)
    : 'sin_contactar';

  return {
    id: typeof raw.id === 'string' ? raw.id : undefined,
    nombre,
    direccion: typeof raw.direccion === 'string' ? raw.direccion : '',
    zona: typeof raw.zona === 'string' ? raw.zona : '',
    area: typeof raw.area === 'string' ? raw.area : '',
    sector,
    sector_corto:
      typeof raw.sector_corto === 'string'
        ? raw.sector_corto
        : SECTORES_CORTOS[sector] || sector,
    lat: typeof raw.lat === 'number' ? raw.lat : 40.4168,
    lng: typeof raw.lng === 'number' ? raw.lng : -3.7038,
    telefono: typeof raw.telefono === 'string' ? raw.telefono : null,
    instagram: typeof raw.instagram === 'string' ? raw.instagram : null,
    web: Boolean(raw.web),
    web_detalle: typeof raw.web_detalle === 'string' ? raw.web_detalle : null,
    observacion: typeof raw.observacion === 'string' ? raw.observacion : null,
    pregunta: typeof raw.pregunta === 'string' ? raw.pregunta : null,
    resenas:
      raw.resenas && typeof raw.resenas === 'object'
        ? (raw.resenas as KaiaLeadReviews)
        : null,
    prioridad,
    maps: typeof raw.maps === 'string' ? raw.maps : null,
    estado,
    nuevo: Boolean(raw.nuevo),
  };
}

function extractImportArray(rawPayload: unknown): Record<string, unknown>[] {
  if (Array.isArray(rawPayload)) {
    return rawPayload.filter(
      (item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object'
    );
  }
  if (rawPayload && typeof rawPayload === 'object') {
    const obj = rawPayload as Record<string, unknown>;
    const candidate = obj.clientes ?? obj.registros ?? obj.negocios;
    if (Array.isArray(candidate)) {
      return candidate.filter(
        (item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object'
      );
    }
  }
  throw new Error(
    'El archivo JSON debe contener una lista o una clave "clientes", "registros" o "negocios".'
  );
}

export function previewKaiaImport(
  existingLeads: KaiaProspectLead[],
  rawPayload: unknown
): KaiaImportPreview {
  const rows = extractImportArray(rawPayload);
  if (rows.length === 0) {
    throw new Error('La lista de negocios está vacía.');
  }

  const byMaps = new Map<string, KaiaProspectLead>();
  const byPhone = new Map<string, KaiaProspectLead>();
  const byNameZone = new Map<string, KaiaProspectLead>();

  for (const lead of existingLeads) {
    if (lead.maps) byMaps.set(lead.maps, lead);
    const digits = extractPhoneDigits(lead.telefono);
    if (digits) byPhone.set(digits, lead);
    byNameZone.set(`${normalizeKaiaKey(lead.nombre)}|${normalizeKaiaKey(lead.zona)}`, lead);
  }

  let maxNum = existingLeads.reduce((max, item) => {
    const match = /^K(\d+)$/.exec(item.id || '');
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);

  const newLeads: KaiaProspectLead[] = [];
  const updatedLeads: Array<{ id: string; nombre: string; changedFields: string[] }> = [];
  const ambiguousMatches: KaiaImportAmbiguity[] = [];
  let unchangedCount = 0;
  let skippedInvalidCount = 0;

  for (const raw of rows) {
    const converted = convertRawKaiaLead(raw);
    if (!converted.nombre) {
      skippedInvalidCount++;
      continue;
    }

    const nameZoneKey = `${normalizeKaiaKey(converted.nombre)}|${normalizeKaiaKey(converted.zona)}`;
    const phoneDigits = extractPhoneDigits(converted.telefono);

    let match: KaiaProspectLead | undefined = converted.maps
      ? byMaps.get(converted.maps)
      : undefined;
    let matchReason: 'maps' | 'phone' | 'name_zone' | null = match ? 'maps' : null;

    if (!match && phoneDigits) {
      match = byPhone.get(phoneDigits);
      if (match) matchReason = 'phone';
    }
    if (!match) {
      match = byNameZone.get(nameZoneKey);
      if (match) matchReason = 'name_zone';
    }

    if (match) {
      if (
        (matchReason === 'phone' || matchReason === 'name_zone') &&
        normalizeKaiaKey(match.nombre) !== normalizeKaiaKey(converted.nombre)
      ) {
        ambiguousMatches.push({
          incomingName: converted.nombre,
          matchedId: match.id,
          matchedName: match.nombre,
          reason: matchReason,
        });
      }

      const changedFields: string[] = [];
      for (const field of UPDATABLE_LEAD_FIELDS) {
        const nextVal = converted[field];
        const prevVal = match[field];
        if (
          nextVal !== undefined &&
          nextVal !== null &&
          nextVal !== '' &&
          JSON.stringify(nextVal) !== JSON.stringify(prevVal)
        ) {
          changedFields.push(String(field));
        }
      }

      if (changedFields.length > 0) {
        updatedLeads.push({ id: match.id, nombre: match.nombre, changedFields });
      } else {
        unchangedCount++;
      }
    } else {
      maxNum += 1;
      const newLead: KaiaProspectLead = {
        id: `K${String(maxNum).padStart(4, '0')}`,
        nombre: converted.nombre,
        direccion: converted.direccion || '',
        zona: converted.zona || '',
        area: converted.area || '',
        sector: converted.sector || 'Servicios',
        sector_corto: converted.sector_corto || converted.sector || 'Servicios',
        lat: typeof converted.lat === 'number' ? converted.lat : 40.4168,
        lng: typeof converted.lng === 'number' ? converted.lng : -3.7038,
        telefono: converted.telefono ?? null,
        instagram: converted.instagram ?? null,
        web: Boolean(converted.web),
        web_detalle: converted.web_detalle ?? null,
        observacion: converted.observacion ?? null,
        pregunta: converted.pregunta ?? null,
        resenas: converted.resenas ?? null,
        prioridad: converted.prioridad === 'A' ? 'A' : 'B',
        maps: converted.maps ?? null,
        estado: converted.estado || 'sin_contactar',
        nuevo: Boolean(converted.nuevo),
      };
      newLeads.push(newLead);
      if (newLead.maps) byMaps.set(newLead.maps, newLead);
      if (phoneDigits) byPhone.set(phoneDigits, newLead);
      byNameZone.set(nameZoneKey, newLead);
    }
  }

  return {
    totalRead: rows.length,
    newLeads,
    updatedLeads,
    unchangedCount,
    ambiguousMatches,
    skippedInvalidCount,
  };
}

export function commitKaiaImport(
  existingLeads: KaiaProspectLead[],
  rawPayload: unknown
): { leads: KaiaProspectLead[]; preview: KaiaImportPreview } {
  const preview = previewKaiaImport(existingLeads, rawPayload);
  const rows = extractImportArray(rawPayload);
  const nextLeads = existingLeads.map((l) => ({ ...l }));

  const byId = new Map<string, KaiaProspectLead>();
  const byMaps = new Map<string, KaiaProspectLead>();
  const byPhone = new Map<string, KaiaProspectLead>();
  const byNameZone = new Map<string, KaiaProspectLead>();

  for (const lead of nextLeads) {
    byId.set(lead.id, lead);
    if (lead.maps) byMaps.set(lead.maps, lead);
    const digits = extractPhoneDigits(lead.telefono);
    if (digits) byPhone.set(digits, lead);
    byNameZone.set(`${normalizeKaiaKey(lead.nombre)}|${normalizeKaiaKey(lead.zona)}`, lead);
  }

  for (const raw of rows) {
    const converted = convertRawKaiaLead(raw);
    if (!converted.nombre) continue;
    const nameZoneKey = `${normalizeKaiaKey(converted.nombre)}|${normalizeKaiaKey(converted.zona)}`;
    const phoneDigits = extractPhoneDigits(converted.telefono);
    const match =
      (converted.maps ? byMaps.get(converted.maps) : undefined) ||
      (phoneDigits ? byPhone.get(phoneDigits) : undefined) ||
      byNameZone.get(nameZoneKey);

    if (match) {
      for (const field of UPDATABLE_LEAD_FIELDS) {
        const nextVal = converted[field];
        if (nextVal !== undefined && nextVal !== null && nextVal !== '') {
          (match as unknown as Record<string, unknown>)[field] = nextVal;
        }
      }
    }
  }

  for (const added of preview.newLeads) {
    if (!byId.has(added.id)) {
      nextLeads.push(added);
    }
  }

  return { leads: nextLeads, preview };
}

export function upsertQuoteProjectAndFinance(
  state: KaiaPersistedState,
  input: KaiaQuoteInput,
  archiveInfo: {
    pdfPath: string;
    pdfSize: number;
  },
  now = new Date()
): {
  nextState: KaiaPersistedState;
  project: KaiaProject;
  finance: KaiaFinanceRecord;
  quote: KaiaQuoteRecord;
  updatedExisting: boolean;
} {
  const clientName = input.cliente.trim();
  if (!clientName) {
    throw new Error('Falta el nombre del cliente / empresa.');
  }

  const totals = calculateQuoteTotals(input);
  const fecha = (input.fecha || '').trim() || todayIsoLocal(now);
  const dateDisplay = formatDateEs(fecha);
  const totalTxt = formatEur(totals.total, 2);

  // Match prospect explicitly by ID first, fallback to normalized name
  let matchedLead = input.potencialId
    ? state.leads.find((l) => l.id === input.potencialId)
    : undefined;
  if (!matchedLead) {
    const normClient = normalizeKaiaKey(clientName);
    matchedLead = state.leads.find((l) => normalizeKaiaKey(l.nombre) === normClient);
  }

  const nextLeads = state.leads.map((l) =>
    matchedLead && l.id === matchedLead.id
      ? { ...l, estado: 'presupuesto_enviado' as KaiaProspectStatus }
      : l
  );

  // Match existing project by explicit projectId, then potencialId, then normalized name
  let existingProjectIdx = input.projectId
    ? state.projects.findIndex((p) => p.id === input.projectId)
    : -1;
  if (existingProjectIdx < 0 && matchedLead) {
    existingProjectIdx = state.projects.findIndex((p) => p.potencialId === matchedLead!.id);
  }
  if (existingProjectIdx < 0) {
    const normClient = normalizeKaiaKey(clientName);
    existingProjectIdx = state.projects.findIndex((p) => normalizeKaiaKey(p.nombre) === normClient);
  }

  let num = (input.numpres || '').trim();
  let nextCounter = state.quoteCounter;
  if (!num) {
    const generated = generateNextQuoteNumber(state.quoteCounter, state.quotes, now.getFullYear());
    num = generated.num;
    nextCounter = generated.nextCounter + 1;
  } else {
    const numMatch = /^P-\d{4}-(\d+)$/i.exec(num);
    if (numMatch) {
      nextCounter = Math.max(nextCounter, Number(numMatch[1]) + 1);
    }
  }

  const safeNum = sanitizePathSegment(num, 'presupuesto');
  const legacyJsonName = `${safeNum}.json`;
  const legacyHtmlName = `Presupuesto-${safeNum}.html`;
  const safePdfName = `Presupuesto-${safeNum}.pdf`;

  const updatedExisting = existingProjectIdx >= 0;
  let project: KaiaProject;
  const nextProjects = state.projects.map((p) => ({
    ...p,
    carpeta: { ...p.carpeta },
  }));

  if (updatedExisting) {
    const prev = normalizeKaiaProject(nextProjects[existingProjectIdx]);
    const presSection = prev.carpeta.Presupuesto ?? { desc: '', archivos: [] };
    const filteredFiles = presSection.archivos.filter(
      (a) => a.name !== safePdfName && a.name !== legacyJsonName && a.name !== legacyHtmlName
    );
    filteredFiles.push({
      name: safePdfName,
      sizeText: formatSizeDisplay(archiveInfo.pdfSize),
      sizeBytes: archiveInfo.pdfSize,
      dateText: dateDisplay,
      virtualPath: archiveInfo.pdfPath,
    });
    filteredFiles.sort((a, b) => a.name.localeCompare(b.name));

    project = {
      ...prev,
      potencialId: prev.potencialId ?? matchedLead?.id ?? null,
      sector: input.sector.trim() || prev.sector,
      descripcion: input.objetivo.trim() || prev.descripcion,
      presupuesto: {
        num,
        fecha,
        total: totals.total,
        objetivo: input.objetivo.trim(),
      },
      carpeta: {
        ...prev.carpeta,
        Presupuesto: {
          desc: `Ficha ${num} · total ${totalTxt} (IVA incl.)`,
          archivos: filteredFiles,
        },
      },
    };
    nextProjects[existingProjectIdx] = project;
  } else {
    const maxCli = state.projects.reduce((max, p) => {
      const m = /^cli-(\d+)$/.exec(p.id);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0);
    const newId = `cli-${String(maxCli + 1).padStart(3, '0')}`;
    const folders = createEmptyProjectFolders(num, totalTxt);
    folders.Presupuesto.archivos = [
      {
        name: safePdfName,
        sizeText: formatSizeDisplay(archiveInfo.pdfSize),
        sizeBytes: archiveInfo.pdfSize,
        dateText: dateDisplay,
        virtualPath: archiveInfo.pdfPath,
      },
    ];

    project = {
      id: newId,
      potencialId: matchedLead?.id ?? null,
      nombre: clientName,
      zona: matchedLead?.zona || 'Madrid',
      sector: input.sector.trim() || matchedLead?.sector || 'Servicios',
      descripcion: input.objetivo.trim() || input.tipo || 'Proyecto web',
      virtualFolderPath: buildProjectDriveRoot(clientName),
      presupuesto: {
        num,
        fecha,
        total: totals.total,
        objetivo: input.objetivo.trim(),
      },
      carpeta: folders,
    };
    nextProjects.push(project);
  }

  // Upsert finance record linked strictly by cliente_id
  const nextFinances = [...state.finances];
  const finIdx = nextFinances.findIndex((f) => f.cliente_id === project.id);
  const newSchedule = calculatePaymentSchedule(totals.total);
  let finance: KaiaFinanceRecord;

  if (finIdx >= 0) {
    const prevFin = nextFinances[finIdx];
    const allPending = prevFin.pagos.every((p) => p.estado === 'pendiente');
    finance = {
      ...prevFin,
      nombre: project.nombre,
      // Protect already-paid installments; only recalculate schedule if all installments are still pending
      pagos: allPending ? newSchedule : prevFin.pagos,
    };
    nextFinances[finIdx] = finance;
  } else {
    finance = {
      cliente_id: project.id,
      nombre: project.nombre,
      dominio_nombre: 'pendiente de registrar',
      dominio: {
        proveedor: '—',
        coste_anual: 0,
        compra: fecha,
        renovacion: addOneYearIso(fecha),
      },
      hosting: {
        proveedor: '—',
        plan: 'pendiente',
        coste_anual: 0,
        compra: fecha,
        renovacion: addOneYearIso(fecha),
      },
      pagos: newSchedule,
      accesos: [],
    };
    nextFinances.push(finance);
  }

  const nowIso = now.toISOString();
  const quote: KaiaQuoteRecord = {
    num,
    projectId: project.id,
    potencialId: project.potencialId ?? null,
    cliente: project.nombre,
    fecha,
    total: totals.total,
    createdAtUtc: nowIso,
    updatedAtUtc: nowIso,
    input: { ...input, numpres: num, fecha },
    totals,
  };

  const nextQuotes = [...state.quotes.filter((q) => q.num !== num || q.projectId !== project.id), quote];

  return {
    nextState: {
      ...state,
      revision: state.revision + 1,
      updatedAtUtc: nowIso,
      leads: nextLeads,
      projects: nextProjects,
      finances: nextFinances,
      quotes: nextQuotes,
      quoteCounter: nextCounter,
    },
    project,
    finance,
    quote,
    updatedExisting,
  };
}

export function toggleFinancePayment(
  finances: KaiaFinanceRecord[],
  clienteId: string,
  paymentIndex: number,
  now = new Date()
): KaiaFinanceRecord[] {
  const today = todayIsoLocal(now);
  return finances.map((record) => {
    if (record.cliente_id !== clienteId) return record;
    const nextPagos = record.pagos.map((p, idx) => {
      if (idx !== paymentIndex) return p;
      const nextEstado = p.estado === 'pagado' ? 'pendiente' : 'pagado';
      return {
        ...p,
        estado: nextEstado as 'pendiente' | 'pagado',
        fecha: nextEstado === 'pagado' ? today : null,
      };
    });
    return { ...record, pagos: nextPagos };
  });
}

export function updateFinanceDetails(
  finances: KaiaFinanceRecord[],
  clienteId: string,
  patch: {
    dominio_nombre?: string;
    dominio?: Partial<KaiaFinanceRecord['dominio']>;
    hosting?: Partial<KaiaFinanceRecord['hosting']>;
    accesos?: KaiaAccessEntry[];
  }
): KaiaFinanceRecord[] {
  return finances.map((record) => {
    if (record.cliente_id !== clienteId) return record;
    return {
      ...record,
      dominio_nombre:
        typeof patch.dominio_nombre === 'string'
          ? patch.dominio_nombre.trim() || 'pendiente de registrar'
          : record.dominio_nombre,
      dominio: patch.dominio
        ? {
            ...record.dominio,
            ...patch.dominio,
            coste_anual: Math.max(0, Number(patch.dominio.coste_anual ?? record.dominio.coste_anual) || 0),
          }
        : record.dominio,
      hosting: patch.hosting
        ? {
            ...record.hosting,
            ...patch.hosting,
            coste_anual: Math.max(0, Number(patch.hosting.coste_anual ?? record.hosting.coste_anual) || 0),
          }
        : record.hosting,
      accesos: Array.isArray(patch.accesos)
        ? patch.accesos.filter((a) => a.servicio.trim() && a.usuario.trim())
        : record.accesos,
    };
  });
}

export function applyTestDataAction(
  state: KaiaPersistedState,
  action: 'cargar' | 'quitar',
  now = new Date()
): { nextState: KaiaPersistedState; testActive: boolean } {
  const today = todayIsoLocal(now);
  const nextYear = addOneYearIso(today);

  if (action === 'quitar') {
    return {
      nextState: {
        ...state,
        revision: state.revision + 1,
        updatedAtUtc: now.toISOString(),
        projects: state.projects.filter((p) => !p._test),
        finances: state.finances.filter((f) => !f._test),
      },
      testActive: false,
    };
  }

  const hasTestProject = state.projects.some((p) => p._test);
  const hasTestFinance = state.finances.some((f) => f._test);

  const testProject: KaiaProject = {
    id: 'test-001',
    _test: true,
    potencialId: null,
    nombre: '[PRUEBA] Clínica Dental Sonrisa',
    zona: 'Getafe',
    sector: 'Clínica dental',
    descripcion: 'Proyecto de prueba para testear el sistema',
    virtualFolderPath: buildProjectDriveRoot('[PRUEBA] Clínica Dental Sonrisa'),
    presupuesto: {
      num: 'TEST-001',
      fecha: today,
      total: 1210,
      objetivo: 'Web con cita online',
    },
    carpeta: createEmptyProjectFolders('TEST-001', '1.210,00 €'),
  };

  const testFinance: KaiaFinanceRecord = {
    cliente_id: 'test-001',
    _test: true,
    nombre: '[PRUEBA] Clínica Dental Sonrisa',
    dominio_nombre: 'clinicaprueba.es',
    dominio: {
      proveedor: 'IONOS',
      coste_anual: 12,
      compra: today,
      renovacion: nextYear,
    },
    hosting: {
      proveedor: 'IONOS',
      plan: 'Hosting Plus',
      coste_anual: 80,
      compra: today,
      renovacion: nextYear,
    },
    pagos: [
      { concepto: '40% firma', importe: 484, fecha: today, estado: 'pagado' },
      { concepto: '40% diseño aprobado', importe: 484, fecha: null, estado: 'pendiente' },
      { concepto: '20% publicación', importe: 242, fecha: null, estado: 'pendiente' },
    ],
    accesos: [
      { servicio: 'WordPress', usuario: 'admin-prueba', password: 'DemoPassword!2026' },
      { servicio: 'IONOS', usuario: 'prueba@groupkaia.es', password: 'DemoHost!2026' },
    ],
  };

  return {
    nextState: {
      ...state,
      revision: state.revision + 1,
      updatedAtUtc: now.toISOString(),
      projects: hasTestProject ? state.projects : [...state.projects, testProject],
      finances: hasTestFinance ? state.finances : [...state.finances, testFinance],
    },
    testActive: true,
  };
}
