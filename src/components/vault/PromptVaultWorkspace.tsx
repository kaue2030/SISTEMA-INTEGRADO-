import { Bookmark, Folder, Home, Megaphone, Plus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { vaultApi } from '../../api/vaultClient';
import { compilePromptTemplate } from '../../core/promptParser';
import type {
  ItemKind,
  PromptItem,
  VaultSnapshot,
  WorkspaceViewMode,
} from '../../core/promptVaultTypes';
import { HomeView } from './HomeView';
import { PromptEditorModal } from './PromptEditorModal';
import { VoicesView } from './VoicesView';
import {
  ColumnFormModal,
  ShareExportModal,
  WorkspaceFormModal,
} from './WorkspaceModals';
import { WorkspaceView } from './WorkspaceView';

export type VaultNavTarget =
  | { view: 'home' }
  | { view: 'voices' }
  | { view: 'workspace'; workspaceId: string };

export function PromptVaultWorkspace() {
  const [snapshot, setSnapshot] = useState<VaultSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [activeTarget, setActiveTarget] = useState<VaultNavTarget>({
    view: 'workspace',
    workspaceId: 'ws-marketing',
  });
  const [viewMode, setViewMode] = useState<WorkspaceViewMode>('board');

  const [editorState, setEditorState] = useState<{
    mode: 'create' | 'edit';
    item?: PromptItem;
    defaultWorkspaceId: string;
    defaultColumnId: string;
    defaultKind?: ItemKind;
  } | null>(null);

  const [wsModal, setWsModal] = useState<'create' | 'edit' | null>(null);
  const [colModalOpen, setColModalOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [confirmDeleteWsId, setConfirmDeleteWsId] = useState<string | null>(null);

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 2400);
  }, []);

  const loadSnapshot = useCallback(async () => {
    try {
      const data = await vaultApi.getSnapshot();
      setSnapshot(data);
      setActiveTarget((prev) => {
        if (
          prev.view === 'workspace' &&
          !data.workspaces.some((w) => w.id === prev.workspaceId)
        ) {
          const fallback = data.workspaces.find((w) => w.id === 'ws-marketing') ?? data.workspaces[0];
          return fallback ? { view: 'workspace', workspaceId: fallback.id } : { view: 'home' };
        }
        return prev;
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo cargar la base de datos.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const handleCopyItem = async (item: PromptItem) => {
    const voice = item.voiceId
      ? snapshot?.voices.find((v) => v.id === item.voiceId) ?? null
      : null;
    const text = compilePromptTemplate(item.content, {}, voice, false);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    const res = await vaultApi.incrementUsage(item.id);
    setSnapshot(res.snapshot);
    notify(`Copiado: "${item.title}"`);
  };

  const handleToggleFavorite = async (item: PromptItem) => {
    const res = await vaultApi.updateItem(item.id, { isFavorite: !item.isFavorite });
    setSnapshot(res.snapshot);
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-8 text-[13.5px] text-[#8C8C96] shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        Cargando Prompts y Contextos...
      </div>
    );
  }

  if (errorMsg || !snapshot) {
    return (
      <div className="space-y-3 rounded-2xl border border-[#08080A] bg-[#000000] p-6 text-white">
        <p className="text-[14px] font-medium text-white">
          {errorMsg || 'No se pudo conectar al servidor de Prompts.'}
        </p>
        <button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setLoading(true);
            void loadSnapshot();
          }}
          className="rounded-xl bg-[#FFFFFF] px-3.5 py-2 text-[12.5px] font-semibold text-[#000000] hover:bg-[#E9E9E9]"
        >
          Reintentar
        </button>
      </div>
    );
  }

  const activeWorkspace =
    activeTarget.view === 'workspace'
      ? snapshot.workspaces.find((w) => w.id === activeTarget.workspaceId) ??
        snapshot.workspaces[0]
      : snapshot.workspaces[0];

  const firstColumnForActiveWs =
    snapshot.columns
      .filter((c) => c.workspaceId === activeWorkspace?.id)
      .sort((a, b) => a.position - b.position)[0] ?? snapshot.columns[0];

  const isHome = activeTarget.view === 'home';
  const isVoices = activeTarget.view === 'voices';

  return (
    <div className="prompt-vault-scope space-y-3 text-[#08080A]">
      {/* Native Central GroupKaia Sub-Navigation Bar */}
      <div className="flex flex-col gap-2.5 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] px-4 py-3 shadow-[0_1px_2px_rgba(0,0,0,0.03)] lg:flex-row lg:items-center lg:justify-between">
        <div className="flex shrink-0 items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#000000] text-white">
              <Bookmark className="h-4 w-4" />
            </div>
            <div className="leading-tight">
              <div className="text-[13.5px] font-semibold tracking-[-0.02em] text-[#08080A]">
                Prompts & Contextos
              </div>
              <div className="text-[11px] tabular-nums text-[#8C8C96]">
                Central GroupKaia · {snapshot.items.length} elementos
              </div>
            </div>
          </div>
        </div>

        <nav
          aria-label="Secciones de Prompts"
          className="flex w-full items-center gap-1 overflow-x-auto border-t border-[#E6E6EC] pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:w-auto lg:flex-1 lg:justify-end lg:border-t-0 lg:pt-0"
        >
          <button
            type="button"
            onClick={() => setActiveTarget({ view: 'home' })}
            aria-current={isHome ? 'page' : undefined}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12.5px] font-medium whitespace-nowrap transition-colors ${
              isHome
                ? 'bg-[#000000] font-semibold text-white'
                : 'text-[#52525A] hover:bg-[#FAFAFC] hover:text-[#08080A]'
            }`}
          >
            <Home className="h-3.5 w-3.5" />
            <span>Inicio</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTarget({ view: 'voices' })}
            aria-current={isVoices ? 'page' : undefined}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12.5px] font-medium whitespace-nowrap transition-colors ${
              isVoices
                ? 'bg-[#000000] font-semibold text-white'
                : 'text-[#52525A] hover:bg-[#FAFAFC] hover:text-[#08080A]'
            }`}
          >
            <Megaphone className="h-3.5 w-3.5" />
            <span>Voces</span>
          </button>

          <span className="mx-1 h-4 w-px shrink-0 bg-[#E6E6EC]" aria-hidden="true" />

          {snapshot.workspaces.map((ws) => {
            const active =
              activeTarget.view === 'workspace' && activeTarget.workspaceId === ws.id;
            const count = snapshot.items.filter((item) => item.workspaceId === ws.id).length;
            return (
              <button
                key={ws.id}
                type="button"
                onClick={() => setActiveTarget({ view: 'workspace', workspaceId: ws.id })}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12.5px] font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#000000] font-semibold text-white'
                    : 'text-[#52525A] hover:bg-[#FAFAFC] hover:text-[#08080A]'
                }`}
              >
                <Folder className="h-3.5 w-3.5" />
                <span>{ws.name}</span>
                <span
                  className={`text-[11px] tabular-nums ${
                    active ? 'text-[#A1A1AA]' : 'text-[#8C8C96]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setWsModal('create')}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-dashed border-[#D4D4DA] px-2.5 py-1.5 text-[12px] font-medium text-[#52525A] whitespace-nowrap transition-colors hover:border-[#000000] hover:bg-[#FAFAFC] hover:text-[#08080A]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Espacio</span>
          </button>
        </nav>
      </div>

      {/* Active Sub-View */}
      {activeTarget.view === 'home' && (
        <HomeView
          workspaces={snapshot.workspaces}
          columns={snapshot.columns}
          items={snapshot.items}
          onOpenWorkspace={(wsId) =>
            setActiveTarget({ view: 'workspace', workspaceId: wsId })
          }
          onOpenNewItem={() => {
            if (!activeWorkspace || !firstColumnForActiveWs) {
              setWsModal('create');
              notify('Crea primero un espacio de trabajo para guardar elementos.');
              return;
            }
            setEditorState({
              mode: 'create',
              defaultWorkspaceId: activeWorkspace.id,
              defaultColumnId: firstColumnForActiveWs.id,
            });
          }}
          onOpenItem={(item) =>
            setEditorState({
              mode: 'edit',
              item,
              defaultWorkspaceId: item.workspaceId,
              defaultColumnId: item.columnId,
            })
          }
          onCopyItem={handleCopyItem}
          onToggleFavorite={handleToggleFavorite}
        />
      )}

      {activeTarget.view === 'voices' && (
        <VoicesView
          voices={snapshot.voices}
          onCreateVoice={async (payload) => {
            const res = await vaultApi.createVoice(payload);
            setSnapshot(res.snapshot);
            notify(`Voz "${res.voice.name}" creada.`);
            return res.voice;
          }}
          onUpdateVoice={async (id, patch) => {
            const res = await vaultApi.updateVoice(id, patch);
            setSnapshot(res.snapshot);
            notify('Voz actualizada.');
          }}
          onDeleteVoice={async (id) => {
            const res = await vaultApi.deleteVoice(id);
            setSnapshot(res.snapshot);
            notify('Voz eliminada.');
          }}
        />
      )}

      {activeTarget.view === 'workspace' && activeWorkspace && (
        <WorkspaceView
          workspace={activeWorkspace}
          columns={snapshot.columns}
          items={snapshot.items}
          voices={snapshot.voices}
          viewMode={viewMode}
          onChangeViewMode={setViewMode}
          onOpenShare={() => setShareModalOpen(true)}
          onOpenVoices={() => setActiveTarget({ view: 'voices' })}
          onOpenNewItem={(columnId, kind) => {
            setEditorState({
              mode: 'create',
              defaultWorkspaceId: activeWorkspace.id,
              defaultColumnId: columnId ?? firstColumnForActiveWs?.id ?? '',
              defaultKind: kind,
            });
          }}
          onOpenItem={(item) =>
            setEditorState({
              mode: 'edit',
              item,
              defaultWorkspaceId: item.workspaceId,
              defaultColumnId: item.columnId,
            })
          }
          onCopyItem={handleCopyItem}
          onToggleFavorite={handleToggleFavorite}
          onMoveItem={async (itemId, targetColumnId) => {
            const res = await vaultApi.moveItem(itemId, targetColumnId);
            setSnapshot(res.snapshot);
          }}
          onOpenNewColumn={() => setColModalOpen(true)}
          onRenameWorkspace={() => setWsModal('edit')}
          onDeleteWorkspace={() => setConfirmDeleteWsId(activeWorkspace.id)}
          onDeleteColumn={async (colId) => {
            try {
              const res = await vaultApi.deleteColumn(colId);
              setSnapshot(res.snapshot);
              notify('Columna eliminada.');
            } catch (err) {
              notify(err instanceof Error ? err.message : 'No se pudo eliminar.');
            }
          }}
        />
      )}

      {editorState && (
        <PromptEditorModal
          mode={editorState.mode}
          initialItem={editorState.item}
          defaultWorkspaceId={editorState.defaultWorkspaceId}
          defaultColumnId={editorState.defaultColumnId}
          defaultKind={editorState.defaultKind}
          workspaces={snapshot.workspaces}
          columns={snapshot.columns}
          voices={snapshot.voices}
          onClose={() => setEditorState(null)}
          onSave={async (payload) => {
            if (payload.id) {
              const res = await vaultApi.updateItem(payload.id, payload);
              setSnapshot(res.snapshot);
              notify('Cambios guardados.');
            } else {
              const res = await vaultApi.createItem(payload);
              setSnapshot(res.snapshot);
              notify(`Guardado "${res.item.title}".`);
            }
          }}
          onDuplicate={async (id) => {
            const res = await vaultApi.duplicateItem(id);
            setSnapshot(res.snapshot);
            notify('Elemento duplicado.');
          }}
          onDelete={async (id) => {
            const res = await vaultApi.deleteItem(id);
            setSnapshot(res.snapshot);
            notify('Elemento eliminado.');
          }}
          onCopiedUsage={async (id) => {
            const res = await vaultApi.incrementUsage(id);
            setSnapshot(res.snapshot);
          }}
        />
      )}

      {wsModal && (
        <WorkspaceFormModal
          mode={wsModal}
          initialWorkspace={wsModal === 'edit' ? activeWorkspace : undefined}
          voices={snapshot.voices}
          onClose={() => setWsModal(null)}
          onSubmit={async (payload) => {
            if (wsModal === 'create') {
              const res = await vaultApi.createWorkspace(payload);
              setSnapshot(res.snapshot);
              setActiveTarget({ view: 'workspace', workspaceId: res.workspace.id });
              notify(`Espacio "${res.workspace.name}" creado.`);
            } else if (activeWorkspace) {
              const res = await vaultApi.updateWorkspace(activeWorkspace.id, payload);
              setSnapshot(res.snapshot);
              notify('Espacio actualizado.');
            }
          }}
        />
      )}

      {colModalOpen && activeWorkspace && (
        <ColumnFormModal
          onClose={() => setColModalOpen(false)}
          onSubmit={async (payload) => {
            const res = await vaultApi.createColumn({
              workspaceId: activeWorkspace.id,
              ...payload,
            });
            setSnapshot(res.snapshot);
            notify(`Columna "${res.column.title}" añadida.`);
          }}
        />
      )}

      {shareModalOpen && activeWorkspace && (
        <ShareExportModal
          workspace={activeWorkspace}
          columns={snapshot.columns}
          items={snapshot.items}
          voices={snapshot.voices}
          onClose={() => setShareModalOpen(false)}
          onImportItems={async (imported) => {
            const colId = firstColumnForActiveWs?.id;
            if (!colId) return;
            const res = await vaultApi.importItems({
              workspaceId: activeWorkspace.id,
              columnId: colId,
              items: imported,
            });
            setSnapshot(res.snapshot);
            notify(`Importados ${res.count} elemento(s).`);
          }}
        />
      )}

      {confirmDeleteWsId && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 text-[#08080A] shadow-2xl">
            <h2 className="text-[15.5px] font-semibold text-[#08080A]">
              ¿Eliminar este espacio?
            </h2>
            <p className="mt-1.5 text-[13px] text-[#52525A]">
              Se eliminarán todas sus columnas y elementos guardados dentro de él.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteWsId(null)}
                className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3.5 py-2 text-[13px] font-medium text-[#08080A] hover:bg-[#E9E9E9]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await vaultApi.deleteWorkspace(confirmDeleteWsId);
                    setSnapshot(res.snapshot);
                    setConfirmDeleteWsId(null);
                    const nextWs = res.snapshot.workspaces[0];
                    setActiveTarget(
                      nextWs
                        ? { view: 'workspace', workspaceId: nextWs.id }
                        : { view: 'home' }
                    );
                    notify('Espacio eliminado.');
                  } catch (err) {
                    setConfirmDeleteWsId(null);
                    notify(err instanceof Error ? err.message : 'No se pudo eliminar.');
                  }
                }}
                className="rounded-xl bg-[#000000] px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-[#1A1A1E]"
              >
                Sí, eliminar
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-5 bottom-5 z-50 rounded-xl border border-[#1E1E22] bg-[#000000] px-4 py-2 text-[13px] font-medium text-white shadow-xl"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
