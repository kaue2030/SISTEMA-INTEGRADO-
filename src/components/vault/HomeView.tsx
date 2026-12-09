import { Plus, Search, Star } from 'lucide-react';
import { useState } from 'react';
import { filterPromptItems } from '../../core/promptParser';
import type {
  ItemKind,
  PromptItem,
  PromptWorkspace,
  TargetModel,
  WorkspaceColumn,
} from '../../core/promptVaultTypes';
import { PromptCard } from './PromptCard';

interface HomeViewProps {
  workspaces: PromptWorkspace[];
  columns: WorkspaceColumn[];
  items: PromptItem[];
  onOpenWorkspace: (workspaceId: string) => void;
  onOpenNewItem: () => void;
  onOpenItem: (item: PromptItem) => void;
  onCopyItem: (item: PromptItem) => Promise<void>;
  onToggleFavorite: (item: PromptItem) => void;
}

export function HomeView({
  workspaces,
  columns,
  items,
  onOpenWorkspace,
  onOpenNewItem,
  onOpenItem,
  onCopyItem,
  onToggleFavorite,
}: HomeViewProps) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<ItemKind | 'all'>('all');
  const [model, setModel] = useState<TargetModel | 'all'>('all');
  const [workspaceId, setWorkspaceId] = useState<string>('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  const filtered = filterPromptItems(items, {
    query,
    kind,
    model,
    workspaceId,
    onlyFavorites,
  });

  const colToneMap = new Map(columns.map((c) => [c.id, c.tone]));
  const wsNameMap = new Map(workspaces.map((w) => [w.id, w.name]));
  const favoritesCount = items.filter((i) => i.isFavorite).length;
  const totalUses = items.reduce((acc, i) => acc + i.usageCount, 0);

  return (
    <div className="space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] px-5 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <h1 className="text-[17px] font-semibold tracking-[-0.02em] text-[#08080A]">
          Inicio · Biblioteca General
        </h1>

        <button
          type="button"
          onClick={onOpenNewItem}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#000000] px-3.5 py-2 text-[12.5px] font-semibold text-white hover:bg-[#1A1A1E] whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Nuevo elemento</span>
        </button>
      </header>

      {/* Summary Strip — Noir / Blanc / Gris / Blanc Bento rhythm */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-[#08080A] bg-[#000000] px-5 py-4 text-white">
          <div className="text-[12px] font-medium text-[#A1A1AA]">Total guardado</div>
          <div className="mt-1.5 text-[32px] font-normal leading-none tracking-[-0.03em] tabular-nums text-white">
            {items.length}
          </div>
        </div>
        <div className="rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] px-5 py-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <div className="text-[12px] font-medium text-[#8C8C96]">Espacios</div>
          <div className="mt-1.5 text-[32px] font-normal leading-none tracking-[-0.03em] tabular-nums text-[#08080A]">
            {workspaces.length}
          </div>
        </div>
        <div className="rounded-2xl border border-[#D4D4DA] bg-[#DCDCE0] px-5 py-4">
          <div className="text-[12px] font-medium text-[#52525A]">Favoritos</div>
          <div className="mt-1.5 text-[32px] font-normal leading-none tracking-[-0.03em] tabular-nums text-[#08080A]">
            {favoritesCount}
          </div>
        </div>
        <div className="rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] px-5 py-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <div className="text-[12px] font-medium text-[#8C8C96]">Copias realizadas</div>
          <div className="mt-1.5 text-[32px] font-normal leading-none tracking-[-0.03em] tabular-nums text-[#000000]">
            {totalUses}
          </div>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-3 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#8C8C96]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por título, contenido, variable o etiqueta..."
            aria-label="Buscar en toda la biblioteca"
            className="w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] py-2 pr-3 pl-9 text-[13.5px] text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
          />
        </div>

        <select
          aria-label="Filtrar por espacio"
          value={workspaceId}
          onChange={(e) => setWorkspaceId(e.target.value)}
          className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[12.5px] font-medium text-[#08080A] focus:border-[#000000] focus:outline-none"
        >
          <option value="all">Todos los espacios</option>
          {workspaces.map((ws) => (
            <option key={ws.id} value={ws.id}>
              {ws.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filtrar por tipo"
          value={kind}
          onChange={(e) => setKind(e.target.value as ItemKind | 'all')}
          className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[12.5px] font-medium text-[#08080A] focus:border-[#000000] focus:outline-none"
        >
          <option value="all">Todos los tipos</option>
          <option value="prompt">Prompts</option>
          <option value="note">Notas</option>
          <option value="snippet">Snippets</option>
          <option value="resource">Recursos / Links</option>
        </select>

        <select
          aria-label="Filtrar por modelo"
          value={model}
          onChange={(e) => setModel(e.target.value as TargetModel | 'all')}
          className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[12.5px] font-medium text-[#08080A] focus:border-[#000000] focus:outline-none"
        >
          <option value="all">Todos los modelos</option>
          <option value="General">General</option>
          <option value="Gemini">Gemini</option>
          <option value="Claude">Claude</option>
          <option value="GPT">GPT</option>
          <option value="Midjourney">Midjourney</option>
          <option value="Cursor">Cursor</option>
        </select>

        <button
          type="button"
          onClick={() => setOnlyFavorites((f) => !f)}
          aria-pressed={onlyFavorites}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-[12.5px] font-medium whitespace-nowrap transition-colors ${
            onlyFavorites
              ? 'border-[#000000] bg-[#000000] text-white'
              : 'border-[#E6E6EC] bg-[#FAFAFC] text-[#08080A] hover:bg-[#E9E9E9]'
          }`}
        >
          <Star className={`h-3.5 w-3.5 ${onlyFavorites ? 'fill-white text-white' : ''}`} />
          <span>Solo favoritos</span>
        </button>
      </div>

      {/* Results */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D4D4DA] bg-[#FFFFFF] px-6 py-14 text-center">
          <p className="text-[14px] font-semibold text-[#08080A]">
            Sin resultados para esta búsqueda
          </p>
          <p className="mt-1 text-[13px] text-[#8C8C96]">
            Prueba limpiando los filtros o crea un elemento nuevo.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((item) => (
            <div key={item.id} className="space-y-1">
              <div className="flex items-center justify-between px-1 text-[11.5px] text-[#8C8C96]">
                <button
                  type="button"
                  onClick={() => onOpenWorkspace(item.workspaceId)}
                  className="font-medium hover:text-[#08080A] hover:underline"
                >
                  {wsNameMap.get(item.workspaceId) ?? 'Espacio'}
                </button>
                <span>{item.targetModel}</span>
              </div>
              <PromptCard
                item={item}
                tone={colToneMap.get(item.columnId) ?? 'ideas'}
                onOpen={onOpenItem}
                onCopy={onCopyItem}
                onToggleFavorite={onToggleFavorite}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
