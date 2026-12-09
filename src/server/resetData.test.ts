import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { resetErpDatabase } from './resetData';

function createTestDb(): DatabaseSync {
  const mem = new DatabaseSync(':memory:');
  mem.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE fs_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE empresas (idempresa INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL);
    CREATE TABLE users (nick TEXT PRIMARY KEY, password_hash TEXT NOT NULL);
    CREATE TABLE ip_filters (ip TEXT PRIMARY KEY, attempts INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE impuestos (codimpuesto TEXT PRIMARY KEY, iva REAL NOT NULL);
    CREATE TABLE retenciones (codretencion TEXT PRIMARY KEY, porcentaje REAL NOT NULL);
    CREATE TABLE series (codserie TEXT PRIMARY KEY, descripcion TEXT NOT NULL);
    CREATE TABLE formaspago (codpago TEXT PRIMARY KEY, descripcion TEXT NOT NULL);
    CREATE TABLE tarifas (codtarifa TEXT PRIMARY KEY, nombre TEXT NOT NULL);
    CREATE TABLE clientes (codcliente TEXT PRIMARY KEY, nombre TEXT NOT NULL);
    CREATE TABLE proveedores (codproveedor TEXT PRIMARY KEY, nombre TEXT NOT NULL);
    CREATE TABLE productos (idproducto INTEGER PRIMARY KEY AUTOINCREMENT, referencia TEXT UNIQUE NOT NULL);
    CREATE TABLE documentos (iddoc INTEGER PRIMARY KEY AUTOINCREMENT, codigo TEXT UNIQUE NOT NULL);
    CREATE TABLE lineas_documentos (idlinea INTEGER PRIMARY KEY AUTOINCREMENT, iddoc INTEGER NOT NULL REFERENCES documentos(iddoc) ON DELETE CASCADE);
    CREATE TABLE recibos (idrecibo INTEGER PRIMARY KEY AUTOINCREMENT, iddoc INTEGER NOT NULL REFERENCES documentos(iddoc) ON DELETE CASCADE);
    CREATE TABLE subcuentas (codsubcuenta TEXT PRIMARY KEY, debe REAL NOT NULL DEFAULT 0, haber REAL NOT NULL DEFAULT 0, saldo REAL NOT NULL DEFAULT 0);
    CREATE TABLE asientos (idasiento INTEGER PRIMARY KEY AUTOINCREMENT, numero INTEGER NOT NULL);
    CREATE TABLE partidas (idpartida INTEGER PRIMARY KEY AUTOINCREMENT, idasiento INTEGER NOT NULL REFERENCES asientos(idasiento) ON DELETE CASCADE);
    CREATE TABLE cron_jobs (jobname TEXT PRIMARY KEY, run_count INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE work_events (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL);
    CREATE TABLE log_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, channel TEXT NOT NULL, level TEXT NOT NULL, message TEXT NOT NULL, context TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE api_keys (id INTEGER PRIMARY KEY AUTOINCREMENT, apikey TEXT NOT NULL);
    CREATE TABLE dominios_hosting (id INTEGER PRIMARY KEY AUTOINCREMENT, dominio TEXT NOT NULL);
    CREATE TABLE clientes_mantenimiento (codcliente TEXT PRIMARY KEY, activo INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE incidencias_mantenimiento (id INTEGER PRIMARY KEY AUTOINCREMENT, codigo TEXT UNIQUE NOT NULL);
    CREATE TABLE informes_mantenimiento (id INTEGER PRIMARY KEY AUTOINCREMENT, codcliente TEXT NOT NULL);
  `);

  mem.exec(`
    INSERT INTO fs_meta VALUES ('installed', 'true'), ('wizard_done', 'true');
    INSERT INTO empresas (idempresa, nombre) VALUES (1, 'Empresa Demo');
    INSERT INTO users VALUES ('admin', 'hash');
    INSERT INTO impuestos VALUES ('IVA21', 21);
    INSERT INTO retenciones VALUES ('IRPF15', 15);
    INSERT INTO series VALUES ('A', 'Serie A');
    INSERT INTO formaspago VALUES ('CONT', 'Contado');
    INSERT INTO tarifas VALUES ('VIP10', 'VIP');
    INSERT INTO clientes VALUES ('CLI0001', 'Cliente Uno');
    INSERT INTO proveedores VALUES ('PRV0001', 'Proveedor Uno');
    INSERT INTO productos (referencia) VALUES ('ART1');
    INSERT INTO documentos (codigo) VALUES ('FAC2026A1');
    INSERT INTO lineas_documentos (iddoc) VALUES (1);
    INSERT INTO recibos (iddoc) VALUES (1);
    INSERT INTO subcuentas VALUES ('4300000000', 100, 20, 80);
    INSERT INTO asientos (numero) VALUES (1);
    INSERT INTO partidas (idasiento) VALUES (1);
    INSERT INTO cron_jobs VALUES ('clean-logs', 4);
    INSERT INTO work_events (name) VALUES ('ev1');
    INSERT INTO log_messages (channel, level, message, context, created_at) VALUES ('app', 'notice', 'init', '', '2026-12-04');
    INSERT INTO api_keys (apikey) VALUES ('fs_123');
    INSERT INTO dominios_hosting (dominio) VALUES ('ejemplo.es');
    INSERT INTO clientes_mantenimiento VALUES ('CLI0001', 1);
    INSERT INTO incidencias_mantenimiento (codigo) VALUES ('INC-2026-0001');
    INSERT INTO informes_mantenimiento (codcliente) VALUES ('CLI0001');
  `);

  return mem;
}

test('resetErpDatabase operational mode wipes all business records, zeros subcuentas, and keeps company/users', () => {
  const db = createTestDb();
  const res = resetErpDatabase(db, 'operational', 'admin');

  assert.equal(res.ok, true);
  assert.equal(res.mode, 'operational');
  assert.equal(res.deletedCounts.clientes, 1);
  assert.equal(res.deletedCounts.documentos, 1);
  assert.equal(res.deletedCounts.incidencias_mantenimiento, 1);

  assert.equal((db.prepare('SELECT COUNT(*) AS c FROM clientes').get() as { c: number }).c, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS c FROM documentos').get() as { c: number }).c, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS c FROM asientos').get() as { c: number }).c, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS c FROM dominios_hosting').get() as { c: number }).c, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS c FROM incidencias_mantenimiento').get() as { c: number }).c, 0);

  const sub = db.prepare("SELECT debe, haber, saldo FROM subcuentas WHERE codsubcuenta = '4300000000'").get() as {
    debe: number;
    haber: number;
    saldo: number;
  };
  assert.deepEqual({ ...sub }, { debe: 0, haber: 0, saldo: 0 });

  // Company, user, installed & skip_catalog_reseed meta preserved
  assert.equal((db.prepare('SELECT COUNT(*) AS c FROM empresas').get() as { c: number }).c, 1);
  assert.equal((db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c, 1);
  assert.equal((db.prepare("SELECT value FROM fs_meta WHERE key = 'installed'").get() as { value: string }).value, 'true');
  assert.equal((db.prepare("SELECT value FROM fs_meta WHERE key = 'skip_catalog_reseed'").get() as { value: string }).value, 'true');

  const silentRes = resetErpDatabase(db, 'operational', 'admin', { skipAuditLog: true });
  assert.equal(silentRes.ok, true);
  assert.equal((db.prepare('SELECT COUNT(*) AS c FROM log_messages').get() as { c: number }).c, 0);
});

test('resetErpDatabase factory mode clears everything including company, users and fs_meta', () => {
  const db = createTestDb();
  const res = resetErpDatabase(db, 'factory', 'admin');

  assert.equal(res.ok, true);
  assert.equal(res.mode, 'factory');
  assert.equal((db.prepare('SELECT COUNT(*) AS c FROM empresas').get() as { c: number }).c, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS c FROM fs_meta').get() as { c: number }).c, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS c FROM subcuentas').get() as { c: number }).c, 0);
});
