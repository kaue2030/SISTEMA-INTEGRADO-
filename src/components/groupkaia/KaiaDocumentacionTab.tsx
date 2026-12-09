import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Download,
  Eye,
  FilePlus2,
  Folder,
  FolderOpen,
  HardDrive,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  api,
  GroupKaiaDocFolderListing,
} from '../../api/client';
import {
  CLOUD_PROXY_LIMIT_BYTES,
  DEFAULT_HTTP_SLICE_BYTES,
  sliceFileForUpload,
} from '../../core/chunkedUpload';
import { GROUPKAIA_DOC_ROOT } from '../../core/groupKaiaEngine';
import type { KaiaContractKind } from '../../utils/contractPdf';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

function formatDateShort(iso: string): string {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '—';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

interface KaiaDocumentacionTabProps {
  driveLetter: string;
  onOpenExplorer: (virtualPath: string) => void;
  onPreviewFile: (virtualPath: string) => void;
  onDriveMutated: () => Promise<void>;
  onStatusMessage: (msg: string) => void;
}

export function KaiaDocumentacionTab({
  driveLetter,
  onOpenExplorer,
  onPreviewFile,
  onDriveMutated,
  onStatusMessage,
}: KaiaDocumentacionTabProps) {
  const [folders, setFolders] = useState<GroupKaiaDocFolderListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState<string>('all');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [uploadFolderPath, setUploadFolderPath] = useState<string | null>(null);
  const [confirmDeletePath, setConfirmDeletePath] = useState<string | null>(null);

  // Inline Contract / Document PDF Generator
  const [showContractForm, setShowContractForm] = useState(false);
  const [contractGenerating, setContractGenerating] = useState(false);
  const [contractDraft, setContractDraft] = useState<{
    folderPath: string;
    kind: KaiaContractKind;
    title: string;
    clientName: string;
    amountEur: string;
    scopeSummary: string;
    paymentTerms: string;
    durationLabel: string;
  }>({
    folderPath: '/GroupKaia/Documentacion/Contratos',
    kind: 'servicios-web',
    title: 'Contrato marco de servicios web GroupKaia',
    clientName: '[RAZÓN SOCIAL / CLIENTE]',
    amountEur: '1500',
    scopeSummary:
      'Diseño, desarrollo, optimización SEO técnico, adaptación RGPD/LSSI y puesta en producción.',
    paymentTerms: '50 % anticipo al aceptar el alcance y 50 % a la entrega técnica.',
    durationLabel: '3 a 4 semanas desde la entrega de accesos y material base',
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadDocumentation = useCallback(async () => {
    setErrorMsg(null);
    try {
      const res = await api.groupKaia.getDocumentation();
      setFolders(res.folders);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo cargar la documentación de GroupKaia.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDocumentation();
  }, [loadDocumentation]);

  const handleSyncTemplates = async (forceOverwrite = false) => {
    setSyncing(true);
    setErrorMsg(null);
    try {
      const res = await api.groupKaia.syncDocumentation(forceOverwrite);
      setFolders(res.folders);
      await onDriveMutated();
      onStatusMessage(
        forceOverwrite
          ? 'Plantillas oficiales de GroupKaia regeneradas en /GroupKaia/Documentacion.'
          : 'Documentación de GroupKaia sincronizada con Disco HD.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Error al sincronizar plantillas de GroupKaia.'
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleFilePicked = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetFolder = uploadFolderPath;
    e.target.value = '';
    if (!file || !targetFolder) return;

    if (file.size > MAX_UPLOAD_BYTES) {
      setErrorMsg(`El archivo "${file.name}" supera el límite de 25 MB.`);
      return;
    }

    setErrorMsg(null);
    setUploadProgress(`Subiendo ${file.name} a ${targetFolder}...`);
    try {
      const targetVirtualPath = `${targetFolder}/${file.name}`;
      const needsChunking =
        file.size > CLOUD_PROXY_LIMIT_BYTES || file.size > DEFAULT_HTTP_SLICE_BYTES;
      const fileChunks = needsChunking
        ? sliceFileForUpload(file, DEFAULT_HTTP_SLICE_BYTES)
        : undefined;

      await api.uploadFile(
        targetVirtualPath,
        file,
        (info) => {
          setUploadProgress(`Subiendo ${file.name} (${info.progressPct}%)...`);
        },
        fileChunks
      );
      setUploadProgress(null);
      await Promise.all([loadDocumentation(), onDriveMutated()]);
      onStatusMessage(`Documento ${file.name} guardado en ${targetFolder}.`);
    } catch (err) {
      setUploadProgress(null);
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo subir el documento a Central Nube.'
      );
    }
  };

  const handleDeleteFile = async (virtualPath: string, fileName: string) => {
    setErrorMsg(null);
    try {
      const res = await api.groupKaia.deleteDocumentationFile(virtualPath);
      setFolders(res.folders);
      setConfirmDeletePath(null);
      await onDriveMutated();
      onStatusMessage(`${fileName} movido a la papelera de Central Nube.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo mover el documento a la papelera.'
      );
    }
  };

  const handleGenerateContract = async (e: FormEvent) => {
    e.preventDefault();
    if (!contractDraft.title.trim()) return;
    setErrorMsg(null);
    setContractGenerating(true);
    try {
      const parsedAmount = Number(contractDraft.amountEur);
      const res = await api.groupKaia.generateDocumentationContract({
        folderPath: contractDraft.folderPath,
        kind: contractDraft.kind,
        title: contractDraft.title.trim(),
        clientName: contractDraft.clientName.trim() || '[RAZÓN SOCIAL / CLIENTE]',
        amountEur: Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : undefined,
        scopeSummary: contractDraft.scopeSummary.trim() || undefined,
        paymentTerms: contractDraft.paymentTerms.trim() || undefined,
        durationLabel: contractDraft.durationLabel.trim() || undefined,
      });
      setFolders(res.folders);
      setShowContractForm(false);
      await onDriveMutated();
      onStatusMessage(`Contrato/documento ${res.fileName} generado en ${contractDraft.folderPath}.`);
      onPreviewFile(res.virtualPath);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al generar el contrato PDF.');
    } finally {
      setContractGenerating(false);
    }
  };

  const totalFiles = useMemo(
    () => folders.reduce((sum, folder) => sum + folder.files.length, 0),
    [folders]
  );

  const filteredFolders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return folders
      .filter((f) => departmentFilter === 'all' || f.id === departmentFilter)
      .map((f) => {
        if (!q) return f;
        const folderMetaMatch = `${f.title} ${f.department} ${f.description} ${f.path}`
          .toLowerCase()
          .includes(q);
        const matchingFiles = folderMetaMatch
          ? f.files
          : f.files.filter((file) => file.name.toLowerCase().includes(q));
        return {
          ...f,
          files: matchingFiles,
          _matched: folderMetaMatch || matchingFiles.length > 0,
        };
      })
      .filter((f) => ('_matched' in f ? f._matched : true));
  }, [folders, departmentFilter, search]);

  return (
    <div className="space-y-3 text-[#08080A]">
      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        onChange={(e) => void handleFilePicked(e)}
      />

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50/70 px-4 py-3 text-[13px] font-medium text-red-700"
        >
          {errorMsg}
        </div>
      )}

      {uploadProgress && (
        <div className="rounded-2xl border border-[#D4D4DA] bg-[#DCDCE0] px-4 py-2.5 text-[12.5px] font-medium text-[#08080A]">
          {uploadProgress}
        </div>
      )}

      {/* Header & Controls */}
      <div className="min-w-0 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-4 sm:p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11.5px] text-[#8C8C96]">
              <HardDrive className="h-3.5 w-3.5 shrink-0 text-[#000000]" />
              <span className="break-all">
                {driveLetter}:{GROUPKAIA_DOC_ROOT.replaceAll('/', '\\')}
              </span>
              <span>·</span>
              <span>{folders.length} departamentos</span>
              <span>·</span>
              <span>{totalFiles} documentos</span>
            </div>
            <h1 className="mt-1.5 text-[20px] font-semibold tracking-[-0.02em] text-[#000000]">
              Documentación corporativa y contratos GroupKaia
            </h1>
            <p className="mt-1 max-w-2xl text-[13px] text-[#52525A]">
              Repositorio centralizado por departamento: plantillas oficiales de contratos, anexos de anticipo, plan de empresa, guías comerciales, calendario fiscal y cláusulas RGPD.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowContractForm((prev) => !prev)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#000000] px-3.5 py-2 text-[12.5px] font-semibold text-white whitespace-nowrap hover:bg-[#1C1C20]"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              <span>Generar contrato / documento PDF</span>
            </button>
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleSyncTemplates(false)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[12.5px] font-medium text-[#08080A] whitespace-nowrap hover:bg-[#E9E9E9] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>Sincronizar plantillas</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenExplorer(GROUPKAIA_DOC_ROOT)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[12.5px] font-medium text-[#08080A] whitespace-nowrap hover:bg-[#E9E9E9]"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>Abrir en Disco HD</span>
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="mt-4 flex flex-col gap-2.5 border-t border-[#E6E6EC] pt-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative min-w-0 w-full sm:max-w-md flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#8C8C96]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar contrato, plantilla o departamento..."
              className="w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] py-1.5 pr-3 pl-9 text-[13px] text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDepartmentFilter('all')}
              className={`rounded-xl px-3 py-1 text-[12px] font-medium transition-colors ${
                departmentFilter === 'all'
                  ? 'bg-[#000000] text-white'
                  : 'border border-[#E6E6EC] bg-[#FAFAFC] text-[#52525A] hover:bg-[#E9E9E9] hover:text-[#08080A]'
              }`}
            >
              Todos
            </button>
            {folders.map((folder) => (
              <button
                key={folder.id}
                type="button"
                onClick={() => setDepartmentFilter(folder.id)}
                className={`rounded-xl px-3 py-1 text-[12px] font-medium transition-colors ${
                  departmentFilter === folder.id
                    ? 'bg-[#000000] text-white'
                    : 'border border-[#E6E6EC] bg-[#FAFAFC] text-[#52525A] hover:bg-[#E9E9E9] hover:text-[#08080A]'
                }`}
              >
                {folder.title}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Inline Contract Generator Form */}
      {showContractForm && (
        <form
          onSubmit={handleGenerateContract}
          className="space-y-3 rounded-2xl border border-[#08080A] bg-[#FFFFFF] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold text-[#000000]">
                Generar nuevo contrato o documento oficial PDF
              </h2>
              <p className="text-[12px] text-[#52525A]">
                Se archivará con fecha cronológica (AAAA-MM-DD) en la carpeta departamental seleccionada de TeleDisco.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowContractForm(false)}
              className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-1 text-[12px] text-[#52525A] hover:bg-[#E9E9E9]"
            >
              Cerrar
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block text-[12px]">
              <span className="font-medium text-[#52525A]">Carpeta destino</span>
              <select
                value={contractDraft.folderPath}
                onChange={(e) =>
                  setContractDraft((prev) => ({ ...prev, folderPath: e.target.value }))
                }
                className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
              >
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.path}>
                    {folder.department} · {folder.title}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-[12px]">
              <span className="font-medium text-[#52525A]">Tipo de plantilla</span>
              <select
                value={contractDraft.kind}
                onChange={(e) => {
                  const kind = e.target.value as KaiaContractKind;
                  const defaultTitles: Record<KaiaContractKind, string> = {
                    'servicios-web': 'Contrato marco de servicios web GroupKaia',
                    'anexo-anticipo': 'Anexo V · Orden de trabajo y anticipo 50 %',
                    'mantenimiento-mrr': 'Contrato de mantenimiento y soporte MRR',
                    nda: 'Acuerdo de confidencialidad bilateral (NDA)',
                    custom: 'Documento corporativo GroupKaia',
                  };
                  setContractDraft((prev) => ({
                    ...prev,
                    kind,
                    title: defaultTitles[kind],
                  }));
                }}
                className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
              >
                <option value="servicios-web">Contrato Servicios Web</option>
                <option value="anexo-anticipo">Anexo V · Anticipo 50 %</option>
                <option value="mantenimiento-mrr">Contrato Mantenimiento MRR</option>
                <option value="nda">Acuerdo Confidencialidad (NDA)</option>
                <option value="custom">Documento personalizado</option>
              </select>
            </label>

            <label className="block text-[12px]">
              <span className="font-medium text-[#52525A]">Título del documento</span>
              <input
                type="text"
                required
                value={contractDraft.title}
                onChange={(e) =>
                  setContractDraft((prev) => ({ ...prev, title: e.target.value }))
                }
                className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
              />
            </label>

            <label className="block text-[12px]">
              <span className="font-medium text-[#52525A]">Destinatario / Cliente</span>
              <input
                type="text"
                value={contractDraft.clientName}
                onChange={(e) =>
                  setContractDraft((prev) => ({ ...prev, clientName: e.target.value }))
                }
                placeholder="Ej. Clínica Dental Chamberí SL"
                className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
              />
            </label>

            <label className="block text-[12px]">
              <span className="font-medium text-[#52525A]">Importe referencia (€, opcional)</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={contractDraft.amountEur}
                onChange={(e) =>
                  setContractDraft((prev) => ({ ...prev, amountEur: e.target.value }))
                }
                className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13px] text-[#08080A] tabular-nums focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
              />
            </label>

            <label className="block text-[12px]">
              <span className="font-medium text-[#52525A]">Plazo / Vigencia</span>
              <input
                type="text"
                value={contractDraft.durationLabel}
                onChange={(e) =>
                  setContractDraft((prev) => ({ ...prev, durationLabel: e.target.value }))
                }
                className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-[12px]">
              <span className="font-medium text-[#52525A]">Alcance y entregables</span>
              <textarea
                rows={2}
                value={contractDraft.scopeSummary}
                onChange={(e) =>
                  setContractDraft((prev) => ({ ...prev, scopeSummary: e.target.value }))
                }
                className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
              />
            </label>

            <label className="block text-[12px]">
              <span className="font-medium text-[#52525A]">Condiciones económicas</span>
              <textarea
                rows={2}
                value={contractDraft.paymentTerms}
                onChange={(e) =>
                  setContractDraft((prev) => ({ ...prev, paymentTerms: e.target.value }))
                }
                className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="submit"
              disabled={contractGenerating}
              className="inline-flex items-center gap-2 rounded-xl bg-[#000000] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[#1C1C20] disabled:opacity-50"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              <span>{contractGenerating ? 'Generando PDF...' : 'Generar y archivar PDF'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Department Folders Grid */}
      {loading && folders.length === 0 ? (
        <div className="rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-8 text-[13.5px] text-[#52525A]">
          Cargando carpetas de documentación GroupKaia...
        </div>
      ) : filteredFolders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D4D4DA] bg-[#FFFFFF] p-8 text-center">
          <Folder className="mx-auto h-8 w-8 text-[#8C8C96]" />
          <p className="mt-2 text-[13.5px] font-medium text-[#08080A]">
            No hay carpetas o documentos que coincidan con el filtro actual.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {filteredFolders.map((folder) => (
            <section
              key={folder.id}
              aria-label={`${folder.department} - ${folder.title}`}
              className="flex min-w-0 flex-col justify-between rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-4 sm:p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
            >
              <div className="min-w-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.04em] text-[#8C8C96] uppercase">
                      <Building2 className="h-3 w-3 shrink-0 text-[#52525A]" />
                      <span className="truncate">{folder.department}</span>
                    </div>
                    <h2 className="mt-1 text-[16px] font-semibold text-[#000000]">
                      {folder.title}
                    </h2>
                    <p className="mt-0.5 text-[12px] leading-snug text-[#52525A]">
                      {folder.description}
                    </p>
                    <div className="mt-1.5 break-all font-mono text-[11px] text-[#8C8C96]">
                      {driveLetter}:{folder.path.replaceAll('/', '\\')} · {folder.files.length}{' '}
                      archivo{folder.files.length === 1 ? '' : 's'}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setUploadFolderPath(folder.path);
                        fileInputRef.current?.click();
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-2.5 py-1.5 text-[11.5px] font-medium text-[#08080A] hover:bg-[#E9E9E9]"
                    >
                      <Upload className="h-3 w-3" />
                      <span>Subir</span>
                    </button>
                    <button
                      type="button"
                      title="Abrir carpeta en Disco HD"
                      aria-label={`Abrir ${folder.title} en Disco HD`}
                      onClick={() => onOpenExplorer(folder.path)}
                      className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] p-1.5 text-[#52525A] hover:bg-[#E9E9E9] hover:text-[#08080A]"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {folder.files.length === 0 ? (
                  <div className="mt-3 rounded-xl border border-dashed border-[#D4D4DA] bg-[#FAFAFC] px-3 py-3 text-[12px] text-[#8C8C96]">
                    Carpeta vacía — sube documentación o pulsa &quot;Sincronizar plantillas&quot;.
                  </div>
                ) : (
                  <ul className="mt-3 space-y-1.5">
                    {folder.files.map((file) => {
                      const isConfirming = confirmDeletePath === file.virtualPath;
                      return (
                        <li
                          key={file.virtualPath}
                          className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[12px]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-medium text-[#08080A]">
                                {file.name}
                              </div>
                              <div className="text-[11px] text-[#8C8C96] tabular-nums">
                                {file.sizeText} · {formatDateShort(file.modifiedAtUtc)}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                title="Previsualizar en Central Nube"
                                aria-label={`Previsualizar ${file.name}`}
                                onClick={() => onPreviewFile(file.virtualPath)}
                                className="rounded p-1.5 text-[#52525A] hover:bg-[#E9E9E9] hover:text-[#08080A]"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Descargar"
                                aria-label={`Descargar ${file.name}`}
                                onClick={() =>
                                  void api.downloadFile(file.virtualPath, {
                                    size: file.size,
                                    contentType: file.contentType,
                                  })
                                }
                                className="rounded p-1.5 text-[#52525A] hover:bg-[#E9E9E9] hover:text-[#08080A]"
                              >
                                <Download className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Mover a papelera"
                                aria-label={`Eliminar ${file.name}`}
                                onClick={() =>
                                  setConfirmDeletePath(isConfirming ? null : file.virtualPath)
                                }
                                className="rounded p-1.5 text-[#8C8C96] hover:bg-[#E9E9E9] hover:text-[#000000]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {isConfirming && (
                            <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#E6E6EC] pt-2 text-[11.5px]">
                              <span className="font-medium text-[#08080A]">
                                ¿Mover a la papelera de Central Nube?
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteFile(file.virtualPath, file.name)}
                                  className="rounded-lg bg-[#000000] px-2 py-0.5 font-semibold text-white"
                                >
                                  Confirmar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeletePath(null)}
                                  className="rounded-lg border border-[#E6E6EC] bg-[#FFFFFF] px-2 py-0.5 text-[#52525A]"
                                >
                                  Cancelar
                                </button>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
