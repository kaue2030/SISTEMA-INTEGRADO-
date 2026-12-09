import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  FolderOpen,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  calculateQuoteTotals,
  formatEur,
  generateNextQuoteNumber,
  KAIA_BONOS_OPTIONS,
  KAIA_PACKAGE_HOURS,
  KaiaProject,
  KaiaQuoteInput,
  KaiaQuoteRecord,
  KaiaStudioProfile,
  roundCents,
} from '../../core/groupKaiaEngine';
import {
  buildKaiaQuotePdfDocumentInput,
  downloadDocumentPdf,
  formatIsoDateDMY,
} from '../../utils/invoicePdf';
import { createInitialQuoteInput } from './kaiaHelpers';

export interface ErpCustomerOption {
  codcliente: string;
  nombre: string;
  cifnif?: string;
  ciudad?: string;
}

interface KaiaPresupuestosTabProps {
  profile: KaiaStudioProfile;
  quoteCounter: number;
  quotes: KaiaQuoteRecord[];
  prefill: {
    potencialId?: string | null;
    projectId?: string | null;
    codcliente?: string;
    cliente?: string;
    sector?: string;
    objetivo?: string;
    nonce: number;
  } | null;
  theme?: 'dark' | 'light';
  erpCustomers?: ErpCustomerOption[];
  onSaveQuote: (
    input: KaiaQuoteInput,
    codcliente?: string
  ) => Promise<{
    project: KaiaProject;
    quote: KaiaQuoteRecord;
    updatedExisting: boolean;
    erpDoc?: { iddoc: number; codigo: string; codcliente: string } | null;
  }>;
  onOpenProjectFolder?: (projectId: string) => void;
  onOpenExplorer?: (virtualPath: string) => void;
  onOpenAccountingDoc?: (codigo: string) => void;
  onOpenContabilidad?: () => void;
}

export function KaiaPresupuestosTab({
  profile,
  quoteCounter,
  quotes,
  prefill,
  theme = 'light',
  erpCustomers,
  onSaveQuote,
  onOpenProjectFolder,
  onOpenExplorer,
  onOpenAccountingDoc,
  onOpenContabilidad,
}: KaiaPresupuestosTabProps) {
  const isLight = theme === 'light';
  const suggestedNum = useMemo(
    () => generateNextQuoteNumber(quoteCounter, quotes).num,
    [quoteCounter, quotes]
  );

  const [selectedCodcliente, setSelectedCodcliente] = useState<string>(prefill?.codcliente || '');
  const [input, setInput] = useState<KaiaQuoteInput>(() =>
    createInitialQuoteInput(profile, suggestedNum, prefill ?? undefined)
  );
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<{
    project: KaiaProject;
    quote: KaiaQuoteRecord;
    updatedExisting: boolean;
    erpDoc?: { iddoc: number; codigo: string; codcliente: string } | null;
  } | null>(null);
  const [newServiceName, setNewServiceName] = useState('');
  const [newServiceHours, setNewServiceHours] = useState('2');

  useEffect(() => {
    if (!prefill) return;
    setSelectedCodcliente(prefill.codcliente || '');
    setInput(createInitialQuoteInput(profile, suggestedNum, prefill));
    setSavedNotice(null);
    setErrorMsg(null);
  }, [prefill?.nonce]);

  const totals = useMemo(() => calculateQuoteTotals(input), [input]);

  const handleApplyPackage = (pkg: 'landing' | 'web' | 'full') => {
    const map = KAIA_PACKAGE_HOURS[pkg];
    setInput((prev) => ({
      ...prev,
      tipo:
        pkg === 'landing'
          ? 'Landing Page Express (1–2 secciones)'
          : pkg === 'web'
            ? 'Web corporativa WordPress (4–6 páginas)'
            : 'Web + Identidad Visual Completa',
      services: prev.services.map((s) =>
        map[s.id] !== undefined ? { ...s, checked: true, hours: map[s.id] } : s
      ),
    }));
  };

  const handleAddCustomService = () => {
    const clean = newServiceName.trim();
    if (!clean) return;
    const hours = Math.max(0.5, Number(newServiceHours) || 1);
    setInput((prev) => ({
      ...prev,
      services: [
        ...prev.services,
        {
          id: `custom-${Date.now()}`,
          name: clean,
          desc: 'Partida adicional personalizada',
          checked: true,
          hours,
        },
      ],
    }));
    setNewServiceName('');
    setNewServiceHours('2');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavedNotice(null);
    if (!input.cliente.trim()) {
      setErrorMsg('Introduce el nombre del cliente o empresa antes de guardar.');
      return;
    }
    setSaving(true);
    try {
      const res = await onSaveQuote(input, selectedCodcliente || undefined);
      setInput((prev) => ({
        ...prev,
        projectId: res.project.id,
        numpres: res.quote.num,
      }));
      setSavedNotice(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo archivar el presupuesto en Central Nube.'
      );
    } finally {
      setSaving(false);
    }
  };

  const activeNumpres = (input.numpres || suggestedNum).trim() || suggestedNum;

  const selectedCustomer = useMemo(
    () => (selectedCodcliente ? erpCustomers?.find((c) => c.codcliente === selectedCodcliente) : undefined),
    [erpCustomers, selectedCodcliente]
  );

  const validUntilIso = useMemo(() => {
    const match = String(input.fecha || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return input.fecha;
    const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    dt.setUTCDate(dt.getUTCDate() + Math.max(1, Number(input.validez) || 30));
    return dt.toISOString().slice(0, 10);
  }, [input.fecha, input.validez]);

  const showHours = input.mostrarHoras === 'si';
  const [emisorNom, emisorSub] = (input.tunombre || 'GroupKaia — Diseño y webs').split('—');
  const contacts = (input.tucontacto || '')
    .split('·')
    .map((c) => c.trim())
    .filter(Boolean);

  const emailContact = contacts.find((c) => c.includes('@')) || 'hola@groupkaia.es';
  const phoneOrCityContact = contacts.find((c) => /\d{5,}/.test(c)) || '910 000 000';
  const studioWeb = emailContact.includes('@') ? emailContact.split('@')[1] || 'groupkaia.com' : 'groupkaia.com';
  const studioHandle = `@${(emisorNom || 'groupkaia').trim().toLowerCase().replace(/[^a-z0-9]/g, '') || 'groupkaia'}`;

  const checkedServices = input.services.filter((s) => s.checked && s.hours > 0);
  const checkedExtras = input.extras.filter((e) => e.checked && e.price > 0);
  const allBonos = [...input.bonos, input.bonoOtro.trim()].filter(Boolean);

  const handleDownloadPdf = () => {
    const pdfDoc = buildKaiaQuotePdfDocumentInput(input, totals, {
      codigoOverride: activeNumpres,
      cifnif: selectedCustomer?.cifnif,
      ciudad: selectedCustomer?.ciudad,
    });
    downloadDocumentPdf(pdfDoc, `Presupuesto-${activeNumpres}.pdf`);
  };

  const cardCls = isLight
    ? 'rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]'
    : 'rounded-xl border border-[#232329] bg-[#111114] p-4';
  const headingCls = isLight
    ? 'text-[13.5px] font-semibold tracking-[-0.01em] text-[#08080A]'
    : 'text-[13px] font-semibold text-[#FAFAFC]';
  const labelCls = isLight
    ? 'block text-[12px] font-medium text-[#52525A]'
    : 'block text-[12px] text-[#9696A2]';
  const inputCls = isLight
    ? 'mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-1.5 text-[13px] text-[#08080A] placeholder:text-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none'
    : 'mt-1 w-full rounded-lg border border-[#26262E] bg-[#08080A] px-3 py-1.5 text-[13px] text-[#FAFAFC] focus:border-[#4C9FFE] focus:outline-none';
  const rowCls = isLight
    ? 'flex items-center justify-between gap-3 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2'
    : 'flex items-center justify-between gap-3 rounded-lg border border-[#1E1E25] bg-[#0A0A0D] px-3 py-2';
  const smallNumInputCls = isLight
    ? 'w-16 rounded-lg border border-[#E6E6EC] bg-[#FFFFFF] px-2 py-1 text-right text-[12.5px] text-[#08080A] tabular-nums focus:border-[#000000] focus:outline-none'
    : 'w-16 rounded border border-[#26262E] bg-[#111114] px-2 py-1 text-right text-[12.5px] text-[#FAFAFC] tabular-nums';
  const extraPriceInputCls = isLight
    ? 'w-20 rounded-lg border border-[#E6E6EC] bg-[#FFFFFF] px-2 py-1 text-right text-[12.5px] text-[#08080A] tabular-nums focus:border-[#000000] focus:outline-none'
    : 'w-20 rounded border border-[#26262E] bg-[#111114] px-2 py-1 text-right text-[12.5px] text-[#FAFAFC] tabular-nums';
  const secondaryBtnCls = isLight
    ? 'rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-2.5 py-1 text-[12px] font-medium text-[#08080A] transition-colors hover:bg-[#E9E9E9]'
    : 'rounded-md border border-[#2A2A34] bg-[#18181B] px-2.5 py-1 text-[12px] text-[#E6E6EC] hover:border-[#4C9FFE]';
  const primaryBtnCls = isLight
    ? 'inline-flex items-center gap-2 rounded-xl bg-[#000000] px-4 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#1A1A1E] disabled:opacity-50 whitespace-nowrap shrink-0'
    : 'inline-flex items-center gap-2 rounded-lg bg-[#43C983] px-4 py-2.5 text-[13px] font-semibold text-[#08080A] hover:bg-[#57D996] disabled:opacity-50 whitespace-nowrap shrink-0';
  const actionBtnSecondaryCls = isLight
    ? 'inline-flex items-center gap-2 rounded-xl border border-[#E6E6EC] bg-[#FFFFFF] px-3.5 py-2.5 text-[13px] font-medium text-[#08080A] transition-colors hover:bg-[#E9E9E9] whitespace-nowrap shrink-0'
    : 'inline-flex items-center gap-2 rounded-lg border border-[#2A2A34] bg-[#141418] px-3.5 py-2.5 text-[13px] font-medium text-[#FAFAFC] hover:border-[#4C9FFE] whitespace-nowrap shrink-0';

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div
          role="alert"
          className={
            isLight
              ? 'rounded-2xl border border-[#08080A] bg-[#000000] px-4 py-3 text-[13px] text-white'
              : 'rounded-xl border border-[#F26D6D]/40 bg-[#F26D6D]/12 px-4 py-3 text-[13px] text-[#FFB8B8]'
          }
        >
          {errorMsg}
        </div>
      )}

      {savedNotice && (
        <div
          className={
            isLight
              ? 'flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#D4D4DA] bg-[#DCDCE0] px-4 py-3 text-[13px] text-[#08080A]'
              : 'flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#43C983]/35 bg-[#43C983]/12 px-4 py-3 text-[13px] text-[#C5F7DC]'
          }
        >
          <div className="flex flex-wrap items-center gap-2">
            <CheckCircle2 className={`h-4 w-4 shrink-0 ${isLight ? 'text-[#000000]' : 'text-[#43C983]'}`} />
            <span>
              Presupuesto <strong>{savedNotice.quote.num}</strong>{' '}
              {savedNotice.updatedExisting ? 'actualizado' : 'archivado'} en{' '}
              <code className="font-mono text-[12px]">{savedNotice.project.virtualFolderPath}/Presupuesto</code>
              {savedNotice.erpDoc?.codigo ? (
                <>
                  {' '}
                  · ERP <strong className="font-mono">{savedNotice.erpDoc.codigo}</strong>
                </>
              ) : null}
              .
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenProjectFolder && (
              <button
                type="button"
                onClick={() => onOpenProjectFolder(savedNotice.project.id)}
                className={
                  isLight
                    ? 'rounded-xl bg-[#000000] px-3 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-[#1A1A1E] whitespace-nowrap shrink-0'
                    : 'rounded-lg bg-[#43C983] px-3 py-1.5 text-[12px] font-semibold text-[#08080A] hover:bg-[#57D996] whitespace-nowrap shrink-0'
                }
              >
                Ver carpeta
              </button>
            )}
            {savedNotice.erpDoc?.codigo && onOpenAccountingDoc && (
              <button
                type="button"
                onClick={() => onOpenAccountingDoc(savedNotice.erpDoc!.codigo)}
                className={
                  isLight
                    ? 'inline-flex items-center gap-1.5 rounded-xl bg-[#000000] px-3 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-[#1A1A1E] whitespace-nowrap shrink-0'
                    : 'inline-flex items-center gap-1.5 rounded-lg border border-[#43C983]/50 px-3 py-1.5 text-[12px] font-medium text-[#FAFAFC] hover:bg-[#43C983]/20 whitespace-nowrap shrink-0'
                }
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Ver documento ERP ({savedNotice.erpDoc.codigo})</span>
              </button>
            )}
            {onOpenExplorer && (
              <button
                type="button"
                onClick={() => onOpenExplorer(`${savedNotice.project.virtualFolderPath}/Presupuesto`)}
                className={
                  isLight
                    ? 'inline-flex items-center gap-1.5 rounded-xl border border-[#D4D4DA] bg-[#FFFFFF] px-3 py-1.5 text-[12px] font-medium text-[#08080A] transition-colors hover:bg-[#E9E9E9] whitespace-nowrap shrink-0'
                    : 'inline-flex items-center gap-1.5 rounded-lg border border-[#43C983]/50 px-3 py-1.5 text-[12px] font-medium text-[#FAFAFC] hover:bg-[#43C983]/20 whitespace-nowrap shrink-0'
                }
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span>Abrir en Explorador</span>
              </button>
            )}
            {onOpenContabilidad && (
              <button
                type="button"
                onClick={onOpenContabilidad}
                className={
                  isLight
                    ? 'inline-flex items-center gap-1.5 rounded-xl border border-[#D4D4DA] bg-[#FFFFFF] px-3 py-1.5 text-[12px] font-medium text-[#08080A] transition-colors hover:bg-[#E9E9E9] whitespace-nowrap shrink-0'
                    : 'inline-flex items-center gap-1.5 rounded-lg border border-[#43C983]/50 px-3 py-1.5 text-[12px] font-medium text-[#FAFAFC] hover:bg-[#43C983]/20 whitespace-nowrap shrink-0'
                }
              >
                <span>Ver en Contabilidad</span>
              </button>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: 8-section Interactive Form */}
        <form
          id="kaia-quote-form"
          onSubmit={handleSubmit}
          className="kaia-no-print space-y-4 xl:col-span-6"
        >
          {/* Quick Presets & Actions */}
          <div className={`flex flex-wrap items-center justify-between gap-2 ${cardCls} p-3.5`}>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`mr-1 text-[12px] font-medium ${isLight ? 'text-[#52525A]' : 'text-[#9696A2]'}`}>
                Plantillas:
              </span>
              <button
                type="button"
                onClick={() => handleApplyPackage('landing')}
                className={secondaryBtnCls}
              >
                Landing
              </button>
              <button
                type="button"
                onClick={() => handleApplyPackage('web')}
                className={secondaryBtnCls}
              >
                Web Corporativa
              </button>
              <button
                type="button"
                onClick={() => handleApplyPackage('full')}
                className={secondaryBtnCls}
              >
                Web + Marca
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setSelectedCodcliente('');
                setInput(createInitialQuoteInput(profile, suggestedNum));
                setSavedNotice(null);
                setErrorMsg(null);
              }}
              className={`inline-flex items-center gap-1.5 text-[12px] transition-colors ${
                isLight ? 'text-[#52525A] hover:text-[#000000]' : 'text-[#9696A2] hover:text-white'
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Nuevo borrador</span>
            </button>
          </div>

          {/* 1. Emisor y tarifas */}
          <section className={`${cardCls} space-y-3`}>
            <h2 className={headingCls}>1. Emisor y tarifas</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className={labelCls}>
                Emisor (Nombre — Subtítulo)
                <input
                  type="text"
                  value={input.tunombre}
                  onChange={(e) => setInput((p) => ({ ...p, tunombre: e.target.value }))}
                  className={inputCls}
                />
              </label>
              <label className={labelCls}>
                Contacto (separado por ·)
                <input
                  type="text"
                  value={input.tucontacto}
                  onChange={(e) => setInput((p) => ({ ...p, tucontacto: e.target.value }))}
                  className={inputCls}
                />
              </label>
              <label className={labelCls}>
                Tarifa por hora (€)
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={input.tarifa}
                  onChange={(e) => setInput((p) => ({ ...p, tarifa: Number(e.target.value) || 0 }))}
                  className={`${inputCls} tabular-nums`}
                />
              </label>
              <label className={labelCls}>
                IVA (%)
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="1"
                  value={input.iva}
                  onChange={(e) => setInput((p) => ({ ...p, iva: Number(e.target.value) || 0 }))}
                  className={`${inputCls} tabular-nums`}
                />
              </label>
            </div>
          </section>

          {/* 2. Cliente y tipo */}
          <section className={`${cardCls} space-y-3`}>
            <h2 className={headingCls}>2. Cliente y proyecto</h2>
            {erpCustomers && erpCustomers.length > 0 && (
              <label className={labelCls}>
                Vincular cliente de Contabilidad (opcional)
                <select
                  value={selectedCodcliente}
                  onChange={(e) => {
                    const code = e.target.value;
                    setSelectedCodcliente(code);
                    const found = erpCustomers.find((c) => c.codcliente === code);
                    if (found) {
                      setInput((p) => ({ ...p, cliente: found.nombre }));
                    }
                  }}
                  className={inputCls}
                >
                  <option value="">Nuevo cliente o libre (sincroniza automáticamente)</option>
                  {erpCustomers.map((c) => (
                    <option key={c.codcliente} value={c.codcliente}>
                      {c.codcliente} · {c.nombre}
                      {c.cifnif ? ` (${c.cifnif})` : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className={labelCls}>
                Cliente / Empresa *
                <input
                  type="text"
                  required
                  value={input.cliente}
                  onChange={(e) => setInput((p) => ({ ...p, cliente: e.target.value }))}
                  placeholder="Ej. Peluquería Velvet"
                  className={inputCls}
                />
              </label>
              <label className={labelCls}>
                Sector
                <input
                  type="text"
                  value={input.sector}
                  onChange={(e) => setInput((p) => ({ ...p, sector: e.target.value }))}
                  placeholder="Ej. Peluquería y estética"
                  className={inputCls}
                />
              </label>
              <label className={`${labelCls} sm:col-span-2`}>
                Objetivo principal
                <input
                  type="text"
                  value={input.objetivo}
                  onChange={(e) => setInput((p) => ({ ...p, objetivo: e.target.value }))}
                  placeholder="Ej. Captar citas locales desde Google Maps"
                  className={inputCls}
                />
              </label>
              <label className={labelCls}>
                Tipo de proyecto
                <input
                  type="text"
                  value={input.tipo}
                  onChange={(e) => setInput((p) => ({ ...p, tipo: e.target.value }))}
                  className={inputCls}
                />
              </label>
              <label className={labelCls}>
                Nº Presupuesto
                <input
                  type="text"
                  value={input.numpres}
                  onChange={(e) => setInput((p) => ({ ...p, numpres: e.target.value }))}
                  placeholder={suggestedNum}
                  className={`${inputCls} font-mono`}
                />
              </label>
              <label className={labelCls}>
                Fecha
                <input
                  type="date"
                  value={input.fecha}
                  onChange={(e) => setInput((p) => ({ ...p, fecha: e.target.value }))}
                  className={inputCls}
                />
              </label>
              <label className={labelCls}>
                Validez (días)
                <input
                  type="number"
                  min={1}
                  value={input.validez}
                  onChange={(e) => setInput((p) => ({ ...p, validez: Number(e.target.value) || 30 }))}
                  className={`${inputCls} tabular-nums`}
                />
              </label>
              <label className={`${labelCls} sm:col-span-2`}>
                Plazo estimado
                <input
                  type="text"
                  value={input.plazo}
                  onChange={(e) => setInput((p) => ({ ...p, plazo: e.target.value }))}
                  className={inputCls}
                />
              </label>
            </div>
          </section>

          {/* 3. Mostrar horas */}
          <section className={`flex flex-wrap items-center justify-between gap-3 ${cardCls} px-4 py-3`}>
            <div>
              <h2 className={headingCls}>3. Desglose de horas en ficha</h2>
              <p className={`text-[11.5px] ${isLight ? 'text-[#52525A]' : 'text-[#9696A2]'}`}>
                Muestra horas y tarifa por hora o solo el importe por partida.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {(['si', 'no'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setInput((p) => ({ ...p, mostrarHoras: opt }))}
                  className={`rounded-xl border px-3 py-1 text-[12px] font-medium transition-colors ${
                    input.mostrarHoras === opt
                      ? isLight
                        ? 'border-[#000000] bg-[#000000] text-white'
                        : 'border-[#FAFAFC] bg-[#FAFAFC] text-[#08080A]'
                      : isLight
                        ? 'border-[#E6E6EC] bg-[#FFFFFF] text-[#52525A] hover:bg-[#E9E9E9]'
                        : 'border-[#26262E] bg-[#08080A] text-[#9696A2]'
                  }`}
                >
                  {opt === 'si' ? 'Mostrar horas' : 'Ocultar horas'}
                </button>
              ))}
            </div>
          </section>

          {/* 4. Servicios base */}
          <section className={`${cardCls} space-y-2.5`}>
            <h2 className={headingCls}>4. Servicios incluidos</h2>
            <div className="space-y-2">
              {input.services.map((srv, idx) => (
                <div key={srv.id} className={rowCls}>
                  <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={srv.checked}
                      onChange={(e) =>
                        setInput((p) => ({
                          ...p,
                          services: p.services.map((item, i) =>
                            i === idx ? { ...item, checked: e.target.checked } : item
                          ),
                        }))
                      }
                      className={`mt-1 ${isLight ? 'accent-[#000000]' : 'accent-[#43C983]'}`}
                    />
                    <div className="min-w-0">
                      <div className={`text-[12.5px] font-medium ${isLight ? 'text-[#08080A]' : 'text-[#FAFAFC]'}`}>
                        {srv.name}
                      </div>
                      {srv.desc && (
                        <div className={`text-[11px] ${isLight ? 'text-[#8C8C96]' : 'text-[#787885]'}`}>
                          {srv.desc}
                        </div>
                      )}
                    </div>
                  </label>
                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      aria-label={`Horas de ${srv.name}`}
                      value={srv.hours}
                      onChange={(e) =>
                        setInput((p) => ({
                          ...p,
                          services: p.services.map((item, i) =>
                            i === idx ? { ...item, hours: Math.max(0, Number(e.target.value) || 0) } : item
                          ),
                        }))
                      }
                      className={smallNumInputCls}
                    />
                    <span className={`text-[11.5px] ${isLight ? 'text-[#8C8C96]' : 'text-[#787885]'}`}>h</span>
                    {srv.id.startsWith('custom-') && (
                      <button
                        type="button"
                        aria-label={`Eliminar ${srv.name}`}
                        onClick={() =>
                          setInput((p) => ({
                            ...p,
                            services: p.services.filter((_, i) => i !== idx),
                          }))
                        }
                        className={isLight ? 'text-[#8C8C96] hover:text-[#000000]' : 'text-[#787885] hover:text-[#F26D6D]'}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <input
                type="text"
                value={newServiceName}
                onChange={(e) => setNewServiceName(e.target.value)}
                placeholder="Añadir partida personalizada..."
                className={`min-w-[180px] flex-1 ${inputCls} mt-0`}
              />
              <input
                type="number"
                min={0.5}
                step="0.5"
                value={newServiceHours}
                onChange={(e) => setNewServiceHours(e.target.value)}
                className={`${smallNumInputCls} py-1.5`}
              />
              <button
                type="button"
                onClick={handleAddCustomService}
                className={`inline-flex items-center gap-1 ${secondaryBtnCls} px-3 py-1.5 font-medium`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Añadir</span>
              </button>
            </div>
          </section>

          {/* 5. Extras */}
          <section className={`${cardCls} space-y-2.5`}>
            <h2 className={headingCls}>5. Extras opcionales (€)</h2>
            <div className="space-y-2">
              {input.extras.map((ex, idx) => (
                <div key={ex.id} className={rowCls}>
                  <label
                    className={`flex flex-1 cursor-pointer items-center gap-2.5 text-[12.5px] ${
                      isLight ? 'text-[#08080A]' : 'text-[#FAFAFC]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={ex.checked}
                      onChange={(e) =>
                        setInput((p) => ({
                          ...p,
                          extras: p.extras.map((item, i) =>
                            i === idx ? { ...item, checked: e.target.checked } : item
                          ),
                        }))
                      }
                      className={isLight ? 'accent-[#000000]' : 'accent-[#43C983]'}
                    />
                    <span>{ex.name}</span>
                  </label>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      type="number"
                      min={0}
                      step="10"
                      aria-label={`Precio de ${ex.name}`}
                      value={ex.price}
                      onChange={(e) =>
                        setInput((p) => ({
                          ...p,
                          extras: p.extras.map((item, i) =>
                            i === idx ? { ...item, price: Math.max(0, Number(e.target.value) || 0) } : item
                          ),
                        }))
                      }
                      className={extraPriceInputCls}
                    />
                    <span className={`text-[11.5px] ${isLight ? 'text-[#8C8C96]' : 'text-[#787885]'}`}>€</span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 6. Descuento y bonos */}
          <section className={`${cardCls} space-y-3`}>
            <div className="flex items-center justify-between gap-3">
              <h2 className={headingCls}>6. Bonos y descuento</h2>
              <label className={`flex items-center gap-2 text-[12px] ${isLight ? 'text-[#52525A]' : 'text-[#9696A2]'}`}>
                <span>Descuento (%)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={input.descuentoPct}
                  onChange={(e) =>
                    setInput((p) => ({
                      ...p,
                      descuentoPct: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                    }))
                  }
                  className={smallNumInputCls}
                />
              </label>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {KAIA_BONOS_OPTIONS.map((bono) => {
                const checked = input.bonos.includes(bono);
                return (
                  <label
                    key={bono}
                    className={`flex cursor-pointer items-center gap-2 text-[12px] ${
                      isLight ? 'text-[#08080A]' : 'text-[#D2D2DC]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setInput((p) => ({
                          ...p,
                          bonos: e.target.checked
                            ? [...p.bonos, bono]
                            : p.bonos.filter((b) => b !== bono),
                        }))
                      }
                      className={isLight ? 'accent-[#000000]' : 'accent-[#43C983]'}
                    />
                    <span>{bono}</span>
                  </label>
                );
              })}
            </div>
            <input
              type="text"
              value={input.bonoOtro}
              onChange={(e) => setInput((p) => ({ ...p, bonoOtro: e.target.value }))}
              placeholder="Otro bono adicional..."
              className={inputCls}
            />
          </section>

          {/* 7 & 8. Alcance + Pago y notas */}
          <section className={`${cardCls} space-y-3`}>
            <h2 className={headingCls}>7. Alcance del proyecto</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className={labelCls}>
                Páginas / secciones
                <textarea
                  rows={3}
                  value={input.paginas}
                  onChange={(e) => setInput((p) => ({ ...p, paginas: e.target.value }))}
                  className={inputCls}
                />
              </label>
              <label className={labelCls}>
                Funciones y detalles
                <textarea
                  rows={3}
                  value={input.funciones}
                  onChange={(e) => setInput((p) => ({ ...p, funciones: e.target.value }))}
                  className={inputCls}
                />
              </label>
              <label className={labelCls}>
                Qué incluye
                <textarea
                  rows={3}
                  value={input.incluye}
                  onChange={(e) => setInput((p) => ({ ...p, incluye: e.target.value }))}
                  className={inputCls}
                />
              </label>
              <label className={labelCls}>
                Qué no incluye
                <textarea
                  rows={3}
                  value={input.noincluye}
                  onChange={(e) => setInput((p) => ({ ...p, noincluye: e.target.value }))}
                  className={inputCls}
                />
              </label>
            </div>
          </section>

          <section className={`${cardCls} space-y-3`}>
            <h2 className={headingCls}>8. Forma de pago y notas</h2>
            <label className={labelCls}>
              Forma de pago
              <textarea
                rows={2}
                value={input.pago}
                onChange={(e) => setInput((p) => ({ ...p, pago: e.target.value }))}
                className={inputCls}
              />
            </label>
            <label className={labelCls}>
              Condiciones adicionales
              <textarea
                rows={2}
                value={input.adicional}
                onChange={(e) => setInput((p) => ({ ...p, adicional: e.target.value }))}
                className={inputCls}
              />
            </label>
            <label className={labelCls}>
              Notas y acuerdos
              <textarea
                rows={2}
                value={input.notas}
                onChange={(e) => setInput((p) => ({ ...p, notas: e.target.value }))}
                placeholder="Acuerdos especiales con el cliente..."
                className={inputCls}
              />
            </label>
          </section>

          {/* Primary Save Action */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button type="submit" disabled={saving} className={primaryBtnCls}>
              <Save className="h-4 w-4" />
              <span>{saving ? 'Guardando en Central Nube...' : 'Guardar presupuesto'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              className={actionBtnSecondaryCls}
            >
              <Download className="h-4 w-4" />
              <span>Descargar PDF</span>
            </button>
          </div>
        </form>

        {/* Right: Live KAIA Ficha Preview (also isolated on @media print) */}
        <div className="xl:col-span-6">
          <div className="sticky top-4">
            <div
              className={`kaia-no-print mb-2.5 flex flex-wrap items-center justify-between gap-2 ${cardCls} px-3.5 py-2.5 text-[12px]`}
            >
              <div className={`flex items-center gap-2 ${isLight ? 'text-[#52525A]' : 'text-[#9696A2]'}`}>
                <span>Ficha KAIA</span>
                <span aria-hidden="true">·</span>
                <strong className={`${isLight ? 'text-[#08080A]' : 'text-[#FAFAFC]'} tabular-nums`}>
                  {formatEur(totals.total, 2)} ({totals.horas} h)
                </strong>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    const formEl = document.getElementById('kaia-quote-form') as HTMLFormElement | null;
                    formEl?.requestSubmit();
                  }}
                  className={
                    isLight
                      ? 'inline-flex items-center gap-1.5 rounded-xl bg-[#000000] px-2.5 py-1 text-[11.5px] font-semibold text-white transition-colors hover:bg-[#1A1A1E] disabled:opacity-50 whitespace-nowrap shrink-0'
                      : 'inline-flex items-center gap-1.5 rounded-md bg-[#43C983] px-2.5 py-1 text-[11.5px] font-semibold text-[#08080A] hover:bg-[#57D996] disabled:opacity-50 whitespace-nowrap shrink-0'
                  }
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{saving ? 'Guardando...' : 'Guardar'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  className={`${secondaryBtnCls} inline-flex items-center gap-1 text-[11.5px] font-medium whitespace-nowrap shrink-0`}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Descargar PDF</span>
                </button>
              </div>
            </div>

            {/* Paper Sheet matching InvoiceTemplateModal / FAC2026A3 */}
            <div className="kaia-print-ficha bg-white text-[#111111] border border-[#D5D3D3] p-6 sm:p-10 shadow-sm space-y-7">
              {/* 1. Top utility strip */}
              <div className="grid grid-cols-[1.2fr_1.4fr_0.5fr] items-center gap-2 text-[10.5px] font-mono uppercase tracking-[0.06em]">
                <div className="font-bold text-[#111111] truncate">
                  {((emisorNom || 'GroupKaia').trim() + (emisorSub ? ` — ${emisorSub.trim()}` : '')).toUpperCase()}
                </div>
                <div className="text-center text-[#6E7174] whitespace-nowrap">PRESUPUESTO DEL PROYECTO</div>
                <div className="text-right text-[#6E7174] whitespace-nowrap">01 / 01</div>
              </div>

              {/* 2. Studio Logo + Location */}
              <div className="flex items-start justify-between gap-4">
                <div className="w-44 h-14 overflow-hidden flex items-center justify-start bg-white">
                  <img
                    src="/assets/aistudio/Logotipo_minimalista_KAIA_Grupo__1__905d9ec3.png"
                    alt="KAIA Grupo"
                    className="w-full h-full object-cover object-center scale-[1.32] origin-center invert select-none pointer-events-none"
                  />
                </div>
                <div className="text-[11px] font-mono font-semibold uppercase tracking-[0.06em] text-[#6E7174] pt-2">
                  MADRID, ESP
                </div>
              </div>

              {/* 3. Hero Title + Hairline N° / FECHA / VÁLIDO HASTA */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-end">
                <div className="md:col-span-7">
                  <h4 className="text-3xl sm:text-[40px] font-bold tracking-[-0.03em] leading-[0.96] text-[#111111]">
                    Presupuesto del
                    <br />
                    proyecto.
                  </h4>
                </div>
                <div className="md:col-span-5 space-y-2">
                  <div className="flex items-baseline justify-between gap-3 pb-1.5 border-b border-[#D5D3D3]">
                    <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#6E7174]">N°</span>
                    <span className="text-sm font-mono font-bold tabular-nums text-[#111111]">{activeNumpres}</span>
                  </div>
                  <div className="flex items-baseline justify-between gap-3 pb-1.5 border-b border-[#D5D3D3]">
                    <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#6E7174]">FECHA</span>
                    <span className="text-sm font-mono font-bold tabular-nums text-[#111111]">
                      {formatIsoDateDMY(input.fecha)}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-3 pb-1.5 border-b border-[#D5D3D3]">
                    <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#6E7174]">
                      VÁLIDO HASTA
                    </span>
                    <span className="text-sm font-mono font-bold tabular-nums text-[#111111]">
                      {formatIsoDateDMY(validUntilIso)}
                    </span>
                  </div>
                </div>
              </div>

              {/* 4. Three Gray Metadata Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <div className="bg-[#F4F4F4] p-4 space-y-1">
                  <div className="text-[10px] font-mono font-bold uppercase tracking-[0.08em] text-[#6E7174]">
                    CLIENTE
                  </div>
                  <div className="text-xs font-bold text-[#111111]">
                    {input.cliente.trim() || 'Nombre del cliente'}
                  </div>
                  <div className="text-xs text-[#232323] font-mono">
                    {selectedCustomer?.cifnif
                      ? `CIF / NIF ${selectedCustomer.cifnif}`
                      : input.sector.trim() || 'Sector por definir'}
                  </div>
                  <div className="text-xs text-[#6E7174]">
                    {input.objetivo.trim() || (input.sector.trim() && selectedCustomer?.cifnif ? input.sector.trim() : 'Propuesta comercial')}
                  </div>
                </div>

                <div className="bg-[#F4F4F4] p-4 space-y-1">
                  <div className="text-[10px] font-mono font-bold uppercase tracking-[0.08em] text-[#6E7174]">
                    PROPUESTA
                  </div>
                  <div className="text-xs font-bold text-[#111111]">
                    {input.tipo.trim() || 'Proyecto digital a medida'}
                  </div>
                  <div className="text-xs text-[#232323] font-mono">
                    Presupuesto {activeNumpres} · Validez {Math.max(1, Number(input.validez) || 30)} días
                  </div>
                  <div className="text-xs text-[#6E7174]">
                    {input.plazo.trim() || 'Plazo según confirmación'}
                  </div>
                </div>

                <div className="bg-[#F4F4F4] p-4 space-y-1">
                  <div className="text-[10px] font-mono font-bold uppercase tracking-[0.08em] text-[#6E7174]">
                    EMITE
                  </div>
                  <div className="text-xs font-bold text-[#111111]">{(emisorNom || 'GroupKaia').trim()}</div>
                  <div className="text-xs text-[#232323] font-mono">{(emisorSub || 'Diseño y Webs').trim()}</div>
                  <div className="text-xs text-[#6E7174]">
                    {contacts.length > 0 ? contacts.join(' · ') : 'Madrid, España'}
                  </div>
                </div>
              </div>

              {/* 5. Clean 5-Column Hairline Items Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#111111] text-[10px] font-mono font-semibold uppercase tracking-[0.08em] text-[#6E7174]">
                      <th className="py-2 pr-2">CONCEPTO</th>
                      <th className="py-2 px-2">DETALLE</th>
                      <th className="py-2 px-2 text-right">{showHours ? 'HORAS' : 'CANT.'}</th>
                      <th className="py-2 px-2 text-right">{showHours ? 'TARIFA' : 'PRECIO'}</th>
                      <th className="py-2 pl-2 text-right">SUBTOTAL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7E5E5] text-xs">
                    {checkedServices.map((s) => {
                      const lineTotal = roundCents(s.hours * (Number(input.tarifa) || 0));
                      return (
                        <tr key={s.id}>
                          <td className="py-3 pr-2 font-semibold text-[#111111] whitespace-nowrap font-mono text-[11px]">
                            SRV-{s.id.toUpperCase().slice(0, 8)}
                          </td>
                          <td className="py-3 px-2 text-[#232323]">
                            <span>{s.name}</span>{' '}
                            <span className="text-[#6E7174] font-mono text-[11px] whitespace-nowrap">
                              (IVA {totals.ivaPct}%)
                            </span>
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums text-[#232323] whitespace-nowrap">
                            {showHours ? `${s.hours} h` : '1'}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums text-[#232323] whitespace-nowrap">
                            {showHours ? `${Number(input.tarifa || 0).toFixed(2)} €/h` : `${lineTotal.toFixed(2)} €`}
                          </td>
                          <td className="py-3 pl-2 text-right font-mono tabular-nums font-semibold text-[#111111] whitespace-nowrap">
                            {lineTotal.toFixed(2)} €
                          </td>
                        </tr>
                      );
                    })}
                    {checkedExtras.map((e, idx) => (
                      <tr key={e.id}>
                        <td className="py-3 pr-2 font-semibold text-[#111111] whitespace-nowrap font-mono text-[11px]">
                          EXT-{String(idx + 1).padStart(2, '0')}
                        </td>
                        <td className="py-3 px-2 text-[#232323]">
                          <span>{e.name}</span>{' '}
                          <span className="text-[#6E7174] font-mono text-[11px] whitespace-nowrap">
                            (IVA {totals.ivaPct}%)
                          </span>
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums text-[#232323]">1</td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums text-[#232323] whitespace-nowrap">
                          {Number(e.price).toFixed(2)} €
                        </td>
                        <td className="py-3 pl-2 text-right font-mono tabular-nums font-semibold text-[#111111] whitespace-nowrap">
                          {Number(e.price).toFixed(2)} €
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* 6. Lower Split: Conditions + Totals & Solid Black Hero Box */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start pt-1">
                <div className="md:col-span-6 space-y-2.5">
                  <div className="text-[10px] font-mono font-bold uppercase tracking-[0.08em] text-[#111111]">
                    CONDICIONES DE LA PROPUESTA
                  </div>
                  <dl className="space-y-1.5 text-[11.5px]">
                    <div className="grid grid-cols-12 gap-2">
                      <dt className="col-span-4 text-[10px] font-mono uppercase tracking-[0.06em] text-[#6E7174]">
                        FORMA PAGO
                      </dt>
                      <dd className="col-span-8 text-[#111111] whitespace-pre-line leading-snug">
                        {input.pago || '40/40/20'}
                      </dd>
                    </div>
                    <div className="grid grid-cols-12 gap-2">
                      <dt className="col-span-4 text-[10px] font-mono uppercase tracking-[0.06em] text-[#6E7174]">
                        VALIDEZ
                      </dt>
                      <dd className="col-span-8 text-[#111111] font-mono">
                        Hasta el {formatIsoDateDMY(validUntilIso)} ({Math.max(1, Number(input.validez) || 30)} días)
                      </dd>
                    </div>
                    {showHours && (
                      <div className="grid grid-cols-12 gap-2">
                        <dt className="col-span-4 text-[10px] font-mono uppercase tracking-[0.06em] text-[#6E7174]">
                          HORAS EST.
                        </dt>
                        <dd className="col-span-8 text-[#111111] font-mono tabular-nums">
                          {totals.horas} h · {Number(input.tarifa || 0).toFixed(2)} €/h
                        </dd>
                      </div>
                    )}
                    {input.adicional.trim() && (
                      <div className="grid grid-cols-12 gap-2">
                        <dt className="col-span-4 text-[10px] font-mono uppercase tracking-[0.06em] text-[#6E7174]">
                          AJUSTES
                        </dt>
                        <dd className="col-span-8 text-[#111111] whitespace-pre-line leading-snug">
                          {input.adicional}
                        </dd>
                      </div>
                    )}
                  </dl>
                </div>

                <div className="md:col-span-6 space-y-3">
                  <dl className="space-y-1.5 text-xs tabular-nums">
                    <div className="flex justify-between">
                      <dt className="text-[#6E7174]">Subtotal (Base imp.)</dt>
                      <dd className="font-mono text-[#111111]">{totals.subtotal.toFixed(2)} €</dd>
                    </div>
                    {totals.descuento > 0 && (
                      <>
                        <div className="flex justify-between">
                          <dt className="text-[#6E7174]">Descuento ({totals.descuentoPct}%)</dt>
                          <dd className="font-mono text-[#111111]">- {totals.descuento.toFixed(2)} €</dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-[#6E7174]">Base imponible</dt>
                          <dd className="font-mono text-[#111111]">{totals.baseImponible.toFixed(2)} €</dd>
                        </div>
                      </>
                    )}
                    <div className="flex justify-between">
                      <dt className="text-[#6E7174]">IVA {totals.ivaPct}%</dt>
                      <dd className="font-mono text-[#111111]">{totals.iva.toFixed(2)} €</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#6E7174]">Total presupuesto</dt>
                      <dd className="font-mono font-semibold text-[#111111]">{totals.total.toFixed(2)} €</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#6E7174]">Estado propuesta</dt>
                      <dd className="font-medium text-[#111111]">Pendiente de aceptación</dd>
                    </div>
                  </dl>

                  <div className="bg-[#111111] text-white p-4">
                    <div className="text-[10px] font-mono font-semibold uppercase tracking-[0.12em] text-[#D4D4D4]">
                      TOTAL PRESUPUESTADO
                    </div>
                    <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-right mt-1">
                      {totals.total.toFixed(2)} €
                    </div>
                  </div>
                </div>
              </div>

              {/* 7. Bottom Solid Rule + Scope & Acceptance */}
              <div className="border-t border-[#111111] pt-4 grid grid-cols-1 md:grid-cols-12 gap-6 text-xs">
                <div className="md:col-span-6 space-y-1.5">
                  <div className="text-[10px] font-mono font-bold uppercase tracking-[0.08em] text-[#111111]">
                    VALIDEZ Y ALCANCE DEL PROYECTO
                  </div>
                  <div className="text-[#525252] font-mono">
                    PRESUPUESTO {activeNumpres} · Válido hasta {formatIsoDateDMY(validUntilIso)}
                  </div>
                  {input.paginas.trim() && (
                    <div className="text-[#525252] whitespace-pre-line">
                      <strong className="text-[#111111]">Páginas:</strong> {input.paginas.split('\n').filter(Boolean).join(' · ')}
                    </div>
                  )}
                  {input.funciones.trim() && (
                    <div className="text-[#525252] whitespace-pre-line">
                      <strong className="text-[#111111]">Funciones:</strong> {input.funciones.split('\n').filter(Boolean).join(' · ')}
                    </div>
                  )}
                  {input.incluye.trim() && (
                    <div className="text-[#525252] whitespace-pre-line">
                      <strong className="text-[#111111]">Incluye:</strong> {input.incluye.split('\n').filter(Boolean).join(' · ')}
                    </div>
                  )}
                  {input.noincluye.trim() && (
                    <div className="text-[#525252] whitespace-pre-line">
                      <strong className="text-[#111111]">No incluye:</strong> {input.noincluye.split('\n').filter(Boolean).join(' · ')}
                    </div>
                  )}
                </div>

                <div className="md:col-span-6 space-y-1.5">
                  <div className="text-[10px] font-mono font-bold uppercase tracking-[0.08em] text-[#111111]">
                    CONDICIONES DE ACEPTACIÓN
                  </div>
                  <div className="text-[#525252] font-mono">
                    Plazo estimado: {input.plazo || 'Según confirmación'}
                  </div>
                  <div className="text-[#525252] font-mono">
                    Pendiente de aprobación · Sin validez fiscal hasta emisión de factura.
                  </div>
                  {allBonos.length > 0 && (
                    <div className="text-[#525252]">
                      <strong className="text-[#111111]">Bonos incluidos:</strong> {allBonos.join(' · ')}
                    </div>
                  )}
                  {input.notas.trim() && (
                    <div className="text-[#525252] whitespace-pre-line">
                      <strong className="text-[#111111]">Notas:</strong> {input.notas}
                    </div>
                  )}
                </div>
              </div>

              {/* 8. Footer Note & Contact Strip */}
              <div className="pt-2 space-y-3 text-[11px] text-[#6E7174]">
                <p>
                  Esta propuesta detalla el alcance, conceptos e importes estimados. No sustituye a una factura fiscal.
                </p>
                <div className="flex flex-wrap items-center gap-4 font-mono">
                  <span>[{studioWeb}]</span>
                  <span>[{studioHandle}]</span>
                  <span>[{phoneOrCityContact}]</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
