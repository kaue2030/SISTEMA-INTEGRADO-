import { RefreshCw, FolderOpen } from 'lucide-react';
import { AppStatePayload } from '../api/client';

interface SincronizarViewProps {
  state: AppStatePayload;
  busy: boolean;
  onSyncPull: () => Promise<void>;
  onRebuildIndex: () => Promise<void>;
  onRestoreTrash: (id: string) => Promise<void>;
  onDeleteTrashPermanent: (id: string) => Promise<void>;
  onEmptyTrash: () => Promise<void>;
  onOpenFolder: (path: string) => void;
}

export function SincronizarView({
  state,
  busy,
  onSyncPull,
  onRebuildIndex,
  onRestoreTrash,
  onDeleteTrashPermanent,
  onEmptyTrash,
  onOpenFolder,
}: SincronizarViewProps) {
  return (
    <div className="space-y-3 text-[#08080A]">
      {/* Top 12-Col Bento Split */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Left NOIR Hero Card */}
        <section
          aria-label="Resumen de sincronización"
          className="flex flex-col justify-between rounded-2xl border border-[#08080A] bg-[#000000] p-5 text-white sm:p-6 lg:col-span-5"
        >
          <div>
            <div className="flex items-center justify-between text-[12px] text-[#8C8C96]">
              <span className="font-medium text-[#FAFAFC]">Sincronizar Nube</span>
              <span className="font-mono tabular-nums">revisión #{state.stats.revision}</span>
            </div>

            <h1 className="mt-4 text-[30px] leading-[1.08] font-semibold tracking-[-0.03em] text-white sm:text-[36px]">
              Sincronizar
            </h1>

            <div className="mt-4 flex items-baseline gap-4">
              <span className="text-[44px] leading-none font-normal tracking-[-0.035em] tabular-nums">
                {state.stats.fileCount.toLocaleString('es-ES')}
              </span>
              <span className="text-[13px] text-[#8C8C96]">
                archivos en {state.rootFolders.length} carpetas
              </span>
            </div>
          </div>

          <div className="my-4 flex items-center justify-center" aria-hidden="true">
            <svg width="150" height="150" viewBox="0 0 210 210" fill="none">
              {[0, 1, 2, 3, 4].map((i) => (
                <ellipse
                  key={i}
                  cx="105"
                  cy="105"
                  rx={24 + i * 14}
                  ry={40 + i * 9}
                  stroke="white"
                  strokeOpacity={0.14 + i * 0.09}
                  strokeWidth="0.9"
                />
              ))}
              <circle cx="105" cy="105" r="4" fill="#FFFFFF" />
            </svg>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void onSyncPull()}
              className="inline-flex items-center gap-2 rounded-xl bg-[#FFFFFF] px-4 py-2 text-[12.5px] font-semibold text-[#000000] transition-colors hover:bg-[#E9E9E9] disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Buscar mudanças agora</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onRebuildIndex()}
              className="rounded-xl border border-white/20 bg-white/5 px-3.5 py-2 text-[12.5px] font-medium text-white transition-colors hover:bg-white/15 disabled:opacity-50 whitespace-nowrap"
            >
              Reconstruir índice
            </button>
          </div>
        </section>

        {/* Right BLANC Card: Pastas na unidade */}
        <section
          aria-label="Pastas na unidade"
          className="flex flex-col justify-between rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 sm:p-6 lg:col-span-7"
        >
          <div>
            <div className="mb-4 flex items-center justify-between border-b border-[#E6E6EC] pb-3">
              <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-[#000000]">
                Pastas na unidade
              </h2>
              <span className="text-[12px] text-[#8C8C96] tabular-nums">
                {state.rootFolders.length} directorios
              </span>
            </div>

            {state.rootFolders.length === 0 ? (
              <p className="text-[13px] text-[#8C8C96]">Nenhuma pasta criada na raiz ainda.</p>
            ) : (
              <div className="divide-y divide-[#E6E6EC] overflow-hidden rounded-xl border border-[#E6E6EC] bg-[#FAFAFC]">
                {state.rootFolders.map((folder) => (
                  <div
                    key={folder.path}
                    className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[#E9E9E9]/60"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenFolder(folder.path)}
                      className="inline-flex items-center gap-2 truncate text-left text-[13.5px] font-medium text-[#08080A] hover:underline"
                    >
                      <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#8C8C96]" />
                      <span className="truncate">{folder.name}</span>
                    </button>
                    <span className="shrink-0 text-[12px] tabular-nums text-[#52525A]">
                      {folder.fileCount.toLocaleString('es-ES')} archivo(s) · sincronizada
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Bottom 12-Col Split: Papelera (BLANC) + Otros equipos (GRIS) */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <section
          aria-label="Fora da unidade"
          className="rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 sm:p-6 lg:col-span-7"
        >
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3 border-b border-[#E6E6EC] pb-3">
            <div>
              <h2 className="text-[15.5px] font-semibold tracking-[-0.01em] text-[#000000]">
                Fora da unidade
              </h2>
              <p className="mt-0.5 text-[12px] tabular-nums text-[#8C8C96]">
                {state.trash.length} arquivo(s) na lixeira (salvos en la nube hasta eliminar definitivamente)
              </p>
            </div>
            {state.trash.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onEmptyTrash()}
                className="rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-1.5 text-[12px] font-medium text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50 whitespace-nowrap"
              >
                Esvaziar lixeira
              </button>
            )}
          </div>

          {state.trash.length === 0 ? (
            <p className="text-[13px] text-[#8C8C96]">Nenhum arquivo fora da unidade.</p>
          ) : (
            <div className="divide-y divide-[#E6E6EC] overflow-hidden rounded-xl border border-[#E6E6EC] bg-[#FAFAFC]">
              {state.trash.map((entry) => (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5"
                >
                  <span className="min-w-0 truncate font-mono text-[12.5px] text-[#08080A]">
                    {entry.originalPath}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11.5px] text-[#8C8C96]">na lixeira</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onRestoreTrash(entry.id)}
                      aria-label={`Trazer de volta ${entry.originalPath}`}
                      className="rounded-xl border border-[#E6E6EC] bg-[#FFFFFF] px-3 py-1.5 text-[12px] font-medium text-[#08080A] transition-colors hover:bg-[#E9E9E9] disabled:opacity-50"
                    >
                      Trazer de volta
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onDeleteTrashPermanent(entry.id)}
                      aria-label={`Excluir permanentemente ${entry.originalPath}`}
                      className="rounded-xl border border-red-200 bg-red-50/70 px-3 py-1.5 text-[12px] font-medium text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50"
                    >
                      Excluir definitivamente
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section
          aria-label="Outros computadores"
          className="flex flex-col justify-between rounded-2xl border border-[#D4D4DA] bg-[#DCDCE0] p-5 text-[#08080A] sm:p-6 lg:col-span-5"
        >
          <div>
            <div className="flex items-center justify-between text-[12px] text-[#52525A]">
              <span className="font-medium text-[#08080A]">Outros computadores</span>
              <span className="font-mono tabular-nums">revisão #{state.stats.revision}</span>
            </div>
            <p className="mt-3 text-[13px] leading-relaxed text-[#52525A]">
              Para acessar seus arquivos em outro computador, conecte o mesmo workspace de Central GroupKaia com sua conta Telegram. O índice mais recente salvo no canal privado é baixado automaticamente.
            </p>
          </div>

          <div className="mt-5" aria-hidden="true">
            <svg viewBox="0 0 260 68" className="h-14 w-full" fill="none">
              {[0, 1, 2, 3].map((idx) => (
                <path
                  key={idx}
                  d={`M 8 34 C 58 ${10 + idx * 8}, 100 ${58 - idx * 8}, 135 34 C 170 ${10 + idx * 8}, 212 ${58 - idx * 8}, 252 34`}
                  stroke="#08080A"
                  strokeOpacity={0.14 + idx * 0.14}
                  strokeWidth="1"
                />
              ))}
              <circle cx="8" cy="34" r="2.8" fill="#000000" />
              <circle cx="252" cy="34" r="2.8" fill="#000000" />
            </svg>
          </div>
        </section>
      </div>
    </div>
  );
}
