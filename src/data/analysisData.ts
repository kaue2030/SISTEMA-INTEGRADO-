export type EpistemicTag = 'HECHO' | 'INFERENCIA' | 'DESCONOCIDO';
export type FindingSeverity = 'Alta' | 'Media' | 'Baja';

export interface ControllerRecord {
  name: string;
  menu: 'admin' | 'sales' | 'purchases' | 'accounting' | 'warehouse' | 'reports' | 'sin-menu';
  title: string;
  showonmenu: boolean;
}

export interface PortalSectionItem {
  id: string;
  title: string;
  lines: string;
  mechanism: string;
  targets: string;
  tag: EpistemicTag;
}

export interface RequirementRow {
  component: string;
  portalSummary: string;
  requisitosDoc: string;
  installerOrCoreCode: string;
  status: 'Consistente' | 'Discrepancia' | 'Solo recomendación';
  evidence: string;
}

export interface FlowStep {
  actor: string;
  file: string;
  detail: string;
}

export interface TracedFlow {
  id: string;
  title: string;
  entry: string;
  exit: string;
  summary: string;
  steps: FlowStep[];
  tag: EpistemicTag;
}

export interface AuditFinding {
  id: string;
  severity: FindingSeverity;
  title: string;
  location: string;
  description: string;
  evidence: string;
  recommendation: string;
  tag: EpistemicTag;
}

export interface ActionItem {
  priority: string;
  impact: 'Alto' | 'Medio' | 'Bajo';
  effort: 'Bajo' | 'Medio' | 'Alto';
  title: string;
  detail: string;
  relatedFindings: string[];
}

export const OVERVIEW_SUMMARY = [
  {
    tag: 'HECHO' as EpistemicTag,
    text: 'La URL https://facturascripts.com/instalar-hosting devuelve HTML estático/renderizado bajo Apache 2.4.71 (Debian), HTTP/2, HSTS 1 año y X-Frame-Options SAMEORIGIN, con tiempo de ejecución en servidor de ~0.03–0.04 s (instalar-hosting.html:2211).',
  },
  {
    tag: 'HECHO' as EpistemicTag,
    text: 'La guía articula 5 bloques: cabecera hero, guía de instalación en 5 pasos, guías de hosting con enlaces de afiliado (Hostinger, IONOS, Loading.es), advertencias operativas post-instalación y sistema de consentimiento de cookies vía AJAX hacia /CookieController.',
  },
  {
    tag: 'HECHO' as EpistemicTag,
    text: 'El enlace principal /DownloadBuild/1/stable entrega CORE-2026.72.zip (9,028,671 bytes; build v2026.72 del 30-10-2026), un núcleo PHP 8.1+ MVC con 112 controladores, 120 modelos, 83 tablas XML, 131 XMLViews, 62 vistas Twig, 148 librerías, 5 workers, 1 mod fiscal (CalculatorModSpain), 13 paquetes Composer y 18 directorios node_modules.',
  },
  {
    tag: 'INFERENCIA' as EpistemicTag,
    text: 'El propio portal facturascripts.com funciona sobre el motor de FacturaScripts o una extensión suya, inferido por la ruta /CookieController, los prefijos de clase Bootstrap/FontAwesome y el comentario final <!-- execution time: ... s --> idéntico al generado por el núcleo.',
  },
  {
    tag: 'DESCONOCIDO' as EpistemicTag,
    text: 'El código fuente servidor de facturascripts.com (plugin web, CookieController, DownloadBuild, Telemetry y servidor de plugins/forja) no se distribuye en CORE-2026.72.zip y no puede auditarse desde los artefactos públicos.',
  },
];

export const CORE_COUNTS = [
  { label: 'Controladores', value: '112', detail: 'Core/Controller/*.php' },
  { label: 'Modelos', value: '120', detail: 'Core/Model/*.php' },
  { label: 'Tablas XML', value: '83', detail: 'Core/Table/*.xml' },
  { label: 'Vistas XMLView', value: '131', detail: 'Core/XMLView/*.xml' },
  { label: 'Plantillas Twig', value: '62', detail: 'Core/View/**/*.twig' },
  { label: 'Librerías Core/Lib', value: '148', detail: 'Core/Lib/**/*.php' },
  { label: 'Workers + Mods', value: '5 + 1', detail: 'WorkQueue + CalculatorModSpain' },
  { label: 'Tamaño ZIP estable', value: '9.03 MB', detail: '9,028,671 bytes (v2026.72)' },
];

export const PORTAL_SECTIONS: PortalSectionItem[] = [
  {
    id: 'SEC-1',
    title: 'Cabecera Hero y navegación contextual',
    lines: 'instalar-hosting.html:1615-1633',
    mechanism: 'Presentación de la guía de instalación en servidor compartido o VPS y CTA directo al bloque de descarga.',
    targets: 'Ancla hacia paso 2 y cabecera del portal.',
    tag: 'HECHO',
  },
  {
    id: 'SEC-2',
    title: 'Guía de instalación en 5 pasos',
    lines: 'instalar-hosting.html:1634-1715',
    mechanism: '1) Ver requisitos -> /publicaciones/requisitos-917. 2) Descargar ZIP estable (/DownloadBuild/1/stable, v2026.72, 30-10-2026) o beta (/DownloadBuild/1/beta, v2026.8, 01-12-2026). 3) Subir y descomprimir vía FTP/gestor. 4) Crear BD MySQL y completar instalador web (aviso de borrar archivos tras error). 5) Acceso inicial con admin / admin.',
    targets: '/publicaciones/requisitos-917 · /DownloadBuild/1/stable · /DownloadBuild/1/beta',
    tag: 'HECHO',
  },
  {
    id: 'SEC-3',
    title: 'Guías específicas por proveedor de hosting',
    lines: 'instalar-hosting.html:1716-1778',
    mechanism: 'Carga diferida de vídeos YouTube con web component <lite-youtube> (QKd9uDAMtTA para Hostinger, yn0xSPjZ-yE para IONOS) y enlaces comerciales con código de referido/afiliado (Hostinger 7.99€/mes REFERRALCODE=1CARLOS585; Loading.es 9.99€/mes pid=175&aff=857).',
    targets: 'Hostinger · IONOS · Loading.es (rel="nofollow noopener")',
    tag: 'HECHO',
  },
  {
    id: 'SEC-4',
    title: 'Advertencias operativas y recomendaciones',
    lines: 'instalar-hosting.html:1780-1825',
    mechanism: 'Cambio inmediato de contraseña admin/admin, enlace al curso de usuario, recomendación del plugin de copias de seguridad y aclaración explícita de privacidad: "Tu instalación no está conectada con facturascripts.com".',
    targets: '/cursos/curso-de-usuario · /plugins/backup',
    tag: 'HECHO',
  },
  {
    id: 'SEC-5',
    title: 'Gestión de consentimiento de cookies (Banner + Modal)',
    lines: 'instalar-hosting.html:1826-2035',
    mechanism: 'Cuatro acciones AJAX jQuery POST contra /CookieController: rejectCookie, acceptCookie, modalAcceptCookie y getCookiesCategories, persistiendo preferencias del visitante.',
    targets: 'POST /CookieController (implementación servidor desconocida)',
    tag: 'HECHO',
  },
];

export const REQUIREMENTS_MATRIX: RequirementRow[] = [
  {
    component: 'Versión de PHP',
    portalSummary: 'Remite a /publicaciones/requisitos-917',
    requisitosDoc: 'Mínimo PHP 8.1 o superior; recomendado PHP 8.3 (L3061-3063)',
    installerOrCoreCode: 'Controller.php:148 avisa si < 8.1; replace_index_to_restore.php:21 fija FS_RESTORE_MIN_PHP = 7.3.0',
    status: 'Discrepancia',
    evidence: 'requisitos-917.html:3061-3063 · Core/Base/Controller.php:148 · replace_index_to_restore.php:21',
  },
  {
    component: 'Motor de Base de Datos',
    portalSummary: 'Indica crear base de datos MySQL en el hosting (L1690-1705)',
    requisitosDoc: 'Mínimo MySQL 8 o superior; recomendado MySQL 8 o MariaDB 11.2 (L3061-3063)',
    installerOrCoreCode: 'Installer.php:388 solo bloquea MySQL < 50700 (5.7.0); también soporta PostgreSQL (L468)',
    status: 'Discrepancia',
    evidence: 'requisitos-917.html:3061-3063 · Core/Controller/Installer.php:388,468',
  },
  {
    component: 'Servidor Web y Reescritura',
    portalSummary: 'Hosting PHP estándar con URLs limpias',
    requisitosDoc: 'Apache 2 (rec. 2.4) con mod_rewrite; compatible con Nginx u otros con PHP (L3061-3068)',
    installerOrCoreCode: 'htaccess-sample incluido en raíz de CORE-2026.72.zip',
    status: 'Consistente',
    evidence: 'requisitos-917.html:3061-3068 · htaccess-sample',
  },
  {
    component: 'Extensiones PHP obligatorias',
    portalSummary: 'Referidas en requisitos-917',
    requisitosDoc: 'bcmath, curl, fileinfo, gd, mbstring, openssl, simplexml, zip (L3065)',
    installerOrCoreCode: 'Core/Internal/PhpExtensions.php:30 define exactamente esas 8 constantes REQUIRED',
    status: 'Consistente',
    evidence: 'requisitos-917.html:3065 · Core/Internal/PhpExtensions.php:30',
  },
];

export const COMPOSER_PACKAGES = [
  { name: 'twig/twig', version: '3.30.0', role: 'Motor de plantillas HTML (62 vistas en Core/View)' },
  { name: 'phpmailer/phpmailer', version: 'v6.12.0', role: 'Envío SMTP/mail desde ConfigEmail y SendMail' },
  { name: 'rospdf/pdf-php', version: '0.12.67', role: 'Generación de PDFs de facturas, pedidos y listados' },
  { name: 'pragmarx/google2fa', version: 'v8.0.3', role: 'Autenticación 2FA TOTP en EditUser / Login' },
  { name: 'chillerlan/php-qrcode', version: '4.4.2', role: 'Códigos QR locales en documentos y 2FA' },
  { name: 'globalcitizen/php-iban', version: 'v4.2.3', role: 'Validación bancaria IBAN/SEPA' },
  { name: 'mk-j/php_xlsxwriter', version: '0.39', role: 'Exportación a hojas XLSX' },
  { name: 'parsecsv/php-parsecsv', version: '1.3.2', role: 'Importación/exportación CSV' },
  { name: 'chillerlan/php-settings-container', version: '3.3.0', role: 'Contenedor de configuración para php-qrcode' },
  { name: 'paragonie/constant_time_encoding', version: 'v3.1.3', role: 'Codificación en tiempo constante (Google2FA)' },
  { name: 'symfony/deprecation-contracts', version: 'v3.7.1', role: 'Contratos auxiliares de Twig' },
  { name: 'symfony/polyfill-ctype', version: 'v1.37.0', role: 'Polyfill ctype para Twig' },
  { name: 'symfony/polyfill-mbstring', version: 'v1.43.3', role: 'Polyfill mbstring para dependencias' },
];

export const NODE_PACKAGES = [
  'bootstrap',
  '@popperjs',
  '@fortawesome',
  'jquery',
  'jquery-ui-dist',
  'chart.js',
  'chartjs-color',
  'chartjs-color-string',
  'fullcalendar',
  '@fullcalendar',
  'preact',
  'select2',
  'select2-bootstrap-5-theme',
  'moment',
  'pace-js',
  '@eastdesire',
  'color-convert',
  'color-name',
];

export const CONTROLLERS_LIST: ControllerRecord[] = [
  { name: 'About', menu: 'admin', title: 'about', showonmenu: true },
  { name: 'AdminPlugins', menu: 'admin', title: 'plugins', showonmenu: true },
  { name: 'ApiAttachedFiles', menu: 'sin-menu', title: 'ApiAttachedFiles', showonmenu: true },
  { name: 'ApiCreateDocument', menu: 'sin-menu', title: 'ApiCreateDocument', showonmenu: true },
  { name: 'ApiCreateFacturaRectificativaCliente', menu: 'sin-menu', title: 'ApiCreateFacturaRectificativaCliente', showonmenu: true },
  { name: 'ApiEditDocument', menu: 'sin-menu', title: 'ApiEditDocument', showonmenu: true },
  { name: 'ApiExportDocument', menu: 'sin-menu', title: 'ApiExportDocument', showonmenu: true },
  { name: 'ApiPagarFacturaCliente', menu: 'sin-menu', title: 'ApiPagarFacturaCliente', showonmenu: true },
  { name: 'ApiPagarFacturaProveedor', menu: 'sin-menu', title: 'ApiPagarFacturaProveedor', showonmenu: true },
  { name: 'ApiPlugins', menu: 'sin-menu', title: 'ApiPlugins', showonmenu: true },
  { name: 'ApiProductoImagen', menu: 'sin-menu', title: 'ApiProductoImagen', showonmenu: true },
  { name: 'ApiRoot', menu: 'sin-menu', title: 'ApiRoot', showonmenu: true },
  { name: 'ApiUploadFiles', menu: 'sin-menu', title: 'ApiUploadFiles', showonmenu: true },
  { name: 'ConfigEmail', menu: 'admin', title: 'email', showonmenu: true },
  { name: 'CopyModel', menu: 'sales', title: 'copy', showonmenu: false },
  { name: 'Cron', menu: 'sin-menu', title: 'Cron', showonmenu: true },
  { name: 'Dashboard', menu: 'reports', title: 'dashboard', showonmenu: false },
  { name: 'Deploy', menu: 'sin-menu', title: 'Deploy', showonmenu: true },
  { name: 'DocumentStitcher', menu: 'sales', title: 'group-or-split', showonmenu: false },
  { name: 'EditAgenciaTransporte', menu: 'warehouse', title: 'carrier', showonmenu: true },
  { name: 'EditAgente', menu: 'admin', title: 'agent', showonmenu: true },
  { name: 'EditAlbaranCliente', menu: 'sales', title: 'delivery-note', showonmenu: false },
  { name: 'EditAlbaranProveedor', menu: 'purchases', title: 'delivery-note', showonmenu: false },
  { name: 'EditAlmacen', menu: 'warehouse', title: 'warehouse', showonmenu: true },
  { name: 'EditApiKey', menu: 'admin', title: 'api-key', showonmenu: true },
  { name: 'EditAsiento', menu: 'accounting', title: 'accounting-entry', showonmenu: false },
  { name: 'EditAtributo', menu: 'warehouse', title: 'attribute', showonmenu: true },
  { name: 'EditAttachedFile', menu: 'admin', title: 'attached-file', showonmenu: true },
  { name: 'EditCiudad', menu: 'admin', title: 'city', showonmenu: true },
  { name: 'EditCliente', menu: 'sales', title: 'customer', showonmenu: true },
  { name: 'EditCodigoPostal', menu: 'sin-menu', title: 'EditCodigoPostal', showonmenu: true },
  { name: 'EditConceptoPartida', menu: 'accounting', title: 'predefined-concepts', showonmenu: true },
  { name: 'EditContacto', menu: 'sales', title: 'contact', showonmenu: true },
  { name: 'EditCronJob', menu: 'admin', title: 'cron-job', showonmenu: true },
  { name: 'EditCuenta', menu: 'accounting', title: 'account', showonmenu: true },
  { name: 'EditCuentaBanco', menu: 'accounting', title: 'bank-account', showonmenu: true },
  { name: 'EditCuentaEspecial', menu: 'accounting', title: 'special-account', showonmenu: true },
  { name: 'EditDiario', menu: 'accounting', title: 'journal', showonmenu: true },
  { name: 'EditDivisa', menu: 'admin', title: 'currency', showonmenu: true },
  { name: 'EditEjercicio', menu: 'accounting', title: 'exercise', showonmenu: true },
  { name: 'EditEmailNotification', menu: 'sin-menu', title: 'EditEmailNotification', showonmenu: true },
  { name: 'EditEmailSent', menu: 'admin', title: 'email-sent', showonmenu: true },
  { name: 'EditEmpresa', menu: 'admin', title: 'company', showonmenu: true },
  { name: 'EditEstadoDocumento', menu: 'admin', title: 'status-document', showonmenu: true },
  { name: 'EditFabricante', menu: 'warehouse', title: 'manufacturer', showonmenu: true },
  { name: 'EditFacturaCliente', menu: 'sales', title: 'invoice', showonmenu: false },
  { name: 'EditFacturaProveedor', menu: 'purchases', title: 'invoice', showonmenu: false },
  { name: 'EditFamilia', menu: 'warehouse', title: 'family', showonmenu: true },
  { name: 'EditFormaPago', menu: 'accounting', title: 'payment-method', showonmenu: true },
  { name: 'EditFormatoDocumento', menu: 'admin', title: 'printing-format', showonmenu: true },
  { name: 'EditGrupoClientes', menu: 'sales', title: 'customer-group', showonmenu: true },
  { name: 'EditImpuesto', menu: 'accounting', title: 'tax', showonmenu: true },
  { name: 'EditLogMessage', menu: 'admin', title: 'log', showonmenu: true },
  { name: 'EditPageOption', menu: 'admin', title: 'options', showonmenu: false },
  { name: 'EditPais', menu: 'admin', title: 'country', showonmenu: true },
  { name: 'EditPedidoCliente', menu: 'sales', title: 'order', showonmenu: false },
  { name: 'EditPedidoProveedor', menu: 'purchases', title: 'order', showonmenu: false },
  { name: 'EditPresupuestoCliente', menu: 'sales', title: 'estimation', showonmenu: false },
  { name: 'EditPresupuestoProveedor', menu: 'purchases', title: 'estimation', showonmenu: false },
  { name: 'EditProducto', menu: 'warehouse', title: 'product', showonmenu: true },
  { name: 'EditProveedor', menu: 'purchases', title: 'supplier', showonmenu: true },
  { name: 'EditProvincia', menu: 'admin', title: 'province', showonmenu: true },
  { name: 'EditPuntoInteresCiudad', menu: 'sin-menu', title: 'EditPuntoInteresCiudad', showonmenu: true },
  { name: 'EditReciboCliente', menu: 'sales', title: 'receipt', showonmenu: true },
  { name: 'EditReciboProveedor', menu: 'purchases', title: 'receipt', showonmenu: true },
  { name: 'EditRetencion', menu: 'accounting', title: 'retention', showonmenu: true },
  { name: 'EditRole', menu: 'admin', title: 'role', showonmenu: true },
  { name: 'EditSecuenciaDocumento', menu: 'admin', title: 'document-sequence', showonmenu: true },
  { name: 'EditSerie', menu: 'accounting', title: 'serie', showonmenu: true },
  { name: 'EditSettings', menu: 'admin', title: 'control-panel', showonmenu: true },
  { name: 'EditSubcuenta', menu: 'accounting', title: 'subaccount', showonmenu: true },
  { name: 'EditTarifa', menu: 'sales', title: 'rate', showonmenu: true },
  { name: 'EditUser', menu: 'admin', title: 'user', showonmenu: true },
  { name: 'EditWorkEvent', menu: 'sin-menu', title: 'EditWorkEvent', showonmenu: true },
  { name: 'Files', menu: 'sin-menu', title: 'Files', showonmenu: true },
  { name: 'Installer', menu: 'sin-menu', title: 'Installer', showonmenu: true },
  { name: 'ListAgenciaTransporte', menu: 'warehouse', title: 'carriers', showonmenu: true },
  { name: 'ListAgente', menu: 'admin', title: 'agents', showonmenu: true },
  { name: 'ListAlbaranCliente', menu: 'sales', title: 'delivery-notes', showonmenu: true },
  { name: 'ListAlbaranProveedor', menu: 'purchases', title: 'delivery-notes', showonmenu: true },
  { name: 'ListAlmacen', menu: 'warehouse', title: 'warehouses', showonmenu: true },
  { name: 'ListAsiento', menu: 'accounting', title: 'accounting-entries', showonmenu: true },
  { name: 'ListAtributo', menu: 'warehouse', title: 'attributes', showonmenu: true },
  { name: 'ListAttachedFile', menu: 'admin', title: 'library', showonmenu: true },
  { name: 'ListCliente', menu: 'sales', title: 'customers', showonmenu: true },
  { name: 'ListCuenta', menu: 'accounting', title: 'accounting-accounts', showonmenu: true },
  { name: 'ListEjercicio', menu: 'accounting', title: 'exercises', showonmenu: true },
  { name: 'ListEmpresa', menu: 'admin', title: 'companies', showonmenu: true },
  { name: 'ListFabricante', menu: 'warehouse', title: 'manufacturers', showonmenu: true },
  { name: 'ListFacturaCliente', menu: 'sales', title: 'invoices', showonmenu: true },
  { name: 'ListFacturaProveedor', menu: 'purchases', title: 'invoices', showonmenu: true },
  { name: 'ListFamilia', menu: 'warehouse', title: 'families', showonmenu: true },
  { name: 'ListFormaPago', menu: 'accounting', title: 'payment-methods', showonmenu: true },
  { name: 'ListImpuesto', menu: 'accounting', title: 'taxes', showonmenu: true },
  { name: 'ListLogMessage', menu: 'admin', title: 'logs', showonmenu: true },
  { name: 'ListPais', menu: 'admin', title: 'countries', showonmenu: true },
  { name: 'ListPedidoCliente', menu: 'sales', title: 'orders', showonmenu: true },
  { name: 'ListPedidoProveedor', menu: 'purchases', title: 'orders', showonmenu: true },
  { name: 'ListPresupuestoCliente', menu: 'sales', title: 'estimations', showonmenu: true },
  { name: 'ListPresupuestoProveedor', menu: 'purchases', title: 'estimations', showonmenu: true },
  { name: 'ListProducto', menu: 'warehouse', title: 'products', showonmenu: true },
  { name: 'ListProveedor', menu: 'purchases', title: 'suppliers', showonmenu: true },
  { name: 'ListSerie', menu: 'accounting', title: 'series', showonmenu: true },
  { name: 'ListTarifa', menu: 'sales', title: 'rates', showonmenu: true },
  { name: 'ListUser', menu: 'admin', title: 'users', showonmenu: true },
  { name: 'Login', menu: 'sin-menu', title: 'Login', showonmenu: true },
  { name: 'MegaSearch', menu: 'reports', title: 'mega-search', showonmenu: false },
  { name: 'Myfiles', menu: 'sin-menu', title: 'Myfiles', showonmenu: true },
  { name: 'Root', menu: 'admin', title: 'Root', showonmenu: false },
  { name: 'SendMail', menu: 'sales', title: 'send-mail', showonmenu: false },
  { name: 'Updater', menu: 'admin', title: 'updater', showonmenu: true },
  { name: 'Wizard', menu: 'admin', title: 'wizard', showonmenu: false },
];

export const TRACED_FLOWS: TracedFlow[] = [
  {
    id: 'F-01',
    title: 'Descarga del núcleo desde el portal',
    entry: 'Clic en "Descargar" (instalar-hosting.html:1671) -> GET /DownloadBuild/1/stable',
    exit: 'Descarga binaria CORE-2026.72.zip (9,028,671 bytes) con cabeceras Apache 2.4.71',
    summary: 'El portal web sirve la compilación empaquetada con vendor/ y node_modules pre-instalados para hosting sin SSH ni Composer.',
    tag: 'HECHO',
    steps: [
      { actor: 'Navegador', file: 'instalar-hosting.html:1671', detail: 'Enlace rel="nofollow" hacia /DownloadBuild/1/stable (también disponible /DownloadBuild/1/beta).' },
      { actor: 'Servidor facturascripts.com', file: 'zip_headers.txt', detail: 'Responde ZIP 2026.72 listo para extraer vía FTP/gestor sin ejecutar composer install ni npm install.' },
    ],
  },
  {
    id: 'F-02',
    title: 'Consentimiento de cookies del portal',
    entry: 'Interacción en banner o modal de preferencias (instalar-hosting.html:1826-2035)',
    exit: 'Llamada AJAX POST /CookieController con acciones rejectCookie, acceptCookie, modalAcceptCookie o getCookiesCategories',
    summary: 'jQuery serializa la selección del usuario y la envía al controlador de cookies del servidor de facturascripts.com.',
    tag: 'HECHO',
    steps: [
      { actor: 'Banner/Modal HTML', file: 'instalar-hosting.html:1826-1960', detail: 'Renderiza botones de rechazo, aceptación total y modal por categorías.' },
      { actor: 'Script jQuery', file: 'instalar-hosting.html:1974,2004', detail: 'Envía $.ajax({ type: "POST", url: "/CookieController", data: { action: ... } }).' },
    ],
  },
  {
    id: 'F-03',
    title: 'Enrutamiento frontal y arranque en Kernel',
    entry: 'Petición HTTP -> index.php -> Core/Kernel.php',
    exit: 'Ejecución del controlador resuelto o caída a /Installer si falta config.php',
    summary: 'Kernel verifica existencia de config.php; si falta redirige raíz a Installer, de lo contrario carga MyFiles/routes.json y rutas predeterminadas.',
    tag: 'HECHO',
    steps: [
      { actor: 'Front Controller', file: 'index.php', detail: 'Carga autoloader de Composer, configura zona horaria/errores e invoca Kernel::init() y Kernel::run().' },
      { actor: 'Router Kernel', file: 'Core/Kernel.php:518-650', detail: 'Si falta config.php registra "/" -> Installer (L589); si existe, mezcla rutas base (/cron, /deploy, /api, /Files, /Myfiles) con MyFiles/routes.json.' },
    ],
  },
  {
    id: 'F-04',
    title: 'Instalador web inicial (Installer)',
    entry: 'GET/POST / -> Core/Controller/Installer.php',
    exit: 'Creación de config.php, esquema MySQL/PostgreSQL, usuario admin/admin y redirección a Wizard',
    summary: 'Valida extensiones PHP y versión de BD (>= 50700 en MySQL), crea BD si no existe, escribe config.php (con GTM-53H8T9BL opt-in) e inicializa tablas.',
    tag: 'HECHO',
    steps: [
      { actor: 'Chequeo de entorno', file: 'Core/Controller/Installer.php:128-130', detail: 'Si query ?phpinfo=TRUE, imprime phpinfo(INFO_GENERAL | INFO_MODULES) sin autenticación.' },
      { actor: 'Conexión y creación BD', file: 'Core/Controller/Installer.php:388-468', detail: 'Comprueba MySQL >= 50700; ejecuta CREATE DATABASE IF NOT EXISTS interpolando nombre escapado sin comillas invertidas.' },
      { actor: 'Escritura de config.php', file: 'Core/Controller/Installer.php:265-310', detail: 'Genera config.php con FS_DB_*, FS_DB_FOREIGN_KEYS=true, y GOOGLE_TAG_MANAGER=GTM-53H8T9BL si se activa.' },
      { actor: 'Alta de usuario admin', file: 'Core/Model/User.php:301-311', detail: 'Inserta usuario inicial admin / admin con password_hash(..., PASSWORD_DEFAULT) y registra aviso en log.' },
    ],
  },
  {
    id: 'F-05',
    title: 'Autenticación, roles y 2FA',
    entry: 'POST /login -> Core/Controller/Login.php -> Core/Model/User.php',
    exit: 'Sesión autenticada con validación de IPFilter, password_verify y código TOTP opcional',
    summary: 'Combina bloqueo por intentos fallidos, verificación de hash Bcrypt/Argon con rehash automático y validación 2FA vía Google2FA.',
    tag: 'HECHO',
    steps: [
      { actor: 'Control de fuerza bruta', file: 'Core/Lib/IPFilter.php', detail: 'Registra IPs con intentos fallidos en archivos temporales.' },
      { actor: 'Verificación de contraseña', file: 'Core/Model/User.php:456-457', detail: 'Usa password_verify y dispara password_needs_rehash si cambia el algoritmo por defecto.' },
      { actor: 'Segundo factor', file: 'vendor/pragmarx/google2fa', detail: 'Valida secreto TOTP stored en two_factor_secret_key.' },
    ],
  },
  {
    id: 'F-06',
    title: 'Cálculo fiscal y totales de documentos comerciales',
    entry: 'Edición/guardado de factura/pedido/albarán/presupuesto -> Calculator::calculate()',
    exit: 'Actualización de líneas, bloques de IVA/recargo/retención, beneficio, total y totaleuros',
    summary: 'Ejecuta descuentos en cascada por línea y documento, aplica mods por país (CalculatorModSpain), redondea bloques de IVA e IRPF y calcula el total final.',
    tag: 'HECHO',
    steps: [
      { actor: 'Línea base', file: 'Core/Lib/Calculator.php:134-162', detail: 'pvpsindto = cantidad * pvpunitario; pvptotal = pvpsindto * (100-dtopor)/100 * (100-dtopor2)/100.' },
      { actor: 'Reglas fiscales España', file: 'Core/Mod/CalculatorModSpain.php:43-380', detail: 'Aplica exenciones LIVA, compras AIB/ISP (mantiene % en línea, pone totaliva=0 en updateSubtotals), recargo de equivalencia y margen REBU/Agencia viajes.' },
      { actor: 'Acumulación y redondeo', file: 'Core/Lib/Calculator.php:246-276,537-561', detail: 'Redondea bloques IVA y ajusta diferencia de céntimos en roundRetentions sobre el bloque mayor.' },
    ],
  },
  {
    id: 'F-07',
    title: 'Recibos de cobro/pago y riesgo de cliente',
    entry: 'Generación de factura o consulta de ficha -> ReceiptGenerator / CustomerRiskTools',
    exit: 'Creación de hasta 100 recibos equilibrados y suma de riesgo vivo del cliente',
    summary: 'Divide el importe pendiente entre N recibos absorbiendo colas <= 1.5x del importe parcial y suma facturas impagadas netas + albaranes y pedidos editables.',
    tag: 'HECHO',
    steps: [
      { actor: 'Generador de recibos', file: 'Core/Lib/ReceiptGenerator.php:37-38,134-144', detail: 'partialAmount = round(amount / number); asigna resto final si amount <= 1.5 * partialAmount.' },
      { actor: 'Cálculo de riesgo', file: 'Core/Lib/CustomerRiskTools.php:43-176', detail: 'Riesgo = (facturas impagadas - recibos pagados de esas facturas) + albaranes editables + pedidos editables.' },
    ],
  },
  {
    id: 'F-08',
    title: 'Tarifas, márgenes de variantes y stock disponible',
    entry: 'Guardado de Variante / Tarifa / Stock',
    exit: 'Precio calculado con límites maxpvp/mincoste, PVP con IVA y stock disponible >= 0',
    summary: 'Garantiza consistencia entre coste, margen porcentual, reglas de tarifa (priorizando mincoste sobre maxpvp) y disponibilidad en almacén.',
    tag: 'HECHO',
    steps: [
      { actor: 'Tarifa::apply', file: 'Core/Model/Tarifa.php:65-95', detail: 'Calcula sobre coste o PVP, acota maxpvp y luego aplica mincoste con prioridad.' },
      { actor: 'Variante::save/priceWithTax', file: 'Core/Model/Variante.php:271-328', detail: 'Si margen > 0 recalcula precio; para SECOND_HAND grava únicamente (precio - coste).' },
      { actor: 'Stock::test', file: 'Core/Model/Stock.php:164', detail: 'Fija disponible = max([0, cantidad - reservada]).' },
    ],
  },
  {
    id: 'F-09',
    title: 'Cola de trabajos y Cron HTTP sin sesión',
    entry: 'GET /cron -> Core/Controller/Cron.php -> Core/WorkQueue.php',
    exit: 'Ejecución de tareas del núcleo, cron de plugins y eventos WorkQueue con salida MiniLog',
    summary: 'Endpoint público diseñado para tareas programadas que ejecuta trabajos del core, plugins activos y eventos en cola en una misma petición HTTP.',
    tag: 'HECHO',
    steps: [
      { actor: 'Entrada /cron', file: 'Core/Kernel.php:558 · Core/Controller/Cron.php:65-80', detail: 'Invoca runPlugins(), runCoreJobs() y runWorkQueue() directamente al cargar el controlador.' },
      { actor: 'Procesamiento WorkQueue', file: 'Core/Controller/Cron.php:321-329', detail: 'Consume eventos pendientes hasta el máximo por ejecución e imprime progreso en texto plano.' },
    ],
  },
  {
    id: 'F-10',
    title: 'Servicio de archivos estáticos y adjuntos',
    entry: 'GET /Core/... o /Plugins/... -> Core/Controller/Files.php (y /Myfiles -> Myfiles.php)',
    exit: 'Streaming directo del archivo tras validar carpeta y extensión',
    summary: 'Sirve activos de Core, Dinamic, Plugins, node_modules y vendor sin depender exclusivamente de Apache, aplicando whitelist de extensiones y Content-Type.',
    tag: 'HECHO',
    steps: [
      { actor: 'Validación de ruta', file: 'Core/Controller/Files.php:59-70', detail: 'Comprueba isFolderSafe() ANTES de realpath() y luego valida isFileSafe() sin strtolower.' },
      { actor: 'Envío de cabeceras', file: 'Core/Controller/Files.php:108-127', detail: 'Fuerza attachment solo si strpos(".svg") !== false; sirve .html/.xml inline.' },
    ],
  },
];

export const AUDIT_FINDINGS: AuditFinding[] = [
  {
    id: 'H-01',
    severity: 'Alta',
    title: 'Endpoint /cron ejecutable sin token ni autenticación y con salida de log en texto plano',
    location: 'Core/Controller/Cron.php:65-80 · Core/Kernel.php:558',
    description: 'Cualquier visitante puede invocar GET /cron para disparar runPlugins(), runCoreJobs() y WorkQueue::run() (denegación de servicio por consumo CPU/BD y exposición de mensajes internos de ejecución).',
    evidence: 'HECHO: Core/Kernel.php:558 registra "/cron" -> "Cron"; Core/Controller/Cron.php:293,325 imprime mensajes de ejecución directamente.',
    recommendation: 'Restringir /cron por secreto compartido en cabecera/query o restringir acceso por IP/CLI en servidor web.',
    tag: 'HECHO',
  },
  {
    id: 'H-02',
    severity: 'Alta',
    title: 'Instalador expone ?phpinfo=TRUE sin autenticar y carece de token CSRF',
    location: 'Core/Controller/Installer.php:128-130, 95-100',
    description: 'Mientras no exista config.php, cualquier actor remoto puede consultar variables y módulos PHP mediante ?phpinfo=TRUE o enviar el formulario POST de instalación sin protección anti-CSRF.',
    evidence: 'HECHO: Installer.php:128: if ("TRUE" === $this->request->query("phpinfo", "")) { phpinfo(INFO_GENERAL | INFO_MODULES); }.',
    recommendation: 'Deshabilitar phpinfo remoto en producción, añadir token CSRF de sesión de instalación y eliminar/bloquear acceso público previo a configurar.',
    tag: 'HECHO',
  },
  {
    id: 'H-03',
    severity: 'Media',
    title: 'Interpolación de identificadores SQL en CREATE DATABASE y registro en claro de admin/admin',
    location: 'Core/Controller/Installer.php:394,468 · Core/Model/User.php:301-311',
    description: 'CREATE DATABASE concatena $dbData["name"] escapado como string literal en lugar de identificador validado por regex/comillas invertidas; además User.php registra la contraseña inicial en el log del sistema.',
    evidence: 'HECHO: Installer.php:394 ("CREATE DATABASE IF NOT EXISTS " . $connection->escape_string($dbData["name"])); User.php:308 ("created-default-admin-account" con %pass%).',
    recommendation: 'Validar nombre de BD con ^[a-zA-Z0-9_]+$, omitir la contraseña en el log y forzar cambio de contraseña en el primer login.',
    tag: 'HECHO',
  },
  {
    id: 'H-04',
    severity: 'Media',
    title: 'Validación de carpeta previa a realpath() y filtrado case-sensitive en Files.php',
    location: 'Core/Controller/Files.php:59-87, 117',
    description: 'isFolderSafe() se evalúa antes de canonicalizar la ruta con realpath(); isFileSafe() usa end($parts) sin strtolower y permite archivos sin extensión (count($parts) === 1), además de servir .html y .xml inline.',
    evidence: 'HECHO: Files.php:59-63 (isFolderSafe antes de realpath); L86 (count($parts) === 1 || in_array(end($parts), $safe, true)); L117 solo fuerza descarga en ".svg".',
    recommendation: 'Canonicalizar con realpath() antes de comprobar el prefijo de carpeta, normalizar extensión con strtolower(), bloquear archivos sin extensión y añadir X-Content-Type-Options: nosniff.',
    tag: 'HECHO',
  },
  {
    id: 'H-05',
    severity: 'Media',
    title: 'Discrepancia de versiones mínimas entre guía web, núcleo e instalador/restaurador',
    location: 'requisitos-917.html:3061-3063 · Installer.php:388 · Controller.php:148 · replace_index_to_restore.php:21',
    description: 'La guía recomienda PHP 8.3 y MySQL 8 / MariaDB 11.2, pero Controller.php avisa con < 8.1, replace_index_to_restore.php declara PHP 7.3.0 y el instalador solo bloquea MySQL < 5.7 (50700).',
    evidence: 'HECHO: requisitos-917.html:3061-3063 vs Installer.php:388 (server_version < 50700) vs replace_index_to_restore.php:21 (FS_RESTORE_MIN_PHP = "7.3.0").',
    recommendation: 'Alinear la validación mínima de MySQL/MariaDB y FS_RESTORE_MIN_PHP con los requisitos documentados de PHP 8.1+/8.3.',
    tag: 'HECHO',
  },
  {
    id: 'H-06',
    severity: 'Media',
    title: 'Controlador /deploy accesible sin autenticación cuando falta la carpeta Dinamic/',
    location: 'Core/Controller/Deploy.php:53, 60-64 · Core/Kernel.php:559',
    description: 'Si la carpeta Dinamic/ fue borrada o aún no existe tras una restauración, cualquier petición a /deploy dispara deployAction() sin requerir sesión administrativa.',
    evidence: 'HECHO: Kernel.php:559 mapea "/deploy" -> "Deploy"; Deploy.php:63 solo verifica is_dir(Tools::folder("Dinamic")).',
    recommendation: 'Exigir autenticación de administrador o token de despliegue antes de reconstruir Dinamic/.',
    tag: 'HECHO',
  },
  {
    id: 'H-07',
    severity: 'Baja',
    title: 'Matiz entre promesa de desconexión total en guía web y peticiones externas opcionales en Core',
    location: 'instalar-hosting.html:1824 · Installer.php:310 · CrashReport.php:89-90 · Telemetry.php:33',
    description: 'La web afirma "Tu instalación no está conectada con facturascripts.com", aunque Core incluye GTM-53H8T9BL en el instalador (opt-in), telemetría opt-in a facturascripts.com/Telemetry y QR de CrashReport vía api.qrserver.com.',
    evidence: 'HECHO: Installer.php:310 (GTM-53H8T9BL), Telemetry.php:33 (TELEMETRY_URL), CrashReport.php:90 (api.qrserver.com).',
    recommendation: 'Generar el QR de CrashReport localmente usando chillerlan/php-qrcode ya incluido en vendor/ y detallar los opt-ins externos en la guía.',
    tag: 'HECHO',
  },
  {
    id: 'H-08',
    severity: 'Baja',
    title: 'Lógica duplicada o fragmentada de control de fuerza bruta entre IPFilter, Login y ApiController',
    location: 'Core/Lib/IPFilter.php · Core/Controller/Login.php · Core/Base/ApiController.php',
    description: 'Existen múltiples mecanismos separados para contabilizar intentos y bloqueos por IP entre interfaz web y API REST.',
    evidence: 'HECHO: IPFilter.php coexiste con contadores propios de acceso en controladores de login/API.',
    recommendation: 'Centralizar la política de rate limiting en un único servicio con backend persistente o caché compartida.',
    tag: 'INFERENCIA',
  },
  {
    id: 'H-09',
    severity: 'Baja',
    title: 'Librería Core/Lib/OpenAi.php empaquetada sin consumidor en Core/Controller',
    location: 'Core/Lib/OpenAi.php:28-38',
    description: 'El núcleo incluye un cliente HTTP completo para endpoints de OpenAI (chat, audio, imágenes, asistentes, vector stores) que no es invocado por ningún controlador del núcleo (pensado para plugins).',
    evidence: 'HECHO: Core/Lib/OpenAi.php define 8 constantes URL de api.openai.com sin referencias directas en Core/Controller/*.php.',
    recommendation: 'Mover utilidades opcionales de IA a un plugin dedicado si no forman parte de la superficie base de facturación.',
    tag: 'HECHO',
  },
  {
    id: 'H-10',
    severity: 'Baja',
    title: 'Ausencia de suite de pruebas automatizadas dentro de CORE-2026.72.zip',
    location: 'Raíz de CORE-2026.72.zip (listado de archivos)',
    description: 'El ZIP distribuido para hosting omite carpeta tests/, phpunit.xml y suite de regresión para cálculos críticos (CalculatorModSpain, ReceiptGenerator, FiscalNumberValidator).',
    evidence: 'HECHO: raíz de CORE-2026.72.zip contiene únicamente COPYING, Core, htaccess-sample, index.php, node_modules, replace_index_to_restore.php y vendor.',
    recommendation: 'Mantener y ejecutar batería PHPUnit/integración en CI sobre las reglas fiscales españolas y redondeos.',
    tag: 'HECHO',
  },
];

export const UNKNOWNS_AND_LIMITS = [
  {
    title: 'Código fuente servidor de facturascripts.com',
    reason: 'Solo se inspeccionó la salida HTML y cabeceras HTTP de /instalar-hosting y /publicaciones/requisitos-917. La implementación PHP exacta de /CookieController, /DownloadBuild/1/stable, /Telemetry y el gestor de descargas/afiliados es DESCONOCIDO.',
    requiredFiles: ['Plugin web/portal de facturascripts.com', 'Controlador CookieController.php', 'Controlador DownloadBuild.php'],
  },
  {
    title: 'Plugins externos, caché Dinamic/ y entorno de hosting concreto',
    reason: 'CORE-2026.72.zip no incluye plugins instalados por el usuario ni la carpeta Dinamic/ generada en runtime; tampoco se puede auditar sin acceso al servidor destino la configuración de Apache/Nginx, PHP-FPM, permisos de MyFiles/ ni los respaldos.',
    requiredFiles: ['Plugins/*/Mod/*.php', 'config.php del entorno real', 'VirtualHost Apache/Nginx y php.ini'],
  },
  {
    title: 'Comportamiento con datos de producción y extensiones de terceros',
    reason: 'Los flujos fiscales trazados corresponden al código estático del núcleo (Calculator.php y CalculatorModSpain.php). Cualquier plugin que implemente CalculatorModInterface o modifique hooks de Model/Controller alterará los totales finales en ejecución.',
    requiredFiles: ['Base de datos de pruebas/producción anonimizada', 'Logs en MyFiles/'],
  },
];

export const ACTION_PLAN: ActionItem[] = [
  {
    priority: 'P1',
    impact: 'Alto',
    effort: 'Bajo',
    title: 'Proteger /cron y /deploy frente a acceso público no autorizado',
    detail: 'Añadir token secreto obligatorio o restricción de IP/CLI en servidor web para /cron y exigir sesión admin en /deploy cuando falte Dinamic/.',
    relatedFindings: ['H-01', 'H-06'],
  },
  {
    priority: 'P2',
    impact: 'Alto',
    effort: 'Bajo',
    title: 'Endurecer Installer.php en despliegues en hosting compartido',
    detail: 'Desactivar ?phpinfo=TRUE en producción, validar identificadores de BD por lista blanca y agregar token CSRF durante la ventana de instalación inicial.',
    relatedFindings: ['H-02', 'H-03'],
  },
  {
    priority: 'P3',
    impact: 'Medio',
    effort: 'Bajo',
    title: 'Corregir orden de realpath() y normalización de extensiones en Files.php',
    detail: 'Resolver realpath() antes de isFolderSafe(), convertir extensiones con strtolower() y bloquear archivos sin extensión o MIME potencialmente activo.',
    relatedFindings: ['H-04'],
  },
  {
    priority: 'P4',
    impact: 'Medio',
    effort: 'Medio',
    title: 'Alinear chequeos de versión mínima (PHP 8.1+/8.3, MySQL 8/MariaDB 11.2)',
    detail: 'Sincronizar Installer.php (actualmente < 50700) y replace_index_to_restore.php (7.3.0) con requisitos-917.html.',
    relatedFindings: ['H-05'],
  },
  {
    priority: 'P5',
    impact: 'Bajo',
    effort: 'Bajo',
    title: 'Sustituir api.qrserver.com en CrashReport por chillerlan/php-qrcode local',
    detail: 'Eliminar la petición a terceros al renderizar errores fatales aprovechando la librería QR ya presente en vendor/.',
    relatedFindings: ['H-07'],
  },
  {
    priority: 'P6',
    impact: 'Medio',
    effort: 'Alto',
    title: 'Unificar rate-limiting (IPFilter) y cubrir CalculatorModSpain con tests en CI',
    detail: 'Consolidar protección anti-fuerza bruta entre Login y API y automatizar regresión fiscal (REBU, AIB/ISP, retenciones y price-adjusted).',
    relatedFindings: ['H-08', 'H-09', 'H-10'],
  },
];

export function buildFullMarkdownReport(): string {
  const lines: string[] = [];
  lines.push('# Informe de Ingeniería Inversa: facturascripts.com/instalar-hosting y CORE-2026.72.zip');
  lines.push('');
  lines.push('## Resumen');
  for (const item of OVERVIEW_SUMMARY) {
    lines.push(`- **[${item.tag}]** ${item.text}`);
  }
  lines.push('');
  lines.push('## Inventario');
  lines.push('### Apartados del portal (instalar-hosting.html)');
  for (const s of PORTAL_SECTIONS) {
    lines.push(`- **${s.title}** (${s.lines}) [${s.tag}]: ${s.mechanism}`);
  }
  lines.push('');
  lines.push('### Artefacto CORE-2026.72.zip (9,028,671 bytes)');
  for (const c of CORE_COUNTS) {
    lines.push(`- **${c.label}**: ${c.value} (${c.detail})`);
  }
  lines.push('');
  lines.push('### Requisitos (Web vs Código)');
  for (const r of REQUIREMENTS_MATRIX) {
    lines.push(`- **${r.component}** [${r.status}]: Web="${r.requisitosDoc}" | Código="${r.installerOrCoreCode}" (${r.evidence})`);
  }
  lines.push('');
  lines.push('## Arquitectura');
  lines.push('```mermaid');
  lines.push('flowchart TD');
  lines.push('  U[Usuario / Navegador] -->|GET /instalar-hosting| WEB[facturascripts.com Apache 2.4.71]');
  lines.push('  WEB -->|POST AJAX| COOK[/CookieController]');
  lines.push('  WEB -->|GET /DownloadBuild/1/stable| ZIP[CORE-2026.72.zip 9.03 MB]');
  lines.push('  ZIP -->|Despliegue Hosting| IDX[index.php -> Core/Kernel.php]');
  lines.push('  IDX -->|Sin config.php| INST[Core/Controller/Installer.php]');
  lines.push('  IDX -->|Con config.php| ROUTE[Router + MyFiles/routes.json]');
  lines.push('  ROUTE --> CTRL[112 Controladores Core/Controller]');
  lines.push('  CTRL --> LIB[Calculator + CalculatorModSpain + ReceiptGenerator + RiskTools]');
  lines.push('  CTRL --> MOD[120 Modelos -> DataBase MySQL/PostgreSQL]');
  lines.push('  ROUTE --> CRON[/cron -> Cron.php -> WorkQueue.php]');
  lines.push('```');
  lines.push('');
  lines.push('## Flujos');
  for (const f of TRACED_FLOWS) {
    lines.push(`### ${f.id}. ${f.title} [${f.tag}]`);
    lines.push(`- **Entrada**: ${f.entry}`);
    lines.push(`- **Salida**: ${f.exit}`);
    for (const st of f.steps) {
      lines.push(`  1. **${st.actor}** (\`${st.file}\`): ${st.detail}`);
    }
    lines.push('');
  }
  lines.push('## Hallazgos');
  lines.push('| ID | Severidad | Ubicación | Descripción | Evidencia |');
  lines.push('| :--- | :--- | :--- | :--- | :--- |');
  for (const h of AUDIT_FINDINGS) {
    lines.push(`| ${h.id} | ${h.severity} | ${h.location} | ${h.description} | ${h.evidence} |`);
  }
  lines.push('');
  lines.push('## Límites y desconocidos');
  for (const u of UNKNOWNS_AND_LIMITS) {
    lines.push(`- **[DESCONOCIDO] ${u.title}**: ${u.reason} (Falta: ${u.requiredFiles.join(', ')})`);
  }
  lines.push('');
  lines.push('## Plan de acción');
  for (const a of ACTION_PLAN) {
    lines.push(`- **${a.priority} (Impacto ${a.impact} / Esfuerzo ${a.effort}) — ${a.title}**: ${a.detail} [${a.relatedFindings.join(', ')}]`);
  }
  return lines.join('\n');
}
