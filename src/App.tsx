import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Bell, FolderOpen, Menu, Settings } from 'lucide-react';
import { api, AppStatePayload } from './api/client';
import { CentralDashboardView } from './components/CentralDashboardView';
import { ContabilidadView } from './components/erp/ContabilidadView';
import { ExplorerModal } from './components/ExplorerModal';
import { FilePreviewModal } from './components/FilePreviewModal';
import {
  ContabilidadDeepLinkTarget,
  GroupKaiaDeepLink,
  GroupKaiaView,
} from './components/groupkaia/GroupKaiaView';
import { LoginView } from './components/LoginView';
import { MobileLinkModal } from './components/MobileLinkModal';
import { OpcoesView } from './components/OpcoesView';
import { RegistroView } from './components/RegistroView';
import { CompactMenuPopover, NavSection } from './components/Sidebar';
import { SincronizarView } from './components/SincronizarView';
import { StreamingView } from './components/StreamingView';
import { UnidadeView } from './components/UnidadeView';
import { PromptVaultWorkspace } from './components/vault/PromptVaultWorkspace';
import { AuthState } from './core/types';

const SECTION_LABELS: Record<NavSection, string> = {
  Central: 'Central',
  GroupKaia: 'GroupKaia',
  Contabilidad: 'Contabilidad',
  Prompts: 'Prompts y Voces',
  Unidade: 'Nube / Disco',
  Streaming: 'Streaming',
  Sincronizar: 'Sincronizar',
  Opcoes: 'Opciones',
  Registro: 'Registro',
};

function resolveInitialSection(): NavSection {
  if (typeof window === 'undefined') return 'Central';
  const sec = new URLSearchParams(window.location.search).get('section')?.toLowerCase();
  switch (sec) {
    case 'central':
      return 'Central';
    case 'unidade':
      return 'Unidade';
    case 'streaming':
      return 'Streaming';
    case 'groupkaia':
      return 'GroupKaia';
    case 'contabilidad':
      return 'Contabilidad';
    case 'prompts':
    case 'promptvault':
      return 'Prompts';
    case 'sincronizar':
      return 'Sincronizar';
    case 'opcoes':
      return 'Opcoes';
    case 'registro':
      return 'Registro';
    default:
      return 'Central';
  }
}

export default function App() {
  const [state, setState] = useState<AppStatePayload | null>(null);
  const [activeSection, setActiveSection] = useState<NavSection>(() => resolveInitialSection());
  const [compactMenuOpen, setCompactMenuOpen] = useState(false);
  const explicitlyLoggedOutRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [explorerInitialPath, setExplorerInitialPath] = useState<string | null>(null);
  const [previewVirtualPath, setPreviewVirtualPath] = useState<string | null>(null);
  const [mobileLinkOpen, setMobileLinkOpen] = useState(false);

  const [kaiaDeepLink, setKaiaDeepLink] = useState<GroupKaiaDeepLink | null>(null);
  const [erpDeepLink, setErpDeepLink] = useState<
    (ContabilidadDeepLinkTarget & { nonce: number }) | null
  >(null);

  const showToast = useCallback((msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => {
      setStatusMessage((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  const refreshState = useCallback(async (): Promise<AppStatePayload> => {
    const next = await api.getState();
    setState(next);
    return next;
  }, []);

  // Handle initial load + ?autostart=1 + ?pair=...
  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const pairToken = params.get('pair');
        if (pairToken) {
          try {
            const paired = await api.redeemMobilePair({ token: pairToken });
            if (active) {
              setState(paired.state);
              showToast(`Dispositivo vinculado: ${paired.device.deviceName}`);
              const url = new URL(window.location.href);
              url.searchParams.delete('pair');
              window.history.replaceState({}, '', url.toString());
              return;
            }
          } catch (err) {
            if (active) {
              setAuthError(err instanceof Error ? err.message : 'Falha ao vincular dispositivo.');
            }
          }
        }

        const initial = await api.getState();
        if (!active) return;

        const forceLoginView = params.get('login') === '1';
        if (
          !forceLoginView &&
          !explicitlyLoggedOutRef.current &&
          initial.authState !== AuthState.Authenticated &&
          !initial.isRestoringSession
        ) {
          const demoRes = await api.loginDemo();
          if (active) setState(demoRes.state);
          return;
        }
        setState(initial);
      } catch (err) {
        if (active) {
          setAuthError(err instanceof Error ? err.message : 'Erro ao conectar ao servidor.');
        }
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [showToast]);

  // Background polling while authenticating or running live queues
  useEffect(() => {
    const timer = setInterval(() => {
      void api
        .getState()
        .then((next) => setState(next))
        .catch(() => {
          // Ignore transient polling failures
        });
    }, 4500);
    return () => clearInterval(timer);
  }, []);

  const runAction = async (fn: () => Promise<unknown>, successToast?: string) => {
    setBusy(true);
    try {
      await fn();
      await refreshState();
      if (successToast) showToast(successToast);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Operação falhou.');
    } finally {
      setBusy(false);
    }
  };

  if (!state) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#E9E9E9] text-[14px] text-[#52525A]">
        Inicializando Grupo KAIA...
      </div>
    );
  }

  const isAuthenticated = state.authState === AuthState.Authenticated;

  const handleSelectSection = (section: NavSection) => {
    setActiveSection(section);
    setCompactMenuOpen(false);
  };

  return (
    <div className="flex min-h-screen w-full bg-[#E9E9E9] text-[#08080A]">

      <main className="flex min-w-0 flex-1 flex-col">
        {!isAuthenticated ? (
          <div className="flex flex-1 flex-col items-center justify-center p-4 sm:p-8">
            <LoginView
              state={state}
              busy={busy}
              initialError={authError}
              onSaveCredentials={async (apiId, apiHash) => {
                setBusy(true);
                try {
                  const res = await api.saveCredentials(apiId, apiHash);
                  setState(res.state);
                } finally {
                  setBusy(false);
                }
              }}
              onStartQr={async () => {
                setBusy(true);
                try {
                  const res = await api.startQrLogin();
                  setState(res.state);
                } finally {
                  setBusy(false);
                }
              }}
              onCancelQr={async () => {
                setBusy(true);
                try {
                  const res = await api.cancelQrLogin();
                  setState(res.state);
                } finally {
                  setBusy(false);
                }
              }}
              onStartPhone={async (phone) => {
                setBusy(true);
                try {
                  const res = await api.startPhoneLogin(phone);
                  setState(res.state);
                } finally {
                  setBusy(false);
                }
              }}
              onSubmitPhoneStep={async (value) => {
                setBusy(true);
                try {
                  const res = await api.submitPhoneStep(value);
                  setState(res.state);
                } finally {
                  setBusy(false);
                }
              }}
              onEnterDemo={async () => {
                setBusy(true);
                try {
                  const res = await api.loginDemo();
                  setState(res.state);
                } finally {
                  setBusy(false);
                }
              }}
              onReconnectSaved={async () => {
                setBusy(true);
                try {
                  const res = await api.reconnectSavedSession();
                  setState(res.state);
                } finally {
                  setBusy(false);
                }
              }}
              onPairWithCode={async (code) => {
                setBusy(true);
                try {
                  const res = await api.redeemMobilePair({ code });
                  setState(res.state);
                  showToast(`Conectado: ${res.device.deviceName}`);
                } finally {
                  setBusy(false);
                }
              }}
            />
          </div>
        ) : activeSection === 'Central' ? (
          <CentralDashboardView
            appState={state}
            onOpenExplorer={(initialPath) => setExplorerInitialPath(initialPath || '/')}
            onNavigateSection={(section, opts) => {
              if (section === 'GroupKaia' && opts?.kaiaTab) {
                setKaiaDeepLink({ tab: opts.kaiaTab, nonce: Date.now() });
              }
              if (section === 'Contabilidad' && opts?.contabilidadTab) {
                setErpDeepLink({ tab: opts.contabilidadTab, nonce: Date.now() });
              }
              handleSelectSection(section);
            }}
          />
        ) : activeSection === 'Streaming' ? (
          <div className="relative min-h-screen">
            <div className="fixed top-12 left-4 z-50 sm:left-8">
              <div className="relative">
                <CompactMenuPopover
                  isOpen={compactMenuOpen}
                  activeSection={activeSection}
                  onClose={() => setCompactMenuOpen(false)}
                  onSelectSection={handleSelectSection}
                  align="left"
                  theme="dark"
                />
              </div>
            </div>
            <StreamingView
              account={state.account}
              onOpenMenu={() => setCompactMenuOpen((v) => !v)}
              onOpenMobileLink={() => setMobileLinkOpen(true)}
              onNavigateSection={handleSelectSection}
              onLogout={async () => {
                explicitlyLoggedOutRef.current = true;
                await runAction(() => api.logout(), 'Sessão encerrada.');
              }}
              onStatusMessage={showToast}
            />
          </div>
        ) : (
          <div className="min-h-screen w-full bg-[#E9E9E9] p-2.5 text-[#08080A] sm:p-4">
            <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-3">
              <header className="relative z-30 flex items-center justify-between gap-3 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] px-4 py-3 sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleSelectSection('Central')}
                    className="group inline-flex min-w-0 items-center gap-2.5 rounded-xl px-1 py-1 text-left transition-colors hover:bg-[#E9E9E9]/70 whitespace-nowrap"
                    aria-label="Volver a Central Grupo KAIA"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#000000] text-white">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <polygon points="4,4 8.5,4 8.5,10 4,14.5" fill="currentColor" />
                        <polygon points="4,16.5 14.5,6 20,6 4,21" fill="currentColor" />
                        <polygon points="11.5,14.5 14.5,11.5 20,19 15.5,19" fill="currentColor" />
                      </svg>
                    </span>
                    <span className="h-4 w-px bg-[#08080A]/25 shrink-0" aria-hidden="true" />
                    <span className="text-[14px] font-semibold tracking-[0.06em] text-[#08080A]">
                      K Λ I Λ
                    </span>
                  </button>

                  <span className="hidden h-4 w-px bg-[#E6E6EC] sm:block" aria-hidden="true" />
                  <span className="hidden truncate text-[13.5px] font-medium text-[#52525A] sm:inline">
                    {SECTION_LABELS[activeSection]}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleSelectSection('Central')}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 text-[12.5px] font-medium text-[#08080A] transition-colors hover:bg-[#E9E9E9] whitespace-nowrap shrink-0"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Central</span>
                  </button>

                  <div className="relative">
                    <button
                      type="button"
                      data-compact-menu-trigger="true"
                      onClick={() => setCompactMenuOpen((v) => !v)}
                      aria-label="Abrir menú de módulos"
                      aria-expanded={compactMenuOpen}
                      aria-haspopup="menu"
                      className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-[12.5px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                        compactMenuOpen
                          ? 'border-[#08080A] bg-[#08080A] text-white'
                          : 'border-[#E6E6EC] bg-[#FAFAFC] text-[#08080A] hover:bg-[#E9E9E9]'
                      }`}
                    >
                      <Menu className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Menú</span>
                    </button>

                    <CompactMenuPopover
                      isOpen={compactMenuOpen}
                      activeSection={activeSection}
                      onClose={() => setCompactMenuOpen(false)}
                      onSelectSection={handleSelectSection}
                      align="right"
                      theme="light"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => setExplorerInitialPath('/')}
                    aria-label="Abrir explorador de nube"
                    title="Explorador Nube"
                    className="hidden h-9 w-9 items-center justify-center rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] text-[#08080A] transition-colors hover:bg-[#E9E9E9] sm:flex shrink-0"
                  >
                    <FolderOpen className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectSection('Registro')}
                    aria-label="Ver registro de actividad"
                    title="Registro"
                    className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors shrink-0 ${
                      activeSection === 'Registro'
                        ? 'border-[#08080A] bg-[#000000] text-white'
                        : 'border-[#E6E6EC] bg-[#FAFAFC] text-[#08080A] hover:bg-[#E9E9E9]'
                    }`}
                  >
                    <Bell className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectSection('Opcoes')}
                    aria-label="Configuración del sistema"
                    title="Opciones"
                    className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors shrink-0 ${
                      activeSection === 'Opcoes'
                        ? 'border-[#08080A] bg-[#000000] text-white'
                        : 'border-[#E6E6EC] bg-[#FAFAFC] text-[#08080A] hover:bg-[#E9E9E9]'
                    }`}
                  >
                    <Settings className="h-4 w-4" />
                  </button>
                </div>
              </header>

              <div className="min-w-0 flex-1">
              {activeSection === 'Unidade' && (
                <UnidadeView
                  state={state}
                  busy={busy}
                  onMount={async (driveLetter) => {
                    await runAction(() => api.mountDrive(driveLetter), `Unidade ${driveLetter}: montada.`);
                  }}
                  onUnmount={async () => {
                    await runAction(() => api.unmountDrive(), 'Unidade desmontada.');
                  }}
                  onOpenExplorer={(initialPath) => setExplorerInitialPath(initialPath || '/')}
                  onPreviewFile={(virtualPath) => setPreviewVirtualPath(virtualPath)}
                  onOpenMobileLink={() => setMobileLinkOpen(true)}
                  onCheckDependencies={async () => {
                    await runAction(() => api.checkDependencies(), 'Dependências verificadas.');
                  }}
                  onPauseTransfers={async () => {
                    await runAction(() => api.pauseTransfers(), 'Transferências pausadas.');
                  }}
                  onResumeTransfers={async () => {
                    await runAction(() => api.resumeTransfers(), 'Transferências retomadas.');
                  }}
                  onUploadFiles={async (files) => {
                    setBusy(true);
                    try {
                      for (const file of Array.from(files)) {
                        await api.uploadFile(`/${file.name}`, file);
                      }
                      await refreshState();
                      showToast(`${files.length} arquivo(s) enviado(s) com sucesso.`);
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Erro no envio.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                />
              )}

              {activeSection === 'GroupKaia' && (
                <GroupKaiaView
                  initialTarget={kaiaDeepLink}
                  onOpenExplorer={(virtualPath) => setExplorerInitialPath(virtualPath)}
                  onPreviewFile={(virtualPath) => setPreviewVirtualPath(virtualPath)}
                  onDriveMutated={async () => {
                    await refreshState();
                  }}
                  onStatusMessage={showToast}
                  onOpenContabilidad={(target) => {
                    if (target) {
                      setErpDeepLink({ ...target, nonce: Date.now() });
                    }
                    setActiveSection('Contabilidad');
                  }}
                />
              )}

              {activeSection === 'Contabilidad' && (
                <ContabilidadView
                  initialTarget={erpDeepLink}
                  onOpenExplorer={(virtualPath) => setExplorerInitialPath(virtualPath)}
                  onPreviewFile={(virtualPath) => setPreviewVirtualPath(virtualPath)}
                  onDriveMutated={async () => {
                    await refreshState();
                  }}
                  onStatusMessage={showToast}
                  onOpenGroupKaia={(target) => {
                    if (target) {
                      setKaiaDeepLink(target);
                    }
                    setActiveSection('GroupKaia');
                  }}
                />
              )}

              {activeSection === 'Prompts' && <PromptVaultWorkspace />}

              {activeSection === 'Sincronizar' && (
                <SincronizarView
                  state={state}
                  busy={busy}
                  onSyncPull={async () => {
                    await runAction(() => api.syncPull(), 'Índice atualizado da nuvem.');
                  }}
                  onRebuildIndex={async () => {
                    await runAction(() => api.rebuildIndex(), 'Índice reconstruído.');
                  }}
                  onRestoreTrash={async (id) => {
                    await runAction(() => api.restoreTrash(id), 'Arquivo restaurado da lixeira.');
                  }}
                  onDeleteTrashPermanent={async (id) => {
                    await runAction(() => api.deleteTrashPermanent(id), 'Excluído permanentemente do Telegram.');
                  }}
                  onEmptyTrash={async () => {
                    await runAction(() => api.emptyTrash(), 'Lixeira esvaziada.');
                  }}
                  onOpenFolder={(folderPath) => setExplorerInitialPath(folderPath)}
                />
              )}

              {activeSection === 'Opcoes' && (
                <OpcoesView
                  state={state}
                  busy={busy}
                  onSaveOptions={async (opts) => {
                    await runAction(() => api.saveOptions(opts), 'Opções salvas.');
                  }}
                  onClearCache={async () => {
                    await runAction(() => api.clearLocalCache(), 'Cache limpo.');
                  }}
                  onCheckDependencies={async () => {
                    await runAction(() => api.checkDependencies(), 'Dependências verificadas.');
                  }}
                  onRotateWebDavPassword={async () => {
                    await runAction(() => api.rotateWebDavPassword(), 'Senha WebDAV atualizada.');
                  }}
                  onSaveCredentials={async (apiId, apiHash) => {
                    await runAction(() => api.saveCredentials(apiId, apiHash), 'Credenciais salvas.');
                  }}
                  onLogout={async () => {
                    explicitlyLoggedOutRef.current = true;
                    await runAction(() => api.logout(), 'Sessão encerrada.');
                  }}
                  onOpenMobileLink={() => setMobileLinkOpen(true)}
                  onResetAllSystemData={async (confirmText) => {
                    await runAction(async () => {
                      await api.resetAllSystemData(confirmText);
                      try {
                        window.localStorage.removeItem('fs_dh_dismissed_alerts_v1');
                        window.localStorage.removeItem('teledisco_my_list');
                        window.localStorage.removeItem('teledisco_continue_watching');
                        window.localStorage.removeItem('teledisco_auto_sync_hub');
                      } catch {
                        // Ignore localStorage cleanup errors
                      }
                    }, 'Todos los datos del sistema fueron borrados. Sistema iniciado desde cero.');
                  }}
                />
              )}

              {activeSection === 'Registro' && (
                <RegistroView
                  logs={state.logs}
                  busy={busy}
                  onClearLogs={async () => {
                    await runAction(() => api.clearLogs(), 'Registro limpo.');
                  }}
                />
              )}
              </div>
            </div>
          </div>
        )}
      </main>

      {explorerInitialPath !== null && (
        <ExplorerModal
          initialPath={explorerInitialPath}
          driveLetter={state.driveLetter}
          onClose={() => setExplorerInitialPath(null)}
          onMutated={async () => {
            await refreshState();
          }}
        />
      )}

      {previewVirtualPath !== null && (
        <FilePreviewModal
          virtualPath={previewVirtualPath}
          onClose={() => setPreviewVirtualPath(null)}
        />
      )}

      {mobileLinkOpen && (
        <MobileLinkModal
          onClose={() => setMobileLinkOpen(false)}
          onStatusMessage={showToast}
        />
      )}

      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-5 bottom-5 z-50 rounded-xl border border-[#08080A] bg-[#000000] px-4 py-2.5 text-[13px] font-medium text-white shadow-xl"
        >
          {statusMessage}
        </div>
      )}
    </div>
  );
}
