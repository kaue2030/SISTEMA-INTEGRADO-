import { useMemo, useState } from 'react';
import { Download, FileText, FolderOpen, UploadCloud, X } from 'lucide-react';
import { api } from '../../api/client';
import {
  computeInvoiceTemplateSummary,
  downloadDocumentPdf,
  type PdfDocumentInput,
} from '../../utils/invoicePdf';

export interface ErpCompanyContext {
  nombre: string;
  nombrecorto?: string;
  cifnif: string;
  regimeniva: string;
  codpais: string;
  ciudad?: string;
  email?: string;
  telefono?: string;
}

export interface ErpInvoiceProfileContext {
  bankHolder: string;
  bankName: string;
  bankIban: string;
  bankAlias: string;
  studioWeb: string;
  studioHandle: string;
}

export interface EnrichedInvoiceDocument {
  iddoc: number;
  modulo: 'sales' | 'purchase';
  tipodoc: 'Presupuesto' | 'Pedido' | 'Albaran' | 'Factura';
  codigo: string;
  codserie: 'A' | 'R';
  fecha: string;
  codsujeto: string;
  nombre_sujeto: string;
  cifnif: string;
  regimen_sujeto?: string;
  operacion: string;
  codpago: string;
  paymentDesc?: string;
  neto: number;
  totaliva: number;
  totalrecargo: number;
  totalirpf: number;
  totalsuplidos?: number;
  total: number;
  editable?: number;
  pagada?: number;
  idasiento?: number | null;
  observaciones?: string;
  lines: {
    idlinea?: number;
    referencia: string;
    descripcion: string;
    cantidad: number;
    pvpunitario: number;
    dtopor?: number;
    iva: number;
    pvptotal: number;
  }[];
  receipts?: {
    idrecibo?: number;
    numero: number;
    importe: number;
    fecha?: string;
    vencimiento: string;
    pagado: number;
    fechapago?: string | null;
  }[];
}

export function toPdfDocumentInput(
  doc: EnrichedInvoiceDocument,
  company?: ErpCompanyContext,
  invoiceProfile?: ErpInvoiceProfileContext
): PdfDocumentInput {
  const isSales = doc.modulo === 'sales';
  return {
    codigo: doc.codigo,
    tipodoc: doc.tipodoc,
    modulo: doc.modulo,
    codserie: doc.codserie,
    fecha: doc.fecha,
    codpago: doc.codpago,
    paymentDesc: doc.paymentDesc,
    operacion: doc.operacion,
    editable: doc.editable,
    subjectLabel: isSales ? 'Cliente' : 'Proveedor',
    nombre_sujeto: doc.nombre_sujeto,
    cifnif: doc.cifnif,
    regimenSujeto: doc.regimen_sujeto,
    companyName: company?.nombre,
    companyShort: company?.nombrecorto,
    companyCif: company?.cifnif,
    companyRegimen: company?.regimeniva,
    companyCity: company?.ciudad,
    companyCountry: company?.codpais,
    companyEmail: company?.email,
    companyPhone: company?.telefono,
    idasiento: doc.idasiento,
    pagada: doc.pagada,
    invoiceProfile,
    neto: doc.neto,
    totaliva: doc.totaliva,
    totalrecargo: doc.totalrecargo,
    totalirpf: doc.totalirpf,
    totalsuplidos: doc.totalsuplidos,
    total: doc.total,
    observaciones: doc.observaciones,
    lines: doc.lines,
    receipts: doc.receipts,
  };
}

export default function InvoiceTemplateModal({
  doc,
  company,
  invoiceProfile,
  onClose,
  onArchived,
  onOpenExplorer,
  onStatusMessage,
}: {
  doc: EnrichedInvoiceDocument | null;
  company?: ErpCompanyContext;
  invoiceProfile?: ErpInvoiceProfileContext;
  onClose: () => void;
  onArchived?: (virtualPath: string) => void | Promise<void>;
  onOpenExplorer?: (virtualPath: string) => void;
  onStatusMessage?: (msg: string) => void;
}) {
  const [pdfNotice, setPdfNotice] = useState('');
  const [archiving, setArchiving] = useState(false);
  const [archivedPath, setArchivedPath] = useState<string | null>(null);

  const pdfInput = useMemo(
    () => (doc ? toPdfDocumentInput(doc, company, invoiceProfile) : null),
    [doc, company, invoiceProfile]
  );

  const summary = useMemo(
    () => (pdfInput ? computeInvoiceTemplateSummary(pdfInput) : null),
    [pdfInput]
  );

  if (!doc || !pdfInput || !summary) {
    return null;
  }

  const companyName = pdfInput.companyName || 'FacturaScripts ERP';
  const companyCif = pdfInput.companyCif || 'B12345674';
  const companyRegimen = pdfInput.companyRegimen || 'General';
  const companyPhone = pdfInput.companyPhone || '910 000 000';
  const topTitle = summary.topDocTitle;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Plantilla ${summary.docDisplayLabel} ${doc.codigo}`}
      className="fixed inset-0 z-50 bg-[#000000]/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
    >
      <div className="bg-[#E9E9E9] border border-[#08080A] rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Modal toolbar */}
        <div className="px-5 py-3.5 bg-[#000000] text-white flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-4 h-4 text-white shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold truncate">
                Plantilla {summary.docDisplayLabel} · {doc.codigo}
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={archiving}
              onClick={async () => {
                setArchiving(true);
                try {
                  const res = await api.erp.archiveDocumentToTeleDisco(doc.iddoc);
                  setArchivedPath(res.virtualPath);
                  const msg = `PDF archivado en Central Nube: ${res.virtualPath}`;
                  setPdfNotice(msg);
                  onStatusMessage?.(msg);
                  await onArchived?.(res.virtualPath);
                } catch (err) {
                  setPdfNotice(
                    err instanceof Error ? err.message : 'No se pudo archivar el PDF en Central Nube.'
                  );
                } finally {
                  setArchiving(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#1A1A1E] text-white border border-white/15 hover:bg-[#27272D] disabled:opacity-50 rounded-xl whitespace-nowrap shrink-0 transition-colors"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              {archiving ? 'Archivando...' : 'Archivar PDF en Central Nube'}
            </button>
            {archivedPath && onOpenExplorer && (
              <button
                type="button"
                onClick={() => {
                  const parentDir = archivedPath.slice(0, archivedPath.lastIndexOf('/')) || '/GroupKaia';
                  onOpenExplorer(parentDir);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#000000] text-white border border-white/25 hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap shrink-0 transition-colors"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Abrir carpeta
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                downloadDocumentPdf(pdfInput);
                setPdfNotice(`PDF ${doc.codigo}.pdf generado y descargado con la plantilla oficial.`);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#FFFFFF] text-[#08080A] hover:bg-[#E9E9E9] rounded-xl whitespace-nowrap shrink-0 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Descargar PDF
            </button>
            <button
              type="button"
              aria-label="Cerrar vista previa"
              onClick={() => {
                setPdfNotice('');
                setArchivedPath(null);
                onClose();
              }}
              className="p-1.5 text-[#A1A1AA] hover:text-white rounded-lg transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable A4 sheet container */}
        <div className="overflow-y-auto p-4 sm:p-6 space-y-4">
          {pdfNotice && (
            <div className="p-3 text-xs font-medium text-[#08080A] bg-[#DCDCE0] border border-[#D4D4DA] rounded-2xl">
              {pdfNotice}
            </div>
          )}

          {/* Paper Sheet matching Factura_ONZE_Illustrator_e0db1a04.pdf */}
          <div className="bg-white text-[#111111] border border-[#D5D3D3] p-6 sm:p-10 shadow-sm space-y-7">
            {/* 1. Top utility strip */}
            <div className="grid grid-cols-3 items-center text-[11px] font-mono uppercase tracking-[0.06em]">
              <div className="font-bold text-[#111111] truncate">{companyName}</div>
              <div className="text-center text-[#6E7174]">{topTitle}</div>
              <div className="text-right text-[#6E7174]">01 / 01</div>
            </div>

            {/* 2. Studio Logo (solo Ventas) + Location */}
            <div className={`flex items-start gap-4 ${summary.isPurchase ? 'justify-end' : 'justify-between'}`}>
              {!summary.isPurchase && (
                <div className="w-52 h-12 overflow-hidden flex items-center justify-start bg-white">
                  <img
                    src="/assets/aistudio/Logotipo_minimalista_KAIA_Grupo__1__905d9ec3.png"
                    alt="KAIA Grupo"
                    className="w-full h-full object-cover object-[50.9%_48%] scale-[1.24] origin-[50.9%_48%] invert select-none pointer-events-none"
                  />
                </div>
              )}
              <div className="text-[11px] font-mono font-semibold uppercase tracking-[0.06em] text-[#6E7174]">
                {summary.studioLocation}
              </div>
            </div>

            {/* 3. Hero Title + Hairline N° / FECHA / VENCE */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-end">
              <div className="md:col-span-7">
                <h4 className="text-3xl sm:text-[40px] font-bold tracking-[-0.03em] leading-[0.96] text-[#111111]">
                  {summary.heroTitleLine1}
                  <br />
                  {summary.heroTitleLine2}
                </h4>
              </div>
              <div className="md:col-span-5 space-y-2">
                <div className="flex items-baseline justify-between gap-3 pb-1.5 border-b border-[#D5D3D3]">
                  <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#6E7174]">N°</span>
                  <span className="text-sm font-mono font-bold tabular-nums text-[#111111]">{doc.codigo}</span>
                </div>
                <div className="flex items-baseline justify-between gap-3 pb-1.5 border-b border-[#D5D3D3]">
                  <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#6E7174]">FECHA</span>
                  <span className="text-sm font-mono font-bold tabular-nums text-[#111111]">
                    {summary.formattedFecha}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-3 pb-1.5 border-b border-[#D5D3D3]">
                  <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#6E7174]">
                    {summary.dateThirdLabel}
                  </span>
                  <span className="text-sm font-mono font-bold tabular-nums text-[#111111]">
                    {summary.formattedVence}
                  </span>
                </div>
              </div>
            </div>

            {/* 4. Three Gray Metadata Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              <div className="bg-[#F4F4F4] p-4 space-y-1">
                <div className="text-[10px] font-mono font-bold uppercase tracking-[0.08em] text-[#6E7174]">
                  {pdfInput.subjectLabel.toUpperCase()}
                </div>
                <div className="text-xs font-bold text-[#111111]">{doc.nombre_sujeto}</div>
                <div className="text-xs text-[#232323] font-mono">CIF / NIF {doc.cifnif || '—'}</div>
                <div className="text-xs text-[#6E7174]">Régimen {doc.regimen_sujeto || 'General'}</div>
              </div>

              <div className="bg-[#F4F4F4] p-4 space-y-1">
                <div className="text-[10px] font-mono font-bold uppercase tracking-[0.08em] text-[#6E7174]">
                  {summary.projectCardLabel}
                </div>
                <div className="text-xs font-bold text-[#111111]">{summary.projectName}</div>
                <div className="text-xs text-[#232323] font-mono">
                  {summary.docDisplayLabel} {doc.codigo} · Serie {doc.codserie}
                </div>
                <div className="text-xs text-[#6E7174]">
                  {doc.paymentDesc || doc.codpago} · {summary.operacionLabel}
                </div>
              </div>

              <div className="bg-[#F4F4F4] p-4 space-y-1">
                <div className="text-[10px] font-mono font-bold uppercase tracking-[0.08em] text-[#6E7174]">
                  {summary.issuerCardLabel}
                </div>
                <div className="text-xs font-bold text-[#111111]">{companyName}</div>
                <div className="text-xs text-[#232323] font-mono">CIF / NIF {companyCif}</div>
                <div className="text-xs text-[#6E7174]">Régimen {companyRegimen}</div>
              </div>
            </div>

            {/* 5. Clean 5-Column Hairline Items Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#111111] text-[10px] font-mono font-semibold uppercase tracking-[0.08em] text-[#6E7174]">
                    <th className="py-2 pr-3">CONCEPTO</th>
                    <th className="py-2 px-3">DETALLE</th>
                    <th className="py-2 px-3 text-right">CANT.</th>
                    <th className="py-2 px-3 text-right">PRECIO</th>
                    <th className="py-2 pl-3 text-right">SUBTOTAL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E5E5] text-xs">
                  {doc.lines.map((l, idx) => (
                    <tr key={l.idlinea ?? `${l.referencia}-${idx}`}>
                      <td className="py-3 pr-3 font-semibold text-[#111111] whitespace-nowrap">
                        {l.referencia || 'SERVICIO'}
                      </td>
                      <td className="py-3 px-3 text-[#232323]">
                        <span>{l.descripcion || '—'}</span>
                        <span className="text-[#6E7174] font-mono text-[11px]">
                          {l.dtopor && l.dtopor > 0 ? ` · Dto ${l.dtopor}%` : ''} (IVA {l.iva}%)
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#232323]">{l.cantidad}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#232323]">
                        {Number(l.pvpunitario).toFixed(2)} €
                      </td>
                      <td className="py-3 pl-3 text-right font-mono tabular-nums font-semibold text-[#111111]">
                        {Number(l.pvptotal).toFixed(2)} €
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* 6. Lower Split: Contextual Conditions + Totals & Solid Black Hero Box */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start pt-1">
              <div className="md:col-span-6 space-y-2.5">
                <div className="text-[10px] font-mono font-bold uppercase tracking-[0.08em] text-[#111111]">
                  {summary.leftSectionTitle}
                </div>
                <dl className="space-y-1.5 text-xs">
                  {summary.leftSectionRows.map(([label, value]) => (
                    <div key={label} className="grid grid-cols-12 gap-2">
                      <dt className="col-span-4 text-[10px] font-mono uppercase tracking-[0.06em] text-[#6E7174]">
                        {label}
                      </dt>
                      <dd className="col-span-8 text-[#111111] font-mono break-all">{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="md:col-span-6 space-y-3">
                <dl className="space-y-1.5 text-xs tabular-nums">
                  <div className="flex justify-between">
                    <dt className="text-[#6E7174]">Subtotal (Base imponible)</dt>
                    <dd className="font-mono text-[#111111]">{doc.neto.toFixed(2)} €</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#6E7174]">{summary.taxLabel}</dt>
                    <dd className="font-mono text-[#111111]">
                      {summary.taxNetAmount < 0 ? '-' : ''}
                      {Math.abs(summary.taxNetAmount).toFixed(2)} €
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#6E7174]">{summary.totalDocLabel}</dt>
                    <dd className="font-mono font-semibold text-[#111111]">{doc.total.toFixed(2)} €</dd>
                  </div>
                  {summary.isInvoice ? (
                    <div className="flex justify-between">
                      <dt className="text-[#6E7174]">Pagos recibidos</dt>
                      <dd className="font-mono text-[#111111]">- {summary.paidAmount.toFixed(2)} €</dd>
                    </div>
                  ) : (
                    <div className="flex justify-between">
                      <dt className="text-[#6E7174]">{summary.statusRowLabel}</dt>
                      <dd className="font-medium text-[#111111]">{summary.statusRowValue}</dd>
                    </div>
                  )}
                </dl>

                <div className="bg-[#111111] text-white p-4">
                  <div className="text-[10px] font-mono font-semibold uppercase tracking-[0.12em] text-[#D4D4D4]">
                    {summary.heroBoxLabel}
                  </div>
                  <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-right mt-1">
                    {summary.heroBoxAmount.toFixed(2)} €
                  </div>
                </div>
              </div>
            </div>

            {/* 7. Bottom Solid Rule + Fiscal/Scope Reference & Payment History/Conditions */}
            <div className="border-t border-[#111111] pt-4 grid grid-cols-1 md:grid-cols-12 gap-6 text-xs">
              <div className="md:col-span-6 space-y-1">
                <div className="text-[10px] font-mono font-bold uppercase tracking-[0.08em] text-[#111111]">
                  {summary.bottomLeftTitle}
                </div>
                <div className="text-[#525252] font-mono">{summary.bottomLeftLine1}</div>
                <div className="text-[#525252]">{summary.bottomLeftLine2}</div>
              </div>

              <div className="md:col-span-6 space-y-1">
                <div className="text-[10px] font-mono font-bold uppercase tracking-[0.08em] text-[#111111]">
                  {summary.bottomRightTitle}
                </div>
                {summary.bottomRightLines.map((line, idx) => (
                  <div key={idx} className="text-[#525252] font-mono">
                    {line}
                  </div>
                ))}
              </div>
            </div>

            {/* 8. Footer Note & Contact Strip */}
            <div className="pt-2 space-y-3 text-[11px] text-[#6E7174]">
              <p>{summary.footerNote}</p>
              <div className="flex flex-wrap items-center gap-4 font-mono">
                <span>[{summary.studioWeb}]</span>
                <span>[{summary.studioHandle}]</span>
                <span>[{companyPhone}]</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
