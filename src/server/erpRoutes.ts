import crypto from 'node:crypto';
import express, { Express, NextFunction, Request, Response } from 'express';
import { normalizeKaiaKey, todayIsoLocal } from '../core/groupKaiaEngine.ts';
import type { GroupKaiaStore } from '../core/groupKaiaStore.ts';
import { LogLevel, VirtualFile, VirtualFolder } from '../core/types.ts';
import type { KaiaContractKind } from '../utils/contractPdf.ts';
import {
  calculateStockDisponible,
  calculateTarifa,
  calculateVariante,
  computeNextRenewalDate,
  fsRound,
  validateSpainCif,
  validateSpainDniNie,
  type DomainHostingPeriod,
} from '../utils/facturascriptsMath.ts';
import { formatMonthLabelEs } from '../utils/maintenanceHours.ts';
import {
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
  type AuthedRequest,
} from './auth.ts';
import {
  addLog,
  db,
  ensureErpAutoInstalled,
  getMeta,
  isInstalled,
  seedCoreDefaults,
  seedKaiaCatalogProducts,
  setMeta,
} from './db.ts';
import {
  ensureLinkedKaiaProjectForErpClient,
  generateClientContractToTeleDisco,
  listClientDriveTree,
} from './documentManager.ts';
import {
  ALLOWED_CATEGORIES,
  ALLOWED_CHANNELS,
  ALLOWED_STATUSES,
  buildDashboardData,
  buildMaintenanceOverview,
  computeClientLiveRisk,
  createDocumentTransaction,
  enrichDocuments,
  getCompanyRow,
  getInvoiceProfile,
  mapIncidentRows,
  stitchDocumentToNextStage,
  type CreateDocPayload,
  type TipoDoc,
} from './erpService.ts';
import {
  archiveErpDocumentPdfToTeleDisco,
  archiveMaintenanceReportToTeleDisco,
  syncAllGroupKaiaToErp,
  syncErpDomainToKaia,
  syncErpReceiptToKaiaFinance,
  type TeleDiscoDriveBridgeDeps,
} from './kaiaErpBridge.ts';
import { resetErpDatabase, type ResetDataMode } from './resetData.ts';

export interface ErpRouteDeps {
  app: Express;
  kaiaStore: GroupKaiaStore;
  isAuthenticated: () => boolean;
  getActorNick: () => string;
  getFile: (virtualPath: string) => VirtualFile | undefined;
  listChildren: (folderPath: string) => { folders: VirtualFolder[]; files: VirtualFile[] };
  storeUploadedFile: (virtualPath: string, buf: Buffer, contentType: string) => Promise<VirtualFile>;
  ensureDriveFolder: (folderPath: string) => void;
  deleteVirtualDriveFile?: (virtualPath: string) => void;
  safePublishIndexSnapshot: () => Promise<void>;
  safePublishKaiaSnapshot: TeleDiscoDriveBridgeDeps['safePublishKaiaSnapshot'];
  getStorageMode: () => 'demo' | 'telegram';
  addTeleDiscoLog?: (level: LogLevel, source: string, message: string) => void;
}

function isAllowedOrigin(req: Request): boolean {
  const originHeader = req.headers.origin;
  if (!originHeader) return true;
  try {
    const originHost = new URL(originHeader).host.toLowerCase();
    const expectedHosts = new Set<string>();
    const rawHost = String(req.headers.host || '').trim().toLowerCase();
    const rawFwdHost = String(req.headers['x-forwarded-host'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (rawHost) expectedHosts.add(rawHost);
    if (rawFwdHost) expectedHosts.add(rawFwdHost);
    return expectedHosts.size === 0 || expectedHosts.has(originHost);
  } catch {
    return false;
  }
}

export function registerErpRoutes(deps: ErpRouteDeps): void {
  const bridgeDeps: TeleDiscoDriveBridgeDeps = {
    kaiaStore: deps.kaiaStore,
    getFile: deps.getFile,
    listChildren: deps.listChildren,
    storeUploadedFile: deps.storeUploadedFile,
    ensureDriveFolder: deps.ensureDriveFolder,
    deleteVirtualDriveFile: deps.deleteVirtualDriveFile,
    safePublishIndexSnapshot: deps.safePublishIndexSnapshot,
    safePublishKaiaSnapshot: deps.safePublishKaiaSnapshot,
    getStorageMode: deps.getStorageMode,
    addTeleDiscoLog: deps.addTeleDiscoLog,
  };

  const router = express.Router();
  router.use(express.json({ limit: '4mb' }));

  const requireErpAuth = (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      const payload = verifySessionToken(authHeader.slice(7).trim());
      if (payload) {
        req.user = payload;
        next();
        return;
      }
    }
    if (deps.isAuthenticated()) {
      req.user = {
        nick: deps.getActorNick() || 'admin',
        admin: true,
        idempresa: 1,
        exp: Date.now() + 3600_000,
      };
      next();
      return;
    }
    res.status(401).json({ error: 'Conecte o TeleDisco ou inicie sesión en Contabilidad para continuar.' });
  };

  router.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD' && !isAllowedOrigin(req)) {
      res.status(403).json({ error: 'Origen de la petición no autorizado.' });
      return;
    }
    next();
  });

  // Auto-ensure installed on first access if not factory-reset pending
  router.get('/bootstrap', (_req, res) => {
    ensureErpAutoInstalled();
    const installed = isInstalled();
    const envPassConfigured = Boolean(process.env.FS_ADMIN_PASS && process.env.FS_ADMIN_PASS.trim().length > 0);
    res.json({
      installed,
      telediscoAuthenticated: deps.isAuthenticated(),
      wizardDone: getMeta('wizard_done', 'false') === 'true',
      dinamicDeployed: getMeta('dinamic_deployed', 'false') === 'true',
      taxMethod: getMeta('tax_method', 'classic'),
      envPassConfigured,
      environment: {
        runtime: `Node.js ${process.version}`,
        database: 'SQLite nativo (node:sqlite)',
        storagePath: 'MyFiles/facturascripts.sqlite',
        extensions: ['bcmath-emulated', 'json', 'crypto-scrypt', 'sqlite3', 'http2'],
      },
    });
  });

  router.post('/install', (req, res) => {
    if (isInstalled()) {
      res.status(409).json({ error: 'Contabilidad ya está instalada.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const envPass = process.env.FS_ADMIN_PASS?.trim();
    const rawPassword = envPass || String(body.adminPassword || '').trim();
    const adminNick = String(body.adminNick || 'admin').trim() || 'admin';
    const companyName = String(body.companyName || '').trim();
    const companyCif = String(body.companyCif || '').trim().toUpperCase();
    const companyCountry = String(body.companyCountry || 'ESP').trim();
    const companyRegimen = String(body.companyRegimen || 'General').trim();
    const taxMethod = String(body.taxMethod || 'classic') === 'price-adjusted' ? 'price-adjusted' : 'classic';
    const adminEmail = String(body.adminEmail || '').trim();
    const loadDemoData = body.loadDemoData !== false;
    const telemetryOptIn = Boolean(body.telemetryOptIn);

    if (!companyName || !companyCif) {
      res.status(400).json({ error: 'Nombre de empresa y CIF/NIF son obligatorios.' });
      return;
    }
    if (rawPassword.length < 6) {
      res.status(400).json({ error: 'La contraseña de administrador debe tener al menos 6 caracteres.' });
      return;
    }

    seedCoreDefaults({
      adminNick,
      adminPassword: rawPassword,
      adminEmail,
      companyName,
      companyCif,
      companyCountry,
      companyRegimen,
      taxMethod,
      loadDemoData,
      telemetryOptIn,
    });
    setMeta('factory_reset_pending', 'false');
    seedKaiaCatalogProducts();
    syncAllGroupKaiaToErp(deps.kaiaStore.loadState());

    const token = signSessionToken({ nick: adminNick, admin: true, idempresa: 1 });
    res.status(201).json({
      token,
      user: { nick: adminNick, admin: true, idempresa: 1 },
      wizardDone: false,
    });
  });

  router.post('/login', (req, res) => {
    if (!isInstalled()) {
      res.status(400).json({ error: 'El sistema aún no ha sido instalado.' });
      return;
    }
    const ip = req.ip || '127.0.0.1';
    const nowSec = Math.floor(Date.now() / 1000);
    const ipRow = db.prepare('SELECT attempts, blocked_until FROM ip_filters WHERE ip = ?').get(ip) as
      | { attempts: number; blocked_until: number }
      | undefined;

    if (ipRow && ipRow.blocked_until > nowSec) {
      res.status(429).json({
        error: `IP bloqueada temporalmente por IPFilter (${ipRow.blocked_until - nowSec}s restantes).`,
      });
      return;
    }

    const nick = String(req.body?.nick || '').trim();
    const password = String(req.body?.password || '');
    if (!nick || !password) {
      res.status(400).json({ error: 'Usuario y contraseña obligatorios.' });
      return;
    }

    const user = db.prepare('SELECT * FROM users WHERE nick = ? AND enabled = 1').get(nick) as
      | { nick: string; password_hash: string; admin: number; idempresa: number; email: string }
      | undefined;

    const envPass = process.env.FS_ADMIN_PASS?.trim();
    const validEnvAdmin = Boolean(envPass && user?.admin === 1 && password === envPass);
    const validHash = Boolean(user && verifyPassword(password, user.password_hash));

    if (!user || (!validHash && !validEnvAdmin)) {
      const nextAttempts = (ipRow?.attempts ?? 0) + 1;
      const blockedUntil = nextAttempts >= 5 ? nowSec + 60 : 0;
      db.prepare(
        'INSERT INTO ip_filters (ip, attempts, blocked_until) VALUES (?, ?, ?) ON CONFLICT(ip) DO UPDATE SET attempts = excluded.attempts, blocked_until = excluded.blocked_until'
      ).run(ip, nextAttempts, blockedUntil);
      addLog('auth', 'warning', `Intento fallido para usuario '${nick}' desde ${ip}.`);
      res.status(401).json({ error: 'Credenciales incorrectas.' });
      return;
    }

    db.prepare('DELETE FROM ip_filters WHERE ip = ?').run(ip);
    db.prepare('UPDATE users SET lastactivity = ? WHERE nick = ?').run(new Date().toISOString(), user.nick);
    const token = signSessionToken({
      nick: user.nick,
      admin: user.admin === 1,
      idempresa: user.idempresa,
    });

    res.json({
      token,
      user: { nick: user.nick, admin: user.admin === 1, idempresa: user.idempresa, email: user.email },
      wizardDone: getMeta('wizard_done', 'false') === 'true',
    });
  });

  router.get('/me', requireErpAuth, (req: AuthedRequest, res) => {
    ensureErpAutoInstalled();
    const company = getCompanyRow();
    res.json({
      user: req.user,
      company,
      invoiceProfile: getInvoiceProfile(),
      wizardDone: getMeta('wizard_done', 'false') === 'true',
      taxMethod: getMeta('tax_method', 'classic'),
      dinamicDeployed: getMeta('dinamic_deployed', 'false') === 'true',
    });
  });

  router.post('/wizard', requireErpAuth, (req: AuthedRequest, res) => {
    const body = req.body as Record<string, unknown>;
    const companyName = String(body.nombre || '').trim();
    const cifnif = String(body.cifnif || '').trim().toUpperCase();
    const regimeniva = String(body.regimeniva || 'General');
    const codpais = String(body.codpais || 'ESP');
    const taxMethod = String(body.taxMethod || 'classic') === 'price-adjusted' ? 'price-adjusted' : 'classic';

    if (companyName && cifnif) {
      db.prepare('UPDATE empresas SET nombre = ?, nombrecorto = ?, cifnif = ?, regimeniva = ?, codpais = ?, direccion = ?, ciudad = ? WHERE idempresa = 1').run(
        companyName,
        companyName.slice(0, 18),
        cifnif,
        regimeniva,
        codpais,
        String(body.direccion || ''),
        String(body.ciudad || '')
      );
    }
    setMeta('tax_method', taxMethod);
    setMeta('wizard_done', 'true');
    addLog('app', 'notice', `Asistente inicial completado por ${req.user?.nick}.`);
    res.json({ ok: true, wizardDone: true, company: getCompanyRow(), taxMethod });
  });

  router.get('/dashboard', requireErpAuth, (_req, res) => {
    ensureErpAutoInstalled();
    res.json(buildDashboardData());
  });

  router.get('/catalogs', requireErpAuth, (_req, res) => {
    res.json({
      impuestos: db.prepare('SELECT * FROM impuestos ORDER BY iva DESC').all(),
      retenciones: db.prepare('SELECT * FROM retenciones ORDER BY porcentaje DESC').all(),
      series: db.prepare('SELECT * FROM series ORDER BY codserie ASC').all(),
      formaspago: db.prepare('SELECT * FROM formaspago ORDER BY codpago ASC').all(),
      tarifas: db.prepare('SELECT * FROM tarifas ORDER BY codtarifa ASC').all(),
    });
  });

  router.post('/tarifas', requireErpAuth, (req, res) => {
    const b = req.body as Record<string, unknown>;
    const codtarifa = String(b.codtarifa || '').trim().toUpperCase();
    const nombre = String(b.nombre || '').trim();
    if (!codtarifa || !nombre) {
      res.status(400).json({ error: 'Código y nombre de tarifa obligatorios.' });
      return;
    }
    db.prepare(
      'INSERT INTO tarifas (codtarifa, nombre, aplicar, valorx, valory, maxpvp, mincoste) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(codtarifa) DO UPDATE SET nombre=excluded.nombre, aplicar=excluded.aplicar, valorx=excluded.valorx, valory=excluded.valory, maxpvp=excluded.maxpvp, mincoste=excluded.mincoste'
    ).run(
      codtarifa,
      nombre,
      String(b.aplicar) === 'coste' ? 'coste' : 'pvp',
      Number(b.valorx || 0),
      Number(b.valory || 0),
      b.maxpvp ? 1 : 0,
      b.mincoste ? 1 : 0
    );
    res.status(201).json({ ok: true });
  });

  router.post('/tarifas/preview', requireErpAuth, (req, res) => {
    const b = req.body as Record<string, unknown>;
    const result = calculateTarifa({
      aplicar: String(b.aplicar) === 'coste' ? 'coste' : 'pvp',
      cost: Number(b.cost || 0),
      price: Number(b.price || 0),
      valorx: Number(b.valorx || 0),
      valory: Number(b.valory || 0),
      maxpvp: Boolean(b.maxpvp),
      mincoste: Boolean(b.mincoste),
    });
    res.json(result);
  });

  router.get('/customers', requireErpAuth, (_req, res) => {
    const rows = db.prepare('SELECT * FROM clientes ORDER BY codcliente ASC').all() as Record<string, unknown>[];
    const enriched = rows.map((c) => {
      const risk = computeClientLiveRisk(String(c.codcliente));
      return {
        ...c,
        riesgoActual: risk.totalRisk,
        riesgoDetalle: risk,
      };
    });
    res.json(enriched);
  });

  router.post('/customers', requireErpAuth, async (req, res) => {
    const b = req.body as Record<string, unknown>;
    const nombre = String(b.nombre || '').trim();
    const cifnif = String(b.cifnif || '').trim().toUpperCase();
    if (!nombre || !cifnif) {
      res.status(400).json({ error: 'Nombre y NIF/CIF son obligatorios.' });
      return;
    }
    const dniCheck = validateSpainDniNie(cifnif);
    const cifCheck = validateSpainCif(cifnif);
    const codcliente =
      String(b.codcliente || '').trim().toUpperCase() ||
      `CLI${String(Date.now()).slice(-4)}`;
    const ciudad = String(b.ciudad || '').trim();

    db.prepare(
      'INSERT INTO clientes (codcliente, nombre, cifnif, regimeniva, codtarifa, codpago, riesgomax, email, telefono, ciudad) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(codcliente) DO UPDATE SET nombre=excluded.nombre, cifnif=excluded.cifnif, regimeniva=excluded.regimeniva, codtarifa=excluded.codtarifa, codpago=excluded.codpago, riesgomax=excluded.riesgomax, email=excluded.email, telefono=excluded.telefono, ciudad=excluded.ciudad'
    ).run(
      codcliente,
      nombre,
      cifnif,
      String(b.regimeniva || 'General'),
      String(b.codtarifa || ''),
      String(b.codpago || 'CONT'),
      Number(b.riesgomax || 5000),
      String(b.email || ''),
      String(b.telefono || ''),
      ciudad
    );

    let folderRoot = '';
    try {
      const linked = ensureLinkedKaiaProjectForErpClient(deps.kaiaStore, deps.ensureDriveFolder, {
        codcliente,
        nombre,
        ciudad,
      });
      folderRoot = linked.project.virtualFolderPath;
      await deps.safePublishIndexSnapshot();
      if (linked.created) {
        await deps.safePublishKaiaSnapshot(deps.kaiaStore.loadState());
      }
    } catch {
      // Non-fatal
    }

    addLog('audit', 'notice', `Cliente ${codcliente} (${nombre}) guardado.`);
    res.status(201).json({
      ok: true,
      codcliente,
      folderRoot,
      fiscalValidation: { dniNieValid: dniCheck.valid, cifValid: cifCheck.valid },
    });
  });

  router.get('/suppliers', requireErpAuth, (_req, res) => {
    res.json(db.prepare('SELECT * FROM proveedores ORDER BY codproveedor ASC').all());
  });

  router.post('/suppliers', requireErpAuth, (req, res) => {
    const b = req.body as Record<string, unknown>;
    const nombre = String(b.nombre || '').trim();
    const cifnif = String(b.cifnif || '').trim().toUpperCase();
    if (!nombre || !cifnif) {
      res.status(400).json({ error: 'Nombre y CIF/NIF obligatorios.' });
      return;
    }
    const codproveedor =
      String(b.codproveedor || '').trim().toUpperCase() ||
      `PRV${String(Date.now()).slice(-4)}`;

    db.prepare(
      'INSERT INTO proveedores (codproveedor, nombre, cifnif, regimeniva, codpago, email, telefono, ciudad) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(codproveedor) DO UPDATE SET nombre=excluded.nombre, cifnif=excluded.cifnif, regimeniva=excluded.regimeniva, codpago=excluded.codpago, email=excluded.email, telefono=excluded.telefono, ciudad=excluded.ciudad'
    ).run(
      codproveedor,
      nombre,
      cifnif,
      String(b.regimeniva || 'General'),
      String(b.codpago || 'TRANS'),
      String(b.email || ''),
      String(b.telefono || ''),
      String(b.ciudad || '')
    );
    res.status(201).json({ ok: true, codproveedor });
  });

  router.get('/products', requireErpAuth, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT p.*, i.iva
         FROM productos p
         LEFT JOIN impuestos i ON i.codimpuesto = p.codimpuesto
         ORDER BY p.idproducto DESC`
      )
      .all() as Record<string, unknown>[];
    const enriched = rows.map((p) => {
      const varCalc = calculateVariante({
        coste: Number(p.coste),
        precio: Number(p.precio),
        margen: 0,
        iva: Number(p.iva ?? 21),
        productType: String(p.tipo) === 'second-hand' ? 'second-hand' : 'normal',
      });
      return { ...p, priceWithTax: varCalc.priceWithTax };
    });
    res.json(enriched);
  });

  router.post('/products', requireErpAuth, (req, res) => {
    const b = req.body as Record<string, unknown>;
    const referencia = String(b.referencia || '').trim().toUpperCase();
    const descripcion = String(b.descripcion || '').trim();
    if (!referencia || !descripcion) {
      res.status(400).json({ error: 'Referencia y descripción son obligatorias.' });
      return;
    }
    const coste = Number(b.coste || 0);
    const margen = Number(b.margen || 0);
    const inputPrecio = Number(b.precio || 0);
    const codimpuesto = String(b.codimpuesto || 'IVA21');
    const taxRow = db.prepare('SELECT iva FROM impuestos WHERE codimpuesto = ?').get(codimpuesto) as { iva: number } | undefined;
    const tipo = String(b.tipo) === 'second-hand' ? 'second-hand' : 'normal';
    const varCalc = calculateVariante({
      coste,
      precio: inputPrecio,
      margen,
      iva: Number(taxRow?.iva ?? 21),
      productType: tipo,
    });

    const stockfis = Number(b.stockfis || 0);
    const reservada = Number(b.reservada || 0);
    const disponible = calculateStockDisponible(stockfis, reservada);
    const nostock = b.nostock ? 1 : 0;

    db.prepare(
      `INSERT INTO productos (referencia, descripcion, tipo, codimpuesto, coste, precio, margen, stockfis, reservada, disponible, nostock)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(referencia) DO UPDATE SET
         descripcion=excluded.descripcion, tipo=excluded.tipo, codimpuesto=excluded.codimpuesto,
         coste=excluded.coste, precio=excluded.precio, margen=excluded.margen,
         stockfis=excluded.stockfis, reservada=excluded.reservada, disponible=excluded.disponible, nostock=excluded.nostock`
    ).run(referencia, descripcion, tipo, codimpuesto, coste, varCalc.savedPrecio, margen, stockfis, reservada, disponible, nostock);

    res.status(201).json({ ok: true, referencia, precio: varCalc.savedPrecio, priceWithTax: varCalc.priceWithTax, disponible });
  });

  router.get('/documents', requireErpAuth, (req, res) => {
    const modulo = req.query.modulo ? String(req.query.modulo) : null;
    const tipodoc = req.query.tipodoc ? String(req.query.tipodoc) : null;
    const codigo = req.query.codigo ? String(req.query.codigo) : null;
    let sql = 'SELECT * FROM documentos WHERE 1=1';
    const params: string[] = [];
    if (modulo) {
      sql += ' AND modulo = ?';
      params.push(modulo);
    }
    if (tipodoc) {
      sql += ' AND tipodoc = ?';
      params.push(tipodoc);
    }
    if (codigo) {
      sql += ' AND codigo = ?';
      params.push(codigo);
    }
    sql += ' ORDER BY iddoc DESC';
    const docs = db.prepare(sql).all(...params) as Record<string, unknown>[];
    res.json(enrichDocuments(docs));
  });

  router.get('/documents/by-code/:codigo', requireErpAuth, (req, res) => {
    const codigo = String(req.params.codigo || '').trim();
    const doc = db.prepare('SELECT * FROM documentos WHERE codigo = ?').get(codigo) as Record<string, unknown> | undefined;
    if (!doc) {
      res.status(404).json({ error: 'Documento no encontrado.' });
      return;
    }
    res.json(enrichDocuments([doc])[0]);
  });

  router.post('/documents', requireErpAuth, async (req, res) => {
    try {
      const payload = req.body as CreateDocPayload;
      const result = createDocumentTransaction(payload);
      let archivedPath = '';
      let archivedSection = '';
      let archivedDepartment = '';
      try {
        const archived = await archiveErpDocumentPdfToTeleDisco(bridgeDeps, result.iddoc);
        archivedPath = archived.virtualPath;
        archivedSection = archived.section;
        archivedDepartment = archived.departmentLabel;
      } catch {
        // Non-fatal: document was committed to SQLite
      }
      res.status(201).json({ ...result, archivedPath, archivedSection, archivedDepartment });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error al crear el documento.' });
    }
  });

  router.post('/documents/:id/stitch', requireErpAuth, async (req, res) => {
    try {
      const iddoc = Number(req.params.id);
      const targetTipo = String(req.body?.targetTipo || 'Factura') as TipoDoc;
      const result = stitchDocumentToNextStage(iddoc, targetTipo);
      let archivedPath = '';
      let archivedSection = '';
      let archivedDepartment = '';
      try {
        const archived = await archiveErpDocumentPdfToTeleDisco(bridgeDeps, result.iddoc);
        archivedPath = archived.virtualPath;
        archivedSection = archived.section;
        archivedDepartment = archived.departmentLabel;
      } catch {
        // Non-fatal
      }
      res.status(201).json({ ...result, archivedPath, archivedSection, archivedDepartment });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'No se pudo convertir el documento.' });
    }
  });

  router.post('/documents/:id/rectify', requireErpAuth, async (req, res) => {
    try {
      const iddoc = Number(req.params.id);
      const src = db.prepare('SELECT * FROM documentos WHERE iddoc = ?').get(iddoc) as Record<string, unknown> | undefined;
      if (!src || String(src.tipodoc) !== 'Factura') {
        res.status(404).json({ error: 'Solo se pueden rectificar facturas existentes.' });
        return;
      }
      const lines = db.prepare('SELECT * FROM lineas_documentos WHERE iddoc = ?').all(iddoc) as Record<string, unknown>[];
      const result = createDocumentTransaction({
        modulo: String(src.modulo) as 'sales' | 'purchase',
        tipodoc: 'Factura',
        codserie: 'R',
        codsujeto: String(src.codsujeto),
        operacion: String(src.operacion) as CreateDocPayload['operacion'],
        codpago: String(src.codpago),
        dtopor1: Number(src.dtopor1),
        dtopor2: Number(src.dtopor2),
        idfacturaRectificada: iddoc,
        codclienteRelacionado: String(src.codcliente_relacionado || ''),
        kaiaQuoteNum: String(src.kaia_quote_num || ''),
        kaiaProjectId: String(src.kaia_project_id || ''),
        observaciones: `Factura rectificativa de ${String(src.codigo)}. ${String(req.body?.motivo || '')}`.trim(),
        lines: lines.map((l) => ({
          referencia: String(l.referencia),
          descripcion: String(l.descripcion),
          cantidad: -Math.abs(Number(l.cantidad)),
          pvpunitario: Number(l.pvpunitario),
          coste: Number(l.coste),
          dtopor: Number(l.dtopor),
          dtopor2: Number(l.dtopor2),
          iva: Number(l.iva),
          recargo: Number(l.recargo),
          irpf: Number(l.irpf),
          suplido: Number(l.suplido) === 1,
          productType: String(l.product_type) as 'normal' | 'second-hand' | 'travel',
        })),
      });
      let archivedPath = '';
      try {
        const archived = await archiveErpDocumentPdfToTeleDisco(bridgeDeps, result.iddoc);
        archivedPath = archived.virtualPath;
      } catch {
        // Non-fatal
      }
      res.status(201).json({ ...result, archivedPath });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error creando factura rectificativa.' });
    }
  });

  router.post('/documents/:id/archive-teledisco', requireErpAuth, async (req, res) => {
    try {
      const iddoc = Number(req.params.id);
      const archived = await archiveErpDocumentPdfToTeleDisco(bridgeDeps, iddoc);
      res.json({ ok: true, ...archived });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error archivando PDF en TeleDisco.' });
    }
  });

  router.post('/documents/:id/link-client', requireErpAuth, async (req, res) => {
    const iddoc = Number(req.params.id);
    const codcliente = String(req.body?.codcliente || '').trim();
    const doc = db.prepare('SELECT iddoc, modulo FROM documentos WHERE iddoc = ?').get(iddoc) as
      | { iddoc: number; modulo: string }
      | undefined;
    if (!doc) {
      res.status(404).json({ error: 'Documento no encontrado.' });
      return;
    }
    if (doc.modulo !== 'purchase') {
      res.status(400).json({ error: 'Solo los documentos de compra se asocian a un cliente.' });
      return;
    }
    if (codcliente) {
      const exists = db.prepare('SELECT codcliente FROM clientes WHERE codcliente = ?').get(codcliente);
      if (!exists) {
        res.status(404).json({ error: 'Cliente no encontrado.' });
        return;
      }
    }
    db.prepare('UPDATE documentos SET codcliente_relacionado = ? WHERE iddoc = ?').run(codcliente, iddoc);
    let archivedPath = '';
    if (codcliente) {
      try {
        const archived = await archiveErpDocumentPdfToTeleDisco(bridgeDeps, iddoc);
        archivedPath = archived.virtualPath;
      } catch {
        // Non-fatal
      }
    }
    res.json({ ok: true, codcliente_relacionado: codcliente, archivedPath });
  });

  router.get('/clients-workspace', requireErpAuth, (_req, res) => {
    const clients = db.prepare('SELECT * FROM clientes ORDER BY codcliente ASC').all() as Record<string, unknown>[];
    const allSales = db
      .prepare("SELECT codsujeto, tipodoc, total, pagada FROM documentos WHERE modulo = 'sales'")
      .all() as { codsujeto: string; tipodoc: string; total: number; pagada: number }[];
    const allPurchases = db
      .prepare("SELECT codsujeto, codcliente_relacionado, total FROM documentos WHERE modulo = 'purchase' AND codcliente_relacionado != ''")
      .all() as { codsujeto: string; codcliente_relacionado: string; total: number }[];
    const allDomains = db
      .prepare('SELECT codcliente, codproveedor, proveedor FROM dominios_hosting')
      .all() as { codcliente: string; codproveedor: string; proveedor: string }[];

    const result = clients.map((c) => {
      const code = String(c.codcliente);
      const sales = allSales.filter((s) => s.codsujeto === code);
      const purchases = allPurchases.filter((p) => p.codcliente_relacionado === code);
      const domains = allDomains.filter((d) => d.codcliente === code);

      const supplierKeys = new Set<string>();
      purchases.forEach((p) => {
        if (p.codsujeto) supplierKeys.add(p.codsujeto);
      });
      domains.forEach((d) => {
        if (d.codproveedor) supplierKeys.add(d.codproveedor);
        else if (d.proveedor) supplierKeys.add(`name:${d.proveedor.toLowerCase()}`);
      });

      const invoices = sales.filter((s) => s.tipodoc === 'Factura');
      const albaranes = sales.filter((s) => s.tipodoc === 'Albaran');
      const pedidos = sales.filter((s) => s.tipodoc === 'Pedido');
      const presupuestos = sales.filter((s) => s.tipodoc === 'Presupuesto');

      const totalVentas = Number(invoices.reduce((sum, s) => sum + Number(s.total || 0), 0).toFixed(2));
      const totalCompras = Number(purchases.reduce((sum, p) => sum + Number(p.total || 0), 0).toFixed(2));

      return {
        ...c,
        riesgoActual: computeClientLiveRisk(code).totalRisk,
        invoicesCount: invoices.length,
        albaranesCount: albaranes.length,
        pedidosCount: pedidos.length,
        presupuestosCount: presupuestos.length,
        purchasesCount: purchases.length,
        suppliersCount: supplierKeys.size,
        domainsCount: domains.length,
        totalVentas,
        totalCompras,
      };
    });

    res.json(result);
  });

  router.get('/customers/:codcliente/workspace', requireErpAuth, (req, res) => {
    const codcliente = String(req.params.codcliente || '').trim();
    const client = db.prepare('SELECT * FROM clientes WHERE codcliente = ?').get(codcliente) as
      | Record<string, unknown>
      | undefined;
    if (!client) {
      res.status(404).json({ error: 'Cliente no encontrado.' });
      return;
    }

    const salesRows = db
      .prepare("SELECT * FROM documentos WHERE modulo = 'sales' AND codsujeto = ? ORDER BY iddoc DESC")
      .all(codcliente) as Record<string, unknown>[];
    const purchaseRows = db
      .prepare("SELECT * FROM documentos WHERE modulo = 'purchase' AND codcliente_relacionado = ? ORDER BY iddoc DESC")
      .all(codcliente) as Record<string, unknown>[];

    const salesDocs = enrichDocuments(salesRows);
    const purchaseDocs = enrichDocuments(purchaseRows);

    const domains = db
      .prepare('SELECT * FROM dominios_hosting WHERE codcliente = ? ORDER BY fecha_renovacion ASC, id DESC')
      .all(codcliente) as Record<string, unknown>[];

    const allReceipts = db
      .prepare(
        `SELECT r.* FROM recibos r
         WHERE (r.modulo = 'sales' AND r.codsujeto = ?)
            OR (r.modulo = 'purchase' AND r.iddoc IN (SELECT iddoc FROM documentos WHERE modulo = 'purchase' AND codcliente_relacionado = ?))
         ORDER BY r.idrecibo DESC`
      )
      .all(codcliente, codcliente);

    const suppliersMap = new Map<
      string,
      {
        key: string;
        codproveedor: string;
        nombre: string;
        cifnif: string;
        regimeniva: string;
        ciudad: string;
        email: string;
        telefono: string;
        services: string[];
        invoicesCount: number;
        totalSpent: number;
      }
    >();

    const supplierStmt = db.prepare('SELECT * FROM proveedores WHERE codproveedor = ?');

    const ensureSupplierEntry = (codprov: string, fallbackName: string) => {
      const provRow = codprov ? (supplierStmt.get(codprov) as Record<string, unknown> | undefined) : undefined;
      const key = codprov || `name:${fallbackName.toLowerCase()}`;
      if (!suppliersMap.has(key)) {
        suppliersMap.set(key, {
          key,
          codproveedor: codprov,
          nombre: String(provRow?.nombre || fallbackName || codprov || 'Proveedor'),
          cifnif: String(provRow?.cifnif || '—'),
          regimeniva: String(provRow?.regimeniva || 'General'),
          ciudad: String(provRow?.ciudad || ''),
          email: String(provRow?.email || ''),
          telefono: String(provRow?.telefono || ''),
          services: [],
          invoicesCount: 0,
          totalSpent: 0,
        });
      }
      return suppliersMap.get(key)!;
    };

    for (const p of purchaseDocs as unknown as Record<string, unknown>[]) {
      const entry = ensureSupplierEntry(String(p.codsujeto || ''), String(p.nombre_sujeto || ''));
      entry.invoicesCount += 1;
      entry.totalSpent = Number((entry.totalSpent + Number(p.total || 0)).toFixed(2));
    }

    for (const d of domains) {
      const codprov = String(d.codproveedor || '');
      const provName = String(d.proveedor || '');
      const entry = ensureSupplierEntry(codprov, provName);
      const label = `${String(d.tipo || 'Servicio')} ${String(d.dominio || '')}`.trim();
      if (label && !entry.services.includes(label)) {
        entry.services.push(label);
      }
    }

    const currentMonth = new Date().toISOString().slice(0, 7);
    const clientMaint = buildMaintenanceOverview(currentMonth, codcliente);
    const clientAllIncidents = mapIncidentRows(
      db
        .prepare('SELECT * FROM incidencias_mantenimiento WHERE codcliente = ? ORDER BY fecha DESC, id DESC')
        .all(codcliente) as Record<string, unknown>[]
    );

    const kaiaState = deps.kaiaStore.loadState();
    const normClientName = normalizeKaiaKey(String(client.nombre));
    const linkedProject =
      kaiaState.projects.find(
        (p) =>
          (client.kaia_project_id && p.id === String(client.kaia_project_id)) ||
          normalizeKaiaKey(p.nombre) === normClientName
      ) || null;
    const driveTree = listClientDriveTree(bridgeDeps, String(client.nombre), linkedProject);

    res.json({
      client: { ...client, riesgoActual: computeClientLiveRisk(codcliente).totalRisk },
      salesDocs,
      purchaseDocs,
      suppliers: Array.from(suppliersMap.values()),
      domains,
      receipts: allReceipts,
      driveTree,
      maintenance: {
        month: currentMonth,
        planAndSummary: clientMaint.clientsSummary[0] || null,
        incidents: clientAllIncidents,
      },
    });
  });

  router.post('/customers/:codcliente/contracts', requireErpAuth, async (req, res) => {
    try {
      const codcliente = String(req.params.codcliente || '').trim();
      const b = req.body as Record<string, unknown>;
      const rawKind = String(b.kind || 'servicios-web').trim() as KaiaContractKind;
      const allowedKinds: KaiaContractKind[] = ['servicios-web', 'anexo-anticipo', 'mantenimiento-mrr', 'nda', 'custom'];
      const kind: KaiaContractKind = allowedKinds.includes(rawKind) ? rawKind : 'servicios-web';
      const created = await generateClientContractToTeleDisco(bridgeDeps, {
        codcliente,
        kind,
        title: typeof b.title === 'string' ? b.title : undefined,
        scopeSummary: typeof b.scopeSummary === 'string' ? b.scopeSummary : undefined,
        amountEur: b.amountEur !== undefined && b.amountEur !== '' ? Number(b.amountEur) : undefined,
        paymentTerms: typeof b.paymentTerms === 'string' ? b.paymentTerms : undefined,
        durationLabel: typeof b.durationLabel === 'string' ? b.durationLabel : undefined,
        fecha: typeof b.fecha === 'string' ? b.fecha : undefined,
      });
      res.status(201).json({ ok: true, ...created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error generando contrato PDF.' });
    }
  });

  router.get('/receipts', requireErpAuth, (req, res) => {
    const modulo = req.query.modulo ? String(req.query.modulo) : null;
    const sql = modulo
      ? 'SELECT * FROM recibos WHERE modulo = ? ORDER BY idrecibo DESC'
      : 'SELECT * FROM recibos ORDER BY idrecibo DESC';
    res.json(modulo ? db.prepare(sql).all(modulo) : db.prepare(sql).all());
  });

  router.post('/receipts/:id/toggle-pay', requireErpAuth, async (req, res) => {
    const idrecibo = Number(req.params.id);
    const rec = db.prepare('SELECT * FROM recibos WHERE idrecibo = ?').get(idrecibo) as Record<string, unknown> | undefined;
    if (!rec) {
      res.status(404).json({ error: 'Recibo no encontrado.' });
      return;
    }
    const nextPaid = Number(rec.pagado) === 1 ? 0 : 1;
    const today = new Date().toISOString().slice(0, 10);

    db.exec('BEGIN');
    try {
      db.prepare('UPDATE recibos SET pagado = ?, fechapago = ? WHERE idrecibo = ?').run(
        nextPaid,
        nextPaid === 1 ? today : null,
        idrecibo
      );
      const pending = db
        .prepare('SELECT COUNT(*) AS cnt FROM recibos WHERE iddoc = ? AND pagado = 0')
        .get(Number(rec.iddoc)) as { cnt: number };
      db.prepare('UPDATE documentos SET pagada = ? WHERE iddoc = ?').run(Number(pending.cnt) === 0 ? 1 : 0, Number(rec.iddoc));

      if (nextPaid === 1) {
        const nextNum = db.prepare('SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM asientos').get() as { n: number };
        const concepto =
          String(rec.modulo) === 'sales'
            ? `Cobro recibo ${String(rec.codigo_doc)} #${String(rec.numero)}`
            : `Pago recibo ${String(rec.codigo_doc)} #${String(rec.numero)}`;
        const seat = db
          .prepare('INSERT INTO asientos (numero, fecha, concepto, importe, editable, doc_codigo) VALUES (?, ?, ?, ?, 1, ?)')
          .run(Number(nextNum.n), today, concepto, Number(rec.importe), String(rec.codigo_doc));
        const idasiento = Number(seat.lastInsertRowid);
        if (String(rec.modulo) === 'sales') {
          db.prepare('INSERT INTO partidas (idasiento, codsubcuenta, concepto, debe, haber) VALUES (?, ?, ?, ?, ?)').run(idasiento, '5720000000', concepto, Number(rec.importe), 0);
          db.prepare('INSERT INTO partidas (idasiento, codsubcuenta, concepto, debe, haber) VALUES (?, ?, ?, ?, ?)').run(idasiento, '4300000000', String(rec.nombre_sujeto), 0, Number(rec.importe));
        } else {
          db.prepare('INSERT INTO partidas (idasiento, codsubcuenta, concepto, debe, haber) VALUES (?, ?, ?, ?, ?)').run(idasiento, '4000000000', String(rec.nombre_sujeto), Number(rec.importe), 0);
          db.prepare('INSERT INTO partidas (idasiento, codsubcuenta, concepto, debe, haber) VALUES (?, ?, ?, ?, ?)').run(idasiento, '5720000000', concepto, 0, Number(rec.importe));
        }
        db.exec(`
          UPDATE subcuentas SET
            debe = COALESCE((SELECT SUM(debe) FROM partidas WHERE partidas.codsubcuenta = subcuentas.codsubcuenta), 0),
            haber = COALESCE((SELECT SUM(haber) FROM partidas WHERE partidas.codsubcuenta = subcuentas.codsubcuenta), 0),
            saldo = COALESCE((SELECT SUM(debe) - SUM(haber) FROM partidas WHERE partidas.codsubcuenta = subcuentas.codsubcuenta), 0);
        `);
      }

      addLog('audit', 'notice', `Recibo #${idrecibo} (${String(rec.codigo_doc)}) marcado como ${nextPaid ? 'pagado' : 'pendiente'}.`);
      db.exec('COMMIT');

      if (String(rec.modulo) === 'sales') {
        try {
          await syncErpReceiptToKaiaFinance(
            bridgeDeps,
            Number(rec.iddoc),
            Number(rec.numero),
            nextPaid === 1
          );
        } catch {
          // Non-fatal
        }
      }

      res.json({ ok: true, pagado: nextPaid === 1 });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error actualizando recibo.' });
    }
  });

  router.get('/accounting', requireErpAuth, (_req, res) => {
    const subcuentas = db.prepare('SELECT * FROM subcuentas ORDER BY codsubcuenta ASC').all();
    const asientos = db.prepare('SELECT * FROM asientos ORDER BY idasiento DESC').all() as Record<string, unknown>[];
    const partStmt = db.prepare('SELECT * FROM partidas WHERE idasiento = ? ORDER BY idpartida ASC');
    res.json({
      subcuentas,
      asientos: asientos.map((a) => ({ ...a, partidas: partStmt.all(Number(a.idasiento)) })),
    });
  });

  router.get('/admin/overview', requireErpAuth, (_req, res) => {
    const users = db.prepare('SELECT nick, email, admin, enabled, lastactivity, two_factor_enabled FROM users').all();
    const cronJobs = db.prepare('SELECT * FROM cron_jobs ORDER BY jobname ASC').all();
    const workEvents = db.prepare('SELECT * FROM work_events ORDER BY id DESC LIMIT 20').all();
    const logs = db.prepare('SELECT * FROM log_messages ORDER BY id DESC LIMIT 40').all();
    const apiKeys = db.prepare('SELECT id, apikey, description, nick, enabled, created_at FROM api_keys ORDER BY id DESC').all();
    const count = (sql: string) => Number((db.prepare(sql).get() as { c: number } | undefined)?.c || 0);
    res.json({
      company: getCompanyRow(),
      invoiceProfile: getInvoiceProfile(),
      taxMethod: getMeta('tax_method', 'classic'),
      users,
      cronJobs,
      workEvents,
      logs,
      apiKeys,
      dataCounts: {
        clientes: count('SELECT COUNT(*) AS c FROM clientes'),
        proveedores: count('SELECT COUNT(*) AS c FROM proveedores'),
        productos: count('SELECT COUNT(*) AS c FROM productos'),
        documentos: count('SELECT COUNT(*) AS c FROM documentos'),
        asientos: count('SELECT COUNT(*) AS c FROM asientos'),
        dominios_hosting: count('SELECT COUNT(*) AS c FROM dominios_hosting'),
        incidencias_mantenimiento: count('SELECT COUNT(*) AS c FROM incidencias_mantenimiento'),
      },
    });
  });

  router.post('/admin/invoice-profile', requireErpAuth, (req: AuthedRequest, res) => {
    if (!req.user?.admin) {
      res.status(403).json({ error: 'Solo un administrador puede modificar los datos de facturación.' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    setMeta('invoice_bank_holder', String(b.bankHolder || '').trim());
    setMeta('invoice_bank_name', String(b.bankName || '').trim());
    setMeta('invoice_bank_iban', String(b.bankIban || '').trim());
    setMeta('invoice_bank_alias', String(b.bankAlias || '').trim());
    setMeta('invoice_studio_web', String(b.studioWeb || '').trim());
    setMeta('invoice_studio_handle', String(b.studioHandle || '').trim());
    if (b.ciudad !== undefined || b.telefono !== undefined || b.email !== undefined) {
      const company = getCompanyRow();
      db.prepare('UPDATE empresas SET ciudad = ?, telefono = ?, email = ? WHERE idempresa = 1').run(
        b.ciudad !== undefined ? String(b.ciudad).trim() : company.ciudad,
        b.telefono !== undefined ? String(b.telefono).trim() : company.telefono,
        b.email !== undefined ? String(b.email).trim() : company.email
      );
    }
    addLog('admin', 'notice', `Datos de plantilla de factura actualizados por ${req.user.nick}.`);
    res.json({ ok: true, invoiceProfile: getInvoiceProfile(), company: getCompanyRow() });
  });

  router.post('/admin/users', requireErpAuth, (req: AuthedRequest, res) => {
    if (!req.user?.admin) {
      res.status(403).json({ error: 'Solo un administrador puede crear usuarios.' });
      return;
    }
    const nick = String(req.body?.nick || '').trim();
    const email = String(req.body?.email || '').trim();
    const password = String(req.body?.password || '');
    if (!nick || password.length < 6) {
      res.status(400).json({ error: 'Usuario válido y contraseña mínima de 6 caracteres.' });
      return;
    }
    db.prepare(
      'INSERT INTO users (nick, password_hash, email, admin, enabled, idempresa, lastactivity, two_factor_enabled) VALUES (?, ?, ?, ?, 1, 1, ?, 0) ON CONFLICT(nick) DO UPDATE SET email=excluded.email, password_hash=excluded.password_hash'
    ).run(nick, hashPassword(password), email, req.body?.admin ? 1 : 0, new Date().toISOString());
    addLog('admin', 'notice', `Usuario ${nick} creado/actualizado por ${req.user.nick}.`);
    res.status(201).json({ ok: true });
  });

  router.post('/admin/apikeys', requireErpAuth, (req: AuthedRequest, res) => {
    const description = String(req.body?.description || 'Integración API v3').trim();
    const apikey = `fs_${crypto.randomBytes(16).toString('hex')}`;
    db.prepare('INSERT INTO api_keys (apikey, description, nick, enabled, created_at) VALUES (?, ?, ?, 1, ?)').run(
      apikey,
      description,
      req.user?.nick || 'admin',
      new Date().toISOString()
    );
    addLog('api', 'notice', `API Key generada: ${description}`);
    res.status(201).json({ apikey, description });
  });

  router.post('/cron/run', (req: AuthedRequest, res) => {
    const cronToken = process.env.FS_CRON_TOKEN?.trim();
    const headerToken = String(req.headers['x-cron-token'] || '');
    const authHeader = String(req.headers.authorization || '');
    let authorized = Boolean(cronToken && headerToken === cronToken) || deps.isAuthenticated();

    if (!authorized && authHeader.startsWith('Bearer ')) {
      const payload = verifySessionToken(authHeader.slice(7).trim());
      if (payload) {
        req.user = payload;
        authorized = true;
      }
    }
    if (!authorized) {
      res.status(401).json({ error: 'Ejecución de Cron requiere sesión válida o X-Cron-Token.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE cron_jobs SET last_run = ?, run_count = run_count + 1 WHERE enabled = 1').run(now);
    const pendingEvents = db.prepare('SELECT id, name FROM work_events WHERE done = 0').all() as { id: number; name: string }[];
    db.prepare('UPDATE work_events SET done = 1, processed_at = ? WHERE done = 0').run(now);
    addLog('cron', 'info', `Cron ejecutado: trabajos Core completados y ${pendingEvents.length} eventos WorkQueue procesados.`);

    res.json({
      ok: true,
      executedAt: now,
      processedEvents: pendingEvents.length,
    });
  });

  function buildErpBackupObject() {
    return {
      exportedAt: new Date().toISOString(),
      coreVersion: '2026.72',
      company: getCompanyRow(),
      clientes: db.prepare('SELECT * FROM clientes').all(),
      proveedores: db.prepare('SELECT * FROM proveedores').all(),
      productos: db.prepare('SELECT * FROM productos').all(),
      documentos: db.prepare('SELECT * FROM documentos').all(),
      lineas_documentos: db.prepare('SELECT * FROM lineas_documentos').all(),
      recibos: db.prepare('SELECT * FROM recibos').all(),
      asientos: db.prepare('SELECT * FROM asientos').all(),
      partidas: db.prepare('SELECT * FROM partidas').all(),
      dominios_hosting: db.prepare('SELECT * FROM dominios_hosting').all(),
      clientes_mantenimiento: db.prepare('SELECT * FROM clientes_mantenimiento').all(),
      incidencias_mantenimiento: db.prepare('SELECT * FROM incidencias_mantenimiento').all(),
      informes_mantenimiento: db.prepare('SELECT * FROM informes_mantenimiento').all(),
    };
  }

  router.get('/admin/backup', requireErpAuth, (_req, res) => {
    res.json(buildErpBackupObject());
  });

  router.post('/teledisco/sync-backup', requireErpAuth, async (_req, res) => {
    try {
      const backup = buildErpBackupObject();
      const fileName = `contabilidad-respaldo-${todayIsoLocal()}.json`;
      const virtualPath = `/GroupKaia/Contabilidad/Backups/${fileName}`;
      deps.ensureDriveFolder('/GroupKaia');
      deps.ensureDriveFolder('/GroupKaia/Contabilidad');
      deps.ensureDriveFolder('/GroupKaia/Contabilidad/Backups');
      const buf = Buffer.from(JSON.stringify(backup, null, 2), 'utf8');
      await deps.storeUploadedFile(virtualPath, buf, 'application/json');
      await deps.safePublishIndexSnapshot();
      addLog('admin', 'notice', `Respaldo de Contabilidad guardado en TeleDisco (${virtualPath}).`);
      res.json({ ok: true, virtualPath, fileName, sizeBytes: buf.length });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error guardando respaldo en TeleDisco.' });
    }
  });

  router.post('/teledisco/sync-kaia', requireErpAuth, (_req, res) => {
    const summary = syncAllGroupKaiaToErp(deps.kaiaStore.loadState());
    res.json({ ok: true, ...summary });
  });

  router.post('/admin/reset-data', requireErpAuth, (req: AuthedRequest, res) => {
    if (!req.user?.admin) {
      res.status(403).json({ error: 'Solo un administrador puede borrar todos los datos del sistema.' });
      return;
    }
    const confirmText = String(req.body?.confirmText || '').trim().toUpperCase();
    if (confirmText !== 'BORRAR TODO') {
      res.status(400).json({ error: 'Confirmación inválida. Escribe exactamente BORRAR TODO para continuar.' });
      return;
    }
    const mode: ResetDataMode = req.body?.mode === 'factory' ? 'factory' : 'operational';
    try {
      const result = resetErpDatabase(db, mode, req.user.nick);
      if (mode === 'factory') {
        setMeta('factory_reset_pending', 'true');
      }
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error al borrar los datos del sistema.' });
    }
  });

  router.get('/domains-hosting', requireErpAuth, (req, res) => {
    const codcliente = req.query.codcliente ? String(req.query.codcliente).trim() : '';
    const rows = codcliente
      ? (db.prepare('SELECT * FROM dominios_hosting WHERE codcliente = ? ORDER BY fecha_renovacion ASC, id DESC').all(codcliente) as Record<string, unknown>[])
      : (db.prepare('SELECT * FROM dominios_hosting ORDER BY fecha_renovacion ASC, id DESC').all() as Record<string, unknown>[]);

    const today = new Date().toISOString().slice(0, 10);
    const items = rows.map((row) => {
      const summary = computeDomainSummary(row, today);
      return { ...row, ...summary };
    });

    const totals = items.reduce(
      (acc, item) => {
        const r = item as Record<string, unknown>;
        if (String(r.estado) !== 'Transferido' && String(r.estado) !== 'Suspendido') {
          acc.activeCount += 1;
        }
        acc.totalCost = fsRound(acc.totalCost + Number(r.coste_compra || 0), 2);
        acc.totalClientPrice = fsRound(acc.totalClientPrice + Number(r.precio_cliente || 0), 2);
        acc.totalMargin = fsRound(acc.totalMargin + Number(r.margenEuro || 0), 2);
        if (String(r.renewalStatus) === 'Vencido' || String(r.renewalStatus) === 'Proximo') {
          acc.dueSoonCount += 1;
        }
        return acc;
      },
      { activeCount: 0, totalCost: 0, totalClientPrice: 0, totalMargin: 0, dueSoonCount: 0 }
    );

    res.json({ items, totals });
  });

  router.post('/domains-hosting', requireErpAuth, async (req, res) => {
    try {
      const b = req.body as Record<string, unknown>;
      const codcliente = String(b.codcliente || '').trim();
      const dominio = String(b.dominio || '').trim().toLowerCase();
      const proveedor = String(b.proveedor || '').trim();
      const codproveedor = String(b.codproveedor || '').trim();
      const tipo = ['Dominio', 'Hosting', 'Pack'].includes(String(b.tipo)) ? String(b.tipo) : 'Pack';
      const planServicio = String(b.plan_servicio || '').trim();
      const today = new Date().toISOString().slice(0, 10);
      const fechaCompra = /^\d{4}-\d{2}-\d{2}$/.test(String(b.fecha_compra || ''))
        ? String(b.fecha_compra)
        : today;
      const periodicidad: DomainHostingPeriod =
        String(b.periodicidad) === 'Mensual' || String(b.periodicidad) === 'Bienal'
          ? (String(b.periodicidad) as DomainHostingPeriod)
          : 'Anual';
      const fechaRenovacion = /^\d{4}-\d{2}-\d{2}$/.test(String(b.fecha_renovacion || ''))
        ? String(b.fecha_renovacion)
        : computeNextRenewalDate(fechaCompra, periodicidad);
      const costeCompra = fsRound(Math.max(0, Number(b.coste_compra || 0)), 2);
      const precioCliente = fsRound(Math.max(0, Number(b.precio_cliente || 0)), 2);
      const titularidad = String(b.titularidad) === 'Agencia' ? 'Agencia' : 'Cliente';
      const autorenovar = b.autorenovar === false || b.autorenovar === 0 ? 0 : 1;
      const estado = ['Activo', 'Por renovar', 'Suspendido', 'Transferido'].includes(String(b.estado))
        ? String(b.estado)
        : 'Activo';
      const notasTecnicas = String(b.notas_tecnicas || '').trim();

      if (!codcliente || !dominio || !proveedor) {
        res.status(400).json({ error: 'Cliente, dominio y proveedor son obligatorios.' });
        return;
      }

      const clientRow = db
        .prepare('SELECT codcliente, nombre FROM clientes WHERE codcliente = ?')
        .get(codcliente) as { codcliente: string; nombre: string } | undefined;
      if (!clientRow) {
        res.status(404).json({ error: 'El cliente seleccionado no existe.' });
        return;
      }

      let codigoFacturaVenta = '';
      let codigoFacturaCompra = '';

      if (b.generarFacturaVenta && precioCliente > 0) {
        const saleDoc = createDocumentTransaction({
          modulo: 'sales',
          tipodoc: 'Factura',
          codserie: 'A',
          codsujeto: clientRow.codcliente,
          operacion: 'NONE',
          observaciones: `Servicio ${tipo} (${dominio}) - ${planServicio || proveedor}`,
          lines: [
            {
              referencia: tipo === 'Dominio' ? 'DOM-REG' : tipo === 'Hosting' ? 'HOST-EU' : 'DOM-HOST',
              descripcion: `${tipo} ${dominio}${planServicio ? ` · ${planServicio}` : ''} (${periodicidad})`,
              cantidad: 1,
              pvpunitario: precioCliente,
              coste: costeCompra,
              iva: 21,
            },
          ],
        });
        codigoFacturaVenta = saleDoc.codigo;
        try {
          await archiveErpDocumentPdfToTeleDisco(bridgeDeps, saleDoc.iddoc);
        } catch {
          // Non-fatal
        }
      }

      if (b.generarFacturaCompra && codproveedor && costeCompra > 0) {
        const purchaseDoc = createDocumentTransaction({
          modulo: 'purchase',
          tipodoc: 'Factura',
          codserie: 'A',
          codsujeto: codproveedor,
          codclienteRelacionado: clientRow.codcliente,
          operacion: 'NONE',
          observaciones: `Compra ${tipo} ${dominio} para cliente ${clientRow.nombre}`,
          lines: [
            {
              referencia: tipo === 'Dominio' ? 'DOM-COST' : 'HOST-COST',
              descripcion: `Compra ${tipo} ${dominio} (${proveedor})`,
              cantidad: 1,
              pvpunitario: costeCompra,
              coste: costeCompra,
              iva: 21,
            },
          ],
        });
        codigoFacturaCompra = purchaseDoc.codigo;
        try {
          await archiveErpDocumentPdfToTeleDisco(bridgeDeps, purchaseDoc.iddoc);
        } catch {
          // Non-fatal
        }
      }

      const nowIso = new Date().toISOString();
      const editId = Number(b.id || 0);
      let resultId = editId;
      if (editId > 0) {
        db.prepare(
          `UPDATE dominios_hosting SET
            codcliente = ?, nombre_cliente = ?, tipo = ?, dominio = ?, proveedor = ?, codproveedor = ?,
            plan_servicio = ?, fecha_compra = ?, fecha_renovacion = ?, coste_compra = ?, precio_cliente = ?,
            periodicidad = ?, titularidad = ?, autorenovar = ?, estado = ?, notas_tecnicas = ?,
            codigo_factura_compra = COALESCE(NULLIF(?, ''), codigo_factura_compra),
            codigo_factura_venta = COALESCE(NULLIF(?, ''), codigo_factura_venta)
           WHERE id = ?`
        ).run(
          clientRow.codcliente,
          clientRow.nombre,
          tipo,
          dominio,
          proveedor,
          codproveedor,
          planServicio,
          fechaCompra,
          fechaRenovacion,
          costeCompra,
          precioCliente,
          periodicidad,
          titularidad,
          autorenovar,
          estado,
          notasTecnicas,
          codigoFacturaCompra,
          codigoFacturaVenta,
          editId
        );
      } else {
        const inserted = db
          .prepare(
            `INSERT INTO dominios_hosting (
              codcliente, nombre_cliente, tipo, dominio, proveedor, codproveedor, plan_servicio,
              fecha_compra, fecha_renovacion, coste_compra, precio_cliente, periodicidad, titularidad,
              autorenovar, estado, notas_tecnicas, codigo_factura_compra, codigo_factura_venta, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            clientRow.codcliente,
            clientRow.nombre,
            tipo,
            dominio,
            proveedor,
            codproveedor,
            planServicio,
            fechaCompra,
            fechaRenovacion,
            costeCompra,
            precioCliente,
            periodicidad,
            titularidad,
            autorenovar,
            estado,
            notasTecnicas,
            codigoFacturaCompra,
            codigoFacturaVenta,
            nowIso
          );
        resultId = Number(inserted.lastInsertRowid);
      }

      try {
        await syncErpDomainToKaia(bridgeDeps, {
          codcliente: clientRow.codcliente,
          dominio,
          proveedor,
          plan_servicio: planServicio,
          fecha_compra: fechaCompra,
          fecha_renovacion: fechaRenovacion,
          coste_compra: costeCompra,
        });
      } catch {
        // Non-fatal
      }

      addLog('audit', 'notice', `Registrada compra ${tipo} ${dominio} para cliente ${clientRow.nombre}.`);
      res.status(201).json({
        ok: true,
        id: resultId,
        codigoFacturaVenta,
        codigoFacturaCompra,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error guardando registro de dominio/hosting.' });
    }
  });

  router.post('/domains-hosting/:id/renew', requireErpAuth, async (req, res) => {
    const id = Number(req.params.id);
    const row = db.prepare('SELECT * FROM dominios_hosting WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Registro no encontrado.' });
      return;
    }
    const period = String(row.periodicidad || 'Anual') as DomainHostingPeriod;
    const nextRenewal = computeNextRenewalDate(String(row.fecha_renovacion), period);
    db.prepare("UPDATE dominios_hosting SET fecha_renovacion = ?, estado = 'Activo' WHERE id = ?").run(nextRenewal, id);
    try {
      await syncErpDomainToKaia(bridgeDeps, {
        codcliente: String(row.codcliente),
        dominio: String(row.dominio),
        proveedor: String(row.proveedor),
        plan_servicio: String(row.plan_servicio || ''),
        fecha_compra: String(row.fecha_compra),
        fecha_renovacion: nextRenewal,
        coste_compra: Number(row.coste_compra || 0),
      });
    } catch {
      // Non-fatal
    }
    addLog('audit', 'notice', `Renovado ${String(row.dominio)} hasta ${nextRenewal}.`);
    res.json({ ok: true, fecha_renovacion: nextRenewal });
  });

  router.post('/domains-hosting/:id/invoice', requireErpAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const kind = String(req.body?.kind) === 'purchase' ? 'purchase' : 'sales';
      const row = db.prepare('SELECT * FROM dominios_hosting WHERE id = ?').get(id) as Record<string, unknown> | undefined;
      if (!row) {
        res.status(404).json({ error: 'Registro no encontrado.' });
        return;
      }
      if (kind === 'sales') {
        const amount = Number(row.precio_cliente || 0);
        if (amount <= 0) {
          res.status(400).json({ error: 'El PVP cliente debe ser mayor que 0 para emitir factura.' });
          return;
        }
        const created = createDocumentTransaction({
          modulo: 'sales',
          tipodoc: 'Factura',
          codserie: 'A',
          codsujeto: String(row.codcliente),
          operacion: 'NONE',
          observaciones: `Dominio/Hosting ${String(row.dominio)} (${String(row.periodicidad)})`,
          lines: [
            {
              referencia: String(row.tipo) === 'Dominio' ? 'DOM-REG' : 'DOM-HOST',
              descripcion: `${String(row.tipo)} ${String(row.dominio)} · ${String(row.plan_servicio || row.proveedor)}`,
              cantidad: 1,
              pvpunitario: amount,
              coste: Number(row.coste_compra || 0),
              iva: 21,
            },
          ],
        });
        db.prepare('UPDATE dominios_hosting SET codigo_factura_venta = ? WHERE id = ?').run(created.codigo, id);
        try {
          await archiveErpDocumentPdfToTeleDisco(bridgeDeps, created.iddoc);
        } catch {
          // Non-fatal
        }
        res.status(201).json({ ok: true, codigo: created.codigo });
        return;
      }

      const codprov = String(req.body?.codproveedor || row.codproveedor || '').trim();
      const cost = Number(row.coste_compra || 0);
      if (!codprov || cost <= 0) {
        res.status(400).json({ error: 'Selecciona un proveedor ERP y un coste > 0 para facturar la compra.' });
        return;
      }
      const created = createDocumentTransaction({
        modulo: 'purchase',
        tipodoc: 'Factura',
        codserie: 'A',
        codsujeto: codprov,
        codclienteRelacionado: String(row.codcliente || ''),
        operacion: 'NONE',
        observaciones: `Compra ${String(row.tipo)} ${String(row.dominio)} (${String(row.nombre_cliente)})`,
        lines: [
          {
            referencia: 'HOST-COST',
            descripcion: `${String(row.tipo)} ${String(row.dominio)} · ${String(row.proveedor)}`,
            cantidad: 1,
            pvpunitario: cost,
            coste: cost,
            iva: 21,
          },
        ],
      });
      db.prepare('UPDATE dominios_hosting SET codigo_factura_compra = ?, codproveedor = ? WHERE id = ?').run(created.codigo, codprov, id);
      try {
        await archiveErpDocumentPdfToTeleDisco(bridgeDeps, created.iddoc);
      } catch {
        // Non-fatal
      }
      res.status(201).json({ ok: true, codigo: created.codigo });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'No se pudo generar la factura.' });
    }
  });

  router.delete('/domains-hosting/:id', requireErpAuth, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT dominio FROM dominios_hosting WHERE id = ?').get(id) as { dominio: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Registro no encontrado.' });
      return;
    }
    db.prepare('DELETE FROM dominios_hosting WHERE id = ?').run(id);
    addLog('audit', 'notice', `Eliminado registro de dominio/hosting ${existing.dominio}.`);
    res.json({ ok: true });
  });

  router.get('/maintenance/overview', requireErpAuth, (req, res) => {
    const monthParam = String(req.query.month || new Date().toISOString().slice(0, 7)).trim();
    const codcliente = req.query.codcliente ? String(req.query.codcliente).trim() : '';
    res.json(buildMaintenanceOverview(monthParam, codcliente));
  });

  router.put('/maintenance/plans/:codcliente', requireErpAuth, (req, res) => {
    const codcliente = String(req.params.codcliente || '').trim();
    const clientRow = db.prepare('SELECT codcliente, nombre FROM clientes WHERE codcliente = ?').get(codcliente) as
      | { codcliente: string; nombre: string }
      | undefined;
    if (!clientRow) {
      res.status(404).json({ error: 'Cliente no encontrado.' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    const activo = b.activo === false || b.activo === 0 ? 0 : 1;
    const horasIncluidas = fsRound(Math.max(0, Number(b.horas_incluidas || 0)), 2);
    const tarifaHoraExtra = fsRound(Math.max(0, Number(b.tarifa_hora_extra || 0)), 2);
    const cuotaMensual = fsRound(Math.max(0, Number(b.cuota_mensual || 0)), 2);
    const notasPlan = String(b.notas_plan || '').trim();
    const nowIso = new Date().toISOString();

    db.prepare(
      `INSERT INTO clientes_mantenimiento (codcliente, activo, horas_incluidas, tarifa_hora_extra, cuota_mensual, notas_plan, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(codcliente) DO UPDATE SET
         activo = excluded.activo,
         horas_incluidas = excluded.horas_incluidas,
         tarifa_hora_extra = excluded.tarifa_hora_extra,
         cuota_mensual = excluded.cuota_mensual,
         notas_plan = excluded.notas_plan,
         updated_at = excluded.updated_at`
    ).run(codcliente, activo, horasIncluidas, tarifaHoraExtra, cuotaMensual, notasPlan, nowIso);

    addLog('audit', 'notice', `Plan de mantenimiento actualizado para ${clientRow.nombre} (${horasIncluidas}h/mes, ${tarifaHoraExtra}€/h extra).`);
    res.json({ ok: true, codcliente });
  });

  router.post('/maintenance/incidents', requireErpAuth, (req: AuthedRequest, res) => {
    const b = req.body as Record<string, unknown>;
    const editId = Number(b.id || 0);
    const codcliente = String(b.codcliente || '').trim();
    const fecha = String(b.fecha || '').trim();
    const horaInicio = String(b.hora_inicio || '').trim();
    const duracionHoras = fsRound(Number(b.duracion_horas || 0), 2);
    const titulo = String(b.titulo || '').trim();
    const descripcion = String(b.descripcion || '').trim();
    const canal = ALLOWED_CHANNELS.includes(String(b.canal) as (typeof ALLOWED_CHANNELS)[number])
      ? String(b.canal)
      : 'Teléfono';
    const categoria = ALLOWED_CATEGORIES.includes(String(b.categoria) as (typeof ALLOWED_CATEGORIES)[number])
      ? String(b.categoria)
      : 'Soporte técnico';
    const estado = ALLOWED_STATUSES.includes(String(b.estado) as (typeof ALLOWED_STATUSES)[number])
      ? String(b.estado)
      : 'Resuelta';
    const tecnico = String(b.tecnico || req.user?.nick || 'admin').trim() || 'admin';
    const facturable = b.facturable === false || b.facturable === 0 ? 0 : 1;
    const visibleCliente = b.visible_cliente === false || b.visible_cliente === 0 ? 0 : 1;

    if (!codcliente || !titulo) {
      res.status(400).json({ error: 'Cliente y título de la incidencia son obligatorios.' });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      res.status(400).json({ error: 'La fecha debe tener formato válido YYYY-MM-DD.' });
      return;
    }
    if (!Number.isFinite(duracionHoras) || duracionHoras <= 0 || duracionHoras > 240) {
      res.status(400).json({ error: 'La duración en horas debe ser mayor que 0.' });
      return;
    }

    const clientRow = db.prepare('SELECT codcliente, nombre FROM clientes WHERE codcliente = ?').get(codcliente) as
      | { codcliente: string; nombre: string }
      | undefined;
    if (!clientRow) {
      res.status(404).json({ error: 'El cliente seleccionado no existe.' });
      return;
    }

    const nowIso = new Date().toISOString();
    if (editId > 0) {
      const existing = db.prepare('SELECT id, codigo FROM incidencias_mantenimiento WHERE id = ?').get(editId) as
        | { id: number; codigo: string }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Incidencia no encontrada.' });
        return;
      }
      db.prepare(
        `UPDATE incidencias_mantenimiento SET
          codcliente = ?, nombre_cliente = ?, fecha = ?, hora_inicio = ?, duracion_horas = ?,
          canal = ?, categoria = ?, titulo = ?, descripcion = ?, tecnico = ?, estado = ?,
          facturable = ?, visible_cliente = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        clientRow.codcliente,
        clientRow.nombre,
        fecha,
        horaInicio,
        duracionHoras,
        canal,
        categoria,
        titulo,
        descripcion,
        tecnico,
        estado,
        facturable,
        visibleCliente,
        nowIso,
        editId
      );
      addLog('audit', 'notice', `Incidencia ${existing.codigo} actualizada (${duracionHoras}h · ${clientRow.nombre}).`);
      res.json({ ok: true, id: editId, codigo: existing.codigo });
      return;
    }

    const year = fecha.slice(0, 4);
    const countRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM incidencias_mantenimiento WHERE codigo LIKE ?')
      .get(`INC-${year}-%`) as { cnt: number };
    let seq = Number(countRow.cnt || 0) + 1;
    let codigo = `INC-${year}-${String(seq).padStart(4, '0')}`;
    while (db.prepare('SELECT id FROM incidencias_mantenimiento WHERE codigo = ?').get(codigo)) {
      seq += 1;
      codigo = `INC-${year}-${String(seq).padStart(4, '0')}`;
    }

    const inserted = db
      .prepare(
        `INSERT INTO incidencias_mantenimiento (
          codigo, codcliente, nombre_cliente, fecha, hora_inicio, duracion_horas,
          canal, categoria, titulo, descripcion, tecnico, estado, facturable, visible_cliente, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        codigo,
        clientRow.codcliente,
        clientRow.nombre,
        fecha,
        horaInicio,
        duracionHoras,
        canal,
        categoria,
        titulo,
        descripcion,
        tecnico,
        estado,
        facturable,
        visibleCliente,
        nowIso,
        nowIso
      );

    addLog('audit', 'notice', `Incidencia ${codigo} registrada para ${clientRow.nombre} (${duracionHoras}h).`);
    res.status(201).json({ ok: true, id: Number(inserted.lastInsertRowid), codigo });
  });

  router.delete('/maintenance/incidents/:id', requireErpAuth, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT codigo FROM incidencias_mantenimiento WHERE id = ?').get(id) as
      | { codigo: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Incidencia no encontrada.' });
      return;
    }
    db.prepare('DELETE FROM incidencias_mantenimiento WHERE id = ?').run(id);
    addLog('audit', 'notice', `Incidencia ${existing.codigo} eliminada.`);
    res.json({ ok: true });
  });

  router.post('/maintenance/reports/mark-sent', requireErpAuth, (req, res) => {
    const b = req.body as Record<string, unknown>;
    const codcliente = String(b.codcliente || '').trim();
    const mes = String(b.mes || '').trim();
    const estadoEnvio = String(b.estado_envio) === 'Borrador' ? 'Borrador' : 'Enviado';
    const observacionesCierre = String(b.observaciones_cierre || '').trim();

    if (!codcliente || !/^\d{4}-\d{2}$/.test(mes)) {
      res.status(400).json({ error: 'Cliente y mes (YYYY-MM) son obligatorios.' });
      return;
    }

    const overview = buildMaintenanceOverview(mes, codcliente);
    const clientEntry = overview.clientsSummary[0];
    if (!clientEntry) {
      res.status(404).json({ error: 'Cliente no encontrado.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const fechaEnvio = estadoEnvio === 'Enviado' ? nowIso.slice(0, 10) : '';

    db.prepare(
      `INSERT INTO informes_mantenimiento (
        codcliente, mes, horas_incluidas, horas_computables, horas_excedidas, importe_exceso,
        estado_envio, fecha_envio, codigo_factura_exceso, observaciones_cierre, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?)
      ON CONFLICT(codcliente, mes) DO UPDATE SET
        horas_incluidas = excluded.horas_incluidas,
        horas_computables = excluded.horas_computables,
        horas_excedidas = excluded.horas_excedidas,
        importe_exceso = excluded.importe_exceso,
        estado_envio = excluded.estado_envio,
        fecha_envio = excluded.fecha_envio,
        observaciones_cierre = excluded.observaciones_cierre,
        updated_at = excluded.updated_at`
    ).run(
      codcliente,
      mes,
      clientEntry.summary.horasIncluidas,
      clientEntry.summary.horasComputables,
      clientEntry.summary.horasExcedidas,
      clientEntry.summary.importeExceso,
      estadoEnvio,
      fechaEnvio,
      observacionesCierre,
      nowIso
    );

    addLog('audit', 'notice', `Informe mensual ${mes} de ${clientEntry.nombre} marcado como ${estadoEnvio}.`);
    res.json({ ok: true, estado_envio: estadoEnvio, fecha_envio: fechaEnvio });
  });

  router.post('/maintenance/reports/bill-excess', requireErpAuth, async (req, res) => {
    try {
      const b = req.body as Record<string, unknown>;
      const codcliente = String(b.codcliente || '').trim();
      const mes = String(b.mes || '').trim();
      const includeMonthlyFee = Boolean(b.includeMonthlyFee);

      if (!codcliente || !/^\d{4}-\d{2}$/.test(mes)) {
        res.status(400).json({ error: 'Cliente y mes (YYYY-MM) son obligatorios.' });
        return;
      }

      const overview = buildMaintenanceOverview(mes, codcliente);
      const clientEntry = overview.clientsSummary[0];
      if (!clientEntry) {
        res.status(404).json({ error: 'Cliente no encontrado.' });
        return;
      }

      const { summary } = clientEntry;
      const monthLabel = formatMonthLabelEs(mes);
      const lines: CreateDocPayload['lines'] = [];

      if (includeMonthlyFee && summary.cuotaMensual > 0) {
        lines.push({
          referencia: 'WEB-MANT',
          descripcion: `Cuota mensual mantenimiento (${monthLabel}) · Bolsa ${summary.horasIncluidas.toFixed(2)} h`,
          cantidad: 1,
          pvpunitario: summary.cuotaMensual,
          coste: 0,
          iva: 21,
        });
      }

      if (summary.horasExcedidas > 0) {
        if (summary.tarifaHoraExtra <= 0) {
          res.status(400).json({ error: 'Configura una tarifa por hora extra > 0 antes de facturar el exceso.' });
          return;
        }
        lines.push({
          referencia: 'HORAS-EXTRA',
          descripcion: `Horas adicionales de soporte/incidencias (${monthLabel}) · Consumidas ${summary.horasComputables.toFixed(2)} h vs ${summary.horasIncluidas.toFixed(2)} h incl.`,
          cantidad: summary.horasExcedidas,
          pvpunitario: summary.tarifaHoraExtra,
          coste: 0,
          iva: 21,
        });
      }

      if (lines.length === 0) {
        res.status(400).json({
          error: 'Este cliente no tiene horas excedidas ni cuota mensual activa para facturar en este mes.',
        });
        return;
      }

      const created = createDocumentTransaction({
        modulo: 'sales',
        tipodoc: 'Factura',
        codserie: 'A',
        codsujeto: codcliente,
        operacion: 'NONE',
        observaciones: `Cierre mantenimiento ${monthLabel} · ${summary.incidentsCount} incidencias registradas`,
        lines,
      });

      const nowIso = new Date().toISOString();
      db.prepare(
        `INSERT INTO informes_mantenimiento (
          codcliente, mes, horas_incluidas, horas_computables, horas_excedidas, importe_exceso,
          estado_envio, fecha_envio, codigo_factura_exceso, observaciones_cierre, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'Borrador', '', ?, '', ?)
        ON CONFLICT(codcliente, mes) DO UPDATE SET
          horas_incluidas = excluded.horas_incluidas,
          horas_computables = excluded.horas_computables,
          horas_excedidas = excluded.horas_excedidas,
          importe_exceso = excluded.importe_exceso,
          codigo_factura_exceso = excluded.codigo_factura_exceso,
          updated_at = excluded.updated_at`
      ).run(
        codcliente,
        mes,
        summary.horasIncluidas,
        summary.horasComputables,
        summary.horasExcedidas,
        summary.importeExceso,
        created.codigo,
        nowIso
      );

      try {
        await archiveErpDocumentPdfToTeleDisco(bridgeDeps, created.iddoc);
      } catch {
        // Non-fatal
      }

      addLog('audit', 'notice', `Factura ${created.codigo} generada por cierre/exceso de mantenimiento ${mes} (${clientEntry.nombre}).`);
      res.status(201).json({ ok: true, codigo: created.codigo, total: created.total });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'No se pudo generar la factura.' });
    }
  });

  router.post('/maintenance/reports/archive-teledisco', requireErpAuth, async (req, res) => {
    try {
      const codcliente = String(req.body?.codcliente || '').trim();
      const mes = String(req.body?.mes || '').trim();
      const observacionesCierre = String(req.body?.observaciones_cierre || '').trim();
      if (!codcliente || !/^\d{4}-\d{2}$/.test(mes)) {
        res.status(400).json({ error: 'Cliente y mes (YYYY-MM) son obligatorios.' });
        return;
      }
      const archived = await archiveMaintenanceReportToTeleDisco(bridgeDeps, {
        codcliente,
        mes,
        observacionesCierre,
      });
      res.json({ ok: true, ...archived });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error archivando informe en TeleDisco.' });
    }
  });

  router.post('/kaia/seed-catalog', requireErpAuth, (_req, res) => {
    db.exec('BEGIN');
    try {
      const count = seedKaiaCatalogProducts();
      db.exec('COMMIT');
      addLog('app', 'notice', `Tarifas Grupo KAIA (${count} conceptos) sincronizadas en catálogo.`);
      res.json({ ok: true, synced: count });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error sincronizando tarifas.' });
    }
  });

  deps.app.use('/api/erp', router);

  // API v3 compatibility endpoint (accepts API Key, ERP Bearer or active TeleDisco session)
  deps.app.get('/api/v3/:resource', (req, res) => {
    const token = String(req.headers.token || req.headers['x-auth-token'] || '');
    const authHeader = String(req.headers.authorization || '');
    let ok = deps.isAuthenticated();
    if (!ok && token) {
      const keyRow = db.prepare('SELECT id FROM api_keys WHERE apikey = ? AND enabled = 1').get(token);
      ok = Boolean(keyRow);
    } else if (!ok && authHeader.startsWith('Bearer ')) {
      ok = Boolean(verifySessionToken(authHeader.slice(7).trim()));
    }
    if (!ok) {
      res.status(401).json({ error: 'API v3 requiere sesión válida, Token (API Key) o Bearer.' });
      return;
    }

    const allowed: Record<string, string> = {
      clientes: 'SELECT * FROM clientes ORDER BY codcliente ASC',
      proveedores: 'SELECT * FROM proveedores ORDER BY codproveedor ASC',
      productos: 'SELECT * FROM productos ORDER BY idproducto ASC',
      facturaclientes: "SELECT * FROM documentos WHERE modulo = 'sales' AND tipodoc = 'Factura' ORDER BY iddoc DESC",
      facturaproveedores: "SELECT * FROM documentos WHERE modulo = 'purchase' AND tipodoc = 'Factura' ORDER BY iddoc DESC",
      reciboclientes: "SELECT * FROM recibos WHERE modulo = 'sales' ORDER BY idrecibo DESC",
      asientos: 'SELECT * FROM asientos ORDER BY idasiento DESC',
    };

    const query = allowed[req.params.resource];
    if (!query) {
      res.status(404).json({ error: 'Recurso API v3 no encontrado.', available: Object.keys(allowed) });
      return;
    }
    res.json(db.prepare(query).all());
  });
}

function computeDomainSummary(row: Record<string, unknown>, today: string) {
  const costeCompra = fsRound(Number(row.coste_compra || 0), 2);
  const precioCliente = fsRound(Number(row.precio_cliente || 0), 2);
  const margenEuro = fsRound(precioCliente - costeCompra, 2);
  const margenPct = precioCliente > 0 ? fsRound((margenEuro / precioCliente) * 100, 1) : 0;
  const fechaRenovacion = String(row.fecha_renovacion || today);
  const refMs = Date.parse(`${today}T00:00:00Z`);
  const renMs = Date.parse(`${fechaRenovacion}T00:00:00Z`);
  const daysUntilRenewal =
    Number.isFinite(refMs) && Number.isFinite(renMs) ? Math.round((renMs - refMs) / 86400000) : 0;
  const renewalStatus =
    daysUntilRenewal < 0 ? 'Vencido' : daysUntilRenewal <= 30 ? 'Proximo' : 'Al dia';

  return { margenEuro, margenPct, daysUntilRenewal, renewalStatus };
}
