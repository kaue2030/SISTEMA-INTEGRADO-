import type { DatabaseSync } from 'node:sqlite';

export type ResetDataMode = 'operational' | 'factory';

export interface ResetDataResult {
  ok: true;
  mode: ResetDataMode;
  deletedCounts: {
    clientes: number;
    proveedores: number;
    productos: number;
    tarifas: number;
    documentos: number;
    recibos: number;
    asientos: number;
    dominios_hosting: number;
    incidencias_mantenimiento: number;
    informes_mantenimiento: number;
    clientes_mantenimiento: number;
  };
  executedAt: string;
}

function countTableRows(database: DatabaseSync, sql: string): number {
  const row = database.prepare(sql).get() as { cnt: number } | undefined;
  return Number(row?.cnt || 0);
}

export function resetErpDatabase(
  database: DatabaseSync,
  mode: ResetDataMode,
  actorNick = 'admin',
  options?: { skipAuditLog?: boolean }
): ResetDataResult {
  const now = new Date().toISOString();

  const deletedCounts = {
    clientes: countTableRows(database, 'SELECT COUNT(*) AS cnt FROM clientes'),
    proveedores: countTableRows(database, 'SELECT COUNT(*) AS cnt FROM proveedores'),
    productos: countTableRows(database, 'SELECT COUNT(*) AS cnt FROM productos'),
    tarifas: countTableRows(database, 'SELECT COUNT(*) AS cnt FROM tarifas'),
    documentos: countTableRows(database, 'SELECT COUNT(*) AS cnt FROM documentos'),
    recibos: countTableRows(database, 'SELECT COUNT(*) AS cnt FROM recibos'),
    asientos: countTableRows(database, 'SELECT COUNT(*) AS cnt FROM asientos'),
    dominios_hosting: countTableRows(database, 'SELECT COUNT(*) AS cnt FROM dominios_hosting'),
    incidencias_mantenimiento: countTableRows(database, 'SELECT COUNT(*) AS cnt FROM incidencias_mantenimiento'),
    informes_mantenimiento: countTableRows(database, 'SELECT COUNT(*) AS cnt FROM informes_mantenimiento'),
    clientes_mantenimiento: countTableRows(database, 'SELECT COUNT(*) AS cnt FROM clientes_mantenimiento'),
  };

  database.exec('BEGIN');
  try {
    // Borrar datos operativos en orden seguro de claves foráneas
    database.exec(`
      DELETE FROM lineas_documentos;
      DELETE FROM recibos;
      DELETE FROM documentos;
      DELETE FROM partidas;
      DELETE FROM asientos;
      DELETE FROM dominios_hosting;
      DELETE FROM incidencias_mantenimiento;
      DELETE FROM informes_mantenimiento;
      DELETE FROM clientes_mantenimiento;
      DELETE FROM clientes;
      DELETE FROM proveedores;
      DELETE FROM productos;
      DELETE FROM tarifas;
      DELETE FROM work_events;
      DELETE FROM log_messages;
    `);

    const hasSeqTable = countTableRows(
      database,
      "SELECT COUNT(*) AS cnt FROM sqlite_master WHERE type = 'table' AND name = 'sqlite_sequence'"
    );

    if (mode === 'factory') {
      database.exec(`
        DELETE FROM subcuentas;
        DELETE FROM impuestos;
        DELETE FROM retenciones;
        DELETE FROM series;
        DELETE FROM formaspago;
        DELETE FROM cron_jobs;
        DELETE FROM api_keys;
        DELETE FROM ip_filters;
        DELETE FROM users;
        DELETE FROM empresas;
        DELETE FROM fs_meta;
      `);
      if (hasSeqTable > 0) {
        database.exec('DELETE FROM sqlite_sequence;');
      }
    } else {
      database.exec(`
        UPDATE subcuentas SET debe = 0, haber = 0, saldo = 0;
        UPDATE cron_jobs SET run_count = 0;
      `);
      database
        .prepare("INSERT INTO fs_meta (key, value) VALUES ('skip_catalog_reseed', 'true') ON CONFLICT(key) DO UPDATE SET value = 'true'")
        .run();
      if (hasSeqTable > 0) {
        database.exec(`
          DELETE FROM sqlite_sequence WHERE name IN (
            'productos',
            'documentos',
            'lineas_documentos',
            'recibos',
            'asientos',
            'partidas',
            'work_events',
            'log_messages',
            'dominios_hosting',
            'incidencias_mantenimiento',
            'informes_mantenimiento'
          );
        `);
      }
      if (!options?.skipAuditLog) {
        database
          .prepare('INSERT INTO log_messages (channel, level, message, context, created_at) VALUES (?, ?, ?, ?, ?)')
          .run('admin', 'notice', `Borrado completo de datos operativos ejecutado por ${actorNick}.`, 'reset:operational', now);
      }
    }

    database.exec('COMMIT');
    return {
      ok: true,
      mode,
      deletedCounts,
      executedAt: now,
    };
  } catch (err) {
    database.exec('ROLLBACK');
    throw err;
  }
}
