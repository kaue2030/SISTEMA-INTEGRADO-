export type ManualTargetSection =
  | 'dashboard'
  | 'clients'
  | 'sales'
  | 'purchases'
  | 'domains'
  | 'maintenance'
  | 'warehouse'
  | 'accounting'
  | 'admin';

export type VisualButtonVariant = 'primary' | 'secondary' | 'tab' | 'link' | 'sidebar' | 'chip';

export interface ManualUiButton {
  label: string;
  variant: VisualButtonVariant;
  iconName?:
    | 'plus'
    | 'pdf'
    | 'play'
    | 'key'
    | 'download'
    | 'copy'
    | 'check'
    | 'refresh'
    | 'clock'
    | 'arrow'
    | 'edit'
    | 'settings';
}

export interface ManualStepItem {
  stepNumber: number;
  title: string;
  action: string;
  result: string;
  uiButtons: ManualUiButton[];
}

export interface ManualChapter {
  id: string;
  code: string;
  title: string;
  subtitle: string;
  targetSection?: ManualTargetSection;
  targetLabel?: string;
  purpose: string;
  keyRules: string[];
  steps: ManualStepItem[];
  technicalNotes: {
    endpoints: string[];
    tables: string[];
    outputs: string;
  };
}

export const SYSTEM_OVERVIEW = {
  title: 'FacturaScripts ERP · Manual Visual y Guía Paso a Paso',
  version: '2026.72 · Edición Servicios, Facturación y Mantenimiento',
  purpose:
    'Plataforma integral de gestión empresarial (ERP) diseñada para empresas y estudios de servicios digitales. Centraliza en una sola base de datos SQLite la facturación de ventas y compras, la contabilidad automática por partida doble, el control de expedientes de clientes, el seguimiento de renovaciones de dominios/hosting y la gestión mensual de incidencias y bolsas de horas de mantenimiento.',
  architectureSummary: [
    'Frontend SPA en React + TypeScript + Tailwind CSS servido en el puerto 3000.',
    'Backend API en Node.js + Express (server.ts) con autenticación Bearer HMAC-SHA256 y protección anti-fuerza bruta IPFilter.',
    'Base de datos local SQLite (node:sqlite) persistida en MyFiles/facturascripts.sqlite con transacciones ACID.',
    'Motor fiscal español (CalculatorModSpain) con soporte de IVA estándar, Recargo de Equivalencia, IRPF, Bienes Usados (REBU) e inversiones intracomunitarias (AIB/ISP).',
    'Generadores propios de PDF A4 (sin dependencias externas): facturas comerciales con plantilla corporativa, informes mensuales de mantenimiento y este manual visual.',
  ],
};

export const MANUAL_CHAPTERS: ManualChapter[] = [
  {
    id: 'inicio',
    code: '01',
    title: 'Instalación Inicial, Asistente Fiscal y Acceso',
    subtitle: 'Primer arranque, configuración de empresa y seguridad de sesión',
    targetSection: 'admin',
    targetLabel: 'Ir a Administración y Wizard',
    purpose:
      'Prepara la base de datos SQLite en MyFiles/, registra los datos fiscales de tu empresa, crea el usuario administrador y define las reglas de cálculo de impuestos que utilizarán todas las facturas.',
    keyRules: [
      'La contraseña inicial debe tener al menos 6 caracteres y se almacena cifrada con crypto.scryptSync (sal aleatoria de 16 bytes).',
      'El método de cálculo puede ser classic (base imponible estándar) o price-adjusted (ajuste desde PVP con IVA incluido).',
      'Si marcas "Cargar catálogo de ejemplo", el sistema crea clientes reales de prueba, proveedores, productos REBU, dominios, facturas, asientos y 6 incidencias iniciales.',
      'El inicio de sesión está protegido por IPFilter: tras varios intentos fallidos bloquea temporalmente la IP.',
    ],
    steps: [
      {
        stepNumber: 1,
        title: 'Comprobar entorno en el Instalador',
        action:
          'Al abrir la aplicación por primera vez, verifica en la columna izquierda que Node.js, SQLite nativo y la carpeta MyFiles/ aparecen activos y escribibles.',
        result: 'El sistema confirma que puede persistir todos los datos localmente sin servicios externos.',
        uiButtons: [{ label: 'Cargar catálogo de ejemplo', variant: 'chip', iconName: 'check' }],
      },
      {
        stepNumber: 2,
        title: 'Completar datos fiscales e instalar',
        action:
          'Introduce Razón Social, CIF/NIF válido, País (ESP), Régimen de IVA, usuario administrador y contraseña, y pulsa el botón de instalación.',
        result: 'Se crean las tablas del ERP y se genera tu primera sesión autenticada.',
        uiButtons: [{ label: 'Instalar FacturaScripts', variant: 'primary', iconName: 'play' }],
      },
      {
        stepNumber: 3,
        title: 'Confirmar domicilio en el Asistente (Wizard) y entrar',
        action:
          'Revisa la dirección fiscal y ciudad en el asistente inicial y confirma para acceder al menú completo. En sesiones futuras entrarás con tu usuario.',
        result: 'El estado wizard_done pasa a completado y se abre el Panel de Control.',
        uiButtons: [
          { label: 'Guardar y abrir Panel de Control', variant: 'primary', iconName: 'check' },
          { label: 'Entrar al ERP', variant: 'secondary', iconName: 'arrow' },
        ],
      },
    ],
    technicalNotes: {
      endpoints: ['GET /api/bootstrap', 'POST /api/install', 'POST /api/login', 'POST /api/wizard', 'GET /api/me'],
      tables: ['fs_meta', 'empresas', 'users', 'ip_filter', 'minilog'],
      outputs: 'Token Bearer en memoria de cliente (12 h de validez) y base SQLite inicializada.',
    },
  },
  {
    id: 'dashboard',
    code: '02',
    title: 'Panel de Control Ejecutivo',
    subtitle: 'Visión inmediata de ventas, compras, cobros, dominios y horas de mantenimiento',
    targetSection: 'dashboard',
    targetLabel: 'Abrir Panel de control',
    purpose:
      'Ofrece en una sola pantalla el estado económico y operativo actual de la empresa sin necesidad de navegar por múltiples informes.',
    keyRules: [
      'Los 4 KPIs superiores suman únicamente facturas emitidas/recibidas (no presupuestos ni pedidos editables).',
      'La tarjeta "Stock bajo" muestra productos controlados con 5 o menos unidades disponibles y ofrece acceso directo al módulo de Almacén.',
      'La tarjeta "Avisos de caducidad Dominios / Hosting (30d)" alerta sobre renovaciones vencidas o próximas en los siguientes 30 días.',
      'La tarjeta "Horas de mantenimiento" resume las incidencias del mes actual y resalta los clientes que ya han superado su bolsa mensual.',
    ],
    steps: [
      {
        stepNumber: 1,
        title: 'Usar los accesos rápidos de cabecera',
        action:
          'Desde la barra superior del Panel de control puedes abrir la contabilidad, ir a Compras o iniciar una factura de venta en un solo clic.',
        result: 'Accedes a los flujos diarios más frecuentes sin recorrer el menú lateral.',
        uiButtons: [
          { label: 'Libro Diario y PGC', variant: 'secondary' },
          { label: 'Compras', variant: 'secondary' },
          { label: '+ Nueva factura de venta', variant: 'primary', iconName: 'plus' },
        ],
      },
      {
        stepNumber: 2,
        title: 'Atender alertas operativas desde las tarjetas laterales',
        action:
          'Revisa los bloques de documentos recientes, stock bajo, renovaciones de dominios (30d) y excesos de horas, y pulsa el enlace de su cabecera.',
        result: 'Saltas directamente al módulo afectado para facturar, reponer o renovar.',
        uiButtons: [
          { label: 'Ver todos', variant: 'link' },
          { label: 'Almacén', variant: 'link' },
          { label: 'Dominios y Hosting', variant: 'link' },
          { label: 'Incidencias y Horas', variant: 'link' },
        ],
      },
    ],
    technicalNotes: {
      endpoints: ['GET /api/dashboard'],
      tables: ['documents', 'recibos', 'productos', 'dominios_hosting', 'incidencias_mantenimiento', 'clientes_mantenimiento'],
      outputs: 'Resumen agregado de KPIs, alertas de renovación y estado mensual de mantenimiento.',
    },
  },
  {
    id: 'clientes',
    code: '03',
    title: 'Clientes y Expediente 360°',
    subtitle: 'Gestión unificada por cliente de facturas, albaranes, proveedores, dominios e incidencias',
    targetSection: 'clients',
    targetLabel: 'Ir a Clientes',
    purpose:
      'Agrupa toda la actividad comercial, técnica y financiera de cada cliente en un único expediente para saber al instante qué se le ha facturado, qué gastos de proveedor tiene asociados y cuántas horas de soporte lleva consumidas.',
    keyRules: [
      'El alta de clientes valida el formato oficial español de CIF (módulo 10) o DNI/NIE (módulo 23).',
      'Cada cliente muestra su riesgo vivo actual frente al límite de crédito configurado (riesgomax).',
      'La pestaña "Proveedores y Compras" reúne tanto facturas de compra vinculadas al cliente como proveedores de sus dominios/hosting.',
      'La pestaña "Incidencias y horas" permite ver el consumo de bolsa mensual del cliente, descargar su PDF de mantenimiento y registrar incidencias rápidas sin salir de su ficha.',
    ],
    steps: [
      {
        stepNumber: 1,
        title: 'Buscar o dar de alta un nuevo cliente',
        action:
          'Filtra en el buscador por nombre, CIF o código (ej. CLI0001) o abre el formulario rápido de alta con validación fiscal automática.',
        result: 'Se carga el expediente 360° o se registra el nuevo cliente en la base de datos.',
        uiButtons: [
          { label: 'Nuevo cliente', variant: 'primary', iconName: 'plus' },
          { label: 'Guardar cliente', variant: 'secondary', iconName: 'check' },
        ],
      },
      {
        stepNumber: 2,
        title: 'Crear venta o imputar factura de proveedor al cliente',
        action:
          'Dentro del expediente abierto, pulsa para crear una factura/albarán preasignado al cliente o imputar un gasto externo de proveedor a su proyecto.',
        result: 'El documento nace vinculado automáticamente a ese cliente sin duplicar capturas.',
        uiButtons: [
          { label: 'Nueva factura / albarán', variant: 'primary', iconName: 'plus' },
          { label: 'Guardar factura de proveedor', variant: 'secondary', iconName: 'plus' },
        ],
      },
      {
        stepNumber: 3,
        title: 'Navegar por las 7 pestañas del expediente y registrar horas',
        action:
          'Cambia de pestaña para revisar documentos, albaranes, proveedores, dominios, recibos o anotar incidencias rápidas con el botón de horas.',
        result: 'Puedes visualizar/descargar PDFs, facturar albaranes o guardar horas sin cambiar de pantalla.',
        uiButtons: [
          { label: 'Todo del cliente', variant: 'tab' },
          { label: 'Facturas', variant: 'tab' },
          { label: 'Incidencias y horas', variant: 'tab' },
          { label: 'Guardar horas', variant: 'primary', iconName: 'clock' },
        ],
      },
    ],
    technicalNotes: {
      endpoints: ['GET /api/clients-workspace', 'POST /api/customers', 'GET /api/customers/:codcliente/workspace'],
      tables: ['clientes', 'documents', 'proveedores', 'dominios_hosting', 'recibos', 'incidencias_mantenimiento'],
      outputs: 'Vista consolidada de riesgo vivo, documentos, proveedores vinculados, dominios e incidencias.',
    },
  },
  {
    id: 'ventas',
    code: '04',
    title: 'Ventas: Presupuestos, Pedidos, Albaranes y Facturas',
    subtitle: 'Ciclo documental completo, tarifas, PDF corporativo, rectificativas y recibos',
    targetSection: 'sales',
    targetLabel: 'Ir a Ventas',
    purpose:
      'Controla todo el proceso comercial con tus clientes desde la oferta inicial hasta el cobro final, calculando automáticamente bases, descuentos en cascada, IVA, recargo de equivalencia, IRPF y asientos contables.',
    keyRules: [
      'Solo las Facturas generan recibos de cobro, asientos en el Libro Diario y descuentan stock disponible.',
      'Los Presupuestos, Pedidos y Albaranes permanecen editables hasta que los conviertes o agrupas en Factura.',
      'Las facturas emitidas en Serie A pueden rectificarse (Serie R) para abonar o corregir importes sin alterar el histórico fiscal.',
      'Todos los documentos de venta incluyen vista previa con la plantilla corporativa y generación de PDF A4 descargable.',
    ],
    steps: [
      {
        stepNumber: 1,
        title: 'Seleccionar pestaña y abrir el editor documental',
        action:
          'Elige la pestaña del ciclo comercial (Presupuestos, Pedidos, Albaranes, Facturas o Recibos) y pulsa el botón principal para crear un documento.',
        result: 'Se abre el asistente de líneas con la tarifa y régimen fiscal del cliente ya aplicados.',
        uiButtons: [
          { label: 'Presupuestos', variant: 'tab' },
          { label: 'Facturas', variant: 'tab' },
          { label: '+ Nuevo documento', variant: 'primary', iconName: 'plus' },
        ],
      },
      {
        stepNumber: 2,
        title: 'Convertir, rectificar o abrir la vista previa PDF',
        action:
          'En la fila de cada documento usa los botones de acción directa para generar PDF comercial, convertir presupuestos/albaranes en factura o rectificar Serie R.',
        result: 'Se actualiza el código correlativo (FAC/ALB/PED/PRE) y se genera el PDF corporativo con logotipo.',
        uiButtons: [
          { label: 'Ver / PDF', variant: 'secondary', iconName: 'pdf' },
          { label: 'Facturar', variant: 'primary', iconName: 'arrow' },
          { label: 'Rectificar', variant: 'secondary', iconName: 'edit' },
        ],
      },
      {
        stepNumber: 3,
        title: 'Gestionar cobros en la pestaña Recibos',
        action:
          'Accede a la pestaña de Recibos y marca cada vencimiento como cobrado cuando recibas la transferencia del cliente.',
        result: 'El saldo pendiente de la factura pasa a 0,00 € y el riesgo vivo del cliente se libera.',
        uiButtons: [
          { label: 'Recibos', variant: 'tab' },
          { label: 'Marcar cobrado', variant: 'secondary', iconName: 'check' },
        ],
      },
    ],
    technicalNotes: {
      endpoints: [
        'GET /api/documents?modulo=sales',
        'POST /api/documents',
        'POST /api/documents/:id/stitch',
        'POST /api/documents/:id/rectify',
        'POST /api/receipts/:id/toggle-pay',
      ],
      tables: ['documents', 'document_lines', 'recibos', 'asientos', 'partidas'],
      outputs: 'Código correlativo (FAC/ALB/PED/PRE), PDF comercial con logotipo, recibos y asiento contable.',
    },
  },
  {
    id: 'compras',
    code: '05',
    title: 'Compras y Proveedores',
    subtitle: 'Registro de gastos, facturas de proveedor, imputación a clientes y pagos',
    targetSection: 'purchases',
    targetLabel: 'Ir a Compras',
    purpose:
      'Registra las facturas recibidas de proveedores y acreedores, soporta operaciones intracomunitarias o inversión del sujeto pasivo y permite vincular un gasto a un cliente concreto para conocer la rentabilidad real de cada proyecto.',
    keyRules: [
      'Permite dar de alta nuevos proveedores con validación fiscal directa desde la pantalla de compras.',
      'Opcionalmente puedes vincular cada factura de compra a un cliente del catálogo (codcliente_relacionado).',
      'Los PDFs generados para facturas de compra omiten intencionadamente el logotipo comercial de tu estudio para distinguirlos de las facturas emitidas.',
    ],
    steps: [
      {
        stepNumber: 1,
        title: 'Registrar nueva factura o gasto de proveedor',
        action:
          'Desde el módulo Compras pulsa para registrar un gasto, elige proveedor (o créalo al vuelo) y vincula un cliente si es un coste refacturable.',
        result: 'El gasto queda asociado al proveedor y aparece también dentro del expediente del cliente.',
        uiButtons: [{ label: '+ Registrar gasto / factura', variant: 'primary', iconName: 'plus' }],
      },
      {
        stepNumber: 2,
        title: 'Revisar documento PDF de compra y pagar vencimiento',
        action:
          'Pulsa para abrir el comprobante PDF de compra (sin logotipo comercial) y gestiona el pago desde la pestaña Recibos.',
        result: 'Se contabiliza automáticamente en el grupo 600 e IVA soportado 472.',
        uiButtons: [
          { label: 'Ver / PDF', variant: 'secondary', iconName: 'pdf' },
          { label: 'Recibos', variant: 'tab' },
        ],
      },
    ],
    technicalNotes: {
      endpoints: ['GET /api/documents?modulo=purchase', 'POST /api/suppliers', 'POST /api/documents', 'POST /api/documents/:id/link-client'],
      tables: ['proveedores', 'documents', 'document_lines', 'recibos', 'asientos'],
      outputs: 'Documento PRV2026A..., recibo de pago a proveedor y apunte contable automático.',
    },
  },
  {
    id: 'dominios',
    code: '06',
    title: 'Dominios y Hosting por Cliente',
    subtitle: 'Control de renovaciones, gráficas de margen, alertas y facturación directa',
    targetSection: 'domains',
    targetLabel: 'Ir a Dominios y Hosting',
    purpose:
      'Evita olvidos en renovaciones de dominios y servidores de clientes, controla el margen económico entre el coste del proveedor y el precio al cliente, y permite facturar cualquier renovación en un clic o saltar al presupuestador unificado Ficha KAIA en Ventas.',
    keyRules: [
      'Clasifica automáticamente cada servicio como Activo, Por renovar (≤ 30 días) o Vencido.',
      'Permite ajustar en línea el margen deseado en euros (€) o porcentaje (%) recalculando el PVP al cliente al instante.',
      'Integra gráficas interactivas D3 para visualizar distribución de suscripciones, ingresos/costes y calendario de renovaciones.',
      'Conecta directamente con Ventas -> Presupuesto (Ficha KAIA) para emitir presupuestos con sincronización a TeleDisco.',
    ],
    steps: [
      {
        stepNumber: 1,
        title: 'Supervisar alertas D3 y renovar servicios próximos',
        action:
          'En la pestaña de Resumen D3 y Alertas revisa los vencimientos ≤ 30 días y pulsa el botón de renovación inmediata en cualquier alerta crítica.',
        result: 'La fecha de renovación avanza automáticamente un año o mes según su periodicidad.',
        uiButtons: [
          { label: 'Resumen D3 y Alertas', variant: 'tab' },
          { label: 'Renovar ahora', variant: 'primary', iconName: 'refresh' },
        ],
      },
      {
        stepNumber: 2,
        title: 'Gestionar tabla de clientes y facturar renovaciones',
        action:
          'Entra en la pestaña de Registro por Cliente, ajusta costes/márgenes o usa los botones de fila para renovar o generar factura de venta/compra.',
        result: 'El código de factura generada queda enlazado directamente en la fila del dominio.',
        uiButtons: [
          { label: 'Registro por Cliente', variant: 'tab' },
          { label: 'Renovar', variant: 'secondary', iconName: 'refresh' },
          { label: 'Presupuestar (Ficha KAIA) →', variant: 'secondary', iconName: 'arrow' },
        ],
      },
    ],
    technicalNotes: {
      endpoints: [
        'GET /api/domains-hosting',
        'POST /api/domains-hosting',
        'POST /api/domains-hosting/:id/renew',
        'POST /api/domains-hosting/:id/invoice',
        'DELETE /api/domains-hosting/:id',
      ],
      tables: ['dominios_hosting', 'documents'],
      outputs: 'Cálculo de margen, avance automático de vencimientos y facturas vinculadas.',
    },
  },
  {
    id: 'mantenimiento',
    code: '07',
    title: 'Incidencias, Horas de Mantenimiento e Informe Mensual',
    subtitle: 'Registro de actuaciones, control de bolsa mensual, informe al cliente y cobro de excesos',
    targetSection: 'maintenance',
    targetLabel: 'Ir a Incidencias y Horas',
    purpose:
      'Registra cada llamada, correo o intervención técnica dedicada a un cliente, compara al final de mes si ha superado las horas contratadas en su bolsa mensual, genera un informe cronológico profesional para enviarle si lo solicita y factura automáticamente las horas adicionales.',
    keyRules: [
      'Cada cliente tiene su propia configuración mensual: horas incluidas en bolsa, tarifa por hora extra (€/h) y cuota fija mensual opcional.',
      'Al registrar una incidencia puedes indicar la duración en Horas + Minutos, en decimal o con atajos rápidos (15m, 30m, 45m, 1h, 1h30, 2h).',
      'La casilla "Computa en bolsa mensual" distingue intervenciones facturables de actuaciones gratuitas de cortesía.',
      'La casilla "Incluir en el informe mensual" permite guardar notas internas que no saldrán en el log enviado al cliente.',
      'A final de mes el estado cambia automáticamente entre Disponible, Cerca del límite (≥ 80%) y Excedida (> 100%).',
    ],
    steps: [
      {
        stepNumber: 1,
        title: 'Configurar bolsa mensual por cliente y registrar horas',
        action:
          'En "Resumen mensual y bolsas" pulsa "Plan" para fijar horas incluidas y tarifa extra, o usa "Registrar incidencia" / "+ Horas" con los chips rápidos de tiempo.',
        result: 'Se asigna código INC-2026-... y el porcentaje consumido de la bolsa se actualiza al instante.',
        uiButtons: [
          { label: 'Registrar incidencia', variant: 'primary', iconName: 'plus' },
          { label: 'Plan', variant: 'secondary', iconName: 'settings' },
          { label: '+ Horas', variant: 'link', iconName: 'clock' },
          { label: '30m', variant: 'chip' },
          { label: '1h', variant: 'chip' },
        ],
      },
      {
        stepNumber: 2,
        title: 'Emitir y enviar el Informe Mensual al cliente',
        action:
          'Abre la pestaña "Informe mensual para cliente" (o pulsa "Informe" en la fila), descarga el PDF multipágina o copia el resumen textual para enviarlo por email o WhatsApp.',
        result: 'El cliente recibe el detalle cronológico de incidencias y su consumo exacto del mes.',
        uiButtons: [
          { label: 'Informe mensual para cliente', variant: 'tab' },
          { label: 'Descargar PDF informe', variant: 'primary', iconName: 'pdf' },
          { label: 'Copiar texto para enviar', variant: 'secondary', iconName: 'copy' },
          { label: 'Marcar como enviado', variant: 'secondary', iconName: 'check' },
        ],
      },
      {
        stepNumber: 3,
        title: 'Facturar el exceso de horas o cuota de cierre',
        action:
          'Cuando un cliente supera su bolsa mensual, pulsa el botón de facturación de exceso (en la tabla resumen o dentro del informe mensual).',
        result: 'Se genera la factura real en Ventas con la línea HORAS-EXTRA y su asiento contable.',
        uiButtons: [
          { label: 'Facturar exceso', variant: 'primary', iconName: 'arrow' },
          { label: 'Facturar cierre / exceso', variant: 'secondary', iconName: 'arrow' },
        ],
      },
    ],
    technicalNotes: {
      endpoints: [
        'GET /api/maintenance/overview?month=YYYY-MM',
        'PUT /api/maintenance/plans/:codcliente',
        'POST /api/maintenance/incidents',
        'DELETE /api/maintenance/incidents/:id',
        'POST /api/maintenance/reports/mark-sent',
        'POST /api/maintenance/reports/bill-excess',
      ],
      tables: ['clientes_mantenimiento', 'incidencias_mantenimiento', 'informes_mantenimiento', 'documents'],
      outputs: 'Log cronológico filtrable, texto copiable, PDF multipágina A4 y factura de exceso en Ventas.',
    },
  },
  {
    id: 'contabilidad',
    code: '08',
    title: 'Contabilidad (PGC) y Catálogo de Productos',
    subtitle: 'Libro Diario automático, subcuentas del Plan General Contable, impuestos y stock',
    targetSection: 'accounting',
    targetLabel: 'Ir a Contabilidad',
    purpose:
      'Mantiene la contabilidad al día sin trabajo manual: cada factura emitida, factura recibida y cobro/pago genera automáticamente su asiento equilibrado en el Libro Diario y actualiza los saldos de las subcuentas.',
    keyRules: [
      'Cada asiento garantiza partida doble exacta (Debe = Haber) sobre las subcuentas configuradas (430 Clientes, 400 Proveedores, 700 Ventas, 600 Compras, 477 IVA Repercutido, 472 IVA Soportado, 572 Bancos).',
      'Desde la pestaña "Impuestos, Series y Pagos" puedes consultar tipos de IVA, retenciones IRPF, series y plazos.',
      'El catálogo de productos y su control de stock (incluyendo productos REBU) es accesible desde la tarjeta "Stock bajo" del Panel de control.',
    ],
    steps: [
      {
        stepNumber: 1,
        title: 'Alternar entre Asientos, Subcuentas y Catálogos',
        action:
          'Usa las tres pestañas superiores de Contabilidad para auditar cada asiento del Libro Diario, comprobar saldos PGC o verificar tipos impositivos.',
        result: 'Obtienes el desglose completo Debe/Haber y sumas y saldos en tiempo real.',
        uiButtons: [
          { label: 'Asientos', variant: 'tab' },
          { label: 'Subcuentas', variant: 'tab' },
          { label: 'Impuestos, Series y Pagos', variant: 'tab' },
        ],
      },
      {
        stepNumber: 2,
        title: 'Actualizar artículos y stock desde el enlace de Almacén',
        action:
          'Si necesitas ajustar referencias, margen o stock físico (REBU o estándar), entra desde "Almacén" en el Panel de control y guarda el artículo.',
        result: 'El catálogo calcula PVP + IVA y actualiza el stock disponible para ventas.',
        uiButtons: [
          { label: 'Almacén', variant: 'link' },
          { label: 'Guardar artículo', variant: 'primary', iconName: 'check' },
        ],
      },
    ],
    technicalNotes: {
      endpoints: ['GET /api/accounting', 'GET /api/catalogs', 'GET /api/products', 'POST /api/products'],
      tables: ['asientos', 'partidas', 'subcuentas', 'impuestos', 'retenciones', 'series', 'formaspago', 'productos'],
      outputs: 'Asientos contables automáticos, balance de sumas y saldos por subcuenta.',
    },
  },
  {
    id: 'administracion',
    code: '09',
    title: 'Administración, Tareas Cron, API v3 y Copias de Seguridad',
    subtitle: 'Mantenimiento del sistema, usuarios, datos bancarios para PDFs, API Keys y backup JSON',
    targetSection: 'admin',
    targetLabel: 'Ir a Administración',
    purpose:
      'Agrupa las herramientas técnicas y de configuración global del ERP: gestión de usuarios, datos bancarios que aparecen en tus facturas PDF, ejecución de cola de trabajos Cron, generación de API Keys para integraciones externas y descarga de copias de seguridad.',
    keyRules: [
      'Los datos del perfil de facturación (titular, banco, IBAN, alias, web y teléfono) se imprimen automáticamente en todas las facturas y en los informes de mantenimiento.',
      'Las API Keys permiten consultar recursos del ERP desde integraciones externas a través de /api/v3/:recurso mediante cabecera Token.',
      'El botón "Descargar backup completo (.json)" exporta todas las tablas de SQLite en un único archivo portable.',
    ],
    steps: [
      {
        stepNumber: 1,
        title: 'Ejecutar tareas Cron y revisar auditoría MiniLog',
        action:
          'En la pestaña "Cron, Cola y MiniLog" pulsa el botón de ejecución para procesar la cola WorkQueue y auditar eventos.',
        result: 'Los eventos pendientes quedan procesados con registro de fecha y canal.',
        uiButtons: [
          { label: 'Cron, Cola y MiniLog', variant: 'tab' },
          { label: 'Ejecutar Cron ahora', variant: 'primary', iconName: 'play' },
        ],
      },
      {
        stepNumber: 2,
        title: 'Configurar usuarios, asistente y datos bancarios de PDFs',
        action:
          'En "Usuarios y Empresa" puedes crear operadores, reabrir el Asistente inicial o guardar los datos bancarios y web que salen en todas las facturas.',
        result: 'Tus PDFs comerciales e informes muestran el IBAN y contacto actualizados.',
        uiButtons: [
          { label: 'Usuarios y Empresa', variant: 'tab' },
          { label: 'Reabrir Asistente (Wizard)', variant: 'secondary', iconName: 'settings' },
          { label: 'Crear usuario', variant: 'primary', iconName: 'plus' },
          { label: 'Guardar datos plantilla', variant: 'primary', iconName: 'check' },
        ],
      },
      {
        stepNumber: 3,
        title: 'Generar API Keys, explorar API v3 o exportar backup',
        action:
          'Usa "API Keys y v3" para generar claves y consultar endpoints en vivo, o entra en "Backup y Guía Hosting" para descargar el JSON completo.',
        result: 'Dispones de acceso externo autenticado y copia de seguridad portable de toda la SQLite.',
        uiButtons: [
          { label: 'Generar', variant: 'primary', iconName: 'key' },
          { label: 'Consultar recurso', variant: 'secondary', iconName: 'arrow' },
          { label: 'Descargar backup completo (.json)', variant: 'primary', iconName: 'download' },
        ],
      },
    ],
    technicalNotes: {
      endpoints: [
        'GET /api/admin/overview',
        'POST /api/admin/invoice-profile',
        'POST /api/admin/users',
        'POST /api/admin/apikeys',
        'POST /api/cron/run',
        'GET /api/admin/backup',
        'GET /api/v3/:resource',
      ],
      tables: ['users', 'api_keys', 'cron_jobs', 'work_events', 'minilog', 'fs_meta'],
      outputs: 'Snapshot JSON descargable de toda la base de datos y respuestas REST v3 autenticadas.',
    },
  },
];
