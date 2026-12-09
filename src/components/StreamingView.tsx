import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Briefcase,
  Calculator,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Film,
  HardDrive,
  ImagePlus,
  Info,
  Layers,
  LogOut,
  Menu,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';
import { api, StreamingCatalogPayload, UploadProgressInfo } from '../api/client';
import {
  createSeriesGroupFromItems,
  formatCleanEpisodeTitle,
  formatDurationCompact,
  getItemCategories,
  getStreamingCategories,
  getStreamingYears,
  groupStreamingDisplayEntries,
} from '../core/streamingCatalog';
import { TmdbMovieMatch } from '../core/tmdbClient';
import {
  StreamingDisplayEntry,
  StreamingHubEntry,
  StreamingMediaItem,
  StreamingSeriesEpisode,
  StreamingSeriesGroup,
  TelegramAccountInfo,
} from '../core/types';
import { CompatVideoPlayer } from './CompatVideoPlayer';
import { ControlZoneModal } from './ControlZoneModal';
import { MediaDetailModal } from './MediaDetailModal';
import { SeriesEpisodesModal } from './SeriesEpisodesModal';
import { NavSection } from './Sidebar';
import { TeleDiscoLogo } from './TeleDiscoLogo';

type NavTab = 'home' | 'series' | 'movies' | 'mylist';

const MY_LIST_STORAGE_KEY = 'teledisco_my_list';
const CONTINUE_WATCHING_KEY = 'teledisco_continue_watching';
const AUTO_SYNC_HUB_KEY = 'teledisco_auto_sync_hub';
const AUTO_SYNC_INTERVAL_SEC = 15;

interface StreamingViewProps {
  account?: TelegramAccountInfo | null;
  onOpenMenu?: () => void;
  onOpenMobileLink?: () => void;
  onNavigateSection?: (section: NavSection) => void;
  onLogout?: () => Promise<void> | void;
  onStatusMessage: (msg: string) => void;
}

function formatSizePt(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return idx === 0 ? `${Math.round(val)} B` : `${val.toFixed(1).replace('.', ',')} ${units[idx]}`;
}

function getEntryWatchKey(entry: StreamingDisplayEntry): string {
  return entry.kind === 'series' ? `series:${entry.seriesKey}` : `movie:${entry.item.id}`;
}

function getAccountInitials(account?: TelegramAccountInfo | null): string {
  const raw = account?.displayName || account?.username || 'TD';
  const parts = raw.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return raw.slice(0, 2).toUpperCase();
}

function groupDisplayEntriesByCategory(
  entries: StreamingDisplayEntry[]
): Array<{ category: string; entries: StreamingDisplayEntry[] }> {
  const groups = new Map<string, { label: string; entries: StreamingDisplayEntry[] }>();
  for (const entry of entries) {
    const cats =
      entry.kind === 'series'
        ? entry.categories
        : getItemCategories(entry.item);
    for (const cat of cats) {
      const key = cat.toLowerCase();
      let bucket = groups.get(key);
      if (!bucket) {
        bucket = { label: cat, entries: [] };
        groups.set(key, bucket);
      }
      if (!bucket.entries.some((existing) => existing.id === entry.id)) {
        bucket.entries.push(entry);
      }
    }
  }
  return Array.from(groups.values()).map((g) => ({
    category: g.label,
    entries: g.entries,
  }));
}

function readStoredIds(key: string): string[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

interface PosterCardProps {
  entry: StreamingDisplayEntry;
  broken: boolean;
  inMyList: boolean;
  onImageError: (id: string) => void;
  onOpen: (entry: StreamingDisplayEntry) => void;
  onQuickPlay: (entry: StreamingDisplayEntry) => void;
  onToggleMyList: (key: string) => void;
  onEdit: (item: StreamingMediaItem) => void;
  compactWidth?: boolean;
}

function PosterCard({
  entry,
  broken,
  inMyList,
  onImageError,
  onOpen,
  onQuickPlay,
  onToggleMyList,
  onEdit,
  compactWidth = false,
}: PosterCardProps) {
  const isSeries = entry.kind === 'series';
  const representativeItem = isSeries ? entry.episodes[0].item : entry.item;
  const coverUrl = isSeries ? entry.coverUrl : entry.item.coverUrl;
  const title = isSeries ? entry.title : entry.item.title;
  const year = isSeries ? entry.year : entry.item.year;
  const resolution = isSeries ? entry.resolution : entry.item.resolution;
  const categories = isSeries ? entry.categories : getItemCategories(entry.item);
  const imgKey = isSeries ? entry.id : entry.item.id;
  const hasValidCover = Boolean(coverUrl) && !broken;
  const listKey = isSeries ? entry.seriesKey : entry.item.id;
  const hasMissing = isSeries && Boolean(entry.completeness?.hasMissingEpisodes);

  return (
    <article
      className={`group flex flex-col ${
        compactWidth ? 'w-[154px] shrink-0 sm:w-[174px] lg:w-[190px]' : 'w-full'
      }`}
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-md bg-[#181818] ring-1 ring-white/10 transition-all duration-300 group-hover:z-20 group-hover:scale-[1.04] group-hover:ring-white/45 group-hover:shadow-2xl">
        {hasValidCover ? (
          <img
            src={coverUrl!}
            alt={`Capa de ${title}`}
            referrerPolicy="no-referrer"
            onError={() => onImageError(imgKey)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-b from-[#262626] to-[#141414] p-4 text-center">
            {isSeries ? (
              <Layers className="h-8 w-8 text-[#737373]" />
            ) : (
              <Film className="h-8 w-8 text-[#737373]" />
            )}
            <span className="mt-2 line-clamp-2 text-[13px] font-semibold text-white">
              {title}
            </span>
          </div>
        )}

        {/* Top-left subtle TeleDisco T badge / series badge */}
        <div className="pointer-events-none absolute top-2 left-2 z-10 flex flex-col gap-1">
          {isSeries ? (
            <span className="inline-flex items-center gap-1 rounded bg-black/80 px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums text-white backdrop-blur-xs">
              <span className="inline-block h-2 w-2 rounded-full bg-[#E50914]" />
              <span>
                {entry.episodeCount} ep.
              </span>
            </span>
          ) : (
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-xs bg-[#E50914]/90 text-[10px] font-black text-white shadow">
              T
            </span>
          )}

          {hasMissing && (
            <span
              title="Há episódios faltando nesta série"
              className="inline-flex items-center gap-1 rounded bg-[#F59E0B] px-1.5 py-0.5 text-[10px] font-bold text-black shadow"
            >
              <AlertTriangle className="h-2.5 w-2.5" />
              <span>Falta ep.</span>
            </span>
          )}
        </div>

        {/* Hover Actions Overlay */}
        <div className="absolute inset-0 flex flex-col justify-between bg-gradient-to-t from-black/90 via-black/35 to-transparent p-2.5 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
          <div className="flex justify-end gap-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleMyList(listKey);
              }}
              aria-label={inMyList ? `Remover ${title} da Minha Lista` : `Adicionar ${title} à Minha Lista`}
              title={inMyList ? 'Remover da Minha Lista' : 'Adicionar à Minha Lista'}
              className="rounded-full border border-white/40 bg-black/75 p-1.5 text-white transition-colors hover:border-white hover:bg-black"
            >
              {inMyList ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEdit(representativeItem);
              }}
              aria-label={`Editar capa de ${title}`}
              title="Editar capa e detalhes"
              className="rounded-full border border-white/40 bg-black/75 p-1.5 text-white transition-colors hover:border-white hover:bg-black"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickPlay(entry);
                }}
                aria-label={`Assistir ${title}`}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white text-black transition-transform hover:scale-105"
              >
                <Play className="ml-0.5 h-3.5 w-3.5 fill-black" />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpen(entry);
                }}
                aria-label={`Mais informações de ${title}`}
                title="Episódios e detalhes"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/50 bg-black/70 text-white transition-colors hover:border-white hover:bg-black"
              >
                <Info className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="text-[11px] font-medium text-[#E5E5E5] line-clamp-1">
              {categories.slice(0, 2).join(' · ')}
            </div>
          </div>
        </div>

        {/* Full-card click target for accessibility / touch */}
        <button
          type="button"
          onClick={() => onOpen(entry)}
          aria-label={
            isSeries
              ? `Abrir série ${title} (${entry.episodeCount} episódios)`
              : `Abrir detalhes de ${title}`
          }
          className="absolute inset-0 z-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        />
      </div>

      <div className="mt-2 min-w-0 px-0.5">
        <h3 className="truncate text-[13.5px] font-medium text-white">{title}</h3>
        <div className="mt-0.5 flex items-center gap-1.5 overflow-hidden whitespace-nowrap text-[11px] tabular-nums text-[#8E8E93]">
          <span className="shrink-0">{year}</span>
          {isSeries ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="shrink-0 text-[#B3B3B3]">{entry.episodeCount} ep.</span>
            </>
          ) : (
            resolution && (
              <>
                <span aria-hidden="true">·</span>
                <span className="shrink-0 text-[#B3B3B3]">{resolution}</span>
              </>
            )
          )}
          {categories[0] && (
            <>
              <span aria-hidden="true">·</span>
              <span className="min-w-0 truncate">{categories[0]}</span>
            </>
          )}
        </div>
      </div>
    </article>
  );
}

interface Top10RankCardProps {
  rank: number;
  entry: StreamingDisplayEntry;
  broken: boolean;
  onImageError: (id: string) => void;
  onOpen: (entry: StreamingDisplayEntry) => void;
}

function Top10RankCard({ rank, entry, broken, onImageError, onOpen }: Top10RankCardProps) {
  const isSeries = entry.kind === 'series';
  const coverUrl = isSeries ? entry.coverUrl : entry.item.coverUrl;
  const title = isSeries ? entry.title : entry.item.title;
  const imgKey = isSeries ? entry.id : entry.item.id;
  const hasValidCover = Boolean(coverUrl) && !broken;
  const hasMissing = isSeries && Boolean(entry.completeness?.hasMissingEpisodes);

  return (
    <button
      type="button"
      onClick={() => onOpen(entry)}
      aria-label={`Top ${rank}: ${title}`}
      className="group relative flex w-[188px] shrink-0 items-end text-left transition-transform duration-300 hover:scale-[1.04] sm:w-[214px]"
    >
      {/* Netflix-style big outlined rank number */}
      <svg
        viewBox="0 0 110 150"
        aria-hidden="true"
        className="-mr-5 h-[132px] w-[78px] shrink-0 select-none sm:h-[156px] sm:w-[92px]"
      >
        <text
          x="50%"
          y="130"
          textAnchor="middle"
          fill="#141414"
          stroke="#595959"
          strokeWidth="4.5"
          fontSize={rank >= 10 ? '108' : '136'}
          fontWeight="900"
          letterSpacing={rank >= 10 ? '-10' : '0'}
          style={{ fontFamily: 'Inter, system-ui, sans-serif' }}
        >
          {rank}
        </text>
      </svg>

      <div className="relative aspect-[2/3] w-[124px] shrink-0 overflow-hidden rounded-md bg-[#181818] ring-1 ring-white/15 group-hover:ring-white/60 sm:w-[140px]">
        {hasValidCover ? (
          <img
            src={coverUrl!}
            alt={`Top ${rank}: ${title}`}
            referrerPolicy="no-referrer"
            onError={() => onImageError(imgKey)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-b from-[#262626] to-[#141414] p-3 text-center">
            <Film className="h-7 w-7 text-[#737373]" />
            <span className="mt-1.5 line-clamp-2 text-[12px] font-semibold text-white">
              {title}
            </span>
          </div>
        )}

        <span className="absolute top-1.5 right-1.5 rounded-xs bg-[#E50914] px-1.5 py-0.5 text-[9px] font-extrabold tracking-wider text-white uppercase shadow">
          TOP 10
        </span>

        {hasMissing && (
          <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded bg-[#F59E0B] px-1.5 py-0.5 text-[9.5px] font-bold text-black">
            <AlertTriangle className="h-2.5 w-2.5" />
            <span>Falta ep.</span>
          </span>
        )}
      </div>
    </button>
  );
}

interface ShelfRowProps {
  title: string;
  entries: StreamingDisplayEntry[];
  brokenImages: Record<string, boolean>;
  myListSet: Set<string>;
  onImageError: (id: string) => void;
  onOpen: (entry: StreamingDisplayEntry) => void;
  onQuickPlay: (entry: StreamingDisplayEntry) => void;
  onToggleMyList: (key: string) => void;
  onEdit: (item: StreamingMediaItem) => void;
  onSelectCategory?: (cat: string) => void;
}

function ShelfRow({
  title,
  entries,
  brokenImages,
  myListSet,
  onImageError,
  onOpen,
  onQuickPlay,
  onToggleMyList,
  onEdit,
  onSelectCategory,
}: ShelfRowProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const scrollShelf = (direction: 'left' | 'right') => {
    const el = scrollRef.current;
    if (!el) return;
    const offset = Math.max(320, Math.round(el.clientWidth * 0.78));
    el.scrollBy({ left: direction === 'left' ? -offset : offset, behavior: 'smooth' });
  };

  if (entries.length === 0) return null;

  return (
    <section aria-label={title}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-[18px] font-bold tracking-[-0.015em] text-white sm:text-[20px]">
            {title}
          </h2>
          {onSelectCategory && (
            <button
              type="button"
              onClick={() => onSelectCategory(title)}
              className="inline-flex items-center gap-0.5 text-[12px] font-medium text-[#54B9C5] opacity-85 transition-opacity hover:opacity-100"
            >
              <span>Explorar tudo</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => scrollShelf('left')}
            aria-label={`Rolar ${title} para esquerda`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-[#181818] text-[#B3B3B3] transition-colors hover:border-white/40 hover:text-white"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollShelf('right')}
            aria-label={`Rolar ${title} para direita`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-[#181818] text-[#B3B3B3] transition-colors hover:border-white/40 hover:text-white"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="flex gap-3.5 overflow-x-auto pb-3 pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {entries.map((entry) => {
          const listKey = entry.kind === 'series' ? entry.seriesKey : entry.item.id;
          return (
            <PosterCard
              key={`${title}-${entry.id}`}
              entry={entry}
              broken={Boolean(brokenImages[entry.id])}
              inMyList={myListSet.has(listKey)}
              onImageError={onImageError}
              onOpen={onOpen}
              onQuickPlay={onQuickPlay}
              onToggleMyList={onToggleMyList}
              onEdit={onEdit}
              compactWidth
            />
          );
        })}
      </div>
    </section>
  );
}

export function StreamingView({
  account,
  onOpenMenu,
  onOpenMobileLink,
  onNavigateSection,
  onLogout,
  onStatusMessage,
}: StreamingViewProps) {
  const [catalog, setCatalog] = useState<StreamingCatalogPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Netflix navigation & filters
  const [navTab, setNavTab] = useState<NavTab>('home');
  const [selectedCategory, setSelectedCategory] = useState('Todos');
  const [selectedYear, setSelectedYear] = useState<number | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [heroIndex, setHeroIndex] = useState(0);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [avatarBroken, setAvatarBroken] = useState(false);

  // Personalization lists
  const [myListKeys, setMyListKeys] = useState<string[]>(() => readStoredIds(MY_LIST_STORAGE_KEY));
  const [continueWatchingKeys, setContinueWatchingKeys] = useState<string[]>(() =>
    readStoredIds(CONTINUE_WATCHING_KEY)
  );

  // Modals & Player
  const [playingItem, setPlayingItem] = useState<StreamingMediaItem | null>(null);
  const [selectedSeries, setSelectedSeries] = useState<StreamingSeriesGroup | null>(null);
  const [detailMovie, setDetailMovie] = useState<StreamingMediaItem | null>(null);
  const [activeSeries, setActiveSeries] = useState<StreamingSeriesGroup | null>(null);
  const [showPlayerEpisodes, setShowPlayerEpisodes] = useState(false);
  const [showControlZone, setShowControlZone] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);

  // Hub sync state
  const [openingHubId, setOpeningHubId] = useState<string | null>(null);
  const [openingAllHub, setOpeningAllHub] = useState(false);
  const [syncingStepNow, setSyncingStepNow] = useState(false);
  const [autoSyncHub, setAutoSyncHub] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(AUTO_SYNC_HUB_KEY);
      return saved !== '0';
    } catch {
      return true;
    }
  });
  const [syncCountdownSec, setSyncCountdownSec] = useState<number>(AUTO_SYNC_INTERVAL_SEC);

  // Upload Video modal
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadChannelId, setUploadChannelId] = useState<number | ''>('');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadCategory, setUploadCategory] = useState('Filmes');
  const [uploadYear, setUploadYear] = useState(String(new Date().getFullYear()));
  const [uploadSynopsis, setUploadSynopsis] = useState('');
  const [uploadCoverDataUrl, setUploadCoverDataUrl] = useState<string | null>(null);
  const [uploadBackdropUrl, setUploadBackdropUrl] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<UploadProgressInfo | null>(null);

  // Edit Cover / Metadata modal
  const [editingItem, setEditingItem] = useState<StreamingMediaItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editYear, setEditYear] = useState('');
  const [editSynopsis, setEditSynopsis] = useState('');
  const [editCoverUrl, setEditCoverUrl] = useState<string | null>(null);
  const [editBackdropUrl, setEditBackdropUrl] = useState<string | null>(null);

  // TMDB search helper inside modals
  const [tmdbSearching, setTmdbSearching] = useState(false);
  const [tmdbResults, setTmdbResults] = useState<TmdbMovieMatch[]>([]);
  const [tmdbModalError, setTmdbModalError] = useState<string | null>(null);
  const [tmdbTargetMode, setTmdbTargetMode] = useState<'edit' | 'upload' | null>(null);

  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const uploadCoverInputRef = useRef<HTMLInputElement | null>(null);
  const editCoverInputRef = useRef<HTMLInputElement | null>(null);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);
  const top10ScrollRef = useRef<HTMLDivElement | null>(null);

  const myListSet = useMemo(() => new Set(myListKeys), [myListKeys]);

  const loadCatalog = useCallback(async (refresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const next = await api.getStreamingCatalog(refresh);
      setCatalog(next);
      setBrokenImages({});
      setHeroIndex(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar catálogo de streaming.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog(false);
  }, [loadCatalog]);

  const toggleMyList = useCallback((key: string) => {
    setMyListKeys((prev) => {
      const exists = prev.includes(key);
      const next = exists ? prev.filter((k) => k !== key) : [key, ...prev];
      try {
        window.localStorage.setItem(MY_LIST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const recordContinueWatching = useCallback((key: string) => {
    setContinueWatchingKeys((prev) => {
      const next = [key, ...prev.filter((k) => k !== key)].slice(0, 12);
      try {
        window.localStorage.setItem(CONTINUE_WATCHING_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const toggleAutoSyncHub = useCallback(() => {
    setAutoSyncHub((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(AUTO_SYNC_HUB_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      if (next) setSyncCountdownSec(AUTO_SYNC_INTERVAL_SEC);
      return next;
    });
  }, []);

  const handleSyncHubStep = useCallback(
    async (silent = false) => {
      if (syncingStepNow || openingAllHub) return;
      setSyncingStepNow(true);
      try {
        const res = await api.syncStreamingHubStep(2);
        setCatalog(res.catalog);
        if (res.newlyOpenedCount > 0) {
          onStatusMessage(
            `Central sincronizada (+${res.newlyOpenedCount}): ${res.resolvedTitles.join(', ')}.`
          );
        } else if (!silent && res.floodWaitMessage) {
          onStatusMessage(res.floodWaitMessage);
        }
      } catch (err) {
        if (!silent) {
          setError(err instanceof Error ? err.message : 'Erro ao sincronizar lote da central.');
        }
      } finally {
        setSyncingStepNow(false);
        setSyncCountdownSec(AUTO_SYNC_INTERVAL_SEC);
      }
    },
    [syncingStepNow, openingAllHub, onStatusMessage]
  );

  // Periodic gradual Central Hub synchronization
  useEffect(() => {
    const pending = catalog?.hubSyncSummary?.pendingCount ?? 0;
    const floodUntil = catalog?.hubSyncSummary?.floodWaitUntilUtc
      ? Date.parse(catalog.hubSyncSummary.floodWaitUntilUtc)
      : 0;
    if (
      !autoSyncHub ||
      pending <= 0 ||
      syncingStepNow ||
      openingAllHub ||
      Boolean(editingItem) ||
      showUploadModal
    ) {
      return;
    }
    if (floodUntil > Date.now()) {
      return;
    }

    const timer = setInterval(() => {
      setSyncCountdownSec((prev) => {
        if (prev <= 1) {
          void handleSyncHubStep(true);
          return AUTO_SYNC_INTERVAL_SEC;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [
    autoSyncHub,
    catalog?.hubSyncSummary?.pendingCount,
    catalog?.hubSyncSummary?.floodWaitUntilUtc,
    syncingStepNow,
    openingAllHub,
    editingItem,
    showUploadModal,
    handleSyncHubStep,
  ]);

  const handleSelectChannel = async (rawValue: string) => {
    if (!rawValue) return;
    const channelId = rawValue === 'all' ? 'all' : Number(rawValue);
    setBusy(true);
    setError(null);
    try {
      const next = await api.selectStreamingChannel(channelId);
      setCatalog(next);
      setSelectedCategory('Todos');
      setSelectedYear('all');
      setHeroIndex(0);
      const label =
        channelId === 'all'
          ? 'Todos os canais'
          : next.channels.find((c) => c.id === channelId)?.title || 'Canal selecionado';
      onStatusMessage(`Streaming conectado ao canal: ${label}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao trocar canal.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEnabledChannels = async (enabledChannelIds: number[], statusText?: string) => {
    setBusy(true);
    setError(null);
    try {
      const next = await api.updateStreamingChannelPreferences(enabledChannelIds);
      setCatalog(next);
      setSelectedCategory('Todos');
      setSelectedYear('all');
      setHeroIndex(0);
      onStatusMessage(
        statusText ||
          `Canais selecionados: ${next.channels.length} de ${next.availableChannels?.length ?? next.channels.length}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar seleção de canais.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateChannel = async (title: string) => {
    setBusy(true);
    setError(null);
    try {
      const next = await api.createStreamingChannel(title);
      setCatalog(next);
      setSelectedCategory('Todos');
      setSelectedYear('all');
      setHeroIndex(0);
      onStatusMessage(`Canal "${title}" criado e selecionado.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar canal.');
      throw err;
    } finally {
      setBusy(false);
    }
  };

  const handleEnrichFromTmdb = async (overwriteExisting = false) => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.enrichStreamingWithTmdb(overwriteExisting);
      setCatalog(res.catalog);
      setBrokenImages({});
      onStatusMessage(
        res.enrichedCount > 0
          ? `${res.enrichedCount} título(s) atualizado(s) com sinopses, elenco e capas do TMDB.`
          : 'Catálogo já sincronizado com os metadados do TMDB.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao consultar o TMDB.');
    } finally {
      setBusy(false);
    }
  };

  const handleEnrichSeries = useCallback(async (series: StreamingSeriesGroup) => {
    try {
      const itemIds = series.episodes.map((ep) => ep.item.id);
      const res = await api.enrichStreamingSeries({
        itemIds,
        seriesTitle: series.title,
        year: series.year,
      });
      setCatalog(res.catalog);
      if (res.enrichedCount > 0) {
        const refreshedEntries = groupStreamingDisplayEntries(res.catalog.items);
        const refreshedSeries = refreshedEntries.find(
          (e): e is StreamingSeriesGroup =>
            e.kind === 'series' &&
            (e.seriesKey === series.seriesKey || e.id === series.id)
        );
        if (refreshedSeries) {
          setSelectedSeries((curr) =>
            curr && curr.seriesKey === series.seriesKey ? refreshedSeries : curr
          );
        }
      }
    } catch {
      // Non-fatal lazy enrichment failure
    }
  }, []);

  const handleOpenHubEntry = async (entry: StreamingHubEntry) => {
    setOpeningHubId(entry.id);
    setError(null);
    try {
      const res = await api.openStreamingHubEntry(entry.id);
      const nextCatalog = await api.getStreamingCatalog(false);
      setCatalog(nextCatalog);

      if (res.episodes.length === 0) {
        setError(`Nenhum vídeo encontrado dentro de "${entry.title}".`);
        return;
      }

      const grouped = groupStreamingDisplayEntries(nextCatalog.items);
      const matched = grouped.find(
        (e): e is StreamingSeriesGroup =>
          e.kind === 'series' &&
          e.episodes.some((ep) => ep.item.channelId === res.resolvedChannelId)
      );

      const seriesGroup =
        matched ??
        createSeriesGroupFromItems(res.episodes, {
          seriesTitle: entry.title,
          coverUrl: res.entry.coverUrl,
          backdropUrl: res.entry.coverUrl,
          synopsis: res.entry.synopsis,
        });
      setShowControlZone(false);
      setSelectedSeries(seriesGroup);
      onStatusMessage(
        `Série "${seriesGroup.title}" aberta (${seriesGroup.episodeCount} episódio${seriesGroup.episodeCount === 1 ? '' : 's'}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : `Erro ao abrir "${entry.title}".`);
    } finally {
      setOpeningHubId(null);
    }
  };

  const handleOpenAllHubEntries = async () => {
    if (!catalog || (catalog.hubEntries?.length ?? 0) === 0) return;
    setOpeningAllHub(true);
    setError(null);
    try {
      const batchSize = 6;
      let nextBatchIds: string[] | undefined = undefined;
      let isFirstBatch = true;
      let totalNewlyOpened = 0;
      let latestRes: Awaited<ReturnType<typeof api.openAllStreamingHubEntries>> | null = null;

      while (true) {
        const res = await api.openAllStreamingHubEntries(catalog.selectedChannelId, {
          batchEntryIds: nextBatchIds,
          verify: isFirstBatch,
          limit: batchSize,
        });
        latestRes = res;
        isFirstBatch = false;
        totalNewlyOpened += res.newlyOpenedCount;

        if (res.catalog) {
          setCatalog(res.catalog);
        } else {
          setCatalog((prev) => (prev ? { ...prev, hubEntries: res.entries } : prev));
        }

        if (res.remainingEntryIds.length > 0 && !res.floodWaitMessage) {
          onStatusMessage(
            `Sincronizando central: ${res.openedCount}/${res.totalCount} concluído(s)...`
          );
          nextBatchIds = res.remainingEntryIds;
          continue;
        }
        break;
      }

      if (latestRes) {
        if (latestRes.floodWaitMessage) {
          setError(latestRes.floodWaitMessage);
        }
        onStatusMessage(
          totalNewlyOpened > 0
            ? `Central verificada: +${totalNewlyOpened} série(s) adicionada(s) ao catálogo (${latestRes.openedCount}/${latestRes.totalCount}).`
            : `Central verificada: ${latestRes.openedCount}/${latestRes.totalCount} disponível(is).`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao verificar os canais da central.');
    } finally {
      setOpeningAllHub(false);
    }
  };

  const readImageAsDataUrl = (file: File, onLoaded: (url: string) => void) => {
    if (file.size > 2.5 * 1024 * 1024) {
      setError('A imagem da capa deve ter no máximo 2,5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onLoaded(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const openUploadModal = () => {
    const defaultCh =
      catalog?.selectedChannelId && catalog.selectedChannelId !== 'all'
        ? catalog.selectedChannelId
        : catalog?.channels[0]?.id ?? '';
    setUploadChannelId(defaultCh);
    setUploadFile(null);
    setUploadTitle('');
    setUploadCategory('Filmes');
    setUploadYear(String(new Date().getFullYear()));
    setUploadSynopsis('');
    setUploadCoverDataUrl(null);
    setUploadBackdropUrl(null);
    setTmdbResults([]);
    setTmdbModalError(null);
    setTmdbTargetMode(null);
    setShowUploadModal(true);
  };

  const handleUploadSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!uploadFile || uploadChannelId === '') {
      setError('Selecione um canal e um arquivo de vídeo.');
      return;
    }
    setBusy(true);
    setError(null);
    setUploadProgress({
      phase: 'browser',
      progressPct: 0,
      uploadedBytes: 0,
      totalBytes: uploadFile.size,
    });
    try {
      const res = await api.uploadStreamingVideo({
        channelId: Number(uploadChannelId),
        file: uploadFile,
        title: uploadTitle.trim() || undefined,
        category: uploadCategory.trim() || 'Acervo Pessoal',
        year: Number(uploadYear) || new Date().getFullYear(),
        synopsis: uploadSynopsis.trim() || undefined,
        coverUrl: uploadCoverDataUrl || undefined,
        backdropUrl: uploadBackdropUrl || undefined,
        onProgress: (info) => setUploadProgress(info),
      });
      setCatalog(res.catalog);
      setShowUploadModal(false);
      onStatusMessage(`Vídeo "${res.item.title}" publicado no catálogo.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar vídeo.');
    } finally {
      setBusy(false);
      setUploadProgress(null);
    }
  };

  const openEditModal = (item: StreamingMediaItem) => {
    setEditingItem(item);
    setEditTitle(item.title);
    setEditCategory(getItemCategories(item).join(', '));
    setEditYear(String(item.year));
    setEditSynopsis(item.synopsis);
    setEditCoverUrl(item.coverUrl);
    setEditBackdropUrl(item.backdropUrl);
    setTmdbResults([]);
    setTmdbModalError(null);
    setTmdbTargetMode(null);
  };

  const handleEditSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.updateStreamingItem(editingItem.id, {
        title: editTitle.trim() || editingItem.title,
        category: editCategory.trim() || editingItem.category,
        year: Number(editYear) || editingItem.year,
        synopsis: editSynopsis.trim(),
        coverUrl: editCoverUrl,
        backdropUrl: editBackdropUrl,
      });
      setCatalog(res.catalog);
      if (playingItem?.id === editingItem.id) {
        const updatedPlaying = res.catalog.items.find((i) => i.id === editingItem.id);
        if (updatedPlaying) setPlayingItem(updatedPlaying);
      }
      if (detailMovie?.id === editingItem.id) {
        const updatedDetail = res.catalog.items.find((i) => i.id === editingItem.id);
        if (updatedDetail) setDetailMovie(updatedDetail);
      }
      if (selectedSeries) {
        const refreshedEntries = groupStreamingDisplayEntries(res.catalog.items);
        const refreshedSeries = refreshedEntries.find(
          (e): e is StreamingSeriesGroup =>
            e.kind === 'series' &&
            (e.seriesKey === selectedSeries.seriesKey || e.id === selectedSeries.id)
        );
        if (refreshedSeries) setSelectedSeries(refreshedSeries);
      }
      setEditingItem(null);
      onStatusMessage('Capa e sinopse atualizadas.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar informações.');
    } finally {
      setBusy(false);
    }
  };

  const handleSearchTmdb = async (mode: 'edit' | 'upload') => {
    const query = (mode === 'edit' ? editTitle : uploadTitle).trim();
    const yearVal = Number(mode === 'edit' ? editYear : uploadYear);
    if (!query) {
      setTmdbModalError('Digite um título para buscar no TMDB.');
      return;
    }
    setTmdbSearching(true);
    setTmdbModalError(null);
    setTmdbTargetMode(mode);
    try {
      const res = await api.searchTmdb(query, Number.isFinite(yearVal) ? yearVal : undefined);
      setTmdbResults(res.results.slice(0, 4));
      if (res.results.length === 0) {
        setTmdbModalError('Nenhum resultado encontrado no TMDB.');
      }
    } catch (err) {
      setTmdbResults([]);
      setTmdbModalError(err instanceof Error ? err.message : 'Falha ao consultar o TMDB.');
    } finally {
      setTmdbSearching(false);
    }
  };

  const applyTmdbMatch = (mode: 'edit' | 'upload', match: TmdbMovieMatch) => {
    if (mode === 'edit') {
      setEditTitle(match.title);
      if (match.year) setEditYear(String(match.year));
      if (match.genres.length > 0) setEditCategory(match.genres.join(', '));
      if (match.overview) setEditSynopsis(match.overview);
      if (match.posterUrl) setEditCoverUrl(match.posterUrl);
      if (match.backdropUrl || match.posterUrl) {
        setEditBackdropUrl(match.backdropUrl || match.posterUrl);
      }
    } else {
      setUploadTitle(match.title);
      if (match.year) setUploadYear(String(match.year));
      if (match.genres.length > 0) setUploadCategory(match.genres.join(', '));
      if (match.overview) setUploadSynopsis(match.overview);
      if (match.posterUrl) setUploadCoverDataUrl(match.posterUrl);
      if (match.backdropUrl || match.posterUrl) {
        setUploadBackdropUrl(match.backdropUrl || match.posterUrl);
      }
    }
    setTmdbResults([]);
    setTmdbModalError(null);
  };

  const allItems = useMemo(() => catalog?.items ?? [], [catalog]);

  const channelScopedItems = useMemo(() => {
    if (!catalog) return [];
    if (catalog.selectedChannelId === 'all') return catalog.items;
    return catalog.items.filter((i) => i.channelId === catalog.selectedChannelId);
  }, [catalog]);

  const allDisplayEntries = useMemo(
    () => groupStreamingDisplayEntries(channelScopedItems),
    [channelScopedItems]
  );

  const categories = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const entry of allDisplayEntries) {
      const cats = entry.kind === 'series' ? entry.categories : getItemCategories(entry.item);
      for (const c of cats) {
        const clean = c.trim();
        if (clean && !seen.has(clean.toLowerCase())) {
          seen.add(clean.toLowerCase());
          out.push(clean);
        }
      }
    }
    return out.length > 0 ? ['Todos', ...out] : getStreamingCategories(allItems);
  }, [allDisplayEntries, allItems]);

  const availableYears = useMemo(() => {
    const yrs = new Set<number>();
    for (const entry of allDisplayEntries) {
      const y = entry.kind === 'series' ? entry.year : entry.item.year;
      if (Number.isInteger(y) && y >= 1900 && y <= 2100) yrs.add(y);
    }
    return yrs.size > 0 ? Array.from(yrs).sort((a, b) => b - a) : getStreamingYears(allItems);
  }, [allDisplayEntries, allItems]);

  const filteredDisplayEntries = useMemo(() => {
    const cat = selectedCategory.trim().toLowerCase();
    const q = searchQuery.trim().toLowerCase();
    return allDisplayEntries.filter((entry) => {
      if (navTab === 'series' && entry.kind !== 'series') return false;
      if (navTab === 'movies' && entry.kind !== 'movie') return false;
      if (navTab === 'mylist') {
        const key = entry.kind === 'series' ? entry.seriesKey : entry.item.id;
        if (!myListSet.has(key)) return false;
      }

      const cats = entry.kind === 'series' ? entry.categories : getItemCategories(entry.item);
      if (cat && cat !== 'todos' && !cats.some((c) => c.toLowerCase() === cat)) {
        return false;
      }

      const entryYear = entry.kind === 'series' ? entry.year : entry.item.year;
      if (selectedYear !== 'all' && entryYear !== selectedYear) {
        return false;
      }

      if (q) {
        const title = entry.kind === 'series' ? entry.title : entry.item.title;
        const synopsis = entry.kind === 'series' ? entry.synopsis : entry.item.synopsis;
        const channelTitle =
          entry.kind === 'series' ? entry.channelTitle : entry.item.channelTitle;
        const extra =
          entry.kind === 'series'
            ? entry.episodes.map((ep) => `${ep.item.fileName} ${ep.item.episodeTitle || ''}`).join(' ')
            : entry.item.fileName;
        const haystack = `${title} ${cats.join(' ')} ${entryYear} ${synopsis} ${channelTitle} ${extra}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [allDisplayEntries, navTab, myListSet, selectedCategory, selectedYear, searchQuery]);

  const top10Entries = useMemo(() => {
    // Score entries preferring richer metadata / covers / recent releases for Top 10
    const pool = [...filteredDisplayEntries];
    pool.sort((a, b) => {
      const aCover = (a.kind === 'series' ? a.coverUrl : a.item.coverUrl) ? 1 : 0;
      const bCover = (b.kind === 'series' ? b.coverUrl : b.item.coverUrl) ? 1 : 0;
      if (aCover !== bCover) return bCover - aCover;
      const aTmdb = (a.kind === 'series' ? a.tmdbId : a.item.tmdbId) ? 1 : 0;
      const bTmdb = (b.kind === 'series' ? b.tmdbId : b.item.tmdbId) ? 1 : 0;
      if (aTmdb !== bTmdb) return bTmdb - aTmdb;
      const aSeries = a.kind === 'series' ? a.episodeCount : 0;
      const bSeries = b.kind === 'series' ? b.episodeCount : 0;
      if (aSeries !== bSeries) return bSeries - aSeries;
      const aTime = Date.parse(a.kind === 'series' ? a.latestAddedAtUtc : a.item.addedAtUtc) || 0;
      const bTime = Date.parse(b.kind === 'series' ? b.latestAddedAtUtc : b.item.addedAtUtc) || 0;
      return bTime - aTime;
    });
    return pool.slice(0, 10);
  }, [filteredDisplayEntries]);

  const continueWatchingEntries = useMemo(() => {
    if (continueWatchingKeys.length === 0) return [];
    const map = new Map(allDisplayEntries.map((e) => [getEntryWatchKey(e), e]));
    return continueWatchingKeys
      .map((k) => map.get(k))
      .filter((e): e is StreamingDisplayEntry => Boolean(e));
  }, [allDisplayEntries, continueWatchingKeys]);

  const myListEntries = useMemo(
    () =>
      allDisplayEntries.filter((e) =>
        myListSet.has(e.kind === 'series' ? e.seriesKey : e.item.id)
      ),
    [allDisplayEntries, myListSet]
  );

  const seriesShelfEntries = useMemo(
    () => filteredDisplayEntries.filter((e) => e.kind === 'series'),
    [filteredDisplayEntries]
  );

  const movieShelfEntries = useMemo(
    () => filteredDisplayEntries.filter((e) => e.kind === 'movie'),
    [filteredDisplayEntries]
  );

  const categoryGroups = useMemo(
    () => groupDisplayEntriesByCategory(filteredDisplayEntries),
    [filteredDisplayEntries]
  );

  const isFilteredView =
    navTab === 'mylist' ||
    selectedCategory !== 'Todos' ||
    selectedYear !== 'all' ||
    Boolean(searchQuery.trim());

  const heroPool = useMemo(() => {
    const base =
      navTab === 'series'
        ? allDisplayEntries.filter((e) => e.kind === 'series')
        : navTab === 'movies'
          ? allDisplayEntries.filter((e) => e.kind === 'movie')
          : allDisplayEntries;
    return (base.length > 0 ? base : allDisplayEntries).slice(0, 6);
  }, [allDisplayEntries, navTab]);

  const safeHeroIdx = heroPool.length > 0 ? heroIndex % heroPool.length : 0;
  const featuredEntry = heroPool[safeHeroIdx] ?? null;
  const featuredItem = featuredEntry
    ? featuredEntry.kind === 'series'
      ? featuredEntry.episodes[0].item
      : featuredEntry.item
    : null;

  const relatedItems = useMemo(() => {
    const targetId = playingItem?.id || detailMovie?.id;
    if (!targetId) return [];
    return allItems.filter((i) => i.id !== targetId).slice(0, 6);
  }, [allItems, playingItem, detailMovie]);

  const activeSeriesIndex = useMemo(() => {
    if (!playingItem || !activeSeries) return -1;
    return activeSeries.episodes.findIndex((ep) => ep.item.id === playingItem.id);
  }, [playingItem, activeSeries]);

  const nextSeriesEpisode = useMemo(() => {
    if (!activeSeries || activeSeriesIndex < 0) return null;
    return activeSeries.episodes[activeSeriesIndex + 1] ?? null;
  }, [activeSeries, activeSeriesIndex]);

  const markBrokenImage = useCallback((id: string) => {
    setBrokenImages((prev) => ({ ...prev, [id]: true }));
  }, []);

  const handlePlayItem = useCallback(
    (item: StreamingMediaItem, seriesGroup: StreamingSeriesGroup | null = null) => {
      setDetailMovie(null);
      setSelectedSeries(null);
      setShowPlayerEpisodes(false);
      setActiveSeries(seriesGroup);
      setPlayingItem(item);
      recordContinueWatching(
        seriesGroup ? `series:${seriesGroup.seriesKey}` : `movie:${item.id}`
      );
    },
    [recordContinueWatching]
  );

  const handleQuickPlayEntry = useCallback(
    (entry: StreamingDisplayEntry) => {
      if (entry.kind === 'series') {
        const firstEp = entry.episodes[0];
        if (firstEp) handlePlayItem(firstEp.item, entry);
      } else {
        handlePlayItem(entry.item, null);
      }
    },
    [handlePlayItem]
  );

  const handleOpenDisplayEntry = useCallback((entry: StreamingDisplayEntry) => {
    if (entry.kind === 'series') {
      setDetailMovie(null);
      setSelectedSeries(entry);
    } else {
      setSelectedSeries(null);
      setDetailMovie(entry.item);
    }
    window.scrollTo({ top: 0 });
  }, []);

  const handlePlaySeriesEpisode = useCallback(
    (episode: StreamingSeriesEpisode, series: StreamingSeriesGroup) => {
      handlePlayItem(episode.item, series);
    },
    [handlePlayItem]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingItem) setEditingItem(null);
        else if (showUploadModal) setShowUploadModal(false);
        else if (showControlZone) setShowControlZone(false);
        else if (showProfileMenu) setShowProfileMenu(false);
        else if (detailMovie) setDetailMovie(null);
        else if (selectedSeries) setSelectedSeries(null);
        else if (playingItem && showPlayerEpisodes) setShowPlayerEpisodes(false);
        else if (playingItem) {
          setPlayingItem(null);
          setActiveSeries(null);
        }
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (
        showProfileMenu &&
        profileMenuRef.current &&
        !profileMenuRef.current.contains(e.target as Node)
      ) {
        setShowProfileMenu(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [
    editingItem,
    showUploadModal,
    showControlZone,
    showProfileMenu,
    detailMovie,
    selectedSeries,
    playingItem,
    showPlayerEpisodes,
  ]);

  const hubSummary = catalog?.hubSyncSummary;
  const pendingHubCount = hubSummary?.pendingCount ?? 0;
  const avatarSrc = `/api/auth/avatar?v=${account?.userId ?? 'demo'}`;

  return (
    <div className="min-h-screen bg-[#141414] text-white">
      {/* Sticky Netflix Top Navigation Bar */}
      <header
        aria-label="Navegação TeleDisco Cinema"
        className="sticky top-0 z-30 border-b border-white/5 bg-gradient-to-b from-black/95 via-[#141414]/90 to-[#141414]/80 px-4 py-3 backdrop-blur-md sm:px-8"
      >
        <div className="flex items-center justify-between gap-3">
          {/* Left: Menu + TeleDisco Cinema Logo + Primary Nav Links */}
          <div className="flex min-w-0 items-center gap-4 lg:gap-7">
            <div className="flex items-center gap-2.5 shrink-0">
              {onOpenMenu && (
                <button
                  type="button"
                  data-compact-menu-trigger="true"
                  onClick={onOpenMenu}
                  aria-label="Abrir menú compacto"
                  className="rounded-md p-1.5 text-[#D4D4D8] transition-colors hover:bg-white/10 hover:text-white"
                >
                  <Menu className="h-5 w-5" />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setSelectedSeries(null);
                  setDetailMovie(null);
                  setNavTab('home');
                  setSelectedCategory('Todos');
                  setSelectedYear('all');
                  setSearchQuery('');
                }}
                className="flex items-center gap-2.5 focus:outline-none"
              >
                <TeleDiscoLogo size={28} />
                <span className="text-[19px] font-black tracking-[0.06em] text-[#E50914] sm:text-[21px]">
                  TELEDISCO
                </span>
              </button>
            </div>

            <nav aria-label="Menu do catálogo" className="hidden items-center gap-5 md:flex">
              {(
                [
                  { id: 'home', label: 'Início' },
                  { id: 'series', label: 'Séries' },
                  { id: 'movies', label: 'Filmes' },
                  { id: 'mylist', label: 'Minha Lista' },
                ] as const
              ).map((tab) => {
                const active = !selectedSeries && !detailMovie && navTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setSelectedSeries(null);
                      setDetailMovie(null);
                      setNavTab(tab.id);
                      if (tab.id !== 'home') {
                        setSelectedCategory('Todos');
                      }
                    }}
                    className={`text-[13.5px] transition-colors whitespace-nowrap ${
                      active
                        ? 'font-semibold text-white'
                        : 'font-normal text-[#B3B3B3] hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setShowControlZone(true)}
                className="relative inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[#D4D4D8] transition-colors hover:text-white whitespace-nowrap"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#E50914]" />
                <span>Zona de Controle</span>
                {pendingHubCount > 0 && (
                  <span
                    aria-label={`${pendingHubCount} séries pendentes na central`}
                    className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#E50914] px-1 text-[10px] font-bold tabular-nums text-white"
                  >
                    {pendingHubCount}
                  </span>
                )}
              </button>

              {onNavigateSection && (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigateSection('Unidade')}
                    className="inline-flex items-center gap-1.5 text-[13.5px] text-[#B3B3B3] transition-colors hover:text-white whitespace-nowrap"
                  >
                    <HardDrive className="h-3.5 w-3.5" />
                    <span>Disco HD</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateSection('GroupKaia')}
                    className="inline-flex items-center gap-1.5 text-[13.5px] text-[#B3B3B3] transition-colors hover:text-white whitespace-nowrap"
                  >
                    <Briefcase className="h-3.5 w-3.5 text-[#43C983]" />
                    <span>GroupKaia</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateSection('Contabilidad')}
                    className="inline-flex items-center gap-1.5 text-[13.5px] text-[#B3B3B3] transition-colors hover:text-white whitespace-nowrap"
                  >
                    <Calculator className="h-3.5 w-3.5 text-[#60A5FA]" />
                    <span>Contabilidad</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateSection('Prompts')}
                    className="inline-flex items-center gap-1.5 text-[13.5px] text-[#B3B3B3] transition-colors hover:text-white whitespace-nowrap"
                  >
                    <Bookmark className="h-3.5 w-3.5 text-[#FBBF24]" />
                    <span>Prompts</span>
                  </button>
                </>
              )}
            </nav>
          </div>

          {/* Right: Inline Search, Upload, Profile Avatar */}
          <div className="flex items-center gap-2.5 sm:gap-3.5">
            {searchOpen || searchQuery ? (
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#B3B3B3]" />
                <input
                  type="search"
                  autoFocus
                  aria-label="Buscar títulos no catálogo"
                  value={searchQuery}
                  onChange={(e) => {
                    setSelectedSeries(null);
                    setDetailMovie(null);
                    setSearchQuery(e.target.value);
                  }}
                  onBlur={() => {
                    if (!searchQuery) setSearchOpen(false);
                  }}
                  placeholder="Títulos, séries, gêneros..."
                  className="w-40 rounded border border-white/40 bg-black/85 py-1.5 pr-3 pl-8 text-[12.5px] text-white placeholder-[#737373] focus:border-white focus:outline-none sm:w-56"
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="Abrir busca"
                className="rounded-full p-1.5 text-white transition-colors hover:bg-white/10"
              >
                <Search className="h-4.5 w-4.5" />
              </button>
            )}

            <button
              type="button"
              disabled={busy || !catalog || catalog.channels.length === 0}
              onClick={openUploadModal}
              title="Enviar vídeo para o catálogo"
              className="hidden items-center gap-1.5 rounded bg-white/15 px-3 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-white/25 disabled:opacity-45 sm:inline-flex whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Enviar</span>
            </button>

            {/* User Profile Photo + Dropdown */}
            <div ref={profileMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setShowProfileMenu((v) => !v)}
                aria-expanded={showProfileMenu}
                aria-label="Perfil e opções da conta"
                className="flex items-center gap-1.5 rounded-md p-0.5 transition-opacity hover:opacity-90 focus:outline-none"
              >
                <div className="h-8 w-8 overflow-hidden rounded border border-white/25 bg-[#E50914]">
                  {!avatarBroken ? (
                    <img
                      src={avatarSrc}
                      alt={account?.displayName || 'Perfil'}
                      onError={() => setAvatarBroken(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[12px] font-bold text-white">
                      {getAccountInitials(account)}
                    </div>
                  )}
                </div>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-white transition-transform ${
                    showProfileMenu ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {showProfileMenu && (
                <div
                  role="menu"
                  aria-label="Menu do perfil"
                  className="absolute right-0 top-full z-50 mt-2 w-60 overflow-hidden rounded-xl border border-white/15 bg-[#181818] py-1.5 shadow-2xl"
                >
                  <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
                    <div className="h-9 w-9 shrink-0 overflow-hidden rounded border border-white/20 bg-[#E50914]">
                      {!avatarBroken ? (
                        <img
                          src={avatarSrc}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[12px] font-bold text-white">
                          {getAccountInitials(account)}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-semibold text-white">
                        {account?.displayName || 'Conta TeleDisco'}
                      </div>
                      <div className="truncate text-[11px] text-[#A3A3A3]">
                        {account?.username ? `@${account.username}` : account?.isDemo ? 'Modo Demo' : 'Telegram conectado'}
                      </div>
                    </div>
                  </div>

                  {onOpenMobileLink && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileMenu(false);
                        onOpenMobileLink();
                      }}
                      className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[13px] text-[#E5E5E5] hover:bg-white/10 hover:text-white"
                    >
                      <Smartphone className="h-4 w-4 text-[#B3B3B3]" />
                      <span>Conectar celular</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileMenu(false);
                      void loadCatalog(true);
                    }}
                    className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[13px] text-[#E5E5E5] hover:bg-white/10 hover:text-white"
                  >
                    <RefreshCw className="h-4 w-4 text-[#B3B3B3]" />
                    <span>Atualizar catálogo</span>
                  </button>

                  {onLogout && (
                    <div className="mt-1 border-t border-white/10 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setShowProfileMenu(false);
                          void onLogout();
                        }}
                        className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[13px] text-[#FCA5A5] hover:bg-white/10 hover:text-white"
                      >
                        <LogOut className="h-4 w-4" />
                        <span>Sair do TeleDisco</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile Secondary Quick Tabs */}
        <div className="mt-2.5 flex items-center gap-2 overflow-x-auto pb-0.5 md:hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {(
            [
              { id: 'home', label: 'Início' },
              { id: 'series', label: 'Séries' },
              { id: 'movies', label: 'Filmes' },
              { id: 'mylist', label: 'Minha Lista' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setSelectedSeries(null);
                setDetailMovie(null);
                setNavTab(tab.id);
              }}
              className={`rounded-full border px-3 py-1 text-[12px] whitespace-nowrap shrink-0 ${
                !selectedSeries && !detailMovie && navTab === tab.id
                  ? 'border-white bg-white font-semibold text-black'
                  : 'border-white/15 bg-[#1F1F1F] text-[#D4D4D8]'
              }`}
            >
              {tab.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowControlZone(true)}
            className="inline-flex items-center gap-1 rounded-full border border-[#E50914]/50 bg-[#E50914]/15 px-3 py-1 text-[12px] font-medium text-white whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="h-3 w-3" />
            <span>Controle</span>
            {pendingHubCount > 0 && <span>({pendingHubCount})</span>}
          </button>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="mx-4 mt-4 flex items-center justify-between gap-3 rounded-xl border border-[#F43F5E]/40 bg-[#F43F5E]/15 px-4 py-3 text-[13px] text-[#FDA4AF] sm:mx-8"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dispensar aviso"
            className="text-white/70 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main Content */}
      {loading && !catalog ? (
        <div className="flex min-h-[60vh] items-center justify-center px-6 text-[14px] text-[#A3A3A3]">
          Carregando sua vitrine TeleDisco...
        </div>
      ) : selectedSeries ? (
        <SeriesEpisodesModal
          series={selectedSeries}
          inMyList={myListSet.has(selectedSeries.seriesKey)}
          onToggleMyList={toggleMyList}
          onEnrichSeries={handleEnrichSeries}
          onClose={() => setSelectedSeries(null)}
          onPlayEpisode={handlePlaySeriesEpisode}
          onEditItem={openEditModal}
        />
      ) : detailMovie ? (
        <MediaDetailModal
          item={detailMovie}
          relatedItems={relatedItems}
          inMyList={myListSet.has(detailMovie.id)}
          onToggleMyList={toggleMyList}
          onPlay={(item) => handlePlayItem(item, null)}
          onSelectRelated={(item) => {
            setDetailMovie(item);
            window.scrollTo({ top: 0 });
          }}
          onEditItem={openEditModal}
          onClose={() => setDetailMovie(null)}
        />
      ) : allItems.length === 0 ? (
        <div className="mx-auto my-12 max-w-xl rounded-2xl border border-white/12 bg-[#181818] px-6 py-14 text-center">
          <Film className="mx-auto h-10 w-10 text-[#737373]" />
          <h2 className="mt-4 text-[20px] font-bold text-white">
            Seu catálogo está sendo preparado
          </h2>
          <p className="mt-2 text-[13.5px] text-[#A3A3A3]">
            {pendingHubCount > 0
              ? `Sincronizando ${pendingHubCount} série(s) da central em segundo plano. Você pode acompanhar ou acelerar na Zona de Controle.`
              : 'Abra a Zona de Controle para escolher seus canais de vídeo ou envie seu primeiro filme.'}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => setShowControlZone(true)}
              className="inline-flex items-center gap-2 rounded bg-[#E50914] px-5 py-2.5 text-[13.5px] font-semibold text-white hover:bg-[#F40612]"
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span>Abrir Zona de Controle</span>
            </button>
            <button
              type="button"
              onClick={openUploadModal}
              className="inline-flex items-center gap-2 rounded bg-white px-5 py-2.5 text-[13.5px] font-semibold text-black hover:bg-[#E5E5E5]"
            >
              <Upload className="h-4 w-4" />
              <span>Enviar vídeo</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Full-Bleed Netflix Billboard Hero */}
          {featuredEntry && featuredItem && !isFilteredView && (
            <section
              aria-label="Destaque principal"
              className="relative min-h-[430px] w-full overflow-hidden bg-[#141414] sm:min-h-[500px] lg:min-h-[560px]"
            >
              {(() => {
                const heroArtUrl =
                  featuredEntry.kind === 'series'
                    ? featuredEntry.backdropUrl ||
                      featuredEntry.coverUrl ||
                      featuredItem.backdropUrl ||
                      featuredItem.coverUrl
                    : featuredItem.backdropUrl || featuredItem.coverUrl;
                return heroArtUrl && !brokenImages[`hero-${featuredEntry.id}`] ? (
                  <img
                    src={heroArtUrl}
                    alt={featuredEntry.kind === 'series' ? featuredEntry.title : featuredItem.title}
                    referrerPolicy="no-referrer"
                    onError={() => markBrokenImage(`hero-${featuredEntry.id}`)}
                    className="absolute inset-0 h-full w-full object-cover object-center"
                  />
                ) : (
                  <div className="absolute inset-0 bg-gradient-to-br from-[#2B0E11] via-[#181818] to-[#141414]" />
                );
              })()}

              {/* Netflix Multi-stop Gradient Vignettes */}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-r from-[#141414] via-[#141414]/65 to-transparent"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#141414] via-[#141414]/25 to-black/30"
              />

              <div className="relative z-10 flex min-h-[430px] flex-col justify-end px-5 pt-16 pb-16 sm:min-h-[500px] sm:px-10 sm:pb-20 lg:min-h-[560px] lg:px-12 lg:pb-24">
                <div className="max-w-2xl">
                  <div className="flex items-center gap-2 text-[11.5px] font-bold tracking-[0.22em] text-[#E5E5E5] uppercase">
                    <span className="inline-flex h-4.5 w-4.5 items-center justify-center rounded-xs bg-[#E50914] text-[11px] font-black text-white">
                      T
                    </span>
                    <span>
                      {featuredEntry.kind === 'series' ? 'SÉRIE' : 'FILME'}
                    </span>
                    {featuredEntry.kind === 'series' &&
                      featuredEntry.completeness?.hasMissingEpisodes && (
                        <span className="ml-1 inline-flex items-center gap-1 rounded bg-[#F59E0B] px-2 py-0.5 text-[10.5px] font-bold tracking-normal normal-case text-black">
                          <AlertTriangle className="h-3 w-3" />
                          <span>Episódio faltando</span>
                        </span>
                      )}
                  </div>

                  <h1 className="mt-2 text-[34px] font-extrabold leading-[1.08] tracking-[-0.03em] text-white drop-shadow-md sm:text-[46px] lg:text-[54px]">
                    {featuredEntry.kind === 'series'
                      ? featuredEntry.title
                      : featuredItem.title}
                  </h1>

                  <div className="mt-3 flex flex-wrap items-center gap-2.5 text-[13px] font-medium tabular-nums text-[#E5E5E5]">
                    <span className="font-semibold text-[#46D369]">
                      {featuredEntry.kind === 'series'
                        ? `${featuredEntry.episodeCount} episódios`
                        : 'Filme completo'}
                    </span>
                    <span>
                      {featuredEntry.kind === 'series'
                        ? featuredEntry.year
                        : featuredItem.year}
                    </span>
                    {featuredItem.resolution && (
                      <span className="rounded border border-white/35 px-1.5 py-0.5 text-[11px] font-semibold">
                        {featuredItem.resolution}
                      </span>
                    )}
                    <span className="text-[#B3B3B3]">
                      {(featuredEntry.kind === 'series'
                        ? featuredEntry.categories
                        : getItemCategories(featuredItem)
                      )
                        .slice(0, 3)
                        .join(' · ')}
                    </span>
                  </div>

                  <p className="mt-3 line-clamp-3 max-w-[58ch] text-[14px] leading-relaxed text-[#E5E5E5] drop-shadow sm:text-[15px]">
                    {featuredEntry.kind === 'series'
                      ? featuredEntry.synopsis
                      : featuredItem.synopsis}
                  </p>

                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleQuickPlayEntry(featuredEntry)}
                      className="inline-flex items-center gap-2 rounded bg-white px-6 py-2.5 text-[14.5px] font-bold text-black transition-colors hover:bg-white/85"
                    >
                      <Play className="h-4.5 w-4.5 fill-black" />
                      <span>Assistir</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOpenDisplayEntry(featuredEntry)}
                      className="inline-flex items-center gap-2 rounded bg-[#6D6D6E]/70 px-5 py-2.5 text-[14px] font-semibold text-white backdrop-blur-xs transition-colors hover:bg-[#6D6D6E]/50"
                    >
                      <Info className="h-4.5 w-4.5" />
                      <span>Mais informações</span>
                    </button>

                    {(() => {
                      const key =
                        featuredEntry.kind === 'series'
                          ? featuredEntry.seriesKey
                          : featuredItem.id;
                      const inList = myListSet.has(key);
                      return (
                        <button
                          type="button"
                          onClick={() => toggleMyList(key)}
                          aria-label={inList ? 'Remover da Minha Lista' : 'Adicionar à Minha Lista'}
                          title={inList ? 'Na Minha Lista' : 'Adicionar à Minha Lista'}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/45 bg-black/45 text-white transition-colors hover:border-white hover:bg-black/75"
                        >
                          {inList ? <Check className="h-4.5 w-4.5" /> : <Plus className="h-4.5 w-4.5" />}
                        </button>
                      );
                    })()}
                  </div>
                </div>

                {/* Hero Dots & Maturity/Quality Pill */}
                <div className="mt-6 flex items-center justify-between gap-4 sm:mt-0 sm:pt-4">
                  <div className="flex items-center gap-1.5" role="group" aria-label="Destaques">
                    {heroPool.map((candidate, idx) => {
                      const isCurrent = idx === safeHeroIdx;
                      const cTitle =
                        candidate.kind === 'series' ? candidate.title : candidate.item.title;
                      return (
                        <button
                          key={candidate.id}
                          type="button"
                          aria-label={`Destaque ${idx + 1}: ${cTitle}`}
                          onClick={() => setHeroIndex(idx)}
                          className={`h-1 rounded-full transition-all ${
                            isCurrent ? 'w-6 bg-white' : 'w-2 bg-white/40 hover:bg-white/75'
                          }`}
                        />
                      );
                    })}
                  </div>

                  <div className="hidden items-center gap-2 border-l-2 border-white/70 bg-black/55 py-1 pr-4 pl-3 text-[12px] font-semibold text-white backdrop-blur-xs sm:inline-flex">
                    <span>{featuredItem.resolution || 'HD'}</span>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Main Catalog Shelves / Grids */}
          <div
            className={`relative z-20 space-y-9 px-5 pb-12 sm:px-10 lg:px-12 ${
              featuredEntry && !isFilteredView ? '-mt-10' : 'pt-6'
            }`}
          >
            {/* Compact Filter Bar (Genre Chips + Year Filter + Sync Pill if pending) */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-1 flex-wrap items-center gap-2">
                {categories.slice(0, 8).map((cat) => {
                  const active = selectedCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`rounded-full border px-3.5 py-1 text-[12px] font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'border-white bg-white text-black'
                          : 'border-white/15 bg-[#1F1F1F]/90 text-[#D4D4D8] hover:border-white/40 hover:text-white'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2.5">
                {pendingHubCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowControlZone(true)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#E50914]/40 bg-[#1C1213] px-3 py-1 text-[11.5px] font-medium text-[#FCA5A5] hover:border-[#E50914] hover:text-white"
                  >
                    <RefreshCw className={`h-3 w-3 ${syncingStepNow ? 'animate-spin' : ''}`} />
                    <span>
                      {syncingStepNow
                        ? 'Sincronizando central...'
                        : `Central: ${pendingHubCount} pendente(s)`}
                    </span>
                  </button>
                )}

                <div className="flex items-center gap-1.5 rounded-full border border-white/15 bg-[#1F1F1F] px-3 py-1">
                  <Calendar className="h-3.5 w-3.5 text-[#A3A3A3]" />
                  <select
                    aria-label="Filtrar por ano"
                    value={selectedYear === 'all' ? 'all' : String(selectedYear)}
                    onChange={(e) =>
                      setSelectedYear(
                        e.target.value === 'all' ? 'all' : Number(e.target.value)
                      )
                    }
                    className="bg-transparent text-[12px] font-medium text-white focus:outline-none"
                  >
                    <option value="all" className="bg-[#181818]">
                      Todos os anos
                    </option>
                    {availableYears.map((yr) => (
                      <option key={yr} value={String(yr)} className="bg-[#181818]">
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {isFilteredView ? (
              <section aria-label="Resultados filtrados">
                <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-[20px] font-bold text-white">
                    {navTab === 'mylist'
                      ? 'Minha Lista'
                      : searchQuery.trim()
                        ? `Resultados para "${searchQuery.trim()}"`
                        : selectedCategory !== 'Todos'
                          ? selectedCategory
                          : 'Catálogo'}
                    {selectedYear !== 'all' ? ` · ${selectedYear}` : ''}
                  </h2>
                  <div className="flex items-center gap-3 text-[12.5px] text-[#A3A3A3]">
                    {(selectedCategory !== 'Todos' ||
                      selectedYear !== 'all' ||
                      searchQuery.trim()) && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCategory('Todos');
                          setSelectedYear('all');
                          setSearchQuery('');
                        }}
                        className="font-medium text-white hover:underline"
                      >
                        Limpar filtros
                      </button>
                    )}
                    <span>
                      {filteredDisplayEntries.length}{' '}
                      {filteredDisplayEntries.length === 1 ? 'título' : 'títulos'}
                    </span>
                  </div>
                </div>

                {filteredDisplayEntries.length === 0 ? (
                  <div className="rounded-xl border border-white/10 bg-[#181818] p-12 text-center">
                    <p className="text-[14px] text-[#A3A3A3]">
                      {navTab === 'mylist'
                        ? 'Sua lista ainda está vazia. Clique em "+" em qualquer série ou filme para salvar aqui.'
                        : 'Nenhum título encontrado para os filtros aplicados.'}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                    {filteredDisplayEntries.map((entry) => {
                      const listKey =
                        entry.kind === 'series' ? entry.seriesKey : entry.item.id;
                      return (
                        <PosterCard
                          key={entry.id}
                          entry={entry}
                          broken={Boolean(brokenImages[entry.id])}
                          inMyList={myListSet.has(listKey)}
                          onImageError={markBrokenImage}
                          onOpen={handleOpenDisplayEntry}
                          onQuickPlay={handleQuickPlayEntry}
                          onToggleMyList={toggleMyList}
                          onEdit={openEditModal}
                        />
                      );
                    })}
                  </div>
                )}
              </section>
            ) : (
              <>
                {/* Top 10 Ranked Shelf */}
                {top10Entries.length > 0 && (
                  <section aria-label="Top 10 no TeleDisco hoje">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <h2 className="text-[19px] font-bold tracking-[-0.015em] text-white sm:text-[21px]">
                        Top {top10Entries.length} no TeleDisco hoje
                      </h2>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            top10ScrollRef.current?.scrollBy({ left: -380, behavior: 'smooth' })
                          }
                          aria-label="Rolar Top 10 para esquerda"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-[#181818] text-[#B3B3B3] hover:border-white/40 hover:text-white"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            top10ScrollRef.current?.scrollBy({ left: 380, behavior: 'smooth' })
                          }
                          aria-label="Rolar Top 10 para direita"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-[#181818] text-[#B3B3B3] hover:border-white/40 hover:text-white"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div
                      ref={top10ScrollRef}
                      className="flex gap-3 overflow-x-auto pb-3 pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                    >
                      {top10Entries.map((entry, idx) => (
                        <Top10RankCard
                          key={`top10-${entry.id}`}
                          rank={idx + 1}
                          entry={entry}
                          broken={Boolean(brokenImages[entry.id])}
                          onImageError={markBrokenImage}
                          onOpen={handleOpenDisplayEntry}
                        />
                      ))}
                    </div>
                  </section>
                )}

                {/* Continue Watching Shelf */}
                {continueWatchingEntries.length > 0 && navTab === 'home' && (
                  <ShelfRow
                    title="Continuar assistindo"
                    entries={continueWatchingEntries}
                    brokenImages={brokenImages}
                    myListSet={myListSet}
                    onImageError={markBrokenImage}
                    onOpen={handleOpenDisplayEntry}
                    onQuickPlay={handleQuickPlayEntry}
                    onToggleMyList={toggleMyList}
                    onEdit={openEditModal}
                  />
                )}

                {/* My List Shelf */}
                {myListEntries.length > 0 && navTab === 'home' && (
                  <ShelfRow
                    title="Minha Lista"
                    entries={myListEntries}
                    brokenImages={brokenImages}
                    myListSet={myListSet}
                    onImageError={markBrokenImage}
                    onOpen={handleOpenDisplayEntry}
                    onQuickPlay={handleQuickPlayEntry}
                    onToggleMyList={toggleMyList}
                    onEdit={openEditModal}
                  />
                )}

                {/* Series Shelf */}
                {seriesShelfEntries.length > 0 && navTab !== 'movies' && (
                  <ShelfRow
                    title="Séries e Doramas"
                    entries={seriesShelfEntries}
                    brokenImages={brokenImages}
                    myListSet={myListSet}
                    onImageError={markBrokenImage}
                    onOpen={handleOpenDisplayEntry}
                    onQuickPlay={handleQuickPlayEntry}
                    onToggleMyList={toggleMyList}
                    onEdit={openEditModal}
                  />
                )}

                {/* Movies Shelf */}
                {movieShelfEntries.length > 0 && navTab !== 'series' && (
                  <ShelfRow
                    title="Filmes em destaque"
                    entries={movieShelfEntries}
                    brokenImages={brokenImages}
                    myListSet={myListSet}
                    onImageError={markBrokenImage}
                    onOpen={handleOpenDisplayEntry}
                    onQuickPlay={handleQuickPlayEntry}
                    onToggleMyList={toggleMyList}
                    onEdit={openEditModal}
                  />
                )}

                {/* Genre Shelves */}
                {categoryGroups.map((group) => (
                  <ShelfRow
                    key={group.category}
                    title={group.category}
                    entries={group.entries}
                    brokenImages={brokenImages}
                    myListSet={myListSet}
                    onImageError={markBrokenImage}
                    onOpen={handleOpenDisplayEntry}
                    onQuickPlay={handleQuickPlayEntry}
                    onToggleMyList={toggleMyList}
                    onEdit={openEditModal}
                    onSelectCategory={setSelectedCategory}
                  />
                ))}
              </>
            )}
          </div>
        </>
      )}

      {/* Control Zone Modal */}
      {showControlZone && catalog && (
        <ControlZoneModal
          catalog={catalog}
          busy={busy}
          loading={loading}
          openingHubId={openingHubId}
          openingAllHub={openingAllHub}
          syncingStepNow={syncingStepNow}
          autoSyncHub={autoSyncHub}
          syncCountdownSec={syncCountdownSec}
          onClose={() => setShowControlZone(false)}
          onToggleAutoSync={toggleAutoSyncHub}
          onSyncHubStep={() => void handleSyncHubStep(false)}
          onOpenAllHubEntries={() => void handleOpenAllHubEntries()}
          onOpenHubEntry={(entry) => void handleOpenHubEntry(entry)}
          onSelectChannel={(ch) => void handleSelectChannel(ch)}
          onSaveEnabledChannels={(ids, msg) => void handleSaveEnabledChannels(ids, msg)}
          onCreateChannel={handleCreateChannel}
          onRefreshCatalog={() => void loadCatalog(true)}
          onEnrichTmdb={(overwrite) => void handleEnrichFromTmdb(overwrite)}
          onOpenUpload={openUploadModal}
          onOpenMobileLink={onOpenMobileLink}
          onNavigateSection={onNavigateSection}
        />
      )}

      {/* Netflix Full-Screen Cinema Player */}
      {playingItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Reprodutor de ${playingItem.title}`}
          className="fixed inset-0 z-50 flex overflow-hidden bg-black"
        >
          <div className="relative h-full min-w-0 flex-1">
            <CompatVideoPlayer
              cinemaMode
              sourceKey={playingItem.id}
              fileName={playingItem.fileName}
              contentType={playingItem.contentType}
              durationHintSeconds={playingItem.durationSeconds}
              posterUrl={
                playingItem.stillUrl ||
                playingItem.backdropUrl ||
                playingItem.coverUrl ||
                undefined
              }
              nativeSrc={`/api/streaming/stream/${encodeURIComponent(playingItem.id)}`}
              compatSrcBase={`/api/streaming/stream-compat/${encodeURIComponent(playingItem.id)}`}
              probeFn={() => api.probeStreamingMedia(playingItem.id)}
              autoPlay
              cinemaTitle={activeSeries ? activeSeries.title : playingItem.title}
              cinemaSubtitle={
                activeSeries
                  ? `${playingItem.episodeLabel ? `${playingItem.episodeLabel} · ` : ''}${formatCleanEpisodeTitle(
                      {
                        episodeNumber: playingItem.episodeNumber ?? 1,
                        seriesTitle: activeSeries.title,
                        item: playingItem,
                      },
                      activeSeries.title
                    )}`
                  : `${playingItem.year}${playingItem.resolution ? ` · ${playingItem.resolution}` : ''}`
              }
              onBack={() => {
                setShowPlayerEpisodes(false);
                setPlayingItem(null);
                setActiveSeries(null);
              }}
              onNextEpisode={
                nextSeriesEpisode && activeSeries
                  ? () => handlePlayItem(nextSeriesEpisode.item, activeSeries)
                  : undefined
              }
              nextEpisodeLabel={
                nextSeriesEpisode ? `Próximo: ${nextSeriesEpisode.episodeLabel}` : undefined
              }
              episodesCount={activeSeries?.episodeCount ?? 0}
              drawerOpen={showPlayerEpisodes}
              onToggleEpisodes={
                activeSeries && activeSeries.episodes.length > 1
                  ? () => setShowPlayerEpisodes((v) => !v)
                  : undefined
              }
              onEdit={() => openEditModal(playingItem)}
              onEnded={() => {
                if (nextSeriesEpisode && activeSeries) {
                  handlePlayItem(nextSeriesEpisode.item, activeSeries);
                }
              }}
            />
          </div>

          {activeSeries && activeSeries.episodes.length > 1 && showPlayerEpisodes && (
            <aside
              aria-label={`Episódios de ${activeSeries.title}`}
              className="flex h-full w-80 shrink-0 flex-col border-l border-white/15 bg-[#141414]/95 backdrop-blur-md sm:w-96"
            >
              <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
                <div className="min-w-0">
                  <h3 className="truncate text-[15px] font-bold text-white">
                    {activeSeries.title}
                  </h3>
                  <p className="text-[12px] text-[#A3A3A3]">
                    {activeSeries.episodeCount} episódios
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPlayerEpisodes(false)}
                  aria-label="Fechar lista de episódios"
                  className="rounded-full p-1.5 text-[#A3A3A3] hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 space-y-1.5 overflow-y-auto p-4">
                {activeSeries.episodes.map((ep) => {
                  const isCurrent = ep.item.id === playingItem.id;
                  const cleanEpTitle = formatCleanEpisodeTitle(ep, activeSeries.title);
                  return (
                    <button
                      key={ep.item.id}
                      type="button"
                      onClick={() => handlePlayItem(ep.item, activeSeries)}
                      className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                        isCurrent
                          ? 'border-[#E50914] bg-[#E50914]/15 text-white'
                          : 'border-white/10 bg-[#181818] text-[#D4D4D8] hover:border-white/30 hover:text-white'
                      }`}
                    >
                      <span
                        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-[11.5px] font-semibold tabular-nums ${
                          isCurrent ? 'bg-[#E50914] text-white' : 'bg-[#262626] text-[#A3A3A3]'
                        }`}
                      >
                        {String(ep.episodeNumber).padStart(2, '0')}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-medium">
                          {cleanEpTitle}
                        </div>
                        <div className="truncate text-[11px] tabular-nums text-[#8E8E93]">
                          {ep.episodeLabel}
                          {ep.item.durationSeconds > 0
                            ? ` · ${formatDurationCompact(ep.item.durationSeconds)}`
                            : ''}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </aside>
          )}
        </div>
      )}

      {/* Upload Video to Movie Channel Modal */}
      {showUploadModal && catalog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Enviar vídeo para canal de streaming"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4"
        >
          <form
            onSubmit={handleUploadSubmit}
            className="w-full max-w-lg rounded-2xl border border-white/20 bg-[#181818] p-6"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-[17px] font-semibold text-white">
                Enviar filme ou episódio
              </h2>
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                aria-label="Fechar envio"
                className="rounded-lg p-1 text-[#A3A3A3] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              <div>
                <label htmlFor="upload-channel-select" className="mb-1.5 block text-[12.5px] text-[#B3B3B3]">
                  Canal de destino
                </label>
                <select
                  id="upload-channel-select"
                  value={uploadChannelId}
                  onChange={(e) => setUploadChannelId(Number(e.target.value))}
                  className="w-full rounded-lg border border-white/15 bg-[#141414] px-3 py-2 text-[13px] text-white focus:border-white focus:outline-none"
                >
                  {catalog.channels.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-[12.5px] text-[#B3B3B3]">
                  Arquivo de vídeo (MP4, WebM, MKV)
                </label>
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e: ChangeEvent<HTMLInputElement>) => {
                    const f = e.target.files?.[0] ?? null;
                    setUploadFile(f);
                    if (f && !uploadTitle) {
                      setUploadTitle(f.name.replace(/\.[^/.]+$/, '').replace(/[._]+/g, ' '));
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => videoInputRef.current?.click()}
                  className="flex w-full items-center justify-between rounded-lg border border-dashed border-white/25 bg-[#141414] px-3.5 py-2.5 text-[13px] text-[#E5E5E5] hover:border-white/50"
                >
                  <span className="truncate">
                    {uploadFile
                      ? `${uploadFile.name} (${formatSizePt(uploadFile.size)})`
                      : 'Selecionar arquivo de vídeo...'}
                  </span>
                  <Upload className="h-4 w-4 shrink-0 text-[#A3A3A3]" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="upload-title" className="mb-1.5 block text-[12.5px] text-[#B3B3B3]">
                    Título
                  </label>
                  <input
                    id="upload-title"
                    type="text"
                    value={uploadTitle}
                    onChange={(e) => setUploadTitle(e.target.value)}
                    placeholder="Nome do filme ou série"
                    className="w-full rounded-lg border border-white/15 bg-[#141414] px-3 py-2 text-[13px] text-white focus:border-white focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="upload-year" className="mb-1.5 block text-[12.5px] text-[#B3B3B3]">
                    Ano
                  </label>
                  <input
                    id="upload-year"
                    type="number"
                    value={uploadYear}
                    onChange={(e) => setUploadYear(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#141414] px-3 py-2 text-[13px] tabular-nums text-white focus:border-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={tmdbSearching || !uploadTitle.trim()}
                  onClick={() => void handleSearchTmdb('upload')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#141414] px-3 py-1.5 text-[12px] font-medium text-[#E5E5E5] hover:border-white/35 hover:text-white disabled:opacity-50"
                >
                  <Clapperboard className="h-3.5 w-3.5 text-[#E50914]" />
                  <span>
                    {tmdbSearching && tmdbTargetMode === 'upload'
                      ? 'Buscando no TMDB...'
                      : 'Buscar capa e sinopse no TMDB'}
                  </span>
                </button>
              </div>

              {tmdbTargetMode === 'upload' && tmdbModalError && (
                <p className="text-[12px] text-[#FDA4AF]">{tmdbModalError}</p>
              )}

              {tmdbTargetMode === 'upload' && tmdbResults.length > 0 && (
                <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-lg border border-white/12 bg-[#141414] p-2">
                  {tmdbResults.map((match) => (
                    <button
                      key={`${match.mediaType}-${match.tmdbId}`}
                      type="button"
                      onClick={() => applyTmdbMatch('upload', match)}
                      className="flex w-full items-center gap-3 rounded-md p-1.5 text-left transition-colors hover:bg-white/[0.08]"
                    >
                      <div className="h-12 w-8 shrink-0 overflow-hidden rounded bg-[#262626]">
                        {match.posterUrl ? (
                          <img src={match.posterUrl} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                        ) : (
                          <Film className="m-auto h-4 w-4 text-[#737373]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px] font-medium text-white">
                          {match.title} {match.year ? `(${match.year})` : ''}
                        </div>
                        <div className="truncate text-[11px] text-[#8E8E93]">
                          {match.genres.join(', ') || 'TMDB'} · {match.overview || 'Sem sinopse'}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              <div>
                <label htmlFor="upload-category" className="mb-1.5 block text-[12.5px] text-[#B3B3B3]">
                  Categoria / Gênero
                </label>
                <input
                  id="upload-category"
                  type="text"
                  value={uploadCategory}
                  onChange={(e) => setUploadCategory(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#141414] px-3 py-2 text-[13px] text-white focus:border-white focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="upload-synopsis" className="mb-1.5 block text-[12.5px] text-[#B3B3B3]">
                  Sinopse
                </label>
                <textarea
                  id="upload-synopsis"
                  rows={2}
                  value={uploadSynopsis}
                  onChange={(e) => setUploadSynopsis(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#141414] px-3 py-2 text-[13px] text-white focus:border-white focus:outline-none"
                />
              </div>

              <div>
                <input
                  ref={uploadCoverInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const imgFile = e.target.files?.[0];
                    if (imgFile) {
                      setUploadBackdropUrl(null);
                      readImageAsDataUrl(imgFile, setUploadCoverDataUrl);
                    }
                  }}
                />
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => uploadCoverInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#141414] px-3 py-2 text-[12.5px] text-white hover:border-white/35"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span>{uploadCoverDataUrl ? 'Trocar capa' : 'Escolher imagem de capa'}</span>
                  </button>
                  {uploadCoverDataUrl && (
                    <span className="text-[12px] text-[#A3A3A3]">Capa pronta</span>
                  )}
                </div>
              </div>
            </div>

            {uploadProgress && (
              <div className="mt-4 rounded-lg border border-white/12 bg-[#141414] p-3">
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="text-[#E5E5E5]">
                    {uploadProgress.phase === 'browser'
                      ? 'Enviando para o servidor...'
                      : uploadProgress.phase === 'telegram'
                        ? 'Publicando vídeo no Telegram...'
                        : 'Finalizando vídeo...'}
                  </span>
                  <span className="tabular-nums text-white">{uploadProgress.progressPct}%</span>
                </div>
                <div className="mt-2 h-[3px] w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-[#E50914] transition-all duration-200"
                    style={{ width: `${Math.max(2, uploadProgress.progressPct)}%` }}
                  />
                </div>
              </div>
            )}

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowUploadModal(false)}
                className="rounded-lg border border-white/15 bg-[#141414] px-4 py-2 text-[13px] text-[#D4D4D8] disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy || !uploadFile}
                className="rounded-lg bg-white px-5 py-2 text-[13px] font-semibold text-black hover:bg-[#E5E5E5] disabled:opacity-50"
              >
                {busy && uploadProgress ? `Enviando ${uploadProgress.progressPct}%` : busy ? 'Enviando...' : 'Publicar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Cover & Details Modal */}
      {editingItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Editar capa de ${editingItem.title}`}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4"
        >
          <form
            onSubmit={handleEditSubmit}
            className="w-full max-w-lg rounded-2xl border border-white/20 bg-[#181818] p-6"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-[17px] font-semibold text-white">Editar capa e sinopse</h2>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                aria-label="Fechar edição"
                className="rounded-lg p-1 text-[#A3A3A3] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              <div className="flex items-start gap-4">
                <div className="h-28 w-20 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-[#141414]">
                  {editCoverUrl ? (
                    <img src={editCoverUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Film className="h-6 w-6 text-[#737373]" />
                    </div>
                  )}
                </div>
                <div className="flex-1 space-y-2">
                  <input
                    ref={editCoverInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const imgFile = e.target.files?.[0];
                      if (imgFile) {
                        setEditBackdropUrl(null);
                        readImageAsDataUrl(imgFile, setEditCoverUrl);
                      }
                    }}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => editCoverInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#141414] px-3 py-2 text-[12.5px] font-medium text-white hover:border-white/35"
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      <span>Carregar capa</span>
                    </button>
                    <button
                      type="button"
                      disabled={tmdbSearching || !editTitle.trim()}
                      onClick={() => void handleSearchTmdb('edit')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#141414] px-3 py-2 text-[12.5px] font-medium text-[#E5E5E5] hover:border-white/35 hover:text-white disabled:opacity-50"
                    >
                      <Clapperboard className="h-3.5 w-3.5 text-[#E50914]" />
                      <span>
                        {tmdbSearching && tmdbTargetMode === 'edit' ? 'Buscando...' : 'Buscar no TMDB'}
                      </span>
                    </button>
                  </div>
                  {editCoverUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditCoverUrl(null);
                        setEditBackdropUrl(null);
                      }}
                      className="block text-[12px] text-[#A3A3A3] hover:text-white"
                    >
                      Remover capa
                    </button>
                  )}
                </div>
              </div>

              {tmdbTargetMode === 'edit' && tmdbModalError && (
                <p className="text-[12px] text-[#FDA4AF]">{tmdbModalError}</p>
              )}

              {tmdbTargetMode === 'edit' && tmdbResults.length > 0 && (
                <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-lg border border-white/12 bg-[#141414] p-2">
                  {tmdbResults.map((match) => (
                    <button
                      key={`${match.mediaType}-${match.tmdbId}`}
                      type="button"
                      onClick={() => applyTmdbMatch('edit', match)}
                      className="flex w-full items-center gap-3 rounded-md p-1.5 text-left transition-colors hover:bg-white/[0.08]"
                    >
                      <div className="h-12 w-8 shrink-0 overflow-hidden rounded bg-[#262626]">
                        {match.posterUrl ? (
                          <img src={match.posterUrl} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                        ) : (
                          <Film className="m-auto h-4 w-4 text-[#737373]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px] font-medium text-white">
                          {match.title} {match.year ? `(${match.year})` : ''}
                        </div>
                        <div className="truncate text-[11px] text-[#8E8E93]">
                          {match.genres.join(', ') || 'TMDB'} · {match.overview || 'Sem sinopse'}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="edit-title" className="mb-1.5 block text-[12.5px] text-[#B3B3B3]">
                    Título
                  </label>
                  <input
                    id="edit-title"
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#141414] px-3 py-2 text-[13px] text-white focus:border-white focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="edit-year" className="mb-1.5 block text-[12.5px] text-[#B3B3B3]">
                    Ano
                  </label>
                  <input
                    id="edit-year"
                    type="number"
                    value={editYear}
                    onChange={(e) => setEditYear(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#141414] px-3 py-2 text-[13px] tabular-nums text-white focus:border-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="edit-category" className="mb-1.5 block text-[12.5px] text-[#B3B3B3]">
                  Categoria / Gênero
                </label>
                <input
                  id="edit-category"
                  type="text"
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#141414] px-3 py-2 text-[13px] text-white focus:border-white focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="edit-synopsis" className="mb-1.5 block text-[12.5px] text-[#B3B3B3]">
                  Sinopse
                </label>
                <textarea
                  id="edit-synopsis"
                  rows={3}
                  value={editSynopsis}
                  onChange={(e) => setEditSynopsis(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#141414] px-3 py-2 text-[13px] text-white focus:border-white focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="rounded-lg border border-white/15 bg-[#141414] px-4 py-2 text-[13px] text-[#D4D4D8]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-white px-5 py-2 text-[13px] font-semibold text-black hover:bg-[#E5E5E5] disabled:opacity-50"
              >
                {busy ? 'Salvando...' : 'Salvar alterações'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
