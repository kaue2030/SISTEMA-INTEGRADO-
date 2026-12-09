import { ChangeEvent, FormEvent, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  Folder,
  FolderOpen,
  HardDrive,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api, GroupKaiaStatePayload } from '../../api/client';
import {
  CLOUD_PROXY_LIMIT_BYTES,
  DEFAULT_HTTP_SLICE_BYTES,
  sliceFileForUpload,
} from '../../core/chunkedUpload';
import {
  buildProjectFileDrivePath,
  formatDateEs,
  formatEur,
  KAIA_CLIENT_DEPARTMENTS,
  KaiaAccessEntry,
  KaiaProject,
  KaiaProjectFileEntry,
  KaiaSectionName,
} from '../../core/groupKaiaEngine';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

interface KaiaClientesTabProps {
  state: GroupKaiaStatePayload;
  selectedProjectId: string | null;
  onSelectProject: (id: string) => void;
  onSyncDrive: () => Promise<void>;
  onAttachFile: (
    projectId: string,
    payload: { section: KaiaSectionName; fileName: string; virtualPath: string; sizeBytes: number }
  ) => Promise<void>;
  onDeleteFile: (
    projectId: string,
    payload: { section: KaiaSectionName; fileName: string }
  ) => Promise<void>;
  onUpdateFinance: (clienteId: string, patch: { accesos?: KaiaAccessEntry[] }) => Promise<void>;
  onOpenExplorer: (virtualPath: string) => void;
  onPreviewFile: (virtualPath: string) => void;
  onOpenClientAccounting?: (project: KaiaProject) => void;
  onOpenNewQuote: () => void;
}

export function KaiaClientesTab({
  state,
  selectedProjectId,
  onSelectProject,
  onSyncDrive,
  onAttachFile,
  onDeleteFile,
  onUpdateFinance,
  onOpenExplorer,
  onPreviewFile,
  onOpenClientAccounting,
  onOpenNewQuote,
}: KaiaClientesTabProps) {
  const [search, setSearch] = useState('');
  const [uploadSection, setUploadSection] = useState<KaiaSectionName | null>(null);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [pendingOverwrite, setPendingOverwrite] = useState<{
    section: KaiaSectionName;
    file: File;
  } | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [htmlFichaModal, setHtmlFichaModal] = useState<{
    title: string;
    html: string;
    virtualPath: string;
  } | null>(null);

  // Encrypted Access Vault state
  const [newServicio, setNewServicio] = useState('');
  const [newUsuario, setNewUsuario] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [vaultSaving, setVaultSaving] = useState(false);
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return state.projects;
    return state.projects.filter((p) =>
      `${p.nombre} ${p.zona} ${p.sector} ${p.presupuesto.num}`.toLowerCase().includes(q)
    );
  }, [state.projects, search]);

  const activeProject: KaiaProject | null = useMemo(() => {
    if (state.projects.length === 0) return null;
    if (selectedProjectId) {
      const found = state.projects.find((p) => p.id === selectedProjectId);
      if (found) return found;
    }
    return filteredProjects[0] ?? state.projects[0] ?? null;
  }, [state.projects, filteredProjects, selectedProjectId]);

  const activeFinance = useMemo(() => {
    if (!activeProject) return null;
    return state.finances.find((f) => f.cliente_id === activeProject.id) ?? null;
  }, [activeProject, state.finances]);

  const activeAccesses = activeFinance?.accesos ?? [];

  const executeUpload = async (project: KaiaProject, section: KaiaSectionName, file: File) => {
    setErrorMsg(null);
    setUploadProgress(`Subiendo ${file.name} a Central Nube...`);
    try {
      const targetVirtualPath = buildProjectFileDrivePath(project.nombre, section, file.name);
      const needsChunking =
        file.size > CLOUD_PROXY_LIMIT_BYTES || file.size > DEFAULT_HTTP_SLICE_BYTES;
      const fileChunks = needsChunking
        ? sliceFileForUpload(file, DEFAULT_HTTP_SLICE_BYTES)
        : undefined;

      const uploaded = await api.uploadFile(
        targetVirtualPath,
        file,
        (info) => {
          setUploadProgress(`Subiendo ${file.name} (${info.progressPct}%)...`);
        },
        fileChunks
      );

      const uploadedName =
        uploaded.file.path.split('/').filter(Boolean).pop() || file.name;

      await onAttachFile(project.id, {
        section,
        fileName: uploadedName,
        virtualPath: uploaded.file.path,
        sizeBytes: uploaded.file.size,
      });
      setUploadProgress(null);
    } catch (err) {
      setUploadProgress(null);
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo subir el archivo a Central Nube.'
      );
    }
  };

  const handleFilePicked = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const section = uploadSection;
    e.target.value = '';
    if (!file || !section || !activeProject) return;

    if (file.size > MAX_UPLOAD_BYTES) {
      setErrorMsg(
        `El archivo "${file.name}" supera el límite de 25 MB para carpetas de cliente en GroupKaia.`
      );
      return;
    }

    const exists = activeProject.carpeta[section]?.archivos.some(
      (a) => a.name.toLowerCase() === file.name.toLowerCase()
    );
    if (exists) {
      setPendingOverwrite({ section, file });
      return;
    }

    await executeUpload(activeProject, section, file);
  };

  const handleOpenHtmlFicha = async (file: KaiaProjectFileEntry) => {
    try {
      const res = await fetch(`/api/files/download?path=${encodeURIComponent(file.virtualPath)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      setHtmlFichaModal({ title: file.name, html, virtualPath: file.virtualPath });
    } catch {
      onPreviewFile(file.virtualPath);
    }
  };

  const handleAddAccess = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeProject || !newServicio.trim() || !newUsuario.trim()) return;
    setErrorMsg(null);
    setVaultSaving(true);
    try {
      const nextAccesos = [
        ...activeAccesses,
        {
          servicio: newServicio.trim(),
          usuario: newUsuario.trim(),
          password: newPassword,
        },
      ];
      await onUpdateFinance(activeProject.id, { accesos: nextAccesos });
      setNewServicio('');
      setNewUsuario('');
      setNewPassword('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar el acceso.');
    } finally {
      setVaultSaving(false);
    }
  };

  const handleDeleteAccess = async (index: number) => {
    if (!activeProject) return;
    setErrorMsg(null);
    setVaultSaving(true);
    try {
      const nextAccesos = activeAccesses.filter((_, i) => i !== index);
      await onUpdateFinance(activeProject.id, { accesos: nextAccesos });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo eliminar el acceso.');
    } finally {
      setVaultSaving(false);
    }
  };

  const handleCopy = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // Clipboard blocked in sandboxed context
    }
  };

  return (
    <div className="space-y-3">
      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        onChange={(e) => void handleFilePicked(e)}
      />

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-[#08080A] bg-[#000000] px-4 py-3 text-[13px] font-medium text-white"
        >
          {errorMsg}
        </div>
      )}

      {uploadProgress && (
        <div className="rounded-2xl border border-[#D4D4DA] bg-[#DCDCE0] px-4 py-2.5 text-[12.5px] font-medium text-[#08080A]">
          {uploadProgress}
        </div>
      )}

      {pendingOverwrite && activeProject && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#08080A] bg-[#FFFFFF] px-4 py-3 text-[13px] text-[#08080A]">
          <span>
            Ya existe <strong>{pendingOverwrite.file.name}</strong> en{' '}
            <strong>{pendingOverwrite.section}</strong>. ¿Deseas reemplazarlo?
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const payload = pendingOverwrite;
                setPendingOverwrite(null);
                void executeUpload(activeProject, payload.section, payload.file);
              }}
              className="rounded-xl bg-[#000000] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[#1A1A1E]"
            >
              Sobrescribir
            </button>
            <button
              type="button"
              onClick={() => setPendingOverwrite(null)}
              className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-1.5 text-[12px] text-[#08080A] hover:bg-[#E9E9E9]"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Top Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="relative min-w-[220px] max-w-md flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#8C8C96]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar carpetas de cliente..."
            className="w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] py-2 pr-3 pl-9 text-[13px] text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void onSyncDrive()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[12.5px] font-medium text-[#08080A] whitespace-nowrap hover:bg-[#E9E9E9]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Sincronizar Disco</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenExplorer('/GroupKaia/Clientes')}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#000000] px-3.5 py-2 text-[12.5px] font-semibold text-white whitespace-nowrap hover:bg-[#1A1A1E]"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>Abrir en Disco HD</span>
          </button>
        </div>
      </div>

      {/* Main Client Workspace */}
      {state.projects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D4D4DA] bg-[#FFFFFF] p-8 text-center shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <Folder className="mx-auto h-8 w-8 text-[#8C8C96]" />
          <h2 className="mt-3 text-[16px] font-semibold text-[#08080A]">
            Aún no hay carpetas de clientes
          </h2>
          <p className="mx-auto mt-1 max-w-md text-[13px] text-[#52525A]">
            Guarda un presupuesto desde la pestaña Presupuestos o carga los datos de prueba en Herramientas para ver la estructura automática en Central Nube.
          </p>
          <button
            type="button"
            onClick={onOpenNewQuote}
            className="mt-4 rounded-xl bg-[#000000] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[#1A1A1E]"
          >
            Crear primer presupuesto
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          {/* Left Client List */}
          <div className="overflow-hidden rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] shadow-[0_1px_2px_rgba(0,0,0,0.03)] lg:col-span-4">
            <div className="border-b border-[#E6E6EC] bg-[#FAFAFC] px-4 py-3 text-[12px] font-semibold text-[#52525A]">
              Carpetas de proyecto ({filteredProjects.length})
            </div>
            <div className="max-h-[540px] divide-y divide-[#E6E6EC] overflow-y-auto">
              {filteredProjects.map((proj) => {
                const selected = activeProject?.id === proj.id;
                return (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => onSelectProject(proj.id)}
                    className={`flex w-full items-start justify-between gap-2 px-4 py-3 text-left transition-colors ${
                      selected ? 'bg-[#000000] text-white' : 'hover:bg-[#FAFAFC]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Folder
                          className={`h-4 w-4 shrink-0 ${
                            selected ? 'text-white' : 'text-[#8C8C96]'
                          }`}
                        />
                        <span
                          className={`truncate text-[13.5px] font-medium ${
                            selected ? 'text-white' : 'text-[#08080A]'
                          }`}
                        >
                          {proj.nombre}
                        </span>
                      </div>
                      <div
                        className={`mt-1 truncate text-[11.5px] ${
                          selected ? 'text-[#A1A1AA]' : 'text-[#8C8C96]'
                        }`}
                      >
                        {proj.zona} · {proj.sector} · {proj.presupuesto.num}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div
                        className={`text-[12.5px] font-semibold tabular-nums ${
                          selected ? 'text-white' : 'text-[#08080A]'
                        }`}
                      >
                        {formatEur(proj.presupuesto.total, 0)}
                      </div>
                      {proj._test && (
                        <span
                          className={`text-[10px] font-semibold ${
                            selected ? 'text-[#A1A1AA]' : 'text-[#52525A]'
                          }`}
                        >
                          PRUEBA
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Selected Project Sections & Encrypted Vault */}
          {activeProject && (
            <div className="space-y-3 lg:col-span-8">
              <div className="rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#8C8C96]">
                      <span>{activeProject.zona}</span>
                      <span>·</span>
                      <span>{activeProject.sector}</span>
                      <span>·</span>
                      <span className="font-mono text-[#08080A]">
                        {activeProject.presupuesto.num}
                      </span>
                      <span>·</span>
                      <span>{formatDateEs(activeProject.presupuesto.fecha)}</span>
                    </div>
                    <h2 className="mt-1 text-[20px] font-semibold tracking-[-0.02em] text-[#08080A]">
                      {activeProject.nombre}
                    </h2>
                    <p className="mt-1 text-[13px] text-[#52525A]">{activeProject.descripcion}</p>
                    <div className="mt-2 inline-flex items-center gap-1.5 font-mono text-[11.5px] text-[#8C8C96]">
                      <HardDrive className="h-3.5 w-3.5 text-[#000000]" />
                      <span>
                        {state.connection.driveLetter}:
                        {activeProject.virtualFolderPath.replaceAll('/', '\\')}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {onOpenClientAccounting && (
                      <button
                        type="button"
                        onClick={() => onOpenClientAccounting(activeProject)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-1.5 text-[12px] font-medium text-[#08080A] whitespace-nowrap hover:border-[#000000] hover:bg-[#E9E9E9]"
                      >
                        <Building2 className="h-3.5 w-3.5 text-[#000000]" />
                        <span>Ficha contable / Cobros →</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenExplorer(activeProject.virtualFolderPath)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#000000] px-3.5 py-1.5 text-[12px] font-semibold text-white whitespace-nowrap hover:bg-[#1A1A1E]"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      <span>Abrir carpeta en Disco HD</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Department-grouped Sections */}
              <div className="space-y-4">
                {KAIA_CLIENT_DEPARTMENTS.map((dept) => (
                  <div
                    key={dept.id}
                    className="rounded-2xl border border-[#E6E6EC] bg-[#FAFAFC] p-4"
                  >
                    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-[#000000]">
                          Depto. {dept.label}
                        </h3>
                        <p className="text-[11.5px] text-[#52525A]">{dept.description}</p>
                      </div>
                      <span className="font-mono text-[11px] text-[#8C8C96]">
                        {dept.sections.length} carpeta{dept.sections.length === 1 ? '' : 's'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {dept.sections.map((sectionName) => {
                        const section = activeProject.carpeta[sectionName] ?? {
                          desc: '',
                          archivos: [],
                        };
                        const sortedArchivos = [...section.archivos].sort((a, b) =>
                          b.name.localeCompare(a.name, 'es')
                        );
                        return (
                          <div
                            key={sectionName}
                            className="flex flex-col justify-between rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                          >
                            <div>
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <h4 className="text-[14px] font-semibold text-[#08080A]">
                                    {sectionName}
                                  </h4>
                                  <p className="mt-0.5 text-[11.5px] text-[#8C8C96]">
                                    {section.desc}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setUploadSection(sectionName);
                                    fileInputRef.current?.click();
                                  }}
                                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-2.5 py-1 text-[11.5px] font-medium text-[#08080A] whitespace-nowrap hover:bg-[#E9E9E9]"
                                >
                                  <Upload className="h-3 w-3" />
                                  <span>Subir</span>
                                </button>
                              </div>

                              {sortedArchivos.length === 0 ? (
                                <div className="mt-3 rounded-xl border border-dashed border-[#D4D4DA] bg-[#FAFAFC] px-3 py-3 text-[12px] text-[#8C8C96]">
                                  Carpeta vacía — los documentos ERP y subidas aparecen en orden cronológico.
                                </div>
                              ) : (
                                <ul className="mt-3 space-y-1.5">
                                  {sortedArchivos.map((file) => {
                                    const delKey = `${activeProject.id}:${sectionName}:${file.name}`;
                                    const isHtml = file.name.toLowerCase().endsWith('.html');
                                    return (
                                      <li
                                        key={file.name}
                                        className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[12px]"
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <div className="min-w-0">
                                            <div className="truncate font-medium text-[#08080A]">
                                              {file.name}
                                            </div>
                                            <div className="text-[11px] tabular-nums text-[#8C8C96]">
                                              {file.sizeText} · {file.dateText}
                                            </div>
                                          </div>

                                          <div className="flex shrink-0 items-center gap-1">
                                            {isHtml && (
                                              <button
                                                type="button"
                                                title="Ver Ficha KAIA"
                                                aria-label={`Ver Ficha ${file.name}`}
                                                onClick={() => void handleOpenHtmlFicha(file)}
                                                className="rounded p-1.5 text-[#08080A] hover:bg-[#E9E9E9]"
                                              >
                                                <FileCode2 className="h-3.5 w-3.5" />
                                              </button>
                                            )}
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
                                                  size: file.sizeBytes,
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
                                                setConfirmDeleteKey(
                                                  confirmDeleteKey === delKey ? null : delKey
                                                )
                                              }
                                              className="rounded p-1.5 text-[#8C8C96] hover:bg-[#E9E9E9] hover:text-[#000000]"
                                            >
                                              <Trash2 className="h-3.5 w-3.5" />
                                            </button>
                                          </div>
                                        </div>

                                        {confirmDeleteKey === delKey && (
                                          <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#E6E6EC] pt-2 text-[11.5px]">
                                            <span className="font-medium text-[#08080A]">
                                              ¿Mover a la papelera de Central Nube?
                                            </span>
                                            <div className="flex items-center gap-1.5">
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setConfirmDeleteKey(null);
                                                  void onDeleteFile(activeProject.id, {
                                                    section: sectionName,
                                                    fileName: file.name,
                                                  });
                                                }}
                                                className="rounded-lg bg-[#000000] px-2 py-0.5 font-semibold text-white"
                                              >
                                                Confirmar
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => setConfirmDeleteKey(null)}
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
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {/* AES-256-GCM Encrypted Access Vault */}
              <div className="rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-[#000000]" />
                    <h3 className="text-[14px] font-semibold text-[#08080A]">
                      Accesos guardados (bóveda cifrada AES-256-GCM)
                    </h3>
                  </div>
                  <span className="font-mono text-[11px] font-medium text-[#52525A]">
                    Sincronizado en Central Nube
                  </span>
                </div>

                {activeAccesses.length === 0 ? (
                  <p className="mt-2.5 text-[12.5px] text-[#8C8C96]">
                    No hay credenciales guardadas para este cliente.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {activeAccesses.map((acc, idx) => {
                      const rowKey = `${activeProject.id}-${idx}`;
                      const visible = Boolean(revealedPasswords[rowKey]);
                      return (
                        <div
                          key={rowKey}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3.5 py-2.5 text-[12.5px]"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[#08080A]">{acc.servicio}</div>
                            <div className="font-mono text-[12px] text-[#52525A]">
                              {acc.usuario} ·{' '}
                              {visible ? acc.password || '—' : '••••••••••••'}
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={visible ? `Ocultar clave de ${acc.servicio}` : `Mostrar clave de ${acc.servicio}`}
                              onClick={() =>
                                setRevealedPasswords((prev) => ({
                                  ...prev,
                                  [rowKey]: !prev[rowKey],
                                }))
                              }
                              className="rounded p-1.5 text-[#52525A] hover:bg-[#E9E9E9] hover:text-[#08080A]"
                            >
                              {visible ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              aria-label={`Copiar clave de ${acc.servicio}`}
                              onClick={() => void handleCopy(acc.password, rowKey)}
                              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11.5px] text-[#52525A] hover:bg-[#E9E9E9] hover:text-[#08080A]"
                            >
                              <Copy className="h-3.5 w-3.5" />
                              <span>{copiedKey === rowKey ? 'Copiado' : 'Copiar'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={vaultSaving}
                              aria-label={`Eliminar acceso ${acc.servicio}`}
                              onClick={() => void handleDeleteAccess(idx)}
                              className="rounded p-1.5 text-[#8C8C96] hover:bg-[#E9E9E9] hover:text-[#000000] disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <form
                  onSubmit={handleAddAccess}
                  className="mt-4 grid grid-cols-1 gap-2 border-t border-[#E6E6EC] pt-3 sm:grid-cols-4"
                >
                  <input
                    type="text"
                    required
                    aria-label="Servicio del acceso"
                    value={newServicio}
                    onChange={(e) => setNewServicio(e.target.value)}
                    placeholder="Servicio (ej. WordPress)"
                    className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-1.5 text-[12.5px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
                  />
                  <input
                    type="text"
                    required
                    aria-label="Usuario o email del acceso"
                    value={newUsuario}
                    onChange={(e) => setNewUsuario(e.target.value)}
                    placeholder="Usuario o email"
                    className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-1.5 text-[12.5px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
                  />
                  <input
                    type="password"
                    aria-label="Contraseña del acceso"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Contraseña"
                    className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-1.5 text-[12.5px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={vaultSaving}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#000000] px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-[#1A1A1E] disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Añadir acceso</span>
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Sandboxed HTML Ficha Modal */}
      {htmlFichaModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Ficha ${htmlFichaModal.title}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setHtmlFichaModal(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
        >
          <div className="flex h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E6E6EC] px-5 py-3">
              <span className="truncate text-[14px] font-semibold text-[#08080A]">
                {htmlFichaModal.title}
              </span>
              <button
                type="button"
                aria-label="Cerrar vista de Ficha KAIA"
                onClick={() => setHtmlFichaModal(null)}
                className="rounded-lg p-1.5 text-[#52525A] hover:bg-[#FAFAFC] hover:text-[#08080A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <iframe
              sandbox=""
              title={htmlFichaModal.title}
              srcDoc={htmlFichaModal.html}
              className="flex-1 bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
}
