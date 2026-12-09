import { useRef, useState } from 'react';
import {
  ArrowUpRight,
  Download,
  Eye,
  FolderOpen,
  HardDrive,
  Pause,
  Play,
  RefreshCw,
  Smartphone,
  Upload,
} from 'lucide-react';
import { AppStatePayload } from '../api/client';
import { TransferDirection, TransferStatus } from '../core/types';

interface UnidadeViewProps {
  state: AppStatePayload;
  busy: boolean;
  onMount: (driveLetter: string) => Promise<void>;
  onUnmount: () => Promise<void>;
  onOpenExplorer: (initialPath?: string) => void;
  onPreviewFile: (virtualPath: string) => void;
  onOpenMobileLink?: () => void;
  onCheckDependencies?: () => Promise<void>;
  onPauseTransfers: () => Promise<void>;
  onResumeTransfers: () => Promise<void>;
  onUploadFiles: (files: FileList) => Promise<void>;
}

const DRIVE_LETTERS = Array.from({ length: 23 }, (_, i) => String.fromCharCode(68 + i)); // D..Z

function formatBytesUi(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return idx === 0
    ? `${Math.round(val)} B`
    : `${val.toFixed(1).replace('.', ',')} ${units[idx]}`;
}

function getFileName(virtualPath: string): string {
  const parts = virtualPath.split('/').filter(Boolean);
  return parts[parts.length - 1] || virtualPath;
}

export function UnidadeView({
  state,
  busy,
  onMount,
  onUnmount,
  onOpenExplorer,
  onPreviewFile,
  onOpenMobileLink,
  onCheckDependencies,
  onPauseTransfers,
  onResumeTransfers,
  onUploadFiles,
}: UnidadeViewProps) {
  const [selectedLetter, setSelectedLetter] = useState(state.driveLetter || 'T');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const usedText = formatBytesUi(state.stats.totalBytes);
  const heroProgressPct = state.mounted
    ? Math.min(96, Math.max(12, Math.round((state.stats.totalBytes / (50 * 1024 ** 3)) * 100)))
    : 0;

  return (
    <div className="space-y-3 text-[#08080A]">
      {/* Top 12-Col Bento Split matching Central */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Left BLANC (#FFFFFF) Hero Card */}
        <section
          aria-label="Unidade virtual"
          className="flex flex-col justify-between rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 sm:p-6 lg:col-span-6"
        >
          <div>
            <div className="flex items-center justify-between text-[12px] text-[#8C8C96]">
              <span className="font-medium text-[#08080A]">Almacenamiento en Nube</span>
              <span className="font-mono tabular-nums">
                {state.mounted ? 'WebDAV activo' : 'Desmontado'}
              </span>
            </div>

            <div className="mt-4 flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#000000] text-white">
                <HardDrive className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-[30px] leading-[1.08] font-semibold tracking-[-0.03em] text-[#000000] sm:text-[36px]">
                  Unidad ({state.driveLetter}:)
                </h1>
                <p className="mt-1.5 text-[13px] leading-snug text-[#52525A]">
                  {state.mounted
                    ? 'Montado — abra no Explorador Web ou conecte via WebDAV como um HD comum'
                    : 'Desmontado — clique em Montar para ativar o servidor WebDAV e o acesso à unidade'}
                </p>
              </div>
            </div>

            <div className="mt-6">
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#E9E9E9]">
                <div
                  className="h-full rounded-full bg-[#000000] transition-all duration-300"
                  style={{ width: `${heroProgressPct}%` }}
                />
              </div>
              <p className="mt-2 text-[12px] tabular-nums text-[#8C8C96]">
                {usedText} usados <span aria-hidden="true">·</span> 1 PB disponible
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-[#E6E6EC] pt-4">
            <div className="flex items-center gap-2 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-1.5">
              <label htmlFor="drive-letter-select" className="text-[12px] text-[#52525A]">
                Letra
              </label>
              <select
                id="drive-letter-select"
                value={selectedLetter}
                disabled={busy || state.mounted}
                onChange={(e) => setSelectedLetter(e.target.value)}
                className="bg-transparent text-[13px] font-semibold tabular-nums text-[#08080A] focus:outline-none disabled:opacity-60"
              >
                {DRIVE_LETTERS.map((letter) => (
                  <option key={letter} value={letter}>
                    {letter}:
                  </option>
                ))}
              </select>
            </div>

            {!state.mounted ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onMount(selectedLetter)}
                className="rounded-xl bg-[#000000] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#1C1C20] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                Montar unidad
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onOpenExplorer('/')}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#000000] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#1C1C20] whitespace-nowrap shrink-0"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>Abrir en Explorador</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onUnmount()}
                  className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-4 py-2 text-[13px] font-medium text-[#08080A] transition-colors hover:bg-[#E9E9E9] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  Desmontar
                </button>
              </>
            )}

            {onOpenMobileLink && (
              <button
                type="button"
                onClick={onOpenMobileLink}
                className="inline-flex items-center gap-2 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-4 py-2 text-[13px] font-medium text-[#08080A] transition-colors hover:bg-[#E9E9E9] whitespace-nowrap shrink-0"
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>Celular</span>
              </button>
            )}
          </div>
        </section>

        {/* Right 6-Col Bento KPI & Orbital Stage */}
        <section
          aria-label="Estatísticas da unidade"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-6"
        >
          {/* Tall NOIR Card */}
          <div className="flex flex-col justify-between rounded-2xl border border-[#08080A] bg-[#000000] p-5 text-white">
            <div className="flex items-center justify-between text-[12px] text-[#8C8C96]">
              <span className="font-medium text-[#FAFAFC]">Volumen en Nube</span>
              <span className="tabular-nums">AES-256</span>
            </div>

            <div className="mt-3">
              <div className="text-[42px] leading-none font-normal tracking-[-0.035em] tabular-nums">
                {usedText}
              </div>
              <div className="mt-1.5 text-[12.5px] text-[#E9E9E9]/75">
                {state.stats.fileCount.toLocaleString('es-ES')} archivos indexados
              </div>
            </div>

            <div className="my-3 flex items-center justify-center" aria-hidden="true">
              <svg width="140" height="140" viewBox="0 0 210 210" fill="none">
                {[0, 1, 2, 3, 4].map((i) => (
                  <ellipse
                    key={i}
                    cx="105"
                    cy="105"
                    rx={26 + i * 13}
                    ry={36 + i * 11}
                    stroke="white"
                    strokeOpacity={0.14 + i * 0.09}
                    strokeWidth="0.9"
                  />
                ))}
                <circle cx="105" cy="105" r="4" fill="#FFFFFF" />
              </svg>
            </div>

            <div className="flex items-center justify-between text-[11.5px] text-[#8C8C96] tabular-nums">
              <span>{state.stats.folderCount.toLocaleString('es-ES')} carpetas</span>
              <span className="text-[#FAFAFC]">1 PB límite</span>
            </div>
          </div>

          {/* Right Stack: BLANC + GRIS Cards */}
          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={() => onOpenExplorer('/')}
              className="group flex flex-1 flex-col justify-between rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 text-left text-[#08080A] transition-transform duration-200 hover:-translate-y-0.5"
            >
              <div className="flex items-center justify-between text-[12px] text-[#8C8C96]">
                <span className="font-medium text-[#08080A]">Explorador Web</span>
                <ArrowUpRight className="h-4 w-4 text-[#08080A]" />
              </div>
              <div className="mt-2 text-[36px] leading-none font-normal tracking-[-0.03em] text-[#000000] tabular-nums">
                {state.stats.fileCount.toLocaleString('es-ES')}
              </div>
              <div className="mt-2 text-[12px] text-[#52525A]">
                Archivos accesibles sin descargar al disco
              </div>
            </button>

            <div className="flex flex-1 flex-col justify-between rounded-2xl border border-[#D4D4DA] bg-[#DCDCE0] p-5 text-[#08080A]">
              <div className="flex items-center justify-between text-[12px] text-[#52525A]">
                <span className="font-medium text-[#08080A]">Modo Operativo</span>
                <span className="font-mono text-[11px] tabular-nums">{state.driveLetter}:\</span>
              </div>
              <div className="mt-2 text-[34px] leading-none font-normal tracking-[-0.03em] text-[#000000]">
                Web + DAV
              </div>
              <div className="mt-2 text-[12px] text-[#52525A]">
                {state.dependencies.webDavActive
                  ? 'Servidor WebDAV listo en /webdav/'
                  : 'Listo para montar unidad virtual'}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Bottom 12-Col Bento Split: Windows Explorer + Transferencias */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <section
          aria-label="Explorador do Windows"
          className="rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 lg:col-span-7"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E6E6EC] pb-3.5">
            <div>
              <h2 className="text-[15.5px] font-semibold tracking-[-0.01em] text-[#000000]">
                Unidade no Windows Explorer ({state.driveLetter}:\)
              </h2>
              <p className="mt-0.5 text-[12.5px] text-[#52525A]">
                Conecte via WinFsp + rclone para arrastrar y abrir archivos directo en Windows (hasta 4 GB por archivo).
              </p>
            </div>

            {onCheckDependencies && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onCheckDependencies()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-1.5 text-[12px] font-medium text-[#08080A] transition-colors hover:bg-[#E9E9E9] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Verificar Windows</span>
              </button>
            )}
          </div>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
            <div className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-[#8C8C96]">WebDAV Local</div>
              <div className="mt-0.5 text-[13px] font-medium text-[#08080A]">
                {state.dependencies.webDavActive ? 'Activo en /webdav/' : 'Desmontado'}
              </div>
            </div>
            <div className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-[#8C8C96]">WinFsp + rclone</div>
              <div className="mt-0.5 text-[13px] font-medium text-[#08080A]">
                {state.dependencies.nativeMountSupported
                  ? 'Listos para montaje automático'
                  : state.dependencies.winFspInstalled || state.dependencies.rcloneInstalled
                    ? `WinFsp: ${state.dependencies.winFspInstalled ? 'OK' : 'Falta'} · rclone: ${state.dependencies.rcloneInstalled ? 'OK' : 'Falta'}`
                    : 'Pendiente en Windows PC'}
              </div>
            </div>
            <div className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-[#8C8C96]">Letra en Windows</div>
              <div className="mt-0.5 text-[13px] font-medium text-[#08080A] tabular-nums">
                {state.dependencies.nativeMountActive
                  ? `Montada en ${state.dependencies.nativeMountLetter || state.driveLetter}:\\ (PID ${state.dependencies.nativeMountPid ?? '—'})`
                  : state.dependencies.nativeMountSupported
                    ? `Lista (${state.driveLetter}:\\)`
                    : `Configurada (${state.driveLetter}:\\)`}
              </div>
            </div>
          </div>

          {state.dependencies.nativeMountError && (
            <p className="mt-3 rounded-xl border border-red-200 bg-red-50/70 px-3 py-2 text-[12px] text-red-700">
              {state.dependencies.nativeMountError}
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <a
              href={`/api/windows/mount-script?driveLetter=${encodeURIComponent(selectedLetter)}`}
              download="montar-central-groupkaia-windows.ps1"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#000000] px-3.5 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-[#1C1C20]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Montador Windows (.ps1)</span>
            </a>
            <a
              href="/api/windows/rclone-conf"
              download="rclone.conf"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-1.5 text-[12px] font-medium text-[#08080A] transition-colors hover:bg-[#E9E9E9]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>rclone.conf</span>
            </a>
            <a
              href={`/api/windows/launcher-bat?driveLetter=${encodeURIComponent(selectedLetter)}`}
              download="iniciar-central-groupkaia-windows.bat"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-1.5 text-[12px] font-medium text-[#08080A] transition-colors hover:bg-[#E9E9E9]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Inicializador (.bat)</span>
            </a>
          </div>
        </section>

        {/* Transferencias Card */}
        <section
          aria-label="Transferências"
          className="rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 lg:col-span-5"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E6EC] pb-3.5">
            <h2 className="text-[15.5px] font-semibold tracking-[-0.01em] text-[#000000]">
              Transferências
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    void onUploadFiles(e.target.files);
                    e.target.value = '';
                  }
                }}
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#000000] px-3 py-1.5 text-[12px] font-medium text-white transition-colors hover:bg-[#1C1C20] disabled:opacity-50 whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Enviar arquivo</span>
              </button>

              {state.queue.jobs.length > 0 && (
                <>
                  <button
                    type="button"
                    disabled={busy || state.queue.isPaused}
                    onClick={() => void onPauseTransfers()}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-1.5 text-[12px] font-medium text-[#08080A] transition-colors hover:bg-[#E9E9E9] disabled:opacity-40"
                  >
                    <Pause className="h-3 w-3" />
                    Pausar
                  </button>
                  <button
                    type="button"
                    disabled={busy || !state.queue.isPaused}
                    onClick={() => void onResumeTransfers()}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-1.5 text-[12px] font-medium text-[#08080A] transition-colors hover:bg-[#E9E9E9] disabled:opacity-40"
                  >
                    <Play className="h-3 w-3" />
                    Retomar
                  </button>
                </>
              )}
            </div>
          </div>

          {state.queue.floodWaitUntilUtc && (
            <div className="mb-3 rounded-xl border border-[#D4D4DA] bg-[#FAFAFC] px-3 py-2 text-[12.5px] font-medium text-[#08080A]">
              FLOOD_WAIT activo — cola pausada hasta{' '}
              {new Date(state.queue.floodWaitUntilUtc).toLocaleTimeString('es-ES')}.
            </div>
          )}

          {state.queue.jobs.length === 0 ? (
            <p className="text-[13px] text-[#8C8C96]">Nenhuma transferência em andamento.</p>
          ) : (
            <div className="space-y-3.5">
              {state.queue.jobs.map((job) => {
                const pct =
                  job.totalBytes <= 0
                    ? job.status === TransferStatus.Completed
                      ? 100
                      : 0
                    : Math.min(100, Math.max(0, (job.transferredBytes / job.totalBytes) * 100));

                const actionLabel =
                  job.status === TransferStatus.Completed
                    ? 'concluído'
                    : job.status === TransferStatus.PausedFloodWait
                      ? 'pausado'
                      : job.status === TransferStatus.Queued
                        ? 'na fila'
                        : job.direction === TransferDirection.Upload
                          ? 'enviando'
                          : 'baixando';

                return (
                  <div key={job.id}>
                    <div className="mb-1.5 flex items-center justify-between gap-3 text-[12.5px]">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="font-medium text-[#08080A]">{actionLabel}</span>
                        <button
                          type="button"
                          onClick={() => onPreviewFile(job.virtualPath)}
                          title="Previsualizar archivo"
                          className="truncate text-left text-[#52525A] hover:text-[#000000] hover:underline"
                        >
                          {getFileName(job.virtualPath)}
                        </button>
                      </div>
                      <div className="flex shrink-0 items-center gap-2.5">
                        <span className="tabular-nums text-[#8C8C96]">
                          {formatBytesUi(job.transferredBytes)} / {formatBytesUi(job.totalBytes)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onPreviewFile(job.virtualPath)}
                          aria-label={`Pré-visualizar ${getFileName(job.virtualPath)}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E6E6EC] bg-[#FAFAFC] px-2 py-0.5 text-[11px] font-medium text-[#08080A] transition-colors hover:bg-[#E9E9E9]"
                        >
                          <Eye className="h-3 w-3" />
                          <span className="hidden sm:inline">Ver</span>
                        </button>
                      </div>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E9E9E9]">
                      <div
                        className="h-full rounded-full bg-[#000000] transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
