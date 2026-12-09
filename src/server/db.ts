import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth.ts';
import {
  calculateStockDisponible,
  KAIA_MODULAR_EXTRAS,
  KAIA_SERVICES_CATALOG,
} from '../utils/facturascriptsMath.ts';

const MY_FILES_DIR = path.resolve(process.cwd(), 'MyFiles');
if (!fs.existsSync(MY_FILES_DIR)) {
  fs.mkdirSync(MY_FILES_DIR, { recursive: true });
}

export const DB_PATH = path.join(MY_FILES_DIR, 'facturascripts.sqlite');
export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS fs_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS empresas (
    idempresa INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    nombrecorto TEXT NOT NULL,
    cifnif TEXT NOT NULL,
    regimeniva TEXT NOT NULL DEFAULT 'General',
    codpais TEXT NOT NULL DEFAULT 'ESP',
    coddivisa TEXT NOT NULL DEFAULT 'EUR',
    direccion TEXT NOT NULL DEFAULT '',
    ciudad TEXT NOT NULL DEFAULT '',
    codpostal TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    telefono TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS users (
    nick TEXT PRIMARY KEY,
    password_hash TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    admin INTEGER NOT NULL DEFAULT 1,
    enabled INTEGER NOT NULL DEFAULT 1,
    idempresa INTEGER NOT NULL DEFAULT 1,
    lastactivity TEXT,
    two_factor_enabled INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS ip_filters (
    ip TEXT PRIMARY KEY,
    attempts INTEGER NOT NULL DEFAULT 0,
    blocked_until INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS impuestos (
    codimpuesto TEXT PRIMARY KEY,
    descripcion TEXT NOT NULL,
    iva REAL NOT NULL,
    recargo REAL NOT NULL DEFAULT 0,
    tipo INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS retenciones (
    codretencion TEXT PRIMARY KEY,
    descripcion TEXT NOT NULL,
    porcentaje REAL NOT NULL
  );

  CREATE TABLE IF NOT EXISTS series (
    codserie TEXT PRIMARY KEY,
    descripcion TEXT NOT NULL,
    tipo TEXT NOT NULL DEFAULT 'A',
    siniva INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS formaspago (
    codpago TEXT PRIMARY KEY,
    descripcion TEXT NOT NULL,
    plazos INTEGER NOT NULL DEFAULT 1,
    dias_vencimiento INTEGER NOT NULL DEFAULT 0,
    pagado_defecto INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS tarifas (
    codtarifa TEXT PRIMARY KEY,
    nombre TEXT NOT NULL,
    aplicar TEXT NOT NULL DEFAULT 'pvp',
    valorx REAL NOT NULL DEFAULT 0,
    valory REAL NOT NULL DEFAULT 0,
    maxpvp INTEGER NOT NULL DEFAULT 1,
    mincoste INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS clientes (
    codcliente TEXT PRIMARY KEY,
    nombre TEXT NOT NULL,
    cifnif TEXT NOT NULL,
    regimeniva TEXT NOT NULL DEFAULT 'General',
    codtarifa TEXT DEFAULT '',
    codpago TEXT NOT NULL DEFAULT 'CONT',
    riesgomax REAL NOT NULL DEFAULT 5000,
    email TEXT NOT NULL DEFAULT '',
    telefono TEXT NOT NULL DEFAULT '',
    ciudad TEXT NOT NULL DEFAULT '',
    debaja INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS proveedores (
    codproveedor TEXT PRIMARY KEY,
    nombre TEXT NOT NULL,
    cifnif TEXT NOT NULL,
    regimeniva TEXT NOT NULL DEFAULT 'General',
    codpago TEXT NOT NULL DEFAULT 'TRANS',
    email TEXT NOT NULL DEFAULT '',
    telefono TEXT NOT NULL DEFAULT '',
    ciudad TEXT NOT NULL DEFAULT '',
    debaja INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS productos (
    idproducto INTEGER PRIMARY KEY AUTOINCREMENT,
    referencia TEXT UNIQUE NOT NULL,
    descripcion TEXT NOT NULL,
    tipo TEXT NOT NULL DEFAULT 'normal',
    codimpuesto TEXT NOT NULL DEFAULT 'IVA21',
    coste REAL NOT NULL DEFAULT 0,
    precio REAL NOT NULL DEFAULT 0,
    margen REAL NOT NULL DEFAULT 0,
    stockfis REAL NOT NULL DEFAULT 0,
    reservada REAL NOT NULL DEFAULT 0,
    disponible REAL NOT NULL DEFAULT 0,
    nostock INTEGER NOT NULL DEFAULT 0,
    bloqueado INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS documentos (
    iddoc INTEGER PRIMARY KEY AUTOINCREMENT,
    modulo TEXT NOT NULL,
    tipodoc TEXT NOT NULL,
    codigo TEXT UNIQUE NOT NULL,
    numero INTEGER NOT NULL,
    codserie TEXT NOT NULL DEFAULT 'A',
    fecha TEXT NOT NULL,
    hora TEXT NOT NULL,
    codsujeto TEXT NOT NULL,
    nombre_sujeto TEXT NOT NULL,
    cifnif TEXT NOT NULL DEFAULT '',
    regimen_sujeto TEXT NOT NULL DEFAULT 'General',
    operacion TEXT NOT NULL DEFAULT 'NONE',
    codpago TEXT NOT NULL DEFAULT 'CONT',
    dtopor1 REAL NOT NULL DEFAULT 0,
    dtopor2 REAL NOT NULL DEFAULT 0,
    tax_method TEXT NOT NULL DEFAULT 'classic',
    netosindto REAL NOT NULL DEFAULT 0,
    neto REAL NOT NULL DEFAULT 0,
    totaliva REAL NOT NULL DEFAULT 0,
    totalrecargo REAL NOT NULL DEFAULT 0,
    totalirpf REAL NOT NULL DEFAULT 0,
    totalsuplidos REAL NOT NULL DEFAULT 0,
    totalcoste REAL NOT NULL DEFAULT 0,
    totalbeneficio REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL DEFAULT 0,
    editable INTEGER NOT NULL DEFAULT 1,
    pagada INTEGER NOT NULL DEFAULT 0,
    idfactura_rectificada INTEGER,
    observaciones TEXT NOT NULL DEFAULT '',
    idasiento INTEGER,
    codcliente_relacionado TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS lineas_documentos (
    idlinea INTEGER PRIMARY KEY AUTOINCREMENT,
    iddoc INTEGER NOT NULL REFERENCES documentos(iddoc) ON DELETE CASCADE,
    orden INTEGER NOT NULL DEFAULT 1,
    referencia TEXT NOT NULL,
    descripcion TEXT NOT NULL,
    cantidad REAL NOT NULL,
    pvpunitario REAL NOT NULL,
    coste REAL NOT NULL DEFAULT 0,
    dtopor REAL NOT NULL DEFAULT 0,
    dtopor2 REAL NOT NULL DEFAULT 0,
    iva REAL NOT NULL DEFAULT 21,
    recargo REAL NOT NULL DEFAULT 0,
    irpf REAL NOT NULL DEFAULT 0,
    suplido INTEGER NOT NULL DEFAULT 0,
    product_type TEXT NOT NULL DEFAULT 'normal',
    pvpsindto REAL NOT NULL DEFAULT 0,
    pvptotal REAL NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS recibos (
    idrecibo INTEGER PRIMARY KEY AUTOINCREMENT,
    modulo TEXT NOT NULL,
    iddoc INTEGER NOT NULL REFERENCES documentos(iddoc) ON DELETE CASCADE,
    codigo_doc TEXT NOT NULL,
    numero INTEGER NOT NULL,
    codsujeto TEXT NOT NULL,
    nombre_sujeto TEXT NOT NULL,
    importe REAL NOT NULL,
    fecha TEXT NOT NULL,
    vencimiento TEXT NOT NULL,
    pagado INTEGER NOT NULL DEFAULT 0,
    fechapago TEXT,
    codpago TEXT NOT NULL DEFAULT 'CONT'
  );

  CREATE TABLE IF NOT EXISTS subcuentas (
    codsubcuenta TEXT PRIMARY KEY,
    descripcion TEXT NOT NULL,
    debe REAL NOT NULL DEFAULT 0,
    haber REAL NOT NULL DEFAULT 0,
    saldo REAL NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS asientos (
    idasiento INTEGER PRIMARY KEY AUTOINCREMENT,
    numero INTEGER NOT NULL,
    fecha TEXT NOT NULL,
    concepto TEXT NOT NULL,
    importe REAL NOT NULL DEFAULT 0,
    editable INTEGER NOT NULL DEFAULT 1,
    doc_codigo TEXT DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS partidas (
    idpartida INTEGER PRIMARY KEY AUTOINCREMENT,
    idasiento INTEGER NOT NULL REFERENCES asientos(idasiento) ON DELETE CASCADE,
    codsubcuenta TEXT NOT NULL,
    concepto TEXT NOT NULL,
    debe REAL NOT NULL DEFAULT 0,
    haber REAL NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS cron_jobs (
    jobname TEXT PRIMARY KEY,
    pluginname TEXT NOT NULL DEFAULT 'Core',
    every_seconds INTEGER NOT NULL DEFAULT 3600,
    last_run TEXT,
    enabled INTEGER NOT NULL DEFAULT 1,
    run_count INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS work_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    value TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    processed_at TEXT
  );

  CREATE TABLE IF NOT EXISTS log_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    channel TEXT NOT NULL,
    level TEXT NOT NULL,
    message TEXT NOT NULL,
    context TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS api_keys (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    apikey TEXT UNIQUE NOT NULL,
    description TEXT NOT NULL,
    nick TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS dominios_hosting (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    codcliente TEXT NOT NULL,
    nombre_cliente TEXT NOT NULL,
    tipo TEXT NOT NULL DEFAULT 'Pack',
    dominio TEXT NOT NULL,
    proveedor TEXT NOT NULL,
    codproveedor TEXT NOT NULL DEFAULT '',
    plan_servicio TEXT NOT NULL DEFAULT '',
    fecha_compra TEXT NOT NULL,
    fecha_renovacion TEXT NOT NULL,
    coste_compra REAL NOT NULL DEFAULT 0,
    precio_cliente REAL NOT NULL DEFAULT 0,
    periodicidad TEXT NOT NULL DEFAULT 'Anual',
    titularidad TEXT NOT NULL DEFAULT 'Cliente',
    autorenovar INTEGER NOT NULL DEFAULT 1,
    estado TEXT NOT NULL DEFAULT 'Activo',
    notas_tecnicas TEXT NOT NULL DEFAULT '',
    codigo_factura_compra TEXT NOT NULL DEFAULT '',
    codigo_factura_venta TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS clientes_mantenimiento (
    codcliente TEXT PRIMARY KEY,
    activo INTEGER NOT NULL DEFAULT 1,
    horas_incluidas REAL NOT NULL DEFAULT 2,
    tarifa_hora_extra REAL NOT NULL DEFAULT 50,
    cuota_mensual REAL NOT NULL DEFAULT 0,
    notas_plan TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS incidencias_mantenimiento (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    codigo TEXT UNIQUE NOT NULL,
    codcliente TEXT NOT NULL,
    nombre_cliente TEXT NOT NULL,
    fecha TEXT NOT NULL,
    hora_inicio TEXT NOT NULL DEFAULT '',
    duracion_horas REAL NOT NULL,
    canal TEXT NOT NULL DEFAULT 'Teléfono',
    categoria TEXT NOT NULL DEFAULT 'Soporte técnico',
    titulo TEXT NOT NULL,
    descripcion TEXT NOT NULL DEFAULT '',
    tecnico TEXT NOT NULL DEFAULT 'admin',
    estado TEXT NOT NULL DEFAULT 'Resuelta',
    facturable INTEGER NOT NULL DEFAULT 1,
    visible_cliente INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS informes_mantenimiento (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    codcliente TEXT NOT NULL,
    mes TEXT NOT NULL,
    horas_incluidas REAL NOT NULL DEFAULT 0,
    horas_computables REAL NOT NULL DEFAULT 0,
    horas_excedidas REAL NOT NULL DEFAULT 0,
    importe_exceso REAL NOT NULL DEFAULT 0,
    estado_envio TEXT NOT NULL DEFAULT 'Borrador',
    fecha_envio TEXT NOT NULL DEFAULT '',
    codigo_factura_exceso TEXT NOT NULL DEFAULT '',
    observaciones_cierre TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    UNIQUE(codcliente, mes)
  );
`);

const docTableCols = db.prepare('PRAGMA table_info(documentos)').all() as { name: string }[];
if (!docTableCols.some((c) => c.name === 'codcliente_relacionado')) {
  db.exec("ALTER TABLE documentos ADD COLUMN codcliente_relacionado TEXT NOT NULL DEFAULT ''");
}
if (!docTableCols.some((c) => c.name === 'kaia_quote_num')) {
  db.exec("ALTER TABLE documentos ADD COLUMN kaia_quote_num TEXT NOT NULL DEFAULT ''");
}
if (!docTableCols.some((c) => c.name === 'kaia_project_id')) {
  db.exec("ALTER TABLE documentos ADD COLUMN kaia_project_id TEXT NOT NULL DEFAULT ''");
}

const clientTableCols = db.prepare('PRAGMA table_info(clientes)').all() as { name: string }[];
if (!clientTableCols.some((c) => c.name === 'kaia_project_id')) {
  db.exec("ALTER TABLE clientes ADD COLUMN kaia_project_id TEXT NOT NULL DEFAULT ''");
}

db.exec(`
  UPDATE documentos
  SET codcliente_relacionado = (
    SELECT dh.codcliente FROM dominios_hosting dh
    WHERE dh.codigo_factura_compra = documentos.codigo
    LIMIT 1
  )
  WHERE modulo = 'purchase'
    AND codcliente_relacionado = ''
    AND EXISTS (SELECT 1 FROM dominios_hosting dh WHERE dh.codigo_factura_compra = documentos.codigo);

  UPDATE documentos
  SET codcliente_relacionado = COALESCE((
    SELECT src.codcliente_relacionado FROM documentos src
    WHERE src.iddoc = documentos.idfactura_rectificada
  ), '')
  WHERE modulo = 'purchase'
    AND codcliente_relacionado = ''
    AND idfactura_rectificada IS NOT NULL;
`);

export function getMeta(key: string, fallback = ''): string {
  const row = db.prepare('SELECT value FROM fs_meta WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? row.value : fallback;
}

export function setMeta(key: string, value: string): void {
  db.prepare('INSERT INTO fs_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
    key,
    value
  );
}

export function addLog(channel: string, level: 'notice' | 'warning' | 'error' | 'info', message: string, context = ''): void {
  db.prepare('INSERT INTO log_messages (channel, level, message, context, created_at) VALUES (?, ?, ?, ?, ?)').run(
    channel,
    level,
    message,
    context,
    new Date().toISOString()
  );
}

export function enqueueWorkEvent(name: string, value: string): void {
  db.prepare('INSERT INTO work_events (name, value, done, created_at) VALUES (?, ?, 0, ?)').run(
    name,
    value,
    new Date().toISOString()
  );
}

export function seedCoreDefaults(params: {
  adminNick: string;
  adminPassword: string;
  adminEmail: string;
  companyName: string;
  companyCif: string;
  companyCountry: string;
  companyRegimen: string;
  taxMethod: string;
  loadDemoData: boolean;
  telemetryOptIn: boolean;
}): void {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);

  db.exec('BEGIN');
  try {
    // Limpiar en re-instalación limpia solo si no había instalación previa
    db.prepare('INSERT INTO empresas (idempresa, nombre, nombrecorto, cifnif, regimeniva, codpais, coddivisa, direccion, ciudad, codpostal, email, telefono) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      params.companyName,
      params.companyName.slice(0, 18),
      params.companyCif,
      params.companyRegimen,
      params.companyCountry,
      'EUR',
      'Calle Gran Vía, 42',
      'Madrid',
      '28013',
      params.adminEmail || 'facturacion@empresa.es',
      '910000000'
    );

    const passwordHash = hashPassword(params.adminPassword);
    db.prepare('INSERT INTO users (nick, password_hash, email, admin, enabled, idempresa, lastactivity, two_factor_enabled) VALUES (?, ?, ?, 1, 1, 1, ?, 0)').run(
      params.adminNick,
      passwordHash,
      params.adminEmail || 'admin@empresa.es',
      now
    );

    // Impuestos estándar España
    const insertTax = db.prepare('INSERT OR IGNORE INTO impuestos (codimpuesto, descripcion, iva, recargo, tipo) VALUES (?, ?, ?, ?, 1)');
    insertTax.run('IVA21', 'IVA 21% General', 21, 5.2);
    insertTax.run('IVA10', 'IVA 10% Reducido', 10, 1.4);
    insertTax.run('IVA4', 'IVA 4% Superreducido', 4, 0.5);
    insertTax.run('IVA0', 'IVA 0% Exento', 0, 0);

    // Retenciones
    const insertRet = db.prepare('INSERT OR IGNORE INTO retenciones (codretencion, descripcion, porcentaje) VALUES (?, ?, ?)');
    insertRet.run('IRPF15', 'IRPF 15% Profesionales', 15);
    insertRet.run('IRPF7', 'IRPF 7% Nuevos autónomos', 7);
    insertRet.run('IRPF19', 'IRPF 19% Alquileres', 19);

    // Series
    const insertSerie = db.prepare('INSERT OR IGNORE INTO series (codserie, descripcion, tipo, siniva) VALUES (?, ?, ?, 0)');
    insertSerie.run('A', 'Serie A · Facturación General', 'A');
    insertSerie.run('R', 'Serie R · Facturas Rectificativas', 'R');

    // Formas de pago
    const insertPago = db.prepare('INSERT OR IGNORE INTO formaspago (codpago, descripcion, plazos, dias_vencimiento, pagado_defecto) VALUES (?, ?, ?, ?, ?)');
    insertPago.run('CONT', 'Contado', 1, 0, 1);
    insertPago.run('TRANS', 'Transferencia 30 días', 1, 30, 0);
    insertPago.run('GIRO3', 'Giro 3 plazos (30/60/90)', 3, 30, 0);

    // Plan General Contable base
    const insertSub = db.prepare('INSERT OR IGNORE INTO subcuentas (codsubcuenta, descripcion, debe, haber, saldo) VALUES (?, ?, 0, 0, 0)');
    insertSub.run('4300000000', 'Clientes');
    insertSub.run('4000000000', 'Proveedores');
    insertSub.run('7000000000', 'Ventas de mercaderías y servicios');
    insertSub.run('6000000000', 'Compras y aprovisionamientos');
    insertSub.run('4770000021', 'H.P. IVA repercutido');
    insertSub.run('4720000021', 'H.P. IVA soportado');
    insertSub.run('4751000000', 'H.P. acreedora por retenciones IRPF');
    insertSub.run('5720000000', 'Bancos e instituciones de crédito');

    // Cron jobs del Core (Core/Controller/Cron.php)
    const insertCron = db.prepare('INSERT OR IGNORE INTO cron_jobs (jobname, pluginname, every_seconds, last_run, enabled, run_count) VALUES (?, ?, ?, ?, 1, 0)');
    insertCron.run('clean-logs', 'Core', 86400, now);
    insertCron.run('update-stock-available', 'Core', 3600, now);
    insertCron.run('check-overdue-receipts', 'Core', 21600, now);
    insertCron.run('work-queue-dispatch', 'Core', 300, now);

    if (params.loadDemoData) {
      // Tarifas
      const insertTarifa = db.prepare('INSERT INTO tarifas (codtarifa, nombre, aplicar, valorx, valory, maxpvp, mincoste) VALUES (?, ?, ?, ?, ?, ?, ?)');
      insertTarifa.run('VIP10', 'Clientes Preferentes (-10%)', 'pvp', 10, 0, 1, 1);
      insertTarifa.run('MARGEN25', 'Mayorista Coste +25%', 'coste', 25, 0, 0, 1);

      // Clientes
      const insertCli = db.prepare('INSERT INTO clientes (codcliente, nombre, cifnif, regimeniva, codtarifa, codpago, riesgomax, email, telefono, ciudad) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
      insertCli.run('CLI0001', 'Estudio Arquitectura Norte S.L.', 'B87654321', 'General', '', 'TRANS', 12000, 'cuentas@estudiorte.es', '915442211', 'Madrid');
      insertCli.run('CLI0002', 'Comercial Levante Minorista', '12345678Z', 'Recargo', 'VIP10', 'CONT', 4000, 'compras@levante.es', '963221100', 'Valencia');
      insertCli.run('CLI0003', 'Nordic Cloud GmbH (UE)', 'DE298374651', 'General', '', 'TRANS', 15000, 'ap@nordiccloud.de', '+493022110', 'Berlín');

      // Proveedores
      const insertProv = db.prepare('INSERT INTO proveedores (codproveedor, nombre, cifnif, regimeniva, codpago, email, telefono, ciudad) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
      insertProv.run('PRV0001', 'Mayorista Hardware Ibérica S.A.', 'A28123456', 'General', 'TRANS', 'facturas@hwiberica.es', '917778899', 'Madrid');
      insertProv.run('PRV0002', 'Hetzner Cloud Infrastructure UE', 'DE812871812', 'General', 'TRANS', 'billing@hetzner-ue.example', '+499831505', 'Núremberg');

      // Productos
      const insertProd = db.prepare('INSERT INTO productos (referencia, descripcion, tipo, codimpuesto, coste, precio, margen, stockfis, reservada, disponible, nostock) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
      insertProd.run('SRV-IMPLANT', 'Implantación ERP y migración contable', 'normal', 'IVA21', 420, 950, 126.19, 0, 0, 0, 1);
      insertProd.run('TPV-TERM', 'Terminal TPV táctil 15" aluminio', 'normal', 'IVA21', 310, 540, 74.19, 18, 3, calculateStockDisponible(18, 3), 0);
      insertProd.run('IMP-TERMICA', 'Impresora térmica tickets 80mm USB/LAN', 'normal', 'IVA21', 68, 125, 83.82, 34, 4, calculateStockDisponible(34, 4), 0);
      insertProd.run('REBU-PORTATIL', 'Workstation reacondicionada (REBU 2ª mano)', 'second-hand', 'IVA21', 620, 890, 43.55, 5, 0, 5, 0);

      // Factura cliente demo pagada + factura pendiente + pedido editable (generan riesgo y KPIs reales)
      const insertDoc = db.prepare(`INSERT INTO documentos (
        modulo, tipodoc, codigo, numero, codserie, fecha, hora, codsujeto, nombre_sujeto, cifnif, regimen_sujeto,
        operacion, codpago, dtopor1, dtopor2, tax_method, netosindto, neto, totaliva, totalrecargo, totalirpf, totalsuplidos,
        totalcoste, totalbeneficio, total, editable, pagada, observaciones, idasiento
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

      const insertLine = db.prepare(`INSERT INTO lineas_documentos (
        iddoc, orden, referencia, descripcion, cantidad, pvpunitario, coste, dtopor, dtopor2, iva, recargo, irpf, suplido, product_type, pvpsindto, pvptotal
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

      const insertRec = db.prepare(`INSERT INTO recibos (
        modulo, iddoc, codigo_doc, numero, codsujeto, nombre_sujeto, importe, fecha, vencimiento, pagado, fechapago, codpago
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

      // Asiento 1 para FAC2026A1
      db.prepare('INSERT INTO asientos (idasiento, numero, fecha, concepto, importe, editable, doc_codigo) VALUES (1, 1, ?, ?, 1802.9, 1, ?)').run(
        today,
        'Factura Venta FAC2026A1 - Estudio Arquitectura Norte S.L.',
        'FAC2026A1'
      );
      db.prepare('INSERT INTO partidas (idasiento, codsubcuenta, concepto, debe, haber) VALUES (1, ?, ?, ?, ?)').run('4300000000', 'Estudio Arquitectura Norte S.L.', 1802.9, 0);
      db.prepare('INSERT INTO partidas (idasiento, codsubcuenta, concepto, debe, haber) VALUES (1, ?, ?, ?, ?)').run('7000000000', 'Ventas FAC2026A1', 0, 1490);
      db.prepare('INSERT INTO partidas (idasiento, codsubcuenta, concepto, debe, haber) VALUES (1, ?, ?, ?, ?)').run('4770000021', 'IVA 21% FAC2026A1', 0, 312.9);

      const d1 = insertDoc.run(
        'sales', 'Factura', 'FAC2026A1', 1, 'A', today, '10:15:00',
        'CLI0001', 'Estudio Arquitectura Norte S.L.', 'B87654321', 'General',
        'NONE', 'TRANS', 0, 0, 'classic',
        1490, 1490, 312.9, 0, 0, 0, 730, 760, 1802.9, 0, 1, 'Implantación inicial y TPV', 1
      );
      insertLine.run(d1.lastInsertRowid, 1, 'SRV-IMPLANT', 'Implantación ERP y migración contable', 1, 950, 420, 0, 0, 21, 0, 0, 0, 'normal', 950, 950);
      insertLine.run(d1.lastInsertRowid, 2, 'TPV-TERM', 'Terminal TPV táctil 15" aluminio', 1, 540, 310, 0, 0, 21, 0, 0, 0, 'normal', 540, 540);
      insertRec.run('sales', d1.lastInsertRowid, 'FAC2026A1', 1, 'CLI0001', 'Estudio Arquitectura Norte S.L.', 1802.9, today, today, 1, today, 'TRANS');

      // Factura 2 pendiente de cobro parcial (1 recibo pagado + 1 pendiente -> prueba CustomerRiskTools!)
      db.prepare('INSERT INTO asientos (idasiento, numero, fecha, concepto, importe, editable, doc_codigo) VALUES (2, 2, ?, ?, 1574.16, 1, ?)').run(
        today,
        'Factura Venta FAC2026A2 - Comercial Levante Minorista',
        'FAC2026A2'
      );
      db.prepare('INSERT INTO partidas (idasiento, codsubcuenta, concepto, debe, haber) VALUES (2, ?, ?, ?, ?)').run('4300000000', 'Comercial Levante Minorista', 1574.16, 0);
      db.prepare('INSERT INTO partidas (idasiento, codsubcuenta, concepto, debe, haber) VALUES (2, ?, ?, ?, ?)').run('7000000000', 'Ventas FAC2026A2', 0, 1247.35);
      db.prepare('INSERT INTO partidas (idasiento, codsubcuenta, concepto, debe, haber) VALUES (2, ?, ?, ?, ?)').run('4770000021', 'IVA + RE FAC2026A2', 0, 326.81);

      const d2 = insertDoc.run(
        'sales', 'Factura', 'FAC2026A2', 2, 'A', today, '11:40:00',
        'CLI0002', 'Comercial Levante Minorista', '12345678Z', 'Recargo',
        'NONE', 'GIRO3', 0, 0, 'classic',
        1247.35, 1247.35, 261.94, 64.86, 0, 0, 688, 559.35, 1574.15, 0, 0, 'Pedido minorista con recargo de equivalencia', 2
      );
      insertLine.run(d2.lastInsertRowid, 1, 'TPV-TERM', 'Terminal TPV táctil 15" aluminio', 2, 540, 310, 5, 0, 21, 5.2, 0, 0, 'normal', 1080, 1026);
      insertLine.run(d2.lastInsertRowid, 2, 'IMP-TERMICA', 'Impresora térmica tickets 80mm USB/LAN', 2, 125, 68, 11.46, 0, 21, 5.2, 0, 0, 'normal', 250, 221.35);
      insertRec.run('sales', d2.lastInsertRowid, 'FAC2026A2', 1, 'CLI0002', 'Comercial Levante Minorista', 524.72, today, today, 1, today, 'GIRO3');
      insertRec.run('sales', d2.lastInsertRowid, 'FAC2026A2', 2, 'CLI0002', 'Comercial Levante Minorista', 524.72, today, today, 0, null, 'GIRO3');
      insertRec.run('sales', d2.lastInsertRowid, 'FAC2026A2', 3, 'CLI0002', 'Comercial Levante Minorista', 524.71, today, today, 0, null, 'GIRO3');

      // Pedido editable pendiente de servir
      const d3 = insertDoc.run(
        'sales', 'Pedido', 'PED2026A1', 1, 'A', today, '12:05:00',
        'CLI0001', 'Estudio Arquitectura Norte S.L.', 'B87654321', 'General',
        'NONE', 'TRANS', 0, 0, 'classic',
        950, 950, 199.5, 0, 0, 0, 420, 530, 1149.5, 1, 0, 'Ampliación puesto adicional', null
      );
      insertLine.run(d3.lastInsertRowid, 1, 'SRV-IMPLANT', 'Implantación ERP y migración contable', 1, 950, 420, 0, 0, 21, 0, 0, 0, 'normal', 950, 950);

      // Compra Intracomunitaria AIB demo (CalculatorModSpain: totaliva=0 en documento, autorepercusión en asiento!)
      db.prepare('INSERT INTO asientos (idasiento, numero, fecha, concepto, importe, editable, doc_codigo) VALUES (3, 3, ?, ?, 960, 1, ?)').run(
        today,
        'Factura Compra AIB PRV2026A1 - Hetzner Cloud Infrastructure UE',
        'PRV2026A1'
      );
      db.prepare('INSERT INTO partidas (idasiento, codsubcuenta, concepto, debe, haber) VALUES (3, ?, ?, ?, ?)').run('6000000000', 'Servicios cloud UE (AIB)', 960, 0);
      db.prepare('INSERT INTO partidas (idasiento, codsubcuenta, concepto, debe, haber) VALUES (3, ?, ?, ?, ?)').run('4720000021', 'IVA Soportado AIB 21%', 201.6, 0);
      db.prepare('INSERT INTO partidas (idasiento, codsubcuenta, concepto, debe, haber) VALUES (3, ?, ?, ?, ?)').run('4770000021', 'IVA Repercutido AIB 21%', 0, 201.6);
      db.prepare('INSERT INTO partidas (idasiento, codsubcuenta, concepto, debe, haber) VALUES (3, ?, ?, ?, ?)').run('4000000000', 'Hetzner Cloud Infrastructure UE', 0, 960);

      const d4 = insertDoc.run(
        'purchase', 'Factura', 'PRV2026A1', 1, 'A', today, '09:30:00',
        'PRV0002', 'Hetzner Cloud Infrastructure UE', 'DE812871812', 'General',
        'INTRA_COMMUNITY_SERVICES', 'TRANS', 0, 0, 'classic',
        960, 960, 0, 0, 0, 0, 960, 0, 960, 0, 1, 'Infraestructura cloud europea con inversión del sujeto pasivo', 3
      );
      insertLine.run(d4.lastInsertRowid, 1, 'CLOUD-NOD', 'Nodos dedicados EU-Central', 1, 960, 960, 0, 0, 21, 0, 0, 0, 'normal', 960, 960);
      insertRec.run('purchase', d4.lastInsertRowid, 'PRV2026A1', 1, 'PRV0002', 'Hetzner Cloud Infrastructure UE', 960, today, today, 1, today, 'TRANS');

      // Actualizar saldos subcuentas según partidas iniciales
      db.exec(`
        UPDATE subcuentas SET
          debe = COALESCE((SELECT SUM(debe) FROM partidas WHERE partidas.codsubcuenta = subcuentas.codsubcuenta), 0),
          haber = COALESCE((SELECT SUM(haber) FROM partidas WHERE partidas.codsubcuenta = subcuentas.codsubcuenta), 0),
          saldo = COALESCE((SELECT SUM(debe) - SUM(haber) FROM partidas WHERE partidas.codsubcuenta = subcuentas.codsubcuenta), 0);
      `);

      // Registros iniciales de dominios y hosting por cliente
      const nextYear = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
      const in20Days = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);
      const insertDh = db.prepare(`INSERT INTO dominios_hosting (
        codcliente, nombre_cliente, tipo, dominio, proveedor, codproveedor, plan_servicio,
        fecha_compra, fecha_renovacion, coste_compra, precio_cliente, periodicidad, titularidad,
        autorenovar, estado, notas_tecnicas, codigo_factura_compra, codigo_factura_venta, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      insertDh.run(
        'CLI0001', 'Estudio Arquitectura Norte S.L.', 'Pack', 'estudiorte.es', 'Hetzner Cloud UE + DonDominio', 'PRV0002',
        'WordPress NVMe + Dominio .es', today, nextYear, 48.5, 145, 'Anual', 'Cliente', 1, 'Activo',
        'DNS Cloudflare · Backups diarios UE', 'PRV2026A1', 'FAC2026A1', now
      );
      insertDh.run(
        'CLI0002', 'Comercial Levante Minorista', 'Dominio', 'levantecomercial.com', 'DonDominio', '',
        'Registro .com + DNS gestionado', today, in20Days, 12.95, 35, 'Anual', 'Cliente', 1, 'Por renovar',
        'Renovar junto con mantenimiento mensual', '', '', now
      );

      // Planes de mantenimiento y registro de incidencias / horas atendidas (mes actual)
      const currentMonth = today.slice(0, 7);
      const day02 = `${currentMonth}-02`;
      const day05 = `${currentMonth}-05`;
      const day11 = `${currentMonth}-11`;
      const day16 = `${currentMonth}-16`;
      const day21 = `${currentMonth}-21`;

      const insertPlan = db.prepare(`INSERT INTO clientes_mantenimiento (
        codcliente, activo, horas_incluidas, tarifa_hora_extra, cuota_mensual, notas_plan, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`);
      insertPlan.run('CLI0001', 1, 4, 55, 120, 'Soporte prioritario web + TPV y copias de seguridad diarias', now);
      insertPlan.run('CLI0002', 1, 2, 45, 39, 'Mantenimiento WordPress mensual estándar (2h incluidas)', now);
      insertPlan.run('CLI0003', 1, 6, 65, 250, 'Bolsa de horas infraestructura cloud EU + incidencias', now);

      const insertInc = db.prepare(`INSERT INTO incidencias_mantenimiento (
        codigo, codcliente, nombre_cliente, fecha, hora_inicio, duracion_horas,
        canal, categoria, titulo, descripcion, tecnico, estado, facturable, visible_cliente, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      insertInc.run(
        'INC-2026-0001', 'CLI0001', 'Estudio Arquitectura Norte S.L.', day02, '09:30', 1.75,
        'Teléfono', 'Incidencia web', 'Error 502 tras actualización de PHP en servidor',
        'Llamada del cliente por caída del portal. Revisión de logs PHP-FPM, ajuste de memory_limit y restauración de caché.',
        params.adminNick, 'Resuelta', 1, 1, now, now
      );
      insertInc.run(
        'INC-2026-0002', 'CLI0001', 'Estudio Arquitectura Norte S.L.', day11, '16:15', 1.5,
        'Remoto', 'Soporte técnico', 'Configuración de TPV e impresora térmica en puesto nuevo',
        'Conexión remota AnyDesk, instalación de driver USB/LAN 80mm y pruebas de ticket fiscal.',
        params.adminNick, 'Resuelta', 1, 1, now, now
      );
      insertInc.run(
        'INC-2026-0003', 'CLI0001', 'Estudio Arquitectura Norte S.L.', day21, '11:00', 2.0,
        'Email', 'Urgencia', 'Recuperación de bandeja de correo y ajuste registros SPF/DKIM',
        'Correos salientes rebotaban en Gmail. Actualización de DNS TXT (SPF/DKIM/DMARC) y verificación de entrega.',
        params.adminNick, 'Resuelta', 1, 1, now, now
      );
      insertInc.run(
        'INC-2026-0004', 'CLI0002', 'Comercial Levante Minorista', day05, '10:20', 0.75,
        'WhatsApp', 'Actualización', 'Actualización de plugins WooCommerce y copia previa',
        'Backup completo antes de actualizar pasarela Redsys y verificación de compra de prueba.',
        params.adminNick, 'Resuelta', 1, 1, now, now
      );
      insertInc.run(
        'INC-2026-0005', 'CLI0002', 'Comercial Levante Minorista', day16, '17:40', 0.75,
        'Teléfono', 'Consulta', 'Alta de nuevo usuario y formación rápida de exportación',
        'Soporte telefónico para crear perfil de almacén y explicar exportación mensual.',
        params.adminNick, 'Resuelta', 1, 1, now, now
      );
      insertInc.run(
        'INC-2026-0006', 'CLI0003', 'Nordic Cloud GmbH (UE)', day16, '12:10', 1.25,
        'Email', 'Servidor / Hosting', 'Ampliación de volumen NVMe y regla firewall',
        'Escalado de disco en nodo EU-Central y apertura de puerto SFTP restringido por IP.',
        params.adminNick, 'Resuelta', 1, 1, now, now
      );
    }

    setMeta('installed', 'true');
    setMeta('wizard_done', 'false');
    setMeta('dinamic_deployed', 'true');
    setMeta('tax_method', params.taxMethod);
    setMeta('telemetry_optin', params.telemetryOptIn ? 'true' : 'false');
    setMeta('installed_at', now);

    addLog('app', 'notice', `Instalación completada para ${params.companyName} (${params.companyCif}).`);
    enqueueWorkEvent('core.install.completed', JSON.stringify({ company: params.companyName }));

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function isInstalled(): boolean {
  return getMeta('installed', 'false') === 'true';
}

export function seedKaiaCatalogProducts(database: DatabaseSync = db): number {
  const stmt = database.prepare(
    `INSERT INTO productos (referencia, descripcion, tipo, codimpuesto, coste, precio, margen, stockfis, reservada, disponible, nostock)
     VALUES (?, ?, 'normal', 'IVA21', 0, ?, 100, 0, 0, 0, 1)
     ON CONFLICT(referencia) DO UPDATE SET descripcion=excluded.descripcion, precio=excluded.precio, nostock=1`
  );
  let count = 0;
  for (const s of KAIA_SERVICES_CATALOG) {
    stmt.run(s.code, `${s.name} · ${s.delivery}`, s.price);
    count += 1;
  }
  for (const e of KAIA_MODULAR_EXTRAS) {
    stmt.run(e.code, `Extra modular: ${e.name}`, e.price);
    count += 1;
  }
  return count;
}

export function ensureErpAutoInstalled(): boolean {
  if (isInstalled()) {
    if (getMeta('skip_catalog_reseed', 'false') !== 'true') {
      seedKaiaCatalogProducts();
    }
    return false;
  }
  if (getMeta('factory_reset_pending', 'false') === 'true') {
    return false;
  }
  seedCoreDefaults({
    adminNick: 'admin',
    adminPassword: process.env.FS_ADMIN_PASS?.trim() || 'kaia2026',
    adminEmail: 'facturacion@groupkaia.com',
    companyName: 'GroupKaia — Estudio Web Madrid',
    companyCif: 'B87654321',
    companyCountry: 'ESP',
    companyRegimen: 'General',
    taxMethod: 'classic',
    loadDemoData: true,
    telemetryOptIn: false,
  });
  setMeta('wizard_done', 'true');
  setMeta('factory_reset_pending', 'false');
  setMeta('skip_catalog_reseed', 'false');
  setMeta('invoice_bank_holder', 'GroupKaia — Estudio Web Madrid');
  setMeta('invoice_bank_name', 'Transferencia Bancaria SEPA');
  setMeta('invoice_bank_iban', 'ES91 2100 0418 4502 0005 1332');
  setMeta('invoice_bank_alias', 'GROUPKAIA');
  setMeta('invoice_studio_web', 'groupkaia.com');
  setMeta('invoice_studio_handle', '@groupkaia');
  seedKaiaCatalogProducts();
  addLog('app', 'notice', 'Contabilidad GroupKaia inicializada automáticamente junto a TeleDisco.');
  return true;
}
