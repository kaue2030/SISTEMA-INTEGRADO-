import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Film,
  Layers,
  Pencil,
  Play,
  Plus,
  Sparkles,
} from 'lucide-react';
import {
  formatCleanEpisodeTitle,
  formatDurationCompact,
  getItemCategories,
} from '../core/streamingCatalog';
import {
  StreamingMediaItem,
  StreamingSeriesEpisode,
  StreamingSeriesGroup,
  TmdbCastMember,
} from '../core/types';

interface SeriesEpisodesModalProps {
  series: StreamingSeriesGroup;
  inMyList?: boolean;
  onToggleMyList?: (seriesKey: string) => void;
  onEnrichSeries?: (series: StreamingSeriesGroup) => Promise<void> | void;
  onClose: () => void;
  onPlayEpisode: (episode: StreamingSeriesEpisode, series: StreamingSeriesGroup) => void;
  onEditItem?: (item: StreamingMediaItem) => void;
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

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

function CastMemberChip({ member }: { member: TmdbCastMember }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className="flex w-[104px] shrink-0 flex-col items-center text-center">
      <div className="h-13 w-13 overflow-hidden rounded-full border border-white/15 bg-[#262626]">
        {member.profileUrl && !broken ? (
          <img
            src={member.profileUrl}
            alt={member.name}
            referrerPolicy="no-referrer"
            onError={() => setBroken(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#2B2B2B] to-[#1A1A1A] text-[11.5px] font-semibold text-white">
            {getInitials(member.name)}
          </div>
        )}
      </div>
      <div className="mt-1.5 w-full truncate text-[11.5px] font-medium text-white">
        {member.name}
      </div>
      {member.character && (
        <div className="w-full truncate text-[10px] text-[#8E8E93]">{member.character}</div>
      )}
    </div>
  );
}

function EpisodeThumb({
  src,
  episodeNumber,
  fallbackAlt,
}: {
  src: string | null;
  episodeNumber: number;
  fallbackAlt: string;
}) {
  const [broken, setBroken] = useState(false);
  return (
    <div className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-md bg-[#262626] sm:w-36">
      {src && !broken ? (
        <img
          src={src}
          alt={fallbackAlt}
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#242424] to-[#141414]">
          <Film className="h-5 w-5 text-[#737373]" />
        </div>
      )}
      <div className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 transition-opacity group-hover:opacity-100">
        <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/80 bg-black/70 text-white">
          <Play className="ml-0.5 h-4 w-4 fill-white" />
        </span>
      </div>
      <span className="absolute bottom-1 left-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white">
        Ep. {String(episodeNumber).padStart(2, '0')}
      </span>
    </div>
  );
}

export function SeriesEpisodesModal({
  series,
  inMyList = false,
  onToggleMyList,
  onEnrichSeries,
  onClose,
  onPlayEpisode,
  onEditItem,
}: SeriesEpisodesModalProps) {
  const [selectedSeason, setSelectedSeason] = useState<number>(series.seasons[0] ?? 1);
  const [imgBroken, setImgBroken] = useState(false);
  const [enrichingTmdb, setEnrichingTmdb] = useState(false);
  const enrichedSeriesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setSelectedSeason((prev) =>
      series.seasons.includes(prev) ? prev : (series.seasons[0] ?? 1)
    );
    setImgBroken(false);
  }, [series]);

  // Trigger lazy TMDB enrichment on open if episode titles, cast, or TMDB metadata are missing
  useEffect(() => {
    if (!onEnrichSeries) return;
    if (enrichedSeriesRef.current.has(series.id)) return;
    const needsMeta =
      !series.tmdbId ||
      !series.cast ||
      series.cast.length === 0 ||
      series.episodes.some((ep) => !ep.item.episodeTitle);
    if (!needsMeta) return;
    enrichedSeriesRef.current.add(series.id);
    setEnrichingTmdb(true);
    Promise.resolve(onEnrichSeries(series)).finally(() => {
      setEnrichingTmdb(false);
    });
  }, [series, onEnrichSeries]);

  const seasonEpisodes = useMemo(() => {
    if (series.seasons.length <= 1) return series.episodes;
    return series.episodes.filter((ep) => ep.seasonNumber === selectedSeason);
  }, [series, selectedSeason]);

  const firstEpisode = seasonEpisodes[0] ?? series.episodes[0] ?? null;
  const completeness = series.completeness;
  const missingForSelectedSeason = useMemo(() => {
    if (!completeness?.missingEpisodes) return [];
    return completeness.missingEpisodes;
  }, [completeness]);

  return (
    <section
      aria-label={`Episódios de ${series.title}`}
      className="min-h-[calc(100vh-64px)] w-full bg-[#141414] text-white"
    >
      {/* Full-Bleed Netflix-Style Hero Banner */}
      <div className="relative min-h-[380px] w-full overflow-hidden bg-[#141414] sm:min-h-[460px] lg:min-h-[500px]">
        {(series.backdropUrl || series.coverUrl) && !imgBroken ? (
          <img
            src={series.backdropUrl || series.coverUrl || ''}
            alt={series.title}
            referrerPolicy="no-referrer"
            onError={() => setImgBroken(true)}
            className="absolute inset-0 h-full w-full object-cover object-center opacity-70"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#2B1012] via-[#181818] to-[#141414]" />
        )}

        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#141414] via-[#141414]/65 to-transparent"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#141414] via-[#141414]/40 to-black/30"
        />

        <div className="relative z-10 flex min-h-[380px] flex-col justify-between px-5 pt-6 pb-10 sm:min-h-[460px] sm:px-10 sm:pt-8 sm:pb-12 lg:min-h-[500px] lg:px-12">
          <div>
            <button
              type="button"
              onClick={onClose}
              aria-label={`Voltar de ${series.title}`}
              className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/55 px-3.5 py-1.5 text-[13px] font-medium text-white backdrop-blur-xs transition-colors hover:border-white/50 hover:bg-black/80"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Voltar</span>
            </button>
          </div>

          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold tracking-[0.18em] text-[#E5E5E5] uppercase">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-xs bg-[#E50914] text-[10px] font-black text-white">
                T
              </span>
              <span>SÉRIE</span>
              {enrichingTmdb && (
                <span className="inline-flex items-center gap-1 rounded bg-black/60 px-2 py-0.5 text-[10px] font-medium tracking-normal normal-case text-[#D4D4D8]">
                  <Sparkles className="h-3 w-3 animate-pulse text-[#E50914]" />
                  <span>Atualizando TMDB...</span>
                </span>
              )}
            </div>

            <h1 className="mt-1.5 text-[30px] font-extrabold leading-tight tracking-[-0.02em] text-white drop-shadow-md sm:text-[42px] lg:text-[48px]">
              {series.title}
            </h1>

            <div className="mt-2.5 flex flex-wrap items-center gap-2.5 text-[13px] font-medium tabular-nums text-[#D4D4D8]">
              <span>{series.year}</span>
              <span className="rounded border border-white/25 bg-black/40 px-2 py-0.5 text-[11.5px] text-white">
                {series.episodeCount} {series.episodeCount === 1 ? 'episódio' : 'episódios'}
              </span>
              {series.seasons.length > 1 && (
                <span>{series.seasons.length} temporadas</span>
              )}
              {series.resolution && (
                <span className="rounded border border-white/25 px-1.5 py-0.5 text-[11px] text-white">
                  {series.resolution}
                </span>
              )}
              <span className="text-[#A3A3A3]">
                {(series.categories && series.categories.length > 0
                  ? series.categories
                  : getItemCategories(series.episodes[0].item)
                ).join(' · ')}
              </span>
            </div>

            <p className="mt-3 line-clamp-3 max-w-[66ch] text-[14px] leading-relaxed text-[#E5E5E5] drop-shadow">
              {series.synopsis}
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              {firstEpisode && (
                <button
                  type="button"
                  onClick={() => onPlayEpisode(firstEpisode, series)}
                  className="inline-flex items-center gap-2 rounded bg-white px-5 py-2.5 text-[14px] font-bold text-black transition-colors hover:bg-white/85"
                >
                  <Play className="h-4 w-4 fill-black" />
                  <span>Assistir {firstEpisode.episodeLabel}</span>
                </button>
              )}

              {onToggleMyList && (
                <button
                  type="button"
                  onClick={() => onToggleMyList(series.seriesKey)}
                  className="inline-flex items-center gap-1.5 rounded border border-white/35 bg-[#2A2A2A]/80 px-4 py-2.5 text-[13.5px] font-semibold text-white transition-colors hover:border-white"
                >
                  {inMyList ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                  <span>{inMyList ? 'Na Minha Lista' : 'Minha Lista'}</span>
                </button>
              )}

              {onEditItem && firstEpisode && (
                <button
                  type="button"
                  onClick={() => onEditItem(firstEpisode.item)}
                  className="inline-flex items-center gap-1.5 rounded border border-white/25 bg-[#242424]/80 px-3.5 py-2.5 text-[13px] font-medium text-[#E5E5E5] hover:border-white/50 hover:text-white"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Editar</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Full-Width Body */}
      <div className="space-y-6 px-5 pt-4 pb-16 sm:px-10 lg:px-12">
          {/* Missing Episodes Verification Banner */}
          {completeness?.hasMissingEpisodes && (
            <div
              role="alert"
              className="rounded-xl border border-[#F59E0B]/45 bg-[#F59E0B]/12 p-4 text-[#FEF3C7]"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#FBBF24]" />
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-semibold text-[#FDE68A]">
                    Aviso: falta{missingForSelectedSeason.length === 1 ? '' : 'm'}{' '}
                    {missingForSelectedSeason.length} episódio
                    {missingForSelectedSeason.length === 1 ? '' : 's'} nesta série
                    {completeness.expectedTotalCount
                      ? ` (${completeness.presentCount} de ${completeness.expectedTotalCount} disponíveis)`
                      : ''}
                  </div>
                  <p className="mt-1 text-[12.5px] text-[#FDE68A]/90">
                    Episódio(s) ausente(s):{' '}
                    <span className="font-semibold text-white">
                      {missingForSelectedSeason
                        .slice(0, 10)
                        .map((m) => m.label)
                        .join(', ')}
                      {missingForSelectedSeason.length > 10
                        ? ` e mais ${missingForSelectedSeason.length - 10}`
                        : ''}
                    </span>
                  </p>
                </div>
              </div>
            </div>
          )}

          {completeness && completeness.duplicateRemovedCount > 0 && (
            <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#222222] px-3.5 py-2 text-[12px] text-[#D4D4D8]">
              <Layers className="h-3.5 w-3.5 text-[#46D369]" />
              <span>
                {completeness.duplicateRemovedCount} episódio
                {completeness.duplicateRemovedCount === 1 ? ' duplicado removido' : 's duplicados removidos'}{' '}
                automaticamente (mantendo a melhor versão).
              </span>
            </div>
          )}

          {/* Cast Strip (TMDB) */}
          {series.cast && series.cast.length > 0 && (
            <div>
              <h3 className="mb-2.5 text-[14px] font-semibold text-white">Elenco</h3>
              <div className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {series.cast.map((member) => (
                  <CastMemberChip
                    key={`${member.name}-${member.character || ''}`}
                    member={member}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Episodes Header + Season Selector */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
            <h3 className="text-[17px] font-semibold text-white">Episódios</h3>

            {series.seasons.length > 1 ? (
              <div className="flex flex-wrap items-center gap-2">
                {series.seasons.map((seasonNum) => {
                  const active = seasonNum === selectedSeason;
                  const count = series.episodes.filter(
                    (e) => e.seasonNumber === seasonNum
                  ).length;
                  return (
                    <button
                      key={seasonNum}
                      type="button"
                      onClick={() => setSelectedSeason(seasonNum)}
                      className={`rounded-lg border px-3 py-1.5 text-[12px] font-medium transition-colors ${
                        active
                          ? 'border-white bg-white text-black'
                          : 'border-white/15 bg-[#242424] text-[#D4D4D8] hover:border-white/40 hover:text-white'
                      }`}
                    >
                      Temporada {seasonNum} ({count})
                    </button>
                  );
                })}
              </div>
            ) : (
              <span className="text-[12.5px] text-[#A3A3A3]">
                Temporada {selectedSeason} · {seasonEpisodes.length}{' '}
                {seasonEpisodes.length === 1 ? 'episódio' : 'episódios'}
              </span>
            )}
          </div>

          {/* Episode Rows */}
          {seasonEpisodes.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Film className="h-8 w-8 text-[#737373]" />
              <p className="mt-2 text-[13px] text-[#A3A3A3]">
                Nenhum episódio encontrado nesta temporada.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/10">
              {seasonEpisodes.map((ep, idx) => {
                const epDisplayTitle = formatCleanEpisodeTitle(ep, series.title);
                const stillSrc =
                  ep.item.stillUrl || series.backdropUrl || series.coverUrl;
                return (
                  <button
                    key={ep.item.id}
                    type="button"
                    onClick={() => onPlayEpisode(ep, series)}
                    className="group flex w-full items-center gap-3.5 rounded-lg px-2 py-3.5 text-left transition-colors hover:bg-white/[0.06] sm:gap-4 sm:px-3"
                  >
                    <span className="hidden w-7 shrink-0 text-center text-[18px] font-semibold tabular-nums text-[#A3A3A3] group-hover:text-white sm:block">
                      {ep.episodeNumber || idx + 1}
                    </span>

                    <EpisodeThumb
                      src={stillSrc}
                      episodeNumber={ep.episodeNumber || idx + 1}
                      fallbackAlt={epDisplayTitle}
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="truncate text-[14px] font-semibold text-white">
                          {ep.episodeNumber > 0 ? `${ep.episodeNumber}. ` : ''}
                          {epDisplayTitle}
                        </span>
                        <div className="flex items-center gap-2 text-[12px] tabular-nums text-[#A3A3A3]">
                          {ep.item.resolution && (
                            <span className="rounded border border-white/20 px-1.5 py-0.5 text-[10.5px] font-medium text-[#E5E5E5]">
                              {ep.item.resolution}
                            </span>
                          )}
                          {ep.item.durationSeconds > 0 && (
                            <span>{formatDurationCompact(ep.item.durationSeconds)}</span>
                          )}
                        </div>
                      </div>

                      {ep.item.episodeOverview ? (
                        <p className="mt-1 line-clamp-2 text-[12.5px] leading-relaxed text-[#A3A3A3]">
                          {ep.item.episodeOverview}
                        </p>
                      ) : (
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] tabular-nums text-[#8E8E93]">
                          <span className="max-w-[300px] truncate">{ep.item.fileName}</span>
                          {ep.item.sizeBytes > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{formatSizePt(ep.item.sizeBytes)}</span>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
      </div>
    </section>
  );
}
