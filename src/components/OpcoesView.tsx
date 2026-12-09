import { useState, FormEvent } from 'react';
import { AlertTriangle, Check, ExternalLink, Smartphone, Trash2 } from 'lucide-react';
import { AppStatePayload } from '../api/client';

interface OpcoesViewProps {
  state: AppStatePayload;
  busy: boolean;
  onSaveOptions: (opts: {
    autoMountOnStartup: boolean;
    startMinimized: boolean;
    cacheMaxSizeGb: number;
    customCacheDirectory: string | null;
  }) => Promise<void>;
  onClearCache: () => Promise<void>;
  onCheckDependencies: () => Promise<void>;
  onRotateWebDavPassword?: () => Promise<void>;
  onSaveCredentials: (apiId: string, apiHash: string) => Promise<void>;
  onLogout: () => Promise<void>;
  onOpenMobileLink?: () => void;
  onResetAllSystemData?: (confirmText: string) => Promise<void>;
}

export function OpcoesView({
  state,
  busy,
  onSaveOptions,
  onClearCache,
  onCheckDependencies,
  onRotateWebDavPassword,
  onSaveCredentials,
  onLogout,
  onOpenMobileLink,
  onResetAllSystemData,
}: OpcoesViewProps) {
  const [autoMount, setAutoMount] = useState(state.settings.autoMountOnStartup);
  const [startMinimized, setStartMinimized] = useState(state.settings.startMinimized);
  const [cacheGbText, setCacheGbText] = useState(String(state.settings.cacheMaxSizeGb));
  const [cacheDir, setCacheDir] = useState(
    state.settings.customCacheDirectory || '/tmp/teledisco-cache'
  );
  const [apiId, setApiId] = useState(state.savedApiId || '');
  const [apiHash, setApiHash] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [depFeedback, setDepFeedback] = useState<string | null>(null);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resettingAll, setResettingAll] = useState(false);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsedGb = Number(cacheGbText);
    if (!Number.isFinite(parsedGb) || parsedGb < 1 || parsedGb > 500) {
      setFormError('Cache local máximo deve ser um número entre 1 e 500 GB.');
      return;
    }

    try {
      await onSaveOptions({
        autoMountOnStartup: autoMount,
        startMinimized,
        cacheMaxSizeGb: Math.round(parsedGb),
        customCacheDirectory: cacheDir.trim() || null,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar opções.');
    }
  };

  const handleSaveCreds = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      await onSaveCredentials(apiId, apiHash);
      setApiHash('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar credenciais.');
    }
  };

  return (
    <div className="space-y-3 text-[#08080A]">
      {formError && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50/70 px-4 py-3 text-[13px] text-red-700"
        >
          {formError}
        </div>
      )}

      {/* Top 12-Col Bento Split */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Left BLANC Card: Configurações gerais */}
        <form
          onSubmit={handleSave}
          className="flex flex-col justify-between rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 sm:p-6 lg:col-span-7"
        >
          <div>
            <div className="mb-4 flex items-center justify-between border-b border-[#E6E6EC] pb-3">
              <h1 className="text-[28px] leading-[1.08] font-semibold tracking-[-0.03em] text-[#000000]">
                Opciones
              </h1>
              <span className="text-[12px] text-[#8C8C96]">Sistema y Caché</span>
            </div>

            <div className="space-y-3">
              <label className="flex cursor-pointer items-center gap-3 text-[13.5px] text-[#08080A]">
                <input
                  type="checkbox"
                  checked={autoMount}
                  onChange={(e) => setAutoMount(e.target.checked)}
                  className="sr-only"
                />
                <span
                  aria-hidden="true"
                  className={`flex h-4 w-4 items-center justify-center rounded border ${
                    autoMount
                      ? 'border-[#000000] bg-[#000000] text-white'
                      : 'border-[#D4D4DA] bg-[#FFFFFF]'
                  }`}
                >
                  {autoMount && <Check className="h-3 w-3 stroke-[3]" />}
                </span>
                <span>Montar a unidade automaticamente ao abrir</span>
              </label>

              <label className="flex cursor-pointer items-center gap-3 text-[13.5px] text-[#08080A]">
                <input
                  type="checkbox"
                  checked={startMinimized}
                  onChange={(e) => setStartMinimized(e.target.checked)}
                  className="sr-only"
                />
                <span
                  aria-hidden="true"
                  className={`flex h-4 w-4 items-center justify-center rounded border ${
                    startMinimized
                      ? 'border-[#000000] bg-[#000000] text-white'
                      : 'border-[#D4D4DA] bg-[#FFFFFF]'
                  }`}
                >
                  {startMinimized && <Check className="h-3 w-3 stroke-[3]" />}
                </span>
                <span>Iniciar em modo compacto (bandeja no desktop Windows)</span>
              </label>
            </div>

            <div className="mt-5">
              <label
                htmlFor="cache-max-gb"
                className="mb-1.5 block text-[13px] font-medium text-[#08080A]"
              >
                Cache local máximo (GB)
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  id="cache-max-gb"
                  type="number"
                  min={1}
                  max={500}
                  value={cacheGbText}
                  onChange={(e) => setCacheGbText(e.target.value)}
                  className="w-24 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13.5px] tabular-nums text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
                />
                <span className="text-[12px] text-[#8C8C96]">
                  Arquivos recentes ficam em cache local (entre 1 e 500 GB).
                </span>
              </div>
            </div>

            <div className="mt-5">
              <label
                htmlFor="cache-dir-input"
                className="mb-1.5 block text-[13px] font-medium text-[#08080A]"
              >
                Local do cache (opcional — outra unidade)
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  id="cache-dir-input"
                  type="text"
                  value={cacheDir}
                  onChange={(e) => setCacheDir(e.target.value)}
                  className="min-w-[220px] flex-1 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13.5px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setCacheDir('/tmp/teledisco-cache')}
                  className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-4 py-2 text-[13px] font-medium text-[#08080A] hover:bg-[#E9E9E9]"
                >
                  Padrão
                </button>
              </div>
              <p className="mt-1.5 text-[12px] text-[#8C8C96]">
                Pasta usada pelo cache: {cacheDir || '/tmp/teledisco-cache'}
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-2 border-t border-[#E6E6EC] pt-4">
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-[#000000] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#1C1C20] disabled:opacity-50"
            >
              Salvar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onClearCache()}
              className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-4 py-2 text-[13px] font-medium text-[#08080A] hover:bg-[#E9E9E9] disabled:opacity-50"
            >
              Limpar cache local
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                await onCheckDependencies();
                setDepFeedback(
                  `Ambiente verificado (${state.dependencies.platform}) — WebDAV ${
                    state.dependencies.webDavActive ? 'ativo' : 'pronto para montar'
                  }.`
                );
              }}
              className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-4 py-2 text-[13px] font-medium text-[#08080A] hover:bg-[#E9E9E9] disabled:opacity-50"
            >
              Verificar dependências
            </button>
            {onRotateWebDavPassword && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onRotateWebDavPassword()}
                className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-4 py-2 text-[13px] font-medium text-[#08080A] hover:bg-[#E9E9E9] disabled:opacity-50"
              >
                Nova senha WebDAV
              </button>
            )}
          </div>
        </form>

        {/* Right NOIR Card: Dependências do sistema */}
        <section
          aria-label="Dependências do sistema"
          className="flex flex-col justify-between rounded-2xl border border-[#08080A] bg-[#000000] p-5 text-white sm:p-6 lg:col-span-5"
        >
          <div>
            <div className="flex items-center justify-between text-[12px] text-[#8C8C96]">
              <span className="font-medium text-[#FAFAFC]">Dependências do sistema</span>
              <span className="font-mono uppercase">{state.dependencies.platform}</span>
            </div>

            <div className="mt-5 space-y-3 text-[12.5px]">
              <div className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5">
                <div className="text-[11px] text-[#8C8C96]">Servidor WebDAV</div>
                <div className="mt-0.5 font-medium text-white">
                  {state.dependencies.webDavActive ? 'Activo' : 'Desmontado'}
                </div>
                <div className="mt-1 truncate font-mono text-[11px] text-[#8C8C96]">
                  {state.dependencies.webDavUrl} · {state.dependencies.webDavUsername}
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5">
                <div className="text-[11px] text-[#8C8C96]">WinFsp</div>
                <div className="mt-0.5 text-[#E9E9E9]">{state.dependencies.winFspNote}</div>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5">
                <div className="text-[11px] text-[#8C8C96]">rclone</div>
                <div className="mt-0.5 text-[#E9E9E9]">{state.dependencies.rcloneNote}</div>
              </div>

              {state.dependencies.nativeMountActive && (
                <div className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5">
                  <div className="text-[11px] text-[#8C8C96]">Unidade Windows</div>
                  <div className="mt-0.5 font-mono text-white">
                    Activa en {state.dependencies.nativeMountLetter || state.driveLetter}:\ (PID{' '}
                    {state.dependencies.nativeMountPid ?? '—'})
                  </div>
                </div>
              )}
            </div>

            {depFeedback && (
              <p className="mt-3 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-[12px] text-white">
                {depFeedback}
              </p>
            )}
          </div>

          <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-3 text-[11.5px] text-[#8C8C96] tabular-nums">
            <span>Puerto local WebDAV</span>
            <span className="text-[#FAFAFC]">Grupo KAIA 2026</span>
          </div>
        </section>
      </div>

      {/* Bottom BLANC Card: Conta e dados */}
      <form
        onSubmit={handleSaveCreds}
        className="rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 sm:p-6"
      >
        <div className="mb-4 flex items-center justify-between gap-2 border-b border-[#E6E6EC] pb-3">
          <h2 className="text-[15.5px] font-semibold tracking-[-0.01em] text-[#000000]">
            Conta e dados
          </h2>
          <a
            href="https://my.telegram.org"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#52525A] hover:text-[#000000] hover:underline"
          >
            my.telegram.org <ExternalLink className="h-3 w-3" />
          </a>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[190px_1fr]">
          <div>
            <label htmlFor="opt-api-id" className="mb-1.5 block text-[12px] text-[#8C8C96]">
              API ID
            </label>
            <input
              id="opt-api-id"
              type="text"
              value={apiId}
              onChange={(e) => setApiId(e.target.value)}
              placeholder="API ID"
              className="w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13.5px] tabular-nums text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="opt-api-hash" className="mb-1.5 block text-[12px] text-[#8C8C96]">
              API Hash
            </label>
            <input
              id="opt-api-hash"
              type="password"
              value={apiHash}
              onChange={(e) => setApiHash(e.target.value)}
              placeholder="API Hash"
              className="w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13.5px] text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-[#000000] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#1C1C20] disabled:opacity-50"
          >
            Salvar credenciais
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onLogout()}
            className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-4 py-2 text-[13px] font-medium text-[#08080A] hover:bg-[#E9E9E9] disabled:opacity-50"
          >
            Entrar com outra conta / Sair
          </button>
          {onOpenMobileLink && (
            <button
              type="button"
              onClick={onOpenMobileLink}
              className="inline-flex items-center gap-2 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-4 py-2 text-[13px] font-medium text-[#08080A] hover:bg-[#E9E9E9]"
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span>Acessar pelo celular</span>
            </button>
          )}
        </div>
      </form>

      {onResetAllSystemData && (
        <section
          aria-label="Reiniciar sistema desde cero"
          className="overflow-hidden rounded-2xl border border-[#991B1B]/35 bg-[#FFFFFF]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#991B1B]/25 bg-[#FEE2E2]/45 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#991B1B]" />
              <h2 className="text-[15px] font-semibold text-[#08080A]">
                Borrar todo el sistema (Iniciar desde cero)
              </h2>
            </div>
            <span className="font-mono text-[11px] font-semibold text-[#991B1B]">
              Puesta a cero global
            </span>
          </div>

          <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-2xl text-[13px] leading-relaxed text-[#52525A]">
              Elimina todos los prospectos, proyectos, presupuestos y finanzas de GroupKaia; vacía clientes, productos, facturas, asientos, dominios e incidencias de Contabilidad; borra Prompts y Voces, archivos de la Nube local y el registro de actividad. Conserva únicamente tu acceso y la estructura fiscal base.
            </p>

            <button
              type="button"
              disabled={busy || resettingAll}
              onClick={() => {
                setResetConfirmText('');
                setFormError(null);
                setResetModalOpen(true);
              }}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#991B1B] px-4 py-2.5 text-[13px] font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#7F1D1D] disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              <span>Borrar todo el sistema</span>
            </button>
          </div>
        </section>
      )}

      {resetModalOpen && onResetAllSystemData && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="global-reset-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#000000]/70 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (resetConfirmText.trim().toUpperCase() !== 'BORRAR TODO') return;
              setFormError(null);
              setResettingAll(true);
              try {
                await onResetAllSystemData(resetConfirmText.trim().toUpperCase());
                setResetModalOpen(false);
                setResetConfirmText('');
              } catch (err) {
                setFormError(
                  err instanceof Error ? err.message : 'No se pudieron borrar los datos.'
                );
              } finally {
                setResettingAll(false);
              }
            }}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] shadow-xl"
          >
            <div className="flex items-center gap-2 bg-[#991B1B] px-5 py-3.5 text-white">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <h2 id="global-reset-modal-title" className="text-sm font-bold">
                Confirmar borrado total del sistema
              </h2>
            </div>

            <div className="space-y-4 p-5 text-[12.5px] text-[#08080A]">
              <p className="leading-relaxed text-[#52525A]">
                Esta acción vaciará por completo GroupKaia, Contabilidad, Prompts y Voces, archivos en Nube local y registros para que empieces desde cero.
              </p>

              <div>
                <label
                  htmlFor="global-reset-confirm-input"
                  className="mb-1.5 block font-semibold text-[#08080A]"
                >
                  Escribe <span className="rounded bg-[#E9E9E9] px-1.5 py-0.5 font-mono">BORRAR TODO</span> para confirmar
                </label>
                <input
                  id="global-reset-confirm-input"
                  type="text"
                  autoFocus
                  value={resetConfirmText}
                  onChange={(e) => setResetConfirmText(e.target.value)}
                  placeholder="BORRAR TODO"
                  className="w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 font-mono text-[13px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[#E6E6EC] pt-3">
                <button
                  type="button"
                  disabled={resettingAll}
                  onClick={() => {
                    setResetModalOpen(false);
                    setResetConfirmText('');
                  }}
                  className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3.5 py-2 text-[12.5px] font-medium text-[#08080A] hover:bg-[#E9E9E9]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={
                    resettingAll || resetConfirmText.trim().toUpperCase() !== 'BORRAR TODO'
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#991B1B] px-4 py-2 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#7F1D1D] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{resettingAll ? 'Borrando...' : 'Confirmar borrado definitivo'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
