import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  calculateQuoteTotals,
  DEFAULT_KAIA_PROFILE,
  upsertQuoteProjectAndFinance,
  type KaiaPersistedState,
  type KaiaQuoteInput,
} from '../core/groupKaiaEngine.ts';
import { buildInvoicePdfBytes } from '../utils/invoicePdf.ts';

test('ERP auto-install, unified KAIA Presupuesto sync, Factura stitching, domain & receipt sync', async () => {
  const origCwd = process.cwd();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'erp-int-test-'));
  process.chdir(tmpDir);

  try {
    const dbMod = await import('./db.ts');
    const erpSvc = await import('./erpService.ts');
    const bridge = await import('./kaiaErpBridge.ts');

    // 1. Auto-install should bootstrap ERP transparently without duplicate wizard blocking
    const installedNow = dbMod.ensureErpAutoInstalled();
    assert.equal(installedNow, true);
    assert.equal(dbMod.isInstalled(), true);
    // Re-running should remain idempotent
    const installedAgain = dbMod.ensureErpAutoInstalled();
    assert.equal(installedAgain, false);
    const company = erpSvc.getCompanyRow();
    assert.equal(company.nombre, 'GroupKaia — Estudio Web Madrid');

    // 2. Sync a unified Ficha KAIA Presupuesto into Contabilidad SQLite
    const initialState: KaiaPersistedState = {
      schemaVersion: 1,
      revision: 1,
      updatedAtUtc: '2026-12-08T10:00:00.000Z',
      leads: [],
      projects: [],
      finances: [],
      quotes: [],
      profile: { ...DEFAULT_KAIA_PROFILE },
      quoteCounter: 99,
    };

    const quoteInput: KaiaQuoteInput = {
      tunombre: DEFAULT_KAIA_PROFILE.tunombre,
      tucontacto: DEFAULT_KAIA_PROFILE.tucontacto,
      tarifa: 50,
      iva: 21,
      cliente: 'Cafetería Sol',
      sector: 'Hostelería',
      objetivo: 'Reservas online y carta QR',
      tipo: 'Web corporativa WordPress (4–6 páginas)',
      numpres: 'PRES-2026-099',
      fecha: '2026-12-08',
      validez: 30,
      plazo: '2–3 semanas',
      mostrarHoras: 'si',
      descuentoPct: 10,
      bonos: ['Revisión gratuita a los 30 días'],
      bonoOtro: '',
      paginas: 'Inicio, Carta, Reservas, Contacto',
      funciones: 'Formulario de reservas + mapa',
      incluye: 'Diseño responsive y SEO básico',
      noincluye: 'Fotografía presencial',
      pago: '50% inicio, 50% entrega',
      adicional: '',
      notas: 'Cliente referido',
      services: [
        { id: 'srv-1', name: 'Diseño UI + Maquetación WordPress', desc: '4 páginas', checked: true, hours: 10 },
        { id: 'srv-2', name: 'SEO técnico inicial', desc: 'Schema y metadatos', checked: true, hours: 2 },
      ],
      extras: [{ id: 'ext-1', name: 'Módulo de reservas', checked: true, price: 120 }],
    };

    const { project, finance, quote } = upsertQuoteProjectAndFinance(
      initialState,
      quoteInput,
      {
        pdfPath: '/GroupKaia/Clientes/Cafetería Sol/Presupuesto/Presupuesto-PRES-2026-099.pdf',
        pdfSize: 4096,
      },
      new Date('2026-12-08T10:00:00.000Z')
    );
    const kaiaTotals = calculateQuoteTotals(quoteInput);

    const firstSync = bridge.syncKaiaQuoteToErp({ input: quoteInput, project, quote });
    assert.ok(firstSync);
    assert.ok(firstSync.codigo.startsWith('P'));

    const docRow = dbMod.db
      .prepare('SELECT * FROM documentos WHERE iddoc = ?')
      .get(firstSync.iddoc) as Record<string, unknown>;
    assert.equal(String(docRow.tipodoc), 'Presupuesto');
    assert.equal(String(docRow.kaia_quote_num), 'PRES-2026-099');
    assert.equal(Number(docRow.neto), kaiaTotals.baseImponible);
    assert.equal(Number(docRow.totaliva), kaiaTotals.iva);
    assert.equal(Number(docRow.total), kaiaTotals.total);

    // 3. Idempotent update on re-save (no duplicate Presupuesto row)
    const updatedInput: KaiaQuoteInput = {
      ...quoteInput,
      extras: [{ id: 'ext-1', name: 'Módulo de reservas', checked: true, price: 200 }],
    };
    const updatedTotals = calculateQuoteTotals(updatedInput);
    const secondSync = bridge.syncKaiaQuoteToErp({
      input: updatedInput,
      project,
      quote,
      codcliente: firstSync.codcliente,
    });
    assert.ok(secondSync);
    assert.equal(secondSync.iddoc, firstSync.iddoc);
    const countQuotes = dbMod.db
      .prepare("SELECT COUNT(*) AS cnt FROM documentos WHERE kaia_quote_num = 'PRES-2026-099'")
      .get() as { cnt: number };
    assert.equal(Number(countQuotes.cnt), 1);
    const updatedDocRow = dbMod.db
      .prepare('SELECT total FROM documentos WHERE iddoc = ?')
      .get(firstSync.iddoc) as { total: number };
    assert.equal(Number(updatedDocRow.total), updatedTotals.total);

    // 4. Stitch unified Presupuesto -> Factura and verify balanced PGC journal + PDF generation
    const stitched = erpSvc.stitchDocumentToNextStage(firstSync.iddoc, 'Factura');
    assert.ok(stitched.codigo.startsWith('FAC'));

    const invoiceRow = dbMod.db
      .prepare('SELECT * FROM documentos WHERE iddoc = ?')
      .get(stitched.iddoc) as Record<string, unknown>;
    assert.equal(String(invoiceRow.tipodoc), 'Factura');
    assert.ok(Number(invoiceRow.idasiento) > 0);

    const sums = dbMod.db
      .prepare('SELECT ROUND(SUM(debe), 2) AS d, ROUND(SUM(haber), 2) AS h FROM partidas WHERE idasiento = ?')
      .get(Number(invoiceRow.idasiento)) as { d: number; h: number };
    assert.equal(sums.d, sums.h);

    const enriched = erpSvc.enrichDocuments([invoiceRow])[0] as Record<string, unknown>;
    const pdfBytes = buildInvoicePdfBytes({
      codigo: String(enriched.codigo),
      tipodoc: String(enriched.tipodoc),
      modulo: 'sales',
      codserie: String(enriched.codserie),
      fecha: String(enriched.fecha),
      codpago: String(enriched.codpago),
      paymentDesc: String(enriched.paymentDesc || 'Transferencia'),
      operacion: String(enriched.operacion),
      editable: Number(enriched.editable),
      subjectLabel: 'Cliente',
      nombre_sujeto: String(enriched.nombre_sujeto),
      cifnif: String(enriched.cifnif),
      companyName: company.nombre,
      companyCif: company.cifnif,
      companyRegimen: company.regimeniva,
      companyCountry: company.codpais,
      neto: Number(enriched.neto),
      totaliva: Number(enriched.totaliva),
      totalrecargo: Number(enriched.totalrecargo),
      totalirpf: Number(enriched.totalirpf),
      total: Number(enriched.total),
      lines: (enriched.lines as Array<Record<string, unknown>>).map((l) => ({
        referencia: String(l.referencia),
        descripcion: String(l.descripcion),
        cantidad: Number(l.cantidad),
        pvpunitario: Number(l.pvpunitario),
        dtopor: Number(l.dtopor || 0),
        iva: Number(l.iva || 21),
        pvptotal: Number(l.pvptotal),
      })),
    });
    assert.ok(Buffer.from(pdfBytes).subarray(0, 5).toString('utf8') === '%PDF-');

    // 5. Sync finance domain & payment state into Contabilidad SQLite
    bridge.syncKaiaFinanceDomainToErp(
      {
        ...finance,
        dominio_nombre: 'cafeteriasol.es',
        dominio: {
          ...finance.dominio,
          proveedor: 'DonDominio',
          compra: '2026-12-01',
          renovacion: '2027-12-01',
          coste_anual: 14.95,
        },
        hosting: {
          ...finance.hosting,
          plan: 'WordPress NVMe',
          proveedor: 'Raiola',
          coste_anual: 89,
        },
      },
      project
    );
    const domainRow = dbMod.db
      .prepare("SELECT * FROM dominios_hosting WHERE dominio = 'cafeteriasol.es'")
      .get() as Record<string, unknown>;
    assert.ok(domainRow);
    assert.equal(String(domainRow.tipo), 'Pack');

    bridge.syncKaiaPaymentToErpReceipt(project.id, 0, true);
    const recRow = dbMod.db
      .prepare('SELECT pagado FROM recibos WHERE iddoc = ? AND numero = 1')
      .get(stitched.iddoc) as { pagado: number };
    assert.equal(Number(recRow.pagado), 1);

    // 6. Test automated TeleDisco filing for all ERP doc types + GroupKaia Documentation + Contracts
    const { PersistentSessionStore } = await import('../core/sessionStore.ts');
    const { GroupKaiaStore } = await import('../core/groupKaiaStore.ts');
    const { HybridChunkStorage, VirtualIndexEngine } = await import('../core/virtualIndex.ts');
    const docMgr = await import('./documentManager.ts');

    const sessionStore = new PersistentSessionStore({ dataDir: tmpDir, secret: 'int-test-secret' });
    const kaiaStore = new GroupKaiaStore(sessionStore);
    const chunkStorage = new HybridChunkStorage(path.join(tmpDir, 'chunks'));
    const indexEngine = new VirtualIndexEngine(chunkStorage);

    const deps = {
      kaiaStore,
      getFile: (vp: string) => indexEngine.getFile(vp) ?? undefined,
      listChildren: (fp: string) => indexEngine.listChildren(fp),
      ensureDriveFolder: (fp: string) => {
        if (!indexEngine.getFolder(fp)) {
          indexEngine.createFolder(fp);
        }
      },
      storeUploadedFile: async (vp: string, buf: Buffer, contentType: string) =>
        indexEngine.putFileFromBuffer(vp, buf, contentType, 512 * 1024),
      deleteVirtualDriveFile: (vp: string) => {
        indexEngine.deletePermanently(vp);
      },
      safePublishIndexSnapshot: async () => {},
      safePublishKaiaSnapshot: async () => {},
      getStorageMode: () => 'demo' as const,
    };

    // Seed /GroupKaia/Documentacion
    const docSync = await docMgr.syncGroupKaiaDocumentationToDrive(deps);
    assert.ok(docSync.createdCount >= 9);
    const listedDocs = docMgr.listGroupKaiaDocumentationTree(deps);
    assert.equal(listedDocs.length, 6);
    assert.ok(listedDocs.every((f) => f.files.length >= 1));

    // Create Albaran & Purchase linked to client and backfill all into TeleDisco
    const custRow = dbMod.db
      .prepare('SELECT codcliente FROM clientes WHERE kaia_project_id = ?')
      .get(project.id) as { codcliente: string };
    assert.ok(custRow);

    const albDoc = erpSvc.createDocumentTransaction({
      modulo: 'sales',
      tipodoc: 'Albaran',
      codserie: 'A',
      codsujeto: custRow.codcliente,
      operacion: 'NONE',
      codpago: 'TRANS',
      lines: [{ referencia: 'ENT', descripcion: 'Entrega piloto', cantidad: 1, pvpunitario: 0, iva: 21 }],
    });

    const supRow = dbMod.db.prepare('SELECT codproveedor FROM proveedores LIMIT 1').get() as
      | { codproveedor: string }
      | undefined;
    let codprov = supRow?.codproveedor;
    if (!codprov) {
      codprov = 'PRV9999';
      dbMod.db
        .prepare(
          "INSERT INTO proveedores (codproveedor, nombre, cifnif, regimeniva, codpago, email, telefono, ciudad) VALUES (?, 'Hosting Sol SL', 'B99887766', 'General', 'TRANS', 'hola@hostingsol.es', '600000000', 'Madrid')"
        )
        .run(codprov);
    }

    const buyDoc = erpSvc.createDocumentTransaction({
      modulo: 'purchase',
      tipodoc: 'Factura',
      codserie: 'A',
      codsujeto: codprov,
      codclienteRelacionado: custRow.codcliente,
      operacion: 'NONE',
      codpago: 'TRANS',
      lines: [{ referencia: 'DOM', descripcion: 'Dominio anual', cantidad: 1, pvpunitario: 15, iva: 21 }],
    });

    const backfill = await bridge.syncAllErpClientsAndDocsToTeleDisco(deps);
    assert.ok(backfill.clientsFiled >= 1);
    assert.ok(backfill.docsArchived >= 4); // Presupuesto + Factura + Albaran + linked Compra

    const tree = docMgr.listClientDriveTree(deps, project.nombre, project);
    assert.equal(tree.folders.length, 9);

    const facturaSec = tree.folders.find((s) => s.section === 'Factura')!;
    const presSec = tree.folders.find((s) => s.section === 'Presupuesto')!;
    const albSec = tree.folders.find((s) => s.section === 'Pedidos y Albaranes')!;
    const compSec = tree.folders.find((s) => s.section === 'Compras y Proveedores')!;

    assert.ok(facturaSec.files.some((f) => f.name.includes(stitched.codigo)));
    assert.ok(presSec.files.some((f) => f.name.includes(firstSync.codigo)));
    assert.ok(albSec.files.some((f) => f.name.includes(albDoc.codigo)));
    assert.ok(compSec.files.some((f) => f.name.includes(buyDoc.codigo)));

    // Generate client contract PDF directly into Contratos folder
    const contractRes = await docMgr.generateClientContractToTeleDisco(deps, {
      codcliente: custRow.codcliente,
      kind: 'servicios-web',
      amountEur: 1200,
    });
    assert.ok(contractRes.virtualPath.includes('/Contratos/'));
    assert.ok(deps.getFile(contractRes.virtualPath));

    dbMod.db.close();
  } finally {
    process.chdir(origCwd);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
