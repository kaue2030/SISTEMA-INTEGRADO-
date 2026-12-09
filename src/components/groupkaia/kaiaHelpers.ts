import {
  DEFAULT_KAIA_EXTRAS,
  DEFAULT_KAIA_PROFILE,
  DEFAULT_KAIA_SERVICES,
  KAIA_STATUS_LABELS,
  KaiaProspectStatus,
  KaiaQuoteInput,
  KaiaStudioProfile,
  todayIsoLocal,
} from '../../core/groupKaiaEngine';

export type KaiaSubTab =
  | 'inicio'
  | 'mapa'
  | 'presupuestos'
  | 'clientes'
  | 'documentacion'
  | 'herramientas';

export const KAIA_SUB_TABS: Array<{ id: KaiaSubTab; label: string }> = [
  { id: 'inicio', label: 'Inicio' },
  { id: 'mapa', label: 'Mapa' },
  { id: 'presupuestos', label: 'Presupuestos' },
  { id: 'clientes', label: 'Clientes' },
  { id: 'documentacion', label: 'Documentación' },
  { id: 'herramientas', label: 'Herramientas' },
];

export function normalizeEntityName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveErpClientCodeForProject<
  T extends { codcliente: string; nombre: string; kaia_project_id?: string },
>(clients: T[], project: { id?: string; nombre?: string }): string | null {
  if (project.id) {
    const byId = clients.find((c) => c.kaia_project_id && c.kaia_project_id === project.id);
    if (byId) return byId.codcliente;
  }
  if (project.nombre) {
    const target = normalizeEntityName(project.nombre);
    const byExact = clients.find((c) => normalizeEntityName(c.nombre) === target);
    if (byExact) return byExact.codcliente;
    const byPartial = clients.find((c) => {
      const n = normalizeEntityName(c.nombre);
      return n.includes(target) || target.includes(n);
    });
    if (byPartial) return byPartial.codcliente;
  }
  return null;
}

export function resolveKaiaProjectIdForClient<
  T extends { id: string; nombre: string },
>(projects: T[], client: { kaia_project_id?: string; nombre?: string }): string | null {
  if (client.kaia_project_id) {
    const byId = projects.find((p) => p.id === client.kaia_project_id);
    if (byId) return byId.id;
  }
  if (client.nombre) {
    const target = normalizeEntityName(client.nombre);
    const byExact = projects.find((p) => normalizeEntityName(p.nombre) === target);
    if (byExact) return byExact.id;
    const byPartial = projects.find((p) => {
      const n = normalizeEntityName(p.nombre);
      return n.includes(target) || target.includes(n);
    });
    if (byPartial) return byPartial.id;
  }
  return null;
}

export const STATUS_ACCENT: Record<
  KaiaProspectStatus,
  { text: string; bg: string; border: string; dot: string }
> = {
  sin_contactar: {
    text: 'text-[#52525A]',
    bg: 'bg-[#FAFAFC]',
    border: 'border-[#E6E6EC]',
    dot: '#A1A1AA',
  },
  contactado: {
    text: 'text-[#08080A]',
    bg: 'bg-[#E9E9E9]',
    border: 'border-[#D4D4DA]',
    dot: '#787882',
  },
  interesado: {
    text: 'text-[#08080A]',
    bg: 'bg-[#DCDCE0]',
    border: 'border-[#B8B8C2]',
    dot: '#52525A',
  },
  presupuesto_enviado: {
    text: 'text-[#000000]',
    bg: 'bg-[#E9E9E9]',
    border: 'border-[#8C8C96]',
    dot: '#3A3A40',
  },
  cliente: {
    text: 'text-[#FFFFFF]',
    bg: 'bg-[#000000]',
    border: 'border-[#08080A]',
    dot: '#000000',
  },
  descartado: {
    text: 'text-[#8C8C96]',
    bg: 'bg-[#FAFAFC]',
    border: 'border-[#E6E6EC]',
    dot: '#D4D4DA',
  },
};

export const MADRID_ZONE_ANCHORS: Array<{ label: string; lat: number; lng: number; zoom: number }> = [
  { label: 'Toda la Comunidad', lat: 40.39, lng: -3.7, zoom: 10 },
  { label: 'Madrid Centro', lat: 40.4168, lng: -3.7038, zoom: 14 },
  { label: 'Chamberí', lat: 40.4342, lng: -3.7037, zoom: 14 },
  { label: 'Salamanca', lat: 40.4295, lng: -3.6797, zoom: 14 },
  { label: 'Chamartín', lat: 40.4596, lng: -3.6776, zoom: 14 },
  { label: 'Retiro', lat: 40.4114, lng: -3.6766, zoom: 14 },
  { label: 'Arganzuela', lat: 40.3982, lng: -3.6967, zoom: 14 },
  { label: 'Moncloa', lat: 40.435, lng: -3.722, zoom: 14 },
  { label: 'Tetuán', lat: 40.4606, lng: -3.6982, zoom: 14 },
  { label: 'Carabanchel', lat: 40.3837, lng: -3.7438, zoom: 14 },
  { label: 'Usera', lat: 40.3822, lng: -3.7068, zoom: 14 },
  { label: 'Puente de Vallecas', lat: 40.386, lng: -3.6626, zoom: 14 },
  { label: 'Getafe', lat: 40.3057, lng: -3.7329, zoom: 13 },
  { label: 'Leganés', lat: 40.3272, lng: -3.7635, zoom: 13 },
  { label: 'Móstoles', lat: 40.3223, lng: -3.8649, zoom: 13 },
  { label: 'Alcorcón', lat: 40.3458, lng: -3.8249, zoom: 13 },
  { label: 'Fuenlabrada', lat: 40.2842, lng: -3.7942, zoom: 13 },
  { label: 'Alcalá de Henares', lat: 40.4818, lng: -3.3645, zoom: 13 },
  { label: 'Alcobendas', lat: 40.5475, lng: -3.642, zoom: 13 },
  { label: 'Pozuelo de Alarcón', lat: 40.4347, lng: -3.8134, zoom: 13 },
  { label: 'Majadahonda', lat: 40.4735, lng: -3.8718, zoom: 13 },
  { label: 'Las Rozas', lat: 40.4929, lng: -3.8737, zoom: 13 },
];

export function getSpanishGreeting(now = new Date()): { greeting: string; dateLabel: string } {
  const hour = now.getHours();
  const greeting =
    hour >= 6 && hour < 14
      ? 'Buenos días'
      : hour >= 14 && hour < 21
        ? 'Buenas tardes'
        : 'Buenas noches';
  const rawDate = now.toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const dateLabel = rawDate.charAt(0).toUpperCase() + rawDate.slice(1);
  return { greeting, dateLabel };
}

export function createInitialQuoteInput(
  profile: KaiaStudioProfile = DEFAULT_KAIA_PROFILE,
  suggestedNum = '',
  prefill?: {
    potencialId?: string | null;
    projectId?: string | null;
    cliente?: string;
    sector?: string;
    objetivo?: string;
  }
): KaiaQuoteInput {
  return {
    potencialId: prefill?.potencialId ?? null,
    projectId: prefill?.projectId ?? null,
    tunombre: profile.tunombre || DEFAULT_KAIA_PROFILE.tunombre,
    tucontacto: profile.tucontacto || DEFAULT_KAIA_PROFILE.tucontacto,
    tarifa: profile.tarifa ?? DEFAULT_KAIA_PROFILE.tarifa,
    iva: profile.iva ?? DEFAULT_KAIA_PROFILE.iva,
    cliente: prefill?.cliente ?? '',
    sector: prefill?.sector ?? '',
    objetivo: prefill?.objetivo ?? '',
    tipo: 'Web corporativa WordPress (4–6 páginas)',
    fecha: todayIsoLocal(),
    numpres: suggestedNum,
    plazo: '3–4 semanas desde entrega de contenidos y confirmación',
    validez: 30,
    mostrarHoras: 'si',
    services: DEFAULT_KAIA_SERVICES.map((s) => ({ ...s })),
    extras: DEFAULT_KAIA_EXTRAS.map((e) => ({ ...e })),
    bonos: [
      'Vídeo breve de entrega / tutorial',
      'Checklist SEO técnico básico',
      'Checklist de lanzamiento',
      '7 días para correcciones técnicas menores',
    ],
    bonoOtro: '',
    descuentoPct: 0,
    paginas: 'Inicio\nServicios\nNosotros / Estudio\nGalería o casos\nContacto + Mapa + WhatsApp',
    funciones:
      'Diseño responsive móvil y ordenador\nBotón de WhatsApp y llamada directa\nFormulario de contacto y mapa interactivo\nOptimización SEO on-page inicial',
    incluye:
      'Diseño personalizado coherente con la marca\nMaquetación completa en WordPress\nConfiguración de SSL y formularios\nGuía personalizada de edición',
    noincluye:
      'Compra de dominio ni contratación de hosting (gestionado por separado o a cargo del cliente)\nFotografía presencial o sesiones de vídeo\nTextos extensos de blog o redacción masiva',
    pago: '40% al aceptar y comenzar el proyecto · 40% al aprobar el diseño principal · 20% antes de la publicación final.',
    adicional:
      'Incluye hasta 2 rondas de ajustes sobre la propuesta aprobada. Cambios mayores fuera de alcance se presupuestan por hora.',
    notas: '',
  };
}

export function statusLabel(status: KaiaProspectStatus): string {
  return KAIA_STATUS_LABELS[status] || status;
}
