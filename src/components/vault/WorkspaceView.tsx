import {
  Check,
  Columns3,
  Copy,
  LayoutGrid,
  List,
  Megaphone,
  MoreHorizontal,
  Plus,
  Search,
  Share2,
  Star,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { extractPromptVariables, filterPromptItems } from '../../core/promptParser';
import type {
  BrandVoice,
  ItemKind,
  PromptItem,
  PromptWorkspace,
  TargetModel,
  WorkspaceColumn,
  WorkspaceViewMode,
} from '../../core/promptVaultTypes';
import { PromptCard } from './PromptCard';
import { StatusGlyph } from './StatusGlyph';

interface WorkspaceViewProps {
  workspace: PromptWorkspace;
  columns: WorkspaceColumn[];
  items: PromptItem[];
  voices: BrandVoice[];
  viewMode: WorkspaceViewMode;
  onChangeViewMode: (mode: WorkspaceViewMode) => void;
  onOpenShare: () => void;
  onOpenVoices: () => void;
  onOpenNewItem: (columnId?: string, kind?: ItemKind) => void;
  onOpenItem: (item: PromptItem) => void;
  onCopyItem: (item: PromptItem) => Promise<void>;
  onToggleFavorite: (item: PromptItem) => void;
  onMoveItem: (itemId: string, targetColumnId: string) => Promise<void>;
  onOpenNewColumn: () => void;
  onRenameWorkspace: () => void;
  onDeleteWorkspace: () => void;
  onDeleteColumn: (columnId: string) => void;
}

const KIND_LABELS: Record<ItemKind, string> = {
  prompt: 'Prompt',
  note: 'Nota',
  snippet: 'Snippet',
  resource: 'Recurso',
};

export function WorkspaceView({
  workspace,
  columns,
  items,
  voices,
  viewMode,
  onChangeViewMode,
  onOpenShare,
  onOpenVoices,
  onOpenNewItem,
  onOpenItem,
  onCopyItem,
  onToggleFavorite,
  onMoveItem,
  onOpenNewColumn,
  onRenameWorkspace,
  onDeleteWorkspace,
  onDeleteColumn,
}: WorkspaceViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [modelFilter, setModelFilter] = useState<TargetModel | 'all'>('all');
  const [kindFilter, setKindFilter] = useState<ItemKind | 'all'>('all');
  const [showWorkspaceMenu, setShowWorkspaceMenu] = useState(false);
  const [openColMenuId, setOpenColMenuId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTargetColId, setDropTargetColId] = useState<string | null>(null);
  const [copiedRowId, setCopiedRowId] = useState<string | null>(null);

  const wsColumns = [...columns]
    .filter((c) => c.workspaceId === workspace.id)
    .sort((a, b) => a.position - b.position);

  const wsItems = items.filter((i) => i.workspaceId === workspace.id);
  const filteredItems = filterPromptItems(wsItems, {
    query: searchQuery,
    kind: kindFilter,
    model: modelFilter,
    workspaceId: workspace.id,
    onlyFavorites: false,
  });

  const activeVoice = workspace.defaultVoiceId
    ? voices.find((v) => v.id === workspace.defaultVoiceId)
    : null;

  const colToneById = new Map(wsColumns.map((c) => [c.id, c.tone]));

  return (
    <div className="space-y-3">
      {/* Workspace Action Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] px-5 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="min-w-0">
          <h1 className="truncate text-[17px] font-semibold tracking-[-0.02em] text-[#08080A]">
            {workspace.name}
          </h1>
          {workspace.description && (
            <p className="mt-0.5 truncate text-[12px] text-[#8C8C96]">
              {workspace.description}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenShare}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-2.5 py-1.5 text-[12.5px] font-medium text-[#08080A] whitespace-nowrap transition-colors hover:bg-[#E9E9E9]"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>Compartir</span>
          </button>

          <button
            type="button"
            onClick={onOpenVoices}
            title="Configurar voces y contextos del sistema"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-1.5 text-[12.5px] font-medium text-[#08080A] whitespace-nowrap transition-colors hover:bg-[#E9E9E9]"
          >
            <Megaphone className="h-3.5 w-3.5 text-[#08080A]" />
            <span className="max-w-[140px] truncate">
              {activeVoice ? activeVoice.name : 'Voz de Contexto'}
            </span>
          </button>

          {/* 3-Mode View Switcher */}
          <div
            role="group"
            aria-label="Cambiar vista"
            className="inline-flex shrink-0 items-center rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] p-0.5"
          >
            <button
              type="button"
              onClick={() => onChangeViewMode('list')}
              aria-label="Vista lista"
              aria-pressed={viewMode === 'list'}
              title="Vista lista"
              className={`rounded-lg p-1.5 transition-colors ${
                viewMode === 'list'
                  ? 'bg-[#000000] text-white'
                  : 'text-[#52525A] hover:text-[#08080A]'
              }`}
            >
              <List className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('grid')}
              aria-label="Vista cuadrícula"
              aria-pressed={viewMode === 'grid'}
              title="Vista cuadrícula"
              className={`rounded-lg p-1.5 transition-colors ${
                viewMode === 'grid'
                  ? 'bg-[#000000] text-white'
                  : 'text-[#52525A] hover:text-[#08080A]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('board')}
              aria-label="Vista tablero"
              aria-pressed={viewMode === 'board'}
              title="Vista tablero"
              className={`rounded-lg p-1.5 transition-colors ${
                viewMode === 'board'
                  ? 'bg-[#000000] text-white'
                  : 'text-[#52525A] hover:text-[#08080A]'
              }`}
            >
              <Columns3 className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Workspace Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowWorkspaceMenu((prev) => !prev)}
              aria-label="Opciones del espacio"
              aria-expanded={showWorkspaceMenu}
              className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] p-1.5 text-[#52525A] transition-colors hover:bg-[#E9E9E9] hover:text-[#08080A]"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
            {showWorkspaceMenu && (
              <div
                role="menu"
                onMouseLeave={() => setShowWorkspaceMenu(false)}
                className="absolute right-0 z-30 mt-1.5 w-52 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-1.5 shadow-xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowWorkspaceMenu(false);
                    onRenameWorkspace();
                  }}
                  className="flex w-full items-center rounded-xl px-3 py-2 text-left text-[13px] text-[#08080A] hover:bg-[#FAFAFC]"
                >
                  Editar nombre y voz
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowWorkspaceMenu(false);
                    onOpenNewColumn();
                  }}
                  className="flex w-full items-center rounded-xl px-3 py-2 text-left text-[13px] text-[#08080A] hover:bg-[#FAFAFC]"
                >
                  Añadir nueva columna
                </button>
                <div className="my-1 h-px bg-[#E6E6EC]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowWorkspaceMenu(false);
                    onDeleteWorkspace();
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px] text-[#08080A] hover:bg-[#E9E9E9]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Eliminar espacio</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenNewItem(wsColumns[0]?.id)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#000000] px-3.5 py-1.5 text-[12.5px] font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#1A1A1E]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Nuevo</span>
          </button>
        </div>
      </header>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="relative min-w-[220px] max-w-sm flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#8C8C96]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filtrar prompts, notas, etiquetas..."
            aria-label="Filtrar elementos en este espacio"
            className="w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] py-1.5 pr-3 pl-8 text-[13px] text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filtrar por tipo"
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as ItemKind | 'all')}
            className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-2.5 py-1.5 text-[12.5px] font-medium text-[#08080A] focus:border-[#000000] focus:outline-none"
          >
            <option value="all">Todos los tipos</option>
            <option value="prompt">Prompts</option>
            <option value="note">Notas</option>
            <option value="snippet">Snippets</option>
            <option value="resource">Recursos / Links</option>
          </select>

          <select
            aria-label="Filtrar por modelo"
            value={modelFilter}
            onChange={(e) => setModelFilter(e.target.value as TargetModel | 'all')}
            className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-2.5 py-1.5 text-[12.5px] font-medium text-[#08080A] focus:border-[#000000] focus:outline-none"
          >
            <option value="all">Todos los modelos</option>
            <option value="General">General</option>
            <option value="Gemini">Gemini</option>
            <option value="Claude">Claude</option>
            <option value="GPT">GPT</option>
            <option value="Midjourney">Midjourney</option>
            <option value="Cursor">Cursor</option>
          </select>
        </div>
      </div>

      {/* Main Content */}
      {wsItems.length === 0 && !searchQuery && kindFilter === 'all' && modelFilter === 'all' ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D4D4DA] bg-[#FFFFFF] px-6 py-16 text-center">
          <h2 className="text-[16px] font-semibold text-[#08080A]">
            Este espacio aún está vacío
          </h2>
          <p className="mt-1.5 max-w-md text-[13.5px] text-[#52525A]">
            Guarda tu primer prompt con variables {'{{ejemplo}}'}, una nota de referencia o un snippet reutilizable.
          </p>
          <button
            type="button"
            onClick={() => onOpenNewItem(wsColumns[0]?.id)}
            className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[#000000] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#1A1A1E]"
          >
            <Plus className="h-4 w-4" />
            <span>Crear primer elemento</span>
          </button>
        </div>
      ) : viewMode === 'board' ? (
        <div className="flex items-start gap-3 overflow-x-auto pb-4">
          {wsColumns.map((col) => {
            const colItems = filteredItems
              .filter((item) => item.columnId === col.id)
              .sort((a, b) => a.position - b.position);
            const isDropTarget = dropTargetColId === col.id;

            return (
              <section
                key={col.id}
                aria-label={`Columna ${col.title}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dropTargetColId !== col.id) {
                    setDropTargetColId(col.id);
                  }
                }}
                onDragLeave={() => {
                  if (dropTargetColId === col.id) {
                    setDropTargetColId(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDropTargetColId(null);
                  const itemId = e.dataTransfer.getData('text/plain') || draggingId;
                  setDraggingId(null);
                  if (itemId) {
                    void onMoveItem(itemId, col.id);
                  }
                }}
                className={`flex w-[296px] shrink-0 flex-col rounded-2xl border p-2.5 transition-colors sm:w-[310px] ${
                  isDropTarget
                    ? 'border-[#000000] bg-[#DCDCE0]'
                    : 'border-[#E6E6EC] bg-[#FAFAFC]'
                }`}
              >
                <div className="mb-2.5 flex items-center justify-between px-1.5 pt-0.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <StatusGlyph tone={col.tone} size={16} />
                    <h2 className="truncate text-[13.5px] font-semibold text-[#08080A]">
                      {col.title}
                    </h2>
                    <span className="text-[12.5px] font-medium tabular-nums text-[#8C8C96]">
                      {colItems.length}
                    </span>
                  </div>

                  <div className="relative flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => onOpenNewItem(col.id)}
                      aria-label={`Añadir elemento en ${col.title}`}
                      title={`Añadir en ${col.title}`}
                      className="rounded-lg p-1 text-[#52525A] transition-colors hover:bg-[#E9E9E9] hover:text-[#08080A]"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setOpenColMenuId((prev) => (prev === col.id ? null : col.id))
                      }
                      aria-label={`Opciones de columna ${col.title}`}
                      className="rounded-lg p-1 text-[#52525A] transition-colors hover:bg-[#E9E9E9] hover:text-[#08080A]"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>

                    {openColMenuId === col.id && (
                      <div
                        role="menu"
                        onMouseLeave={() => setOpenColMenuId(null)}
                        className="absolute top-7 right-0 z-20 w-44 rounded-xl border border-[#E6E6EC] bg-[#FFFFFF] p-1.5 shadow-xl"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenColMenuId(null);
                            onOpenNewItem(col.id);
                          }}
                          className="flex w-full rounded-lg px-3 py-1.5 text-left text-[12.5px] text-[#08080A] hover:bg-[#FAFAFC]"
                        >
                          Nuevo elemento aquí
                        </button>
                        {wsColumns.length > 1 && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenColMenuId(null);
                              onDeleteColumn(col.id);
                            }}
                            className="flex w-full rounded-lg px-3 py-1.5 text-left text-[12.5px] text-[#08080A] hover:bg-[#E9E9E9]"
                          >
                            Eliminar columna
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-2.5">
                  {colItems.map((item) => (
                    <PromptCard
                      key={item.id}
                      item={item}
                      tone={col.tone}
                      isDragging={draggingId === item.id}
                      onOpen={onOpenItem}
                      onCopy={onCopyItem}
                      onToggleFavorite={onToggleFavorite}
                      onDragStart={setDraggingId}
                      onDragEnd={() => {
                        setDraggingId(null);
                        setDropTargetColId(null);
                      }}
                    />
                  ))}

                  {colItems.length === 0 && (
                    <button
                      type="button"
                      onClick={() => onOpenNewItem(col.id)}
                      className="flex w-full items-center justify-center rounded-xl border border-dashed border-[#D4D4DA] bg-[#FFFFFF] py-6 text-[12.5px] font-medium text-[#52525A] transition-colors hover:border-[#000000] hover:text-[#08080A]"
                    >
                      + Añadir en {col.title}
                    </button>
                  )}
                </div>
              </section>
            );
          })}

          <button
            type="button"
            onClick={onOpenNewColumn}
            className="flex h-11 shrink-0 items-center gap-1.5 rounded-2xl border border-dashed border-[#D4D4DA] bg-[#FFFFFF] px-4 text-[13px] font-medium text-[#52525A] whitespace-nowrap transition-colors hover:border-[#000000] hover:text-[#08080A]"
          >
            <Plus className="h-4 w-4" />
            <span>Nueva columna</span>
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        filteredItems.length === 0 ? (
          <div className="rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] py-12 text-center text-[13.5px] text-[#8C8C96]">
            No hay elementos que coincidan con el filtro actual.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {filteredItems.map((item) => (
              <PromptCard
                key={item.id}
                item={item}
                tone={colToneById.get(item.columnId) ?? 'ideas'}
                onOpen={onOpenItem}
                onCopy={onCopyItem}
                onToggleFavorite={onToggleFavorite}
              />
            ))}
          </div>
        )
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] py-12 text-center text-[13.5px] text-[#8C8C96]">
          No hay elementos que coincidan con el filtro actual.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#E6E6EC] bg-[#FAFAFC] text-[12px] font-semibold text-[#52525A]">
                <th className="px-4 py-2.5">Título</th>
                <th className="px-3 py-2.5">Columna</th>
                <th className="px-3 py-2.5">Tipo</th>
                <th className="px-3 py-2.5">Modelo</th>
                <th className="px-3 py-2.5">Etiqueta</th>
                <th className="px-3 py-2.5 text-right">Vars</th>
                <th className="px-4 py-2.5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6EC]">
              {filteredItems.map((item) => {
                const col = wsColumns.find((c) => c.id === item.columnId);
                const varsCount = extractPromptVariables(item.content).length;
                const copied = copiedRowId === item.id;
                return (
                  <tr key={item.id} className="hover:bg-[#FAFAFC]">
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => onOpenItem(item)}
                        className="flex items-center gap-2 text-left font-medium text-[#08080A] hover:underline"
                      >
                        <StatusGlyph tone={col?.tone ?? 'ideas'} size={14} />
                        <span className="line-clamp-1">{item.title}</span>
                      </button>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-[#52525A]">
                      {col?.title ?? '—'}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-[#52525A]">
                      {KIND_LABELS[item.kind]}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-[#52525A]">
                      {item.targetModel}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-[#52525A]">
                      {item.tag || '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-[#8C8C96]">
                      {varsCount}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            await onCopyItem(item);
                            setCopiedRowId(item.id);
                            setTimeout(() => setCopiedRowId(null), 1500);
                          }}
                          aria-label={`Copiar '${item.title}'`}
                          className="rounded-lg p-1.5 text-[#52525A] hover:bg-[#E9E9E9] hover:text-[#08080A]"
                        >
                          {copied ? (
                            <Check className="h-3.5 w-3.5 text-[#000000]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(item)}
                          aria-label={`Favorito '${item.title}'`}
                          className="rounded-lg p-1.5 text-[#52525A] hover:bg-[#E9E9E9]"
                        >
                          <Star
                            className={`h-3.5 w-3.5 ${
                              item.isFavorite ? 'fill-[#000000] text-[#000000]' : ''
                            }`}
                          />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
