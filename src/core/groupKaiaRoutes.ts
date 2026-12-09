import fs from 'node:fs';
import express, { Express, Request, Response } from 'express';
import {
  applyTestDataAction,
  buildProjectDriveRoot,
  buildProjectFileDrivePath,
  buildProjectSectionDrivePath,
  calculateQuoteTotals,
  commitKaiaImport,
  formatSizeDisplay,
  GROUPKAIA_DOC_ROOT,
  KAIA_PROJECT_SECTIONS,
  KaiaAccessEntry,
  KaiaFinanceRecord,
  KaiaPersistedState,
  KaiaProject,
  KaiaProspectLead,
  KaiaProspectStatus,
  KaiaQuoteInput,
  KaiaQuoteRecord,
  KaiaSectionName,
  previewKaiaImport,
  sanitizePathSegment,
  todayIsoLocal,
  toggleFinancePayment,
  updateFinanceDetails,
  upsertQuoteProjectAndFinance,
} from './groupKaiaEngine';
import { GroupKaiaStore } from './groupKaiaStore';
import { LogLevel, VirtualFile, VirtualFolder } from './types';
import type { KaiaContractKind } from '../utils/contractPdf';
import {
  buildInvoicePdfBytes,
  buildKaiaQuotePdfDocumentInput,
} from '../utils/invoicePdf';
import {
  generateDocumentationContractToTeleDisco,
  listGroupKaiaDocumentationTree,
  syncGroupKaiaDocumentationToDrive,
  type DocumentManagerDeps,
} from '../server/documentManager';

export interface GroupKaiaRouteDeps {
  app: Express;
  kaiaStore: GroupKaiaStore;
  isAuthenticated: () => boolean;
  ensureTelegramReady: () => Promise<boolean>;
  getFile: (virtualPath: string) => VirtualFile | undefined;
  listChildren: (folderPath: string) => { folders: VirtualFolder[]; files: VirtualFile[] };
  storeUploadedFile: (virtualPath: string, buf: Buffer, contentType: string) => Promise<VirtualFile>;
  ensureDriveFolder: (folderPath: string) => void;
  deleteVirtualDriveFile: (virtualPath: string) => void;
  trashVirtualDriveFile?: (virtualPath: string) => void;
  safePublishIndexSnapshot: () => Promise<void>;
  safePublishKaiaSnapshot: (state: KaiaPersistedState) => Promise<void>;
  getConnectionContext: () => {
    storageMode: 'demo' | 'telegram';
    driveLetter: string;
    mounted: boolean;
    accountName: string | null;
  };
  addLog: (level: LogLevel, source: string, message: string) => void;
  onQuoteSaved?: (payload: {
    input: KaiaQuoteInput;
    project: KaiaProject;
    quote: KaiaQuoteRecord;
    lead?: KaiaProspectLead;
    codcliente?: string;
  }) => { iddoc: number; codigo: string; codcliente: string } | null;
  onFinanceSaved?: (finance: KaiaFinanceRecord, project?: KaiaProject) => void;
  onPaymentToggled?: (clienteId: string, index: number, paid: boolean) => void;
  onSyncDriveErp?: (state: KaiaPersistedState) => void;
  onSyncAllErpFolders?: () => Promise<{ clientsFiled: number; docsArchived: number }>;
}

const VALID_STATUSES = new Set<KaiaProspectStatus>([
  'sin_contactar',
  'contactado',
  'interesado',
  'presupuesto_enviado',
  'cliente',
  'descartado',
]);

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

export function syncKaiaProjectFoldersToDrive(
  project: KaiaProject,
  ensureDriveFolder: (folderPath: string) => void
): void {
  ensureDriveFolder('/GroupKaia');
  ensureDriveFolder('/GroupKaia/Clientes');
  ensureDriveFolder(buildProjectDriveRoot(project.nombre));
  for (const section of KAIA_PROJECT_SECTIONS) {
    ensureDriveFolder(buildProjectSectionDrivePath(project.nombre, section));
  }
}

export function registerGroupKaiaRoutes(deps: GroupKaiaRouteDeps): void {
  const {
    app,
    kaiaStore,
    isAuthenticated,
    getFile,
    listChildren,
    storeUploadedFile,
    ensureDriveFolder,
    deleteVirtualDriveFile,
    safePublishIndexSnapshot,
    safePublishKaiaSnapshot,
    getConnectionContext,
    addLog,
  } = deps;

  const docDeps: DocumentManagerDeps = {
    kaiaStore,
    getFile,
    listChildren,
    ensureDriveFolder,
    storeUploadedFile,
    deleteVirtualDriveFile,
    safePublishIndexSnapshot,
    safePublishKaiaSnapshot,
    getStorageMode: () => getConnectionContext().storageMode,
    addTeleDiscoLog: addLog,
  };

  const router = express.Router();

  router.use((req: Request, res: Response, next) => {
    if (!isAuthenticated()) {
      res.status(401).json({ error: 'Conecte o TeleDisco antes de acessar o GroupKaia.' });
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD' && !isAllowedOrigin(req)) {
      res.status(403).json({ error: 'Origem da requisição não autorizada.' });
      return;
    }
    next();
  });

  const buildPayload = () => {
    const state = kaiaStore.loadState();
    const ctx = getConnectionContext();
    return {
      ...state,
      connection: {
        storageMode: ctx.storageMode,
        driveLetter: ctx.driveLetter,
        mounted: ctx.mounted,
        accountName: ctx.accountName,
        telegramSynced: ctx.storageMode === 'telegram',
      },
    };
  };

  router.get('/state', (_req, res) => {
    res.json(buildPayload());
  });

  router.patch('/leads/:id/status', express.json({ limit: '64kb' }), async (req, res) => {
    try {
      const id = String(req.params.id || '').trim();
      const status = String(req.body?.estado || '').trim() as KaiaProspectStatus;
      if (!VALID_STATUSES.has(status)) {
        res.status(400).json({ error: 'Estado de prospección no válido.' });
        return;
      }
      const current = kaiaStore.loadState();
      const idx = current.leads.findIndex((l) => l.id === id);
      if (idx < 0) {
        res.status(404).json({ error: 'Negocio no encontrado.' });
        return;
      }
      const nextLeads = current.leads.map((l, i) => (i === idx ? { ...l, estado: status } : l));
      const saved = kaiaStore.saveState({
        ...current,
        revision: current.revision + 1,
        leads: nextLeads,
      });
      void safePublishKaiaSnapshot(saved);
      res.json({ ok: true, lead: nextLeads[idx], state: buildPayload() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error al guardar estado.' });
    }
  });

  router.post('/import/preview', express.json({ limit: '16mb' }), (req, res) => {
    try {
      const current = kaiaStore.loadState();
      const preview = previewKaiaImport(current.leads, req.body);
      res.json({
        totalRead: preview.totalRead,
        newCount: preview.newLeads.length,
        updatedCount: preview.updatedLeads.length,
        unchangedCount: preview.unchangedCount,
        skippedInvalidCount: preview.skippedInvalidCount,
        ambiguousMatches: preview.ambiguousMatches.slice(0, 30),
        newPreview: preview.newLeads.slice(0, 30).map((l) => ({
          id: l.id,
          nombre: l.nombre,
          zona: l.zona,
          prioridad: l.prioridad,
        })),
        updatedPreview: preview.updatedLeads.slice(0, 30),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'JSON no válido.' });
    }
  });

  router.post('/import/commit', express.json({ limit: '16mb' }), async (req, res) => {
    try {
      const current = kaiaStore.loadState();
      const result = commitKaiaImport(current.leads, req.body);
      const saved = kaiaStore.saveState({
        ...current,
        revision: current.revision + 1,
        leads: result.leads,
      });
      addLog(
        LogLevel.Info,
        'GroupKaia',
        `Importación aplicada: ${result.preview.newLeads.length} nuevos, ${result.preview.updatedLeads.length} actualizados.`
      );
      await safePublishKaiaSnapshot(saved);
      res.json({
        ok: true,
        totalRead: result.preview.totalRead,
        newCount: result.preview.newLeads.length,
        updatedCount: result.preview.updatedLeads.length,
        unchangedCount: result.preview.unchangedCount,
        totalFinal: saved.leads.length,
        ambiguousMatches: result.preview.ambiguousMatches.slice(0, 30),
        newPreview: result.preview.newLeads.slice(0, 30).map((l) => ({
          id: l.id,
          nombre: l.nombre,
          zona: l.zona,
          prioridad: l.prioridad,
        })),
        updatedPreview: result.preview.updatedLeads.slice(0, 30),
        state: buildPayload(),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error al importar.' });
    }
  });

  router.post('/projects', express.json({ limit: '4mb' }), async (req, res) => {
    try {
      const input = req.body?.input as KaiaQuoteInput | undefined;
      if (!input || typeof input !== 'object' || !String(input.cliente || '').trim()) {
        res.status(400).json({ error: 'Falta el nombre del cliente / empresa.' });
        return;
      }

      const current = kaiaStore.loadState();
      const clientName = input.cliente.trim();
      const num =
        String(input.numpres || '').trim() ||
        `P-${new Date().getFullYear()}-${String(current.quoteCounter || 1).padStart(3, '0')}`;
      const normalizedInput: KaiaQuoteInput = {
        ...input,
        cliente: clientName,
        numpres: num,
        fecha: String(input.fecha || '').trim() || todayIsoLocal(),
      };

      const totals = calculateQuoteTotals(normalizedInput);
      const pdfDocInput = buildKaiaQuotePdfDocumentInput(normalizedInput, totals, {
        codigoOverride: num,
      });
      const pdfBytes = buildInvoicePdfBytes(pdfDocInput);

      const safePdfName = `Presupuesto-${sanitizePathSegment(num, 'presupuesto')}.pdf`;
      const pdfPath = buildProjectFileDrivePath(clientName, 'Presupuesto', safePdfName);

      // Ensure TeleDisco Virtual Drive folders exist before uploading archive PDF
      ensureDriveFolder('/GroupKaia');
      ensureDriveFolder('/GroupKaia/Clientes');
      ensureDriveFolder(buildProjectDriveRoot(clientName));
      for (const section of KAIA_PROJECT_SECTIONS) {
        ensureDriveFolder(buildProjectSectionDrivePath(clientName, section));
      }

      const pdfBuf = Buffer.from(pdfBytes);

      // Store real PDF directly into TeleDisco Virtual Drive (and Telegram when connected)
      await storeUploadedFile(pdfPath, pdfBuf, 'application/pdf');

      const result = upsertQuoteProjectAndFinance(current, normalizedInput, {
        pdfPath,
        pdfSize: pdfBuf.length,
      });

      const saved = kaiaStore.saveState(result.nextState);

      let erpDoc: { iddoc: number; codigo: string; codcliente: string } | null = null;
      if (deps.onQuoteSaved) {
        try {
          const matchedLead = result.project.potencialId
            ? saved.leads.find((l) => l.id === result.project.potencialId)
            : undefined;
          erpDoc = deps.onQuoteSaved({
            input: result.quote.input,
            project: result.project,
            quote: result.quote,
            lead: matchedLead,
            codcliente:
              typeof req.body?.codcliente === 'string' && req.body.codcliente.trim()
                ? req.body.codcliente.trim()
                : undefined,
          });
        } catch (erpErr) {
          addLog(
            LogLevel.Warning,
            'GroupKaia',
            `Presupuesto archivado, pero falló la sincronización ERP: ${erpErr instanceof Error ? erpErr.message : String(erpErr)}`
          );
        }
      }

      await safePublishKaiaSnapshot(saved);
      await safePublishIndexSnapshot();

      addLog(
        LogLevel.Info,
        'GroupKaia',
        `Presupuesto ${result.quote.num} guardado para '${result.project.nombre}' y archivado en PDF en TeleDisco (${pdfPath}).`
      );

      res.status(201).json({
        ok: true,
        project: result.project,
        finance: result.finance,
        quote: result.quote,
        updatedExisting: result.updatedExisting,
        pdfPath,
        erpDoc,
        state: buildPayload(),
      });
    } catch (err) {
      addLog(
        LogLevel.Error,
        'GroupKaia',
        `Error al guardar presupuesto: ${err instanceof Error ? err.message : String(err)}`
      );
      res.status(400).json({
        error:
          err instanceof Error
            ? `No se pudo guardar y archivar en TeleDisco: ${err.message}`
            : 'Error al guardar presupuesto.',
      });
    }
  });

  router.post('/projects/:id/attach-file', express.json({ limit: '256kb' }), async (req, res) => {
    try {
      const projectId = String(req.params.id || '').trim();
      const section = String(req.body?.section || '').trim() as KaiaSectionName;
      const fileName = sanitizePathSegment(String(req.body?.fileName || ''), 'archivo');
      const virtualPath = String(req.body?.virtualPath || '').trim();
      const sizeBytes = Math.max(0, Number(req.body?.sizeBytes) || 0);

      if (!KAIA_PROJECT_SECTIONS.includes(section)) {
        res.status(400).json({ error: `Sección no válida: ${section}` });
        return;
      }
      if (!virtualPath.startsWith('/GroupKaia/')) {
        res.status(400).json({ error: 'Ruta virtual de TeleDisco no válida.' });
        return;
      }

      const current = kaiaStore.loadState();
      const pIdx = current.projects.findIndex((p) => p.id === projectId);
      if (pIdx < 0) {
        res.status(404).json({ error: 'Proyecto no encontrado.' });
        return;
      }

      const nowDate = new Date().toLocaleDateString('es-ES');
      const targetProj = current.projects[pIdx];
      syncKaiaProjectFoldersToDrive(targetProj, ensureDriveFolder);

      const currentSec = targetProj.carpeta[section] ?? { desc: '', archivos: [] };
      const nextFiles = currentSec.archivos.filter((f) => f.name !== fileName);
      nextFiles.push({
        name: fileName,
        sizeText: formatSizeDisplay(sizeBytes),
        sizeBytes,
        dateText: nowDate,
        virtualPath,
        syncedToTelegram: getConnectionContext().storageMode === 'telegram',
      });
      nextFiles.sort((a, b) => a.name.localeCompare(b.name));

      const nextProjects = current.projects.map((p, idx) =>
        idx === pIdx
          ? {
              ...p,
              carpeta: {
                ...p.carpeta,
                [section]: {
                  ...currentSec,
                  archivos: nextFiles,
                },
              },
            }
          : p
      );

      const saved = kaiaStore.saveState({
        ...current,
        revision: current.revision + 1,
        projects: nextProjects,
      });

      await safePublishKaiaSnapshot(saved);
      await safePublishIndexSnapshot();

      addLog(
        LogLevel.Info,
        'GroupKaia',
        `Archivo '${fileName}' guardado en '${targetProj.nombre} / ${section}' (TeleDisco Drive).`
      );

      res.json({ ok: true, project: nextProjects[pIdx], state: buildPayload() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error al registrar archivo.' });
    }
  });

  router.delete('/projects/:id/files', express.json({ limit: '128kb' }), async (req, res) => {
    try {
      const projectId = String(req.params.id || '').trim();
      const section = String(req.body?.section || '').trim() as KaiaSectionName;
      const fileName = String(req.body?.fileName || '').trim();
      if (!KAIA_PROJECT_SECTIONS.includes(section) || !fileName) {
        res.status(400).json({ error: 'Parámetros de archivo inválidos.' });
        return;
      }

      const current = kaiaStore.loadState();
      const pIdx = current.projects.findIndex((p) => p.id === projectId);
      if (pIdx < 0) {
        res.status(404).json({ error: 'Proyecto no encontrado.' });
        return;
      }

      const targetProj = current.projects[pIdx];
      const targetSec = targetProj.carpeta[section];
      const existing = targetSec?.archivos.find((a) => a.name === fileName);
      if (!existing) {
        res.status(404).json({ error: 'Archivo no encontrado en la carpeta.' });
        return;
      }

      if (existing.virtualPath) {
        deleteVirtualDriveFile(existing.virtualPath);
      }

      const nextProjects = current.projects.map((p, idx) =>
        idx === pIdx
          ? {
              ...p,
              carpeta: {
                ...p.carpeta,
                [section]: {
                  ...targetSec,
                  archivos: targetSec.archivos.filter((a) => a.name !== fileName),
                },
              },
            }
          : p
      );

      const saved = kaiaStore.saveState({
        ...current,
        revision: current.revision + 1,
        projects: nextProjects,
      });

      await safePublishKaiaSnapshot(saved);
      await safePublishIndexSnapshot();

      addLog(
        LogLevel.Info,
        'GroupKaia',
        `Archivo '${fileName}' movido a la Papelera Segura de TeleDisco.`
      );
      res.json({ ok: true, state: buildPayload() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error al eliminar archivo.' });
    }
  });

  router.post('/projects/sync-drive', async (_req, res) => {
    try {
      const current = kaiaStore.loadState();
      ensureDriveFolder('/GroupKaia');
      ensureDriveFolder('/GroupKaia/Clientes');
      ensureDriveFolder('/GroupKaia/Prospeccion');

      for (const proj of current.projects) {
        syncKaiaProjectFoldersToDrive(proj, ensureDriveFolder);
      }

      const pdfPath = kaiaStore.getGuidePdfPath();
      if (fs.existsSync(pdfPath)) {
        const pdfBuf = fs.readFileSync(pdfPath);
        await storeUploadedFile(
          '/GroupKaia/Prospeccion/KAIA_Prospeccion_Comunidad_Madrid_2026-11-25.pdf',
          pdfBuf,
          'application/pdf'
        );
      }

      if (deps.onSyncDriveErp) {
        try {
          deps.onSyncDriveErp(current);
        } catch {
          // Non-fatal
        }
      }

      if (deps.onSyncAllErpFolders) {
        try {
          await deps.onSyncAllErpFolders();
        } catch {
          // Non-fatal
        }
      }

      try {
        await syncGroupKaiaDocumentationToDrive(docDeps);
      } catch {
        // Non-fatal
      }

      const refreshed = kaiaStore.loadState();
      await safePublishKaiaSnapshot(refreshed);
      await safePublishIndexSnapshot();

      addLog(
        LogLevel.Info,
        'GroupKaia',
        `Carpetas de GroupKaia y Documentación sincronizadas en TeleDisco (${refreshed.projects.length} proyectos).`
      );
      res.json({ ok: true, state: buildPayload() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error al sincronizar con TeleDisco.' });
    }
  });

  router.get('/documentation', async (_req, res) => {
    try {
      let folders = listGroupKaiaDocumentationTree(docDeps);
      const totalFiles = folders.reduce((sum, f) => sum + f.files.length, 0);
      if (totalFiles === 0) {
        const synced = await syncGroupKaiaDocumentationToDrive(docDeps);
        folders = synced.folders;
      }
      res.json({
        ok: true,
        rootPath: GROUPKAIA_DOC_ROOT,
        folders,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error cargando documentación.' });
    }
  });

  router.post('/documentation/sync', express.json({ limit: '64kb' }), async (req, res) => {
    try {
      const result = await syncGroupKaiaDocumentationToDrive(docDeps, {
        forceOverwrite: Boolean(req.body?.forceOverwrite),
      });
      res.json({
        ok: true,
        rootPath: GROUPKAIA_DOC_ROOT,
        createdCount: result.createdCount,
        folders: result.folders,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error sincronizando documentación.' });
    }
  });

  router.post('/documentation/contracts', express.json({ limit: '256kb' }), async (req, res) => {
    try {
      const b = req.body as Record<string, unknown>;
      const title = String(b.title || '').trim();
      const rawKind = String(b.kind || 'custom').trim() as KaiaContractKind;
      const allowedKinds: KaiaContractKind[] = ['servicios-web', 'anexo-anticipo', 'mantenimiento-mrr', 'nda', 'custom'];
      const kind: KaiaContractKind = allowedKinds.includes(rawKind) ? rawKind : 'custom';
      if (!title && kind === 'custom') {
        res.status(400).json({ error: 'Indica un título para el documento o contrato.' });
        return;
      }
      const created = await generateDocumentationContractToTeleDisco(docDeps, {
        folderPath: typeof b.folderPath === 'string' ? b.folderPath : undefined,
        kind,
        title: title || 'Documento Grupo KAIA',
        clientName: typeof b.clientName === 'string' ? b.clientName : undefined,
        scopeSummary: typeof b.scopeSummary === 'string' ? b.scopeSummary : undefined,
        amountEur: b.amountEur !== undefined && b.amountEur !== '' ? Number(b.amountEur) : undefined,
        paymentTerms: typeof b.paymentTerms === 'string' ? b.paymentTerms : undefined,
        durationLabel: typeof b.durationLabel === 'string' ? b.durationLabel : undefined,
      });
      res.status(201).json({
        ok: true,
        ...created,
        folders: listGroupKaiaDocumentationTree(docDeps),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error generando documento PDF.' });
    }
  });

  router.delete('/documentation/file', express.json({ limit: '64kb' }), async (req, res) => {
    try {
      const virtualPath = String(req.body?.virtualPath || '').trim();
      if (!virtualPath.startsWith(`${GROUPKAIA_DOC_ROOT}/`)) {
        res.status(400).json({ error: 'Ruta de documentación inválida.' });
        return;
      }
      (deps.trashVirtualDriveFile || deleteVirtualDriveFile)(virtualPath);
      await safePublishIndexSnapshot();
      res.json({
        ok: true,
        folders: listGroupKaiaDocumentationTree(docDeps),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error eliminando archivo.' });
    }
  });

  router.post('/finances/:clienteId/pagos/:index/toggle', async (req, res) => {
    try {
      const clienteId = String(req.params.clienteId || '').trim();
      const idx = Number.parseInt(String(req.params.index || ''), 10);
      const current = kaiaStore.loadState();
      const target = current.finances.find((f) => f.cliente_id === clienteId);
      if (!target || !Number.isInteger(idx) || idx < 0 || idx >= target.pagos.length) {
        res.status(404).json({ error: 'Registro de pago no encontrado.' });
        return;
      }

      const nextFinances = toggleFinancePayment(current.finances, clienteId, idx);
      const saved = kaiaStore.saveState({
        ...current,
        revision: current.revision + 1,
        finances: nextFinances,
      });
      const updatedFin = saved.finances.find((f) => f.cliente_id === clienteId);
      if (deps.onPaymentToggled && updatedFin?.pagos[idx]) {
        try {
          deps.onPaymentToggled(clienteId, idx, updatedFin.pagos[idx].estado === 'pagado');
        } catch {
          // Non-fatal
        }
      }
      void safePublishKaiaSnapshot(saved);
      res.json({ ok: true, state: buildPayload() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error al actualizar pago.' });
    }
  });

  router.put('/finances/:clienteId', express.json({ limit: '512kb' }), async (req, res) => {
    try {
      const clienteId = String(req.params.clienteId || '').trim();
      const current = kaiaStore.loadState();
      const existingFin = current.finances.some((f) => f.cliente_id === clienteId);
      const matchingProject = current.projects.find((p) => p.id === clienteId);
      if (!existingFin && !matchingProject) {
        res.status(404).json({ error: 'Registro financiero no encontrado.' });
        return;
      }

      const baseFinances: KaiaFinanceRecord[] = existingFin
        ? current.finances
        : [
            ...current.finances,
            {
              cliente_id: matchingProject!.id,
              nombre: matchingProject!.nombre,
              dominio_nombre: '',
              _test: matchingProject!._test,
              pagos: [],
              dominio: {
                proveedor: '',
                coste_anual: 0,
                compra: todayIsoLocal(),
                renovacion: todayIsoLocal(),
              },
              hosting: {
                proveedor: '',
                plan: '',
                coste_anual: 0,
                compra: todayIsoLocal(),
                renovacion: todayIsoLocal(),
              },
              accesos: [],
            },
          ];

      const patch = {
        dominio_nombre: typeof req.body?.dominio_nombre === 'string' ? req.body.dominio_nombre : undefined,
        dominio:
          req.body?.dominio && typeof req.body.dominio === 'object'
            ? (req.body.dominio as Partial<KaiaFinanceRecord['dominio']>)
            : undefined,
        hosting:
          req.body?.hosting && typeof req.body.hosting === 'object'
            ? (req.body.hosting as Partial<KaiaFinanceRecord['hosting']>)
            : undefined,
        accesos: Array.isArray(req.body?.accesos)
          ? (req.body.accesos as KaiaAccessEntry[])
          : undefined,
      };

      const nextFinances = updateFinanceDetails(baseFinances, clienteId, patch);
      const saved = kaiaStore.saveState({
        ...current,
        revision: current.revision + 1,
        finances: nextFinances,
      });
      if (deps.onFinanceSaved) {
        const updatedFin = saved.finances.find((f) => f.cliente_id === clienteId);
        const proj = saved.projects.find((p) => p.id === clienteId);
        if (updatedFin) {
          try {
            deps.onFinanceSaved(updatedFin, proj);
          } catch {
            // Non-fatal
          }
        }
      }
      await safePublishKaiaSnapshot(saved);
      addLog(
        LogLevel.Info,
        'GroupKaia',
        `Datos financieros y accesos cifrados actualizados para '${clienteId}'.`
      );
      res.json({ ok: true, state: buildPayload() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error al guardar finanzas.' });
    }
  });

  router.put('/profile', express.json({ limit: '128kb' }), async (req, res) => {
    try {
      const current = kaiaStore.loadState();
      const nextProfile = {
        estudio: String(req.body?.estudio ?? current.profile.estudio).trim() || 'Estudio Web Madrid',
        tunombre:
          String(req.body?.tunombre ?? current.profile.tunombre).trim() ||
          'GroupKaia — Diseño y Webs',
        tucontacto: String(req.body?.tucontacto ?? current.profile.tucontacto).trim(),
        tarifa: Math.max(0, Number(req.body?.tarifa ?? current.profile.tarifa) || 0),
        iva: Math.max(0, Number(req.body?.iva ?? current.profile.iva) || 0),
      };

      const saved = kaiaStore.saveState({
        ...current,
        revision: current.revision + 1,
        profile: nextProfile,
      });
      void safePublishKaiaSnapshot(saved);
      res.json({ ok: true, state: buildPayload() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error al guardar perfil.' });
    }
  });

  router.post('/testdata', express.json({ limit: '64kb' }), async (req, res) => {
    try {
      const action = req.body?.action === 'quitar' ? 'quitar' : 'cargar';
      const current = kaiaStore.loadState();
      const result = applyTestDataAction(current, action);
      if (action === 'cargar') {
        const testProj = result.nextState.projects.find((p) => p._test);
        if (testProj) syncKaiaProjectFoldersToDrive(testProj, ensureDriveFolder);
      }
      const saved = kaiaStore.saveState(result.nextState);
      await safePublishKaiaSnapshot(saved);
      await safePublishIndexSnapshot();
      res.json({ ok: true, testActive: result.testActive, state: buildPayload() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error en datos de prueba.' });
    }
  });

  router.get('/backup', (_req, res) => {
    const state = kaiaStore.loadState();
    const fileName = `groupkaia-respaldo-${todayIsoLocal()}.json`;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(JSON.stringify(state, null, 2));
  });

  router.post('/backup', express.json({ limit: '24mb' }), async (req, res) => {
    try {
      const payload = req.body as Partial<KaiaPersistedState> | null;
      if (!payload || !Array.isArray(payload.leads) || !Array.isArray(payload.projects)) {
        res.status(400).json({ error: 'El archivo no tiene un formato de respaldo GroupKaia válido.' });
        return;
      }
      const current = kaiaStore.loadState();
      const restored: KaiaPersistedState = {
        schemaVersion: 1,
        revision: Math.max(current.revision + 1, Number(payload.revision) || 1),
        updatedAtUtc: new Date().toISOString(),
        leads: payload.leads,
        projects: payload.projects,
        finances: Array.isArray(payload.finances) ? payload.finances : [],
        quotes: Array.isArray(payload.quotes) ? payload.quotes : [],
        profile: { ...current.profile, ...(payload.profile || {}) },
        quoteCounter:
          Number.isFinite(payload.quoteCounter) && (payload.quoteCounter ?? 0) > 0
            ? Number(payload.quoteCounter)
            : current.quoteCounter,
      };
      for (const proj of restored.projects) {
        syncKaiaProjectFoldersToDrive(proj, ensureDriveFolder);
      }
      const saved = kaiaStore.saveState(restored);
      await safePublishKaiaSnapshot(saved);
      await safePublishIndexSnapshot();
      addLog(
        LogLevel.Info,
        'GroupKaia',
        `Copia de seguridad restaurada: ${saved.leads.length} negocios, ${saved.projects.length} proyectos.`
      );
      res.json({ ok: true, state: buildPayload() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error al restaurar copia.' });
    }
  });

  router.get('/guide-pdf', (req, res) => {
    const pdfPath = kaiaStore.getGuidePdfPath();
    if (!fs.existsSync(pdfPath)) {
      res.status(404).json({ error: 'PDF de guía no encontrado.' });
      return;
    }
    const stat = fs.statSync(pdfPath);
    const total = stat.size;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Accept-Ranges', 'bytes');
    const disp =
      req.query.download === '1'
        ? 'attachment; filename="KAIA_Prospeccion_Comunidad_Madrid_2026-11-25.pdf"'
        : 'inline; filename="KAIA_Prospeccion_Comunidad_Madrid_2026-11-25.pdf"';
    res.setHeader('Content-Disposition', disp);

    const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d+)-(\d*)$/.exec(range.trim());
      if (!m) {
        res.setHeader('Content-Range', `bytes */${total}`);
        res.status(416).end();
        return;
      }
      const start = Number(m[1]);
      const rawEnd = m[2] ? Number(m[2]) : total - 1;
      const end = Math.min(rawEnd, total - 1, start + 8 * 1024 * 1024 - 1);
      if (start >= total || start > end) {
        res.setHeader('Content-Range', `bytes */${total}`);
        res.status(416).end();
        return;
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', String(end - start + 1));
      fs.createReadStream(pdfPath, { start, end }).pipe(res);
      return;
    }

    res.setHeader('Content-Length', String(total));
    fs.createReadStream(pdfPath).pipe(res);
  });

  app.use('/api/groupkaia', router);
}
