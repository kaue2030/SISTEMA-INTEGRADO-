import { FormEvent, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clapperboard,
  FolderOpen,
  HardDrive,
  Layers,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  Smartphone,
  Tv,
  Upload,
  X,
} from 'lucide-react';
import { StreamingCatalogPayload } from '../api/client';
import { isHubEntryVerified } from '../core/streamingCatalog';
import { StreamingHubEntry } from '../core/types';
import { NavSection } from './Sidebar';

interface ControlZoneModalProps {
  catalog: StreamingCatalogPayload;
  busy: boolean;
  loading: boolean;
  openingHubId: string | null;
  openingAllHub: boolean;
  syncingStepNow: boolean;
  autoSyncHub: boolean;
  syncCountdownSec: number;
  onClose: () => void;
  onToggleAutoSync: () => void;
  onSyncHubStep: () => void;
  onOpenAllHubEntries: () => void;
  onOpenHubEntry: (entry: StreamingHubEntry) => void;
  onSelectChannel: (channelId: string) => void;
  onSaveEnabledChannels: (ids: number[], msg?: string) => void;
  onCreateChannel: (title: string) => Promise<void>;
  onRefreshCatalog: () => void;
  onEnrichTmdb: (overwrite?: boolean) => void;
  onOpenUpload: () => void;
  onOpenMobileLink?: () => void;
  onNavigateSection?: (section: NavSection) => void;
}

type ControlTab = 'central' | 'channels' | 'system';

export function ControlZoneModal({
  catalog,
  busy,
  loading,
  openingHubId,
  openingAllHub,
  syncingStepNow,
  autoSyncHub,
  syncCountdownSec,
  onClose,
  onToggleAutoSync,
  onSyncHubStep,
  onOpenAllHubEntries,
  onOpenHubEntry,
  onSelectChannel,
  onSaveEnabledChannels,
  onCreateChannel,
  onRefreshCatalog,
  onEnrichTmdb,
  onOpenUpload,
  onOpenMobileLink,
  onNavigateSection,
}: ControlZoneModalProps) {
  const [activeTab, setActiveTab] = useState<ControlTab>('central');
  const [hubFilter, setHubFilter] = useState('');
  const [newChannelName, setNewChannelName] = useState('');
  const [creatingChannel, setCreatingChannel] = useState(false);

  const availableChannels = catalog.availableChannels ?? catalog.channels ?? [];
  const hiddenAdminChannelCount = catalog.hiddenAdminChannelCount ?? 0;
  const hubEntries = catalog.hubEntries ?? [];

  const summary = catalog.hubSyncSummary ?? {
    totalCount: hubEntries.length,
    syncedCount: hubEntries.filter(isHubEntryVerified).length,
    pendingCount: hubEntries.filter((e) => !isHubEntryVerified(e)).length,
    errorCount: hubEntries.filter((e) => Boolean(e.resolveError)).length,
    floodWaitUntilUtc: null,
    floodWaitMessage: null,
    lastSyncedAtUtc: null,
  };

  const progressPct =
    summary.totalCount > 0
      ? Math.round((summary.syncedCount / summary.totalCount) * 100)
      : 100;

  const filteredHub = useMemo(() => {
    const q = hubFilter.trim().toLowerCase();
    if (!q) return hubEntries;
    return hubEntries.filter((e) =>
      `${e.title} ${e.hubChannelTitle} ${e.resolvedChannelTitle || ''} ${e.targetUrl}`
        .toLowerCase()
        .includes(q)
    );
  }, [hubEntries, hubFilter]);

  const handleCreateChannelSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newChannelName.trim();
    if (!trimmed) return;
    setCreatingChannel(true);
    try {
      await onCreateChannel(trimmed);
      setNewChannelName('');
    } finally {
      setCreatingChannel(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Zona de Controle Central GroupKaia"
      className="fixed inset-0 z-[58] flex items-center justify-center bg-black/45 p-3 backdrop-blur-[2px] sm:p-6"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-[22px] border border-black/[0.08] bg-[#EFEFEA] text-[#171717] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.08] bg-[#FCFCFA] px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EEF3EA] text-[#557044]">
              <SlidersHorizontal className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[#171717]">
                Zona de Controle
              </h2>
              <p className="text-[12px] text-[#6B6B68]">
                Canais inscritos, sincronização gradual da central e metadados do TMDB
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar Zona de Controle"
            className="rounded-xl border border-black/[0.08] bg-white p-2 text-[#6B6B68] transition-colors hover:text-[#171717]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-black/[0.08] bg-white px-5 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveTab('central')}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[12.5px] font-medium transition-colors ${
              activeTab === 'central'
                ? 'bg-[#171717] text-white'
                : 'bg-[#F7F7F3] text-[#6B6B68] hover:bg-[#EFEFEA] hover:text-[#171717]'
            }`}
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>Central & Sync</span>
            <span
              className={`rounded px-1.5 py-0.5 text-[11px] tabular-nums ${
                activeTab === 'central' ? 'bg-white/15 text-[#E3F16D]' : 'bg-black/[0.06] text-[#171717]'
              }`}
            >
              {summary.syncedCount}/{summary.totalCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('channels')}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[12.5px] font-medium transition-colors ${
              activeTab === 'channels'
                ? 'bg-[#171717] text-white'
                : 'bg-[#F7F7F3] text-[#6B6B68] hover:bg-[#EFEFEA] hover:text-[#171717]'
            }`}
          >
            <Tv className="h-3.5 w-3.5" />
            <span>Canais ({catalog.channels.length}/{availableChannels.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('system')}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[12.5px] font-medium transition-colors ${
              activeTab === 'system'
                ? 'bg-[#171717] text-white'
                : 'bg-[#F7F7F3] text-[#6B6B68] hover:bg-[#EFEFEA] hover:text-[#171717]'
            }`}
          >
            <Settings className="h-3.5 w-3.5" />
            <span>TMDB & Sistema</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          {activeTab === 'central' && (
            <div className="space-y-5">
              {/* Sync Progress & Controls Card */}
              <div className="rounded-2xl border border-black/[0.08] bg-white p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[15px] font-semibold text-[#171717]">
                        Sincronização periódica da central
                      </h3>
                      {summary.pendingCount === 0 && summary.totalCount > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#EEF3EA] px-2 py-0.5 text-[11px] font-semibold text-[#3F5831]">
                          <Check className="h-3 w-3" />
                          <span>Tudo sincronizado</span>
                        </span>
                      ) : summary.pendingCount > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#FDF8EC] px-2 py-0.5 text-[11px] font-semibold text-[#8A641E]">
                          <span>{summary.pendingCount} pendente(s)</span>
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-[12.5px] text-[#6B6B68]">
                      As séries dos canais centrais são resolvidas aos poucos e adicionadas ao catálogo principal sem poluir a tela inicial.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={onToggleAutoSync}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[12px] font-medium transition-colors ${
                        autoSyncHub
                          ? 'border-[#557044]/30 bg-[#EEF3EA] text-[#3F5831] hover:bg-[#E1EBD9]'
                          : 'border-black/[0.1] bg-[#F7F7F3] text-[#6B6B68] hover:text-[#171717]'
                      }`}
                    >
                      {autoSyncHub ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      <span>
                        {autoSyncHub
                          ? summary.pendingCount > 0
                            ? `Auto ativo (${syncCountdownSec}s)`
                            : 'Auto ativo'
                          : 'Auto pausado'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={syncingStepNow || openingAllHub || summary.pendingCount === 0}
                      onClick={onSyncHubStep}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#171717] px-3.5 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-[#2E2E2B] disabled:opacity-45"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${syncingStepNow ? 'animate-spin' : ''}`} />
                      <span>{syncingStepNow ? 'Sincronizando...' : 'Sincronizar próximo lote'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={openingAllHub || syncingStepNow || hubEntries.length === 0}
                      onClick={onOpenAllHubEntries}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.1] bg-[#F7F7F3] px-3 py-1.5 text-[12px] font-medium text-[#171717] transition-colors hover:bg-[#EFEFEA] disabled:opacity-45"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${openingAllHub ? 'animate-spin' : ''}`} />
                      <span>{openingAllHub ? 'Verificando tudo...' : 'Verificar todos'}</span>
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between text-[11.5px] tabular-nums text-[#6B6B68]">
                    <span>
                      {summary.syncedCount} de {summary.totalCount} entradas sincronizadas no catálogo
                    </span>
                    <span className="font-semibold text-[#171717]">{progressPct}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-black/[0.08]">
                    <div
                      className="h-full rounded-full bg-[#557044] transition-all duration-300"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>

                {summary.floodWaitMessage && (
                  <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#B98B38]/35 bg-[#FDF8EC] px-3 py-2 text-[12px] text-[#8A641E]">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{summary.floodWaitMessage}</span>
                  </div>
                )}
              </div>

              {/* Search Hub Entries */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-[14px] font-semibold text-[#171717]">
                  Séries e canais da central ({filteredHub.length})
                </h3>
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#6B6B68]" />
                  <input
                    type="search"
                    value={hubFilter}
                    onChange={(e) => setHubFilter(e.target.value)}
                    placeholder="Filtrar séries da central..."
                    className="w-full rounded-xl border border-black/[0.1] bg-white py-1.5 pr-3 pl-9 text-[12.5px] text-[#171717] placeholder-[#9D9D99] focus:border-[#557044] focus:outline-none"
                  />
                </div>
              </div>

              {filteredHub.length === 0 ? (
                <div className="rounded-2xl border border-black/[0.08] bg-white p-8 text-center text-[13px] text-[#6B6B68]">
                  Nenhuma entrada de canal central encontrada nos canais ativos.
                </div>
              ) : (
                <div className="divide-y divide-black/[0.06] overflow-hidden rounded-2xl border border-black/[0.08] bg-white">
                  {filteredHub.map((hub) => {
                    const isOpening = openingHubId === hub.id;
                    const verified = isHubEntryVerified(hub);
                    return (
                      <div
                        key={hub.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[#F7F7F3]"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <div className="h-14 w-10 shrink-0 overflow-hidden rounded-lg border border-black/[0.08] bg-[#F7F7F3]">
                            {hub.coverUrl ? (
                              <img
                                src={hub.coverUrl}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center">
                                <Layers className="h-4 w-4 text-[#8E8E89]" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-[13.5px] font-semibold text-[#171717]">
                                {hub.title}
                              </span>
                              {verified ? (
                                <span className="rounded bg-[#EEF3EA] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#3F5831]">
                                  Sincronizado · {hub.cachedEpisodeCount} ep.
                                </span>
                              ) : hub.resolveError ? (
                                <span className="rounded bg-[#FDF1ED] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#9A422B]">
                                  Erro
                                </span>
                              ) : (
                                <span className="rounded bg-black/[0.06] px-1.5 py-0.5 text-[10.5px] font-medium text-[#6B6B68]">
                                  Pendente
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 truncate text-[11.5px] text-[#6B6B68]">
                              {hub.resolvedChannelTitle || hub.hubChannelTitle} · {hub.targetUrl}
                            </div>
                            {hub.resolveError && (
                              <div className="mt-0.5 text-[11px] text-[#9A422B]">
                                {hub.resolveError}
                              </div>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={isOpening || openingAllHub}
                          onClick={() => onOpenHubEntry(hub)}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-black/[0.1] bg-[#F7F7F3] px-3 py-1.5 text-[12px] font-medium text-[#171717] transition-colors hover:bg-[#EFEFEA] disabled:opacity-50"
                        >
                          <Layers className="h-3.5 w-3.5 text-[#557044]" />
                          <span>
                            {isOpening
                              ? 'Abrindo...'
                              : verified
                                ? 'Abrir série'
                                : hub.resolveError
                                  ? 'Tentar novamente'
                                  : 'Sincronizar e abrir'}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'channels' && (
            <div className="space-y-5">
              {/* Active Channel Filter + Refresh */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/[0.08] bg-white p-4">
                <div className="min-w-0 flex-1">
                  <label htmlFor="control-active-channel" className="block text-[12px] font-medium text-[#6B6B68]">
                    Canal exibido atualmente na vitrine
                  </label>
                  <select
                    id="control-active-channel"
                    disabled={busy || loading || catalog.channels.length === 0}
                    value={catalog.channels.length > 0 ? String(catalog.selectedChannelId) : ''}
                    onChange={(e) => onSelectChannel(e.target.value)}
                    className="mt-1.5 w-full max-w-md rounded-xl border border-black/[0.1] bg-[#F7F7F3] px-3 py-2 text-[13px] font-medium text-[#171717] focus:border-[#557044] focus:bg-white focus:outline-none"
                  >
                    {catalog.channels.length > 0 ? (
                      <>
                        <option value="all">Todos os canais ({catalog.channels.length})</option>
                        {catalog.channels.map((ch) => (
                          <option key={ch.id} value={String(ch.id)}>
                            {ch.title} ({ch.itemCount})
                          </option>
                        ))}
                      </>
                    ) : (
                      <option value="">Nenhum canal selecionado</option>
                    )}
                  </select>
                </div>

                <button
                  type="button"
                  disabled={busy || loading}
                  onClick={onRefreshCatalog}
                  className="inline-flex items-center gap-2 rounded-xl border border-black/[0.1] bg-[#F7F7F3] px-3.5 py-2 text-[12.5px] font-medium text-[#171717] hover:bg-[#EFEFEA] disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  <span>Atualizar canais</span>
                </button>
              </div>

              {/* Channel Checklist */}
              <div className="rounded-2xl border border-black/[0.08] bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.08] pb-3">
                  <div>
                    <h3 className="text-[14px] font-semibold text-[#171717]">
                      Canais ativos no catálogo
                    </h3>
                    <p className="text-[11.5px] text-[#6B6B68]">
                      Marque quais canais inscritos devem compor a vitrine de streaming.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy || availableChannels.length === 0}
                      onClick={() =>
                        onSaveEnabledChannels(
                          availableChannels.map((c) => c.id),
                          'Todos os canais elegíveis selecionados.'
                        )
                      }
                      className="rounded-xl border border-black/[0.1] bg-[#F7F7F3] px-2.5 py-1 text-[11.5px] font-medium text-[#171717] hover:bg-[#EFEFEA] disabled:opacity-40"
                    >
                      Selecionar todos
                    </button>
                    <button
                      type="button"
                      disabled={busy || catalog.channels.length === 0}
                      onClick={() =>
                        onSaveEnabledChannels([], 'Todos os canais foram desmarcados.')
                      }
                      className="rounded-xl border border-black/[0.1] bg-[#F7F7F3] px-2.5 py-1 text-[11.5px] font-medium text-[#6B6B68] hover:text-[#171717] disabled:opacity-40"
                    >
                      Limpar
                    </button>
                  </div>
                </div>

                <div className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1">
                  {availableChannels.length === 0 ? (
                    <p className="py-6 text-center text-[12.5px] text-[#6B6B68]">
                      Nenhum canal inscrito elegível encontrado.
                    </p>
                  ) : (
                    availableChannels.map((ch) => {
                      const checked = Boolean(ch.isEnabled);
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          disabled={busy}
                          role="checkbox"
                          aria-checked={checked}
                          onClick={() => {
                            const currentIds = availableChannels
                              .filter((c) => c.isEnabled)
                              .map((c) => c.id);
                            const nextIds = checked
                              ? currentIds.filter((id) => id !== ch.id)
                              : [...currentIds, ch.id];
                            onSaveEnabledChannels(nextIds);
                          }}
                          className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                            checked
                              ? 'border-[#557044]/35 bg-[#EEF3EA] text-[#171717]'
                              : 'border-black/[0.08] bg-[#FCFCFA] text-[#6B6B68] hover:border-black/20 hover:text-[#171717]'
                          }`}
                        >
                          <span
                            className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              checked
                                ? 'border-[#557044] bg-[#557044] text-white'
                                : 'border-black/25 bg-white text-transparent'
                            }`}
                          >
                            <Check className="h-3 w-3 stroke-[2.5]" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[13px] font-medium text-[#171717]">{ch.title}</div>
                            {ch.description && (
                              <div className="truncate text-[11px] text-[#6B6B68]">
                                {ch.description}
                              </div>
                            )}
                          </div>
                          {ch.itemCount > 0 && (
                            <span className="shrink-0 text-[11.5px] tabular-nums text-[#6B6B68]">
                              {ch.itemCount} itens
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>

                <p className="mt-3 text-[11.5px] text-[#6B6B68]">
                  Canais de armazenamento onde você é dono ou administrador ficam ocultos automaticamente
                  {hiddenAdminChannelCount > 0
                    ? ` (${hiddenAdminChannelCount} oculto${hiddenAdminChannelCount === 1 ? '' : 's'}).`
                    : '.'}
                </p>
              </div>

              {/* Create New Movie Channel */}
              <form
                onSubmit={handleCreateChannelSubmit}
                className="flex flex-wrap items-center gap-3 rounded-2xl border border-black/[0.08] bg-white p-4"
              >
                <input
                  type="text"
                  value={newChannelName}
                  onChange={(e) => setNewChannelName(e.target.value)}
                  placeholder="Criar novo canal pessoal de filmes (ex.: Cinema 4K)..."
                  className="min-w-[220px] flex-1 rounded-xl border border-black/[0.1] bg-[#F7F7F3] px-3.5 py-2 text-[13px] text-[#171717] placeholder-[#9D9D99] focus:border-[#557044] focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={creatingChannel || !newChannelName.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#171717] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[#2E2E2B] disabled:opacity-45"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{creatingChannel ? 'Criando...' : 'Criar canal'}</span>
                </button>
              </form>
            </div>
          )}

          {activeTab === 'system' && (
            <div className="space-y-4">
              {/* TMDB Enrichment */}
              <div className="rounded-2xl border border-black/[0.08] bg-white p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <Clapperboard className="h-4 w-4 text-[#557044]" />
                      <h3 className="text-[14.5px] font-semibold text-[#171717]">
                        Metadados oficiais TMDB
                      </h3>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10.5px] font-semibold ${
                          catalog.tmdbConfigured
                            ? 'bg-[#EEF3EA] text-[#3F5831]'
                            : 'bg-black/[0.06] text-[#6B6B68]'
                        }`}
                      >
                        {catalog.tmdbConfigured ? 'Configurado' : 'Modo local / Sem chave'}
                      </span>
                    </div>
                    <p className="mt-1 text-[12.5px] text-[#6B6B68]">
                      Busca capas, sinopses completas, elenco com fotos e títulos oficiais dos episódios no TMDB, substituindo descrições genéricas.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onEnrichTmdb(false)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#171717] px-3.5 py-2 text-[12.5px] font-semibold text-white hover:bg-[#2E2E2B] disabled:opacity-45"
                    >
                      <Clapperboard className="h-3.5 w-3.5" />
                      <span>Atualizar catálogo com TMDB</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Shortcuts */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenUpload();
                  }}
                  className="flex items-center gap-3 rounded-2xl border border-black/[0.08] bg-white p-4 text-left transition-colors hover:border-[#557044]/40 hover:bg-[#FCFCFA]"
                >
                  <Upload className="h-5 w-5 text-[#557044]" />
                  <div>
                    <div className="text-[13.5px] font-semibold text-[#171717]">Enviar vídeo</div>
                    <div className="text-[11.5px] text-[#6B6B68]">
                      Publicar filme ou episódio em um canal
                    </div>
                  </div>
                </button>

                {onOpenMobileLink && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenMobileLink();
                    }}
                    className="flex items-center gap-3 rounded-2xl border border-black/[0.08] bg-white p-4 text-left transition-colors hover:border-[#557044]/40 hover:bg-[#FCFCFA]"
                  >
                    <Smartphone className="h-5 w-5 text-[#171717]" />
                    <div>
                      <div className="text-[13.5px] font-semibold text-[#171717]">Conectar celular</div>
                      <div className="text-[11.5px] text-[#6B6B68]">
                        Gerar QR Code para assistir no telefone
                      </div>
                    </div>
                  </button>
                )}

                {onNavigateSection && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigateSection('Unidade');
                      }}
                      className="flex items-center gap-3 rounded-2xl border border-black/[0.08] bg-white p-4 text-left transition-colors hover:border-[#557044]/40 hover:bg-[#FCFCFA]"
                    >
                      <HardDrive className="h-5 w-5 text-[#B98B38]" />
                      <div>
                        <div className="text-[13.5px] font-semibold text-[#171717]">Nube / Disco</div>
                        <div className="text-[11.5px] text-[#6B6B68]">
                          Gerenciar pastas, arquivos e WebDAV
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigateSection('Sincronizar');
                      }}
                      className="flex items-center gap-3 rounded-2xl border border-black/[0.08] bg-white p-4 text-left transition-colors hover:border-[#557044]/40 hover:bg-[#FCFCFA]"
                    >
                      <RefreshCw className="h-5 w-5 text-[#557044]" />
                      <div>
                        <div className="text-[13.5px] font-semibold text-[#171717]">Sincronizar Índice & Lixeira</div>
                        <div className="text-[11.5px] text-[#6B6B68]">
                          Reconstruir índice virtual e restaurar itens
                        </div>
                      </div>
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
