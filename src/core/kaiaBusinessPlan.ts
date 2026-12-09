export interface KaiaDivisionInfo {
  id: 'digital' | 'studio' | 'labs';
  name: string;
  weightPct: number;
  role: string;
  scope: string;
  rule: string;
}

export interface KaiaServiceBlockSpec {
  id:
    | 'landing'
    | 'web'
    | 'tienda'
    | 'digitalizacion'
    | 'automatizacion'
    | 'ia'
    | 'studio'
    | 'continuidad';
  division: 'KAIA Digital' | 'KAIA Studio' | 'KAIA Labs';
  title: string;
  shortLabel: string;
  recommendedPriceEur: number;
  floorPriceEur: number;
  estimatedHours: number;
  deliveryWindow: string;
  includes: string;
  excludes: string;
  upsell: string;
  hourlyRateEffectiveEur: number;
  quoteTemplateKey?: 'landing' | 'web' | 'tienda' | 'digitalizacion' | 'automatizacion' | 'ia' | 'studio';
}

export interface KaiaFunnelBenchmark {
  step: number;
  name: string;
  metric: string;
  monthlyTarget: number;
  weeklyTargetLabel: string;
  conversionPct: number | null;
}

export interface KaiaWeeklyTimeBlock {
  id: string;
  label: string;
  shortLabel: string;
  hoursPerWeek: number;
  summary: string;
}

export interface KaiaSensitivityScenario {
  name: 'Optimista' | 'Central (plan)' | 'Conservador' | 'Pesimista';
  projectsPerMonth: number;
  averageTicketEur: number;
  annualRevenueEur: number;
  annualResultEur: number;
}

export interface KaiaControlAlarmInput {
  weeklyContacts: number;
  weeklyProposals: number;
  monthlySignedProjects: number;
  mrrEur: number;
  mrrStagnantMonths: number;
  avgCollectionDays: number;
  billableHoursPct: number;
  monthlyFixedCostEur: number;
  availableCashEur: number;
}

export interface KaiaControlAlarmRow {
  id: string;
  indicator: string;
  frequency: 'Semanal' | 'Mensual';
  source: string;
  thresholdLabel: string;
  currentValueLabel: string;
  status: 'ok' | 'warning' | 'alarm';
  decisionRule: string;
}

export const KAIA_PLAN_IDENTITY = {
  brand: 'Grupo KAIA',
  titular: 'Kaue Barbosa',
  legalForm: 'Autónomo · RETA',
  city: 'Madrid, España',
  domain: 'groupkaia.com',
  email: 'info@groupkaia.com',
  year: 2026,
  tagline: 'Diseño web, comercio electrónico y automatización con inteligencia artificial para pequeños negocios',
} as const;

export const KAIA_PLAN_TARGETS_2026 = {
  initialInvestmentEur: 4530,
  fixedAssetsEur: 2530,
  cashCushionMinEur: 2000,
  cashAlarmThresholdEur: 3000,
  fixedCostMonthlyEur: 215.64,
  fixedCostAlarmEur: 250,
  retaMonthlyEur: 88.64,
  gestoriaMonthlyEur: 49,
  revenueTargetYear1Eur: 28700,
  projectRevenueTargetEur: 22000,
  recurringRevenueTargetEur: 6700,
  targetProjectsYear1: 20,
  targetProjectsPerMonth: 1.7,
  targetAverageTicketEur: 1100,
  targetRecurringClients: 15,
  targetAvgMrrClientEur: 75,
  targetMrrCloseEur: 1150,
  slTransitionMrrEur: 1500,
  slTransitionRevenueEur: 60000,
  targetGrossMarginPct: 98.3,
  breakEvenProjectsPerMonth: 0.2,
  ebtTargetYear1Eur: 24949,
  netIncomeTargetYear1Eur: 19959,
  endingCashTargetEur: 20926,
  floorTicketEur: 450,
  floorHourlyRateEur: 38,
  defaultHourlyRateEur: 60,
  standardExtraHourRateEur: 45,
  maxWeeklyHours: 40,
} as const;

export const KAIA_DIVISIONS: readonly KaiaDivisionInfo[] = [
  {
    id: 'digital',
    name: 'KAIA Digital',
    weightPct: 70,
    role: 'Motor de caja',
    scope: 'Desarrollo web, comercio electrónico, digitalización de procesos y automatización',
    rule: 'Precio cerrado por bloque, anticipo del 50 % antes de producir y entrega en 1–4 semanas.',
  },
  {
    id: 'studio',
    name: 'KAIA Studio',
    weightPct: 20,
    role: 'Marca y diseño',
    scope: 'Identidad visual, dirección creativa y diseño de interfaces monocromáticas',
    rule: 'Diferenciador estético para elevar el ticket medio y evitar competir por precio.',
  },
  {
    id: 'labs',
    name: 'KAIA Labs',
    weightPct: 10,
    role: 'I+D interno',
    scope: 'Estandarización de flujos, plantillas e IA aplicada nacidos de casos reales',
    rule: 'Regla de los 3 clientes: no se construye producto propio hasta que tres clientes tengan el mismo problema.',
  },
] as const;

export const KAIA_SERVICE_CATALOG: readonly KaiaServiceBlockSpec[] = [
  {
    id: 'landing',
    division: 'KAIA Digital',
    title: 'Landing de captación',
    shortLabel: 'Landing 620 €',
    recommendedPriceEur: 620,
    floorPriceEur: 450,
    estimatedHours: 10,
    deliveryWindow: '1–2 semanas',
    includes: '1 página de captación, formulario conectado, SEO base y textos legales',
    excludes: 'Textos largos ni fotografía profesional presencial',
    upsell: 'Campaña de anuncios de búsqueda local',
    hourlyRateEffectiveEur: 62,
    quoteTemplateKey: 'landing',
  },
  {
    id: 'web',
    division: 'KAIA Digital',
    title: 'Web corporativa completa',
    shortLabel: 'Web Corp. 1.090 €',
    recommendedPriceEur: 1090,
    floorPriceEur: 750,
    estimatedHours: 18,
    deliveryWindow: '2–3 semanas',
    includes: 'Hasta 6 páginas, blog, formulario, SEO base, textos legales y guía práctica',
    excludes: 'Tienda online, área privada o multiidioma',
    upsell: 'Idioma adicional (+180 €)',
    hourlyRateEffectiveEur: 60,
    quoteTemplateKey: 'web',
  },
  {
    id: 'tienda',
    division: 'KAIA Digital',
    title: 'Tienda online o reservas',
    shortLabel: 'Tienda 1.750 €',
    recommendedPriceEur: 1750,
    floorPriceEur: 1250,
    estimatedHours: 28,
    deliveryWindow: '3–4 semanas',
    includes: 'Catálogo o reservas, pasarela de pago directa sin comisiones, envíos y gestión básica',
    excludes: 'Facturación ERP integrada o control de stock avanzado',
    upsell: 'Migración de catálogo (+250 €)',
    hourlyRateEffectiveEur: 62,
    quoteTemplateKey: 'tienda',
  },
  {
    id: 'digitalizacion',
    division: 'KAIA Digital',
    title: 'Digitalización / Panel interno',
    shortLabel: 'Panel 950 €',
    recommendedPriceEur: 950,
    floorPriceEur: 590,
    estimatedHours: 15,
    deliveryWindow: '2–3 semanas',
    includes: 'Base de datos operativa, usuarios, permisos, informes y portal interno',
    excludes: 'Aplicación móvil nativa en App Store / Play Store',
    upsell: 'Módulo adicional (presupuesto aparte)',
    hourlyRateEffectiveEur: 63,
    quoteTemplateKey: 'digitalizacion',
  },
  {
    id: 'automatizacion',
    division: 'KAIA Digital',
    title: 'Pack de automatización',
    shortLabel: 'Auto 690 €',
    recommendedPriceEur: 690,
    floorPriceEur: 390,
    estimatedHours: 10,
    deliveryWindow: '1–2 semanas',
    includes: 'Hasta 3 flujos conectados: captación, citas, reseñas y avisos automáticos',
    excludes: 'Integraciones con plataformas sin API pública',
    upsell: 'Flujo extra (+120 €)',
    hourlyRateEffectiveEur: 69,
    quoteTemplateKey: 'automatizacion',
  },
  {
    id: 'ia',
    division: 'KAIA Labs',
    title: 'IA aplicada a operativa',
    shortLabel: 'IA 990 €',
    recommendedPriceEur: 990,
    floorPriceEur: 690,
    estimatedHours: 16,
    deliveryWindow: '2 semanas',
    includes: 'Asistente de clasificación de consultas y respuestas asistidas para el negocio',
    excludes: 'Entrenamiento de modelos privados ni hardware dedicado',
    upsell: 'Flujo de seguimiento conectado (+120 €)',
    hourlyRateEffectiveEur: 62,
    quoteTemplateKey: 'ia',
  },
  {
    id: 'studio',
    division: 'KAIA Studio',
    title: 'Identidad visual (Studio)',
    shortLabel: 'Studio 580 €',
    recommendedPriceEur: 580,
    floorPriceEur: 450,
    estimatedHours: 10,
    deliveryWindow: '2 semanas',
    includes: 'Isotipo geométrico, sistema tipográfico, paleta monocromática y manual de marca',
    excludes: 'Impresión física o sesiones fotográficas presenciales',
    upsell: 'Papelería comercial y vinilo de local',
    hourlyRateEffectiveEur: 58,
    quoteTemplateKey: 'studio',
  },
  {
    id: 'continuidad',
    division: 'KAIA Digital',
    title: 'Continuidad mensual (MRR)',
    shortLabel: 'Soporte 75 €/mes',
    recommendedPriceEur: 75,
    floorPriceEur: 55,
    estimatedHours: 1.5,
    deliveryWindow: 'Mensual (65–145 €/mes)',
    includes: 'Copias de seguridad, actualizaciones, seguridad y 2 h/mes de cambios menores (respuesta 24 h)',
    excludes: 'Nuevas funcionalidades o rediseños completos',
    upsell: 'Bolsa de horas a 45 €/h',
    hourlyRateEffectiveEur: 95,
  },
] as const;

export const KAIA_FUNNEL_BENCHMARKS: readonly KaiaFunnelBenchmark[] = [
  {
    step: 1,
    name: 'Contacto',
    metric: 'Llamadas y mensajes enviados',
    monthlyTarget: 60,
    weeklyTargetLabel: '15 / semana (10 llamadas + 5 visitas)',
    conversionPct: null,
  },
  {
    step: 2,
    name: 'Respuesta',
    metric: 'Contactos que responden',
    monthlyTarget: 15,
    weeklyTargetLabel: '3–4 / semana',
    conversionPct: 25,
  },
  {
    step: 3,
    name: 'Diagnóstico',
    metric: 'Reuniones de 20 minutos realizadas',
    monthlyTarget: 10,
    weeklyTargetLabel: '2–3 / semana',
    conversionPct: 67,
  },
  {
    step: 4,
    name: 'Propuesta',
    metric: 'Propuestas enviadas en 48 h',
    monthlyTarget: 6,
    weeklyTargetLabel: '1–2 / semana',
    conversionPct: 60,
  },
  {
    step: 5,
    name: 'Cierre',
    metric: 'Proyectos firmados con anticipo 50 %',
    monthlyTarget: 2,
    weeklyTargetLabel: '1,7–2 / mes',
    conversionPct: 33,
  },
] as const;

export const KAIA_WEEKLY_TIME_BLOCKS: readonly KaiaWeeklyTimeBlock[] = [
  {
    id: 'venta',
    label: 'Prospección y venta',
    shortLabel: 'Venta 10h',
    hoursPerWeek: 10,
    summary: 'Llamadas, visitas a prioridad A, diagnósticos de 20 min y propuestas',
  },
  {
    id: 'produccion',
    label: 'Producción',
    shortLabel: 'Prod. 20h',
    hoursPerWeek: 20,
    summary: 'Diseño, desarrollo, textos base, automatización y pruebas móviles',
  },
  {
    id: 'soporte',
    label: 'Soporte de clientes',
    shortLabel: 'Soporte 4h',
    hoursPerWeek: 4,
    summary: 'Continuidad mensual, copias de seguridad y cambios menores',
  },
  {
    id: 'admin',
    label: 'Administración y gestoría',
    shortLabel: 'Admin 3h',
    hoursPerWeek: 3,
    summary: 'Facturas VeriFactu, cobros, bancos y obligaciones 303/130',
  },
  {
    id: 'labs',
    label: 'Formación, Labs y revisión',
    shortLabel: 'Labs 3h',
    hoursPerWeek: 3,
    summary: '2 h laboratorio KAIA Labs + 1 h revisión métricas del viernes',
  },
] as const;

export const KAIA_DELIVERY_STAGES = [
  { stage: '1. Contacto', what: 'Entrada por web, redes o prospección; respuesta < 24 h', duration: '1 día', exit: 'Diagnóstico agendado' },
  { stage: '2. Diagnóstico', what: 'Videollamada o visita de 20 min: situación, dolor, objetivo', duration: '20 min', exit: 'Encaje confirmado' },
  { stage: '3. Propuesta', what: 'Documento cerrado: qué entra, qué no entra y ampliaciones', duration: '48 h', exit: 'Propuesta enviada' },
  { stage: '4. Anticipo', what: 'Contrato simplificado (Anexo V) y cobro del 50 %', duration: '1–3 días', exit: 'Cobro confirmado' },
  { stage: '5. Producción', what: 'Diseño, desarrollo, textos y pruebas en móvil', duration: '1–4 semanas', exit: 'Checklist 20 puntos' },
  { stage: '6. Entrega', what: 'Sesión práctica, traspaso de accesos y 50 % restante', duration: '1 día', exit: 'Acta firmada' },
  { stage: '7. Continuidad', what: 'Mantenimiento, copias, cambios menores y soporte 24 h', duration: 'Mensual', exit: 'Cuota MRR activa' },
] as const;

export const KAIA_QA_CHECKLIST_ITEMS: readonly string[] = [
  'Velocidad de carga móvil < 1,5 s y peso de imágenes optimizado',
  'Contraste suficiente y navegación completa por teclado',
  'Textos alternativos (alt) descriptivos en todas las imágenes',
  'Metadatos, título SEO y descripción configurados por página',
  'Formulario de contacto conectado al correo o WhatsApp y probado en móvil',
  'Consentimiento explícito RGPD activo en todos los formularios',
  'Aviso legal, política de privacidad y banner de cookies con opción de rechazo (LSSI)',
  'Certificado SSL/HTTPS activo y redirección correcta sin enlaces rotos',
  'Dominio y alojamiento contratados a nombre del cliente con copia de seguridad diaria',
  'Documento único de accesos guardado en bóveda y sesión práctica de entrega realizada',
] as const;

export const KAIA_SLA_MATRIX = [
  { level: 'Crítica', description: 'El sitio no funciona o no se puede contactar', response: '2 horas', example: 'Web caída, formulario roto' },
  { level: 'Alta', description: 'Función principal afectada', response: '8 horas', example: 'Pasarela de pago o reservas sin funcionar' },
  { level: 'Media', description: 'Error visible sin bloqueo', response: '48 horas', example: 'Enlace roto, imagen mal recortada' },
  { level: 'Baja', description: 'Mejora o cambio menor', response: '5 días', example: 'Cambiar un texto, horario o teléfono' },
] as const;

export const KAIA_SENSITIVITY_SCENARIOS: readonly KaiaSensitivityScenario[] = [
  { name: 'Optimista', projectsPerMonth: 2.5, averageTicketEur: 1250, annualRevenueEur: 43500, annualResultEur: 40375 },
  { name: 'Central (plan)', projectsPerMonth: 1.7, averageTicketEur: 1100, annualRevenueEur: 28700, annualResultEur: 24949 },
  { name: 'Conservador', projectsPerMonth: 1.0, averageTicketEur: 950, annualRevenueEur: 14900, annualResultEur: 9606 },
  { name: 'Pesimista', projectsPerMonth: 0.5, averageTicketEur: 850, annualRevenueEur: 6600, annualResultEur: 629 },
] as const;

export const KAIA_SEASONAL_CALENDAR = [
  { period: 'Enero – Febrero', behavior: 'Presupuesto nuevo y reforma de web', action: 'Campaña de auditoría gratuita' },
  { period: 'Marzo – Junio', behavior: 'Pico principal: temporada alta', action: 'Producción a plena capacidad' },
  { period: 'Julio', behavior: 'Ralentización previa a vacaciones', action: 'Cierre de proyectos en curso' },
  { period: 'Agosto (valle)', behavior: 'Cierre de negocios locales (sin descuentos)', action: 'Plantillas, formación, Labs y mantenimiento' },
  { period: 'Septiembre – Noviembre', behavior: 'Segundo pico de campaña', action: 'Prospección intensiva' },
  { period: 'Diciembre', behavior: 'Cierre administrativo y renovaciones', action: 'Cobros, contabilidad y modelo 390' },
] as const;

export const KAIA_FISCAL_CALENDAR = [
  { obligation: 'IVA trimestral (Modelo 303)', schedule: '20 abr · 20 jul · 20 oct · 30 ene', note: '21 % repercutido menos IVA soportado' },
  { obligation: 'IRPF pago fraccionado (Modelo 130)', schedule: '20 abr · 20 jul · 20 oct · 30 ene', note: '20 % del rendimiento neto acumulado' },
  { obligation: 'Cuota RETA (tarifa plana + MEI)', schedule: 'Mensual (88,64 €/mes año 1)', note: 'Recuperable según convocatoria Comunidad de Madrid' },
  { obligation: 'VeriFactu (RD 1007/2023)', schedule: 'Obligatorio desde 1 jul 2026', note: 'Facturación verificable conforme desde el alta' },
  { obligation: 'Resumen anual IVA (Modelo 390)', schedule: 'Enero (anual)', note: 'Cierre contable y revisión con gestoría' },
] as const;

export const KAIA_COLD_CONTACT_TEMPLATE = {
  verificationSteps90s: [
    'Buscar nombre exacto en Google para confirmar que no existe dominio propio.',
    'Revisar ficha de Google Business (reseñas, fotos y botón de web/teléfono).',
    'Confirmar que el teléfono comercial publicado sigue activo.',
  ],
  fourSentenceScript: [
    '1. Observación concreta: "He visto vuestra ficha en Madrid y las reseñas tan buenas que tenéis..."',
    '2. Problema deducido: "...pero ahora mismo quien os busca no ve vuestros servicios ni puede pedir cita sin llamar."',
    '3. Propuesta de diagnóstico (20 min): "Si te encaja, vemos en 20 minutos qué consultas os están faltando."',
    '4. Salida limpia (sin presión): "Si ahora no es el momento, no te insisto."',
  ],
  cadenceRules:
    'Máximo 2 contactos por negocio · Cero correo masivo en frío · Llamada amparada en art. 19 LOPDGDD sobre actividad profesional.',
} as const;

export function checkPricingFloorWarning(params: {
  baseImponible: number;
  tarifa: number;
}): string[] {
  const warnings: string[] = [];
  if (params.baseImponible > 0 && params.baseImponible < KAIA_PLAN_TARGETS_2026.floorTicketEur) {
    warnings.push(
      `Base por debajo del ticket suelo (${KAIA_PLAN_TARGETS_2026.floorTicketEur} €): el Plan establece reducir alcance antes que bajar margen.`
    );
  }
  if (params.tarifa > 0 && params.tarifa < KAIA_PLAN_TARGETS_2026.floorHourlyRateEur) {
    warnings.push(
      `Tarifa inferior al suelo efectivo de ${KAIA_PLAN_TARGETS_2026.floorHourlyRateEur} €/h (§3.2).`
    );
  }
  return warnings;
}

export function evaluateControlDashboardAlarms(
  input: KaiaControlAlarmInput
): KaiaControlAlarmRow[] {
  return [
    {
      id: 'contacts',
      indicator: 'Contactos nuevos',
      frequency: 'Semanal',
      source: 'CRM Prospección',
      thresholdLabel: '< 15 / semana',
      currentValueLabel: `${input.weeklyContacts} / sem`,
      status: input.weeklyContacts >= 15 ? 'ok' : input.weeklyContacts >= 10 ? 'warning' : 'alarm',
      decisionRule: 'Si falla el volumen comercial, cambiar canal o mensaje de primer contacto.',
    },
    {
      id: 'proposals',
      indicator: 'Propuestas enviadas',
      frequency: 'Semanal',
      source: 'Presupuestos Ficha KAIA',
      thresholdLabel: '< 1 / semana',
      currentValueLabel: `${input.weeklyProposals} / sem`,
      status: input.weeklyProposals >= 1 ? 'ok' : 'warning',
      decisionRule: 'Revisar conversión de diagnóstico de 20 min a propuesta en 48 h.',
    },
    {
      id: 'signed',
      indicator: 'Proyectos firmados',
      frequency: 'Mensual',
      source: 'Facturación y Clientes',
      thresholdLabel: '< 1 / mes',
      currentValueLabel: `${input.monthlySignedProjects} / mes`,
      status: input.monthlySignedProjects >= 1 ? 'ok' : 'alarm',
      decisionRule: '3 meses < 1 proyecto: el problema es comercial, nunca bajar precios.',
    },
    {
      id: 'mrr',
      indicator: 'Ingresos recurrentes (MRR)',
      frequency: 'Mensual',
      source: 'Continuidad y Contabilidad',
      thresholdLabel: 'Sin subida 2 meses',
      currentValueLabel: `${Math.round(input.mrrEur)} €/mes`,
      status: input.mrrStagnantMonths >= 2 ? 'alarm' : input.mrrEur >= 1150 ? 'ok' : 'warning',
      decisionRule: 'Meta Año 1: 15 contratos (1.150 €/mes). Activa S.L. al superar 1.500 €/mes.',
    },
    {
      id: 'collection_days',
      indicator: 'Días de cobro',
      frequency: 'Mensual',
      source: 'Banco y Recibos ERP',
      thresholdLabel: '> 30 días',
      currentValueLabel: `${input.avgCollectionDays} días`,
      status: input.avgCollectionDays > 30 ? 'alarm' : input.avgCollectionDays > 15 ? 'warning' : 'ok',
      decisionRule: 'Si hay proyectos pero falta caja, endurecer anticipo del 50 % antes de producir.',
    },
    {
      id: 'billable_pct',
      indicator: 'Horas facturables',
      frequency: 'Mensual',
      source: 'Registro semanal (máx 40 h)',
      thresholdLabel: '< 50 %',
      currentValueLabel: `${Math.round(input.billableHoursPct)} %`,
      status: input.billableHoursPct >= 55 ? 'ok' : input.billableHoursPct >= 50 ? 'warning' : 'alarm',
      decisionRule: 'Si bajan del 50 %, el alcance está mal cerrado y hay que revisar plantillas.',
    },
    {
      id: 'fixed_cost',
      indicator: 'Gasto fijo mensual',
      frequency: 'Mensual',
      source: 'Contabilidad y Gestoría',
      thresholdLabel: '> 250 €/mes',
      currentValueLabel: `${input.monthlyFixedCostEur.toFixed(2).replace('.', ',')} €/mes`,
      status: input.monthlyFixedCostEur > 250 ? 'alarm' : 'ok',
      decisionRule: 'Cada suscripción nueva debe sustituir a otra o ahorrar > 1 h/semana.',
    },
    {
      id: 'cash',
      indicator: 'Caja disponible',
      frequency: 'Mensual',
      source: 'Tesorería ERP',
      thresholdLabel: '< 3.000 € (crítico < 2.000 €)',
      currentValueLabel: `${Math.round(input.availableCashEur).toLocaleString('es-ES')} €`,
      status:
        input.availableCashEur < 2000
          ? 'alarm'
          : input.availableCashEur < 3000
            ? 'warning'
            : 'ok',
      decisionRule: 'Si baja de 2.000 € durante dos meses, suspender inversiones y renegociar cobros.',
    },
  ];
}
