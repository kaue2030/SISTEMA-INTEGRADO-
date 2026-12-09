import {
  HubLinkKind,
  MissingEpisodeInfo,
  OpenedHubSeriesResult,
  SeriesCompletenessReport,
  StreamingChannel,
  StreamingDisplayEntry,
  StreamingHubEntry,
  StreamingMediaItem,
  StreamingSeriesEpisode,
  StreamingSeriesGroup,
  TmdbCastMember,
} from './types';

export interface ParsedVideoMeta {
  title: string;
  category: string;
  categories: string[];
  year: number;
  resolution?: string;
  synopsis: string;
}

const VIDEO_EXT_RE = /\.(mp4|m4v|webm|mov|mkv|avi)$/i;

export interface ParsedSeriesEpisodeInfo {
  isEpisode: boolean;
  hasExplicitMarker: boolean;
  seriesTitle: string;
  seriesKey: string;
  seasonNumber: number;
  episodeNumber: number;
  episodeLabel: string;
}

function normalizeSeriesKey(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function cleanEpisodeBaseString(raw: string): string {
  return raw
    .replace(VIDEO_EXT_RE, '')
    .replace(/[._]+/g, ' ')
    .replace(/\(\s*(19\d{2}|20\d{2})\s*\)/g, ' ')
    .replace(/\(\s*(?:\d{1,2}|final)\s*\)\s*$/gi, ' ')
    .replace(/\b(?:TALED\s*FANSUB|Kaisak\s*Fansubs?|AnimesCX|MkvDrama\s*Org|Hhweb|TVING|NF|Ddp\d\s*\d)\b/gi, ' ')
    .replace(/\b(?:Dramaday\s*Me|Dramaday)\b(?:\s*[-~]*\d*)?/gi, ' ')
    .replace(/\b(2160p|4K|1080p|720p|480p|360p)\b/gi, ' ')
    .replace(/\b(WEB-?DL|WEBRip|BluRay|HDR10?|x264|x265|HEVC|H\.?264|H\.?265|DUAL|DUBLADO|LEGENDADO|AAC|AC3|EAC3|DTS|MULTI|COMPACT|HD)\b/gi, ' ')
    .replace(/\b(?:\d{2}\s+){2,5}\d{2}\b/g, ' ')
    .replace(/(?:\b|_)001$/g, ' ')
    .replace(/\b([257][\s.]1|2[\s.]0)\b/g, ' ')
    .replace(/~+\d+$/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function finalizeSeriesTitle(raw: string): string {
  return raw
    .replace(/^[\s\-–—:|.·•]+|[\s\-–—:|.·•~]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function isGenericEpisodeOnlyTitle(raw: string): boolean {
  const s = finalizeSeriesTitle(raw);
  if (!s) return true;
  if (/^\d+$/.test(s)) return true;
  if (/^video[\s\-_]*\d+$/i.test(s)) return true;
  if (/^(?:epis[oó]dio|episode|ep\.?|cap[ií]tulo|cap\.?|temporada|season|part[e]?)$/i.test(s)) {
    return true;
  }
  if (/^(?:epis[oó]dio|episode|ep\.?|cap[ií]tulo|cap\.?|part[e]?)\s*#?\s*\d{1,4}$/i.test(s)) {
    return true;
  }
  if (/^(?:S|T)\s*\d{1,2}\s*[.\-_\s]*E(?:P)?\s*\d{1,4}$/i.test(s)) {
    return true;
  }
  return false;
}

export function isGenericSeriesSynopsis(synopsis?: string | null): boolean {
  const s = (synopsis || '').trim();
  if (!s) return true;
  if (
    s.startsWith('Reprodução direta') ||
    s.startsWith('Transmitido diretamente') ||
    s.startsWith('Canal vinculado')
  ) {
    return true;
  }
  if (/^(?:epis[oó]dio|episode|ep\.?|cap[ií]tulo)\s*#?\s*\d+/i.test(s)) {
    return true;
  }
  if (s.length <= 90 && /[-–—]\s*(?:epis[oó]dio|episode|ep\.?)\s*#?\s*\d+/i.test(s)) {
    return true;
  }
  if (s.length <= 65 && /\b\d{1,3}\s*\(\s*final\s*\)\s*$/i.test(s)) {
    return true;
  }
  return false;
}

export function formatEpisodeLabel(seasonNumber: number, episodeNumber: number): string {
  const s = Math.max(1, seasonNumber);
  const e = Math.max(0, episodeNumber);
  return `T${String(s).padStart(2, '0')} · Ep. ${String(e).padStart(2, '0')}`;
}

export function parseSeriesEpisodeInfo(
  title: string,
  fileName = '',
  synopsis = ''
): ParsedSeriesEpisodeInfo {
  const fileCandidates = [title, fileName].map(cleanEpisodeBaseString).filter(Boolean);
  const shortCleanSynopsis =
    synopsis && synopsis.trim().length <= 120 ? cleanEpisodeBaseString(synopsis) : '';
  const candidates = shortCleanSynopsis
    ? [...fileCandidates, shortCleanSynopsis]
    : fileCandidates;
  let genericEpisodeFallback: ParsedSeriesEpisodeInfo | null = null;

  for (const candidate of candidates) {
    // 1. S01E05 / S1E5 / T01E05 / T1 E05
    const sXeY = candidate.match(/\b(?:S|T)\s*(\d{1,2})\s*[.\-_\s]*E(?:P)?\s*(\d{1,4})\b/i);
    if (sXeY && sXeY.index !== undefined) {
      const seasonNumber = Math.max(1, Number.parseInt(sXeY[1], 10));
      const episodeNumber = Number.parseInt(sXeY[2], 10);
      const before = finalizeSeriesTitle(candidate.slice(0, sXeY.index));
      const after = finalizeSeriesTitle(candidate.slice(sXeY.index + sXeY[0].length));
      const rawTitle = before || after;
      if (rawTitle && !isGenericEpisodeOnlyTitle(rawTitle) && Number.isFinite(episodeNumber)) {
        return {
          isEpisode: true,
          hasExplicitMarker: true,
          seriesTitle: rawTitle,
          seriesKey: normalizeSeriesKey(rawTitle),
          seasonNumber,
          episodeNumber,
          episodeLabel: formatEpisodeLabel(seasonNumber, episodeNumber),
        };
      }
      if (!genericEpisodeFallback && Number.isFinite(episodeNumber)) {
        const fbTitle = finalizeSeriesTitle(candidate);
        genericEpisodeFallback = {
          isEpisode: true,
          hasExplicitMarker: true,
          seriesTitle: fbTitle,
          seriesKey: normalizeSeriesKey(fbTitle),
          seasonNumber,
          episodeNumber,
          episodeLabel: formatEpisodeLabel(seasonNumber, episodeNumber),
        };
      }
    }

    // 2. Temporada 1 Episódio 5 / Season 2 Episode 3
    const tempEp = candidate.match(
      /\b(?:temporada|season)\s*(\d{1,2})\s*[-–—·,\s]*(?:epis[oó]dio|episode|ep\.?|cap[ií]tulo|cap\.?)\s*(\d{1,4})\b/i
    );
    if (tempEp && tempEp.index !== undefined) {
      const seasonNumber = Math.max(1, Number.parseInt(tempEp[1], 10));
      const episodeNumber = Number.parseInt(tempEp[2], 10);
      const before = finalizeSeriesTitle(candidate.slice(0, tempEp.index));
      const after = finalizeSeriesTitle(candidate.slice(tempEp.index + tempEp[0].length));
      const rawTitle = before || after;
      if (rawTitle && !isGenericEpisodeOnlyTitle(rawTitle) && Number.isFinite(episodeNumber)) {
        return {
          isEpisode: true,
          hasExplicitMarker: true,
          seriesTitle: rawTitle,
          seriesKey: normalizeSeriesKey(rawTitle),
          seasonNumber,
          episodeNumber,
          episodeLabel: formatEpisodeLabel(seasonNumber, episodeNumber),
        };
      }
    }

    // 3. 1x02 / 02x14 (reject video dimensions like 1920x1080 or 1280x720)
    const xNotation = candidate.match(/\b(\d{1,2})x(\d{1,3})\b/i);
    if (xNotation && xNotation.index !== undefined) {
      const seasonNumber = Math.max(1, Number.parseInt(xNotation[1], 10));
      const episodeNumber = Number.parseInt(xNotation[2], 10);
      if (seasonNumber <= 50 && episodeNumber <= 500) {
        const before = finalizeSeriesTitle(candidate.slice(0, xNotation.index));
        const after = finalizeSeriesTitle(candidate.slice(xNotation.index + xNotation[0].length));
        const rawTitle = before || after;
        if (rawTitle && !isGenericEpisodeOnlyTitle(rawTitle)) {
          return {
            isEpisode: true,
            hasExplicitMarker: true,
            seriesTitle: rawTitle,
            seriesKey: normalizeSeriesKey(rawTitle),
            seasonNumber,
            episodeNumber,
            episodeLabel: formatEpisodeLabel(seasonNumber, episodeNumber),
          };
        }
      }
    }

    // 4. Ep 01 / EP05 / Episódio 03 / Capítulo 04 / Cap. 12
    const epMarker = candidate.match(
      /\b(?:epis[oó]dio|episode|ep\.?|cap[ií]tulo|cap\.?)\s*#?\s*(\d{1,4})\b/i
    );
    if (epMarker && epMarker.index !== undefined) {
      const episodeNumber = Number.parseInt(epMarker[1], 10);
      const before = finalizeSeriesTitle(candidate.slice(0, epMarker.index));
      const after = finalizeSeriesTitle(candidate.slice(epMarker.index + epMarker[0].length));
      const rawTitle = before || after;
      if (rawTitle && !isGenericEpisodeOnlyTitle(rawTitle) && Number.isFinite(episodeNumber)) {
        return {
          isEpisode: true,
          hasExplicitMarker: true,
          seriesTitle: rawTitle,
          seriesKey: normalizeSeriesKey(rawTitle),
          seasonNumber: 1,
          episodeNumber,
          episodeLabel: formatEpisodeLabel(1, episodeNumber),
        };
      }
      if (!genericEpisodeFallback && Number.isFinite(episodeNumber)) {
        const fbTitle = finalizeSeriesTitle(candidate);
        genericEpisodeFallback = {
          isEpisode: true,
          hasExplicitMarker: true,
          seriesTitle: fbTitle,
          seriesKey: normalizeSeriesKey(fbTitle),
          seasonNumber: 1,
          episodeNumber,
          episodeLabel: formatEpisodeLabel(1, episodeNumber),
        };
      }
    }
  }

  // 5. Numeric prefixes/suffixes (e.g. "01 ReZero", "O Rei Eterno - 01", "FinalTable12", "Mr. Sunshine 24 (Final)")
  const step5Candidates = [...fileCandidates];
  if (
    shortCleanSynopsis &&
    synopsis.trim().length <= 65 &&
    shortCleanSynopsis.split(/\s+/).length <= 5 &&
    !/\b(?:19\d{2}|20\d{2})\s*$/.test(shortCleanSynopsis) &&
    !step5Candidates.includes(shortCleanSynopsis)
  ) {
    step5Candidates.push(shortCleanSynopsis);
  }

  for (const candidate of step5Candidates) {
    const leadingNum = candidate.match(/^0*(\d{1,3})\s*(?:[-–—.]\s*|\s+)([A-Za-zÀ-ÿ].+)$/);
    if (leadingNum) {
      const episodeNumber = Number.parseInt(leadingNum[1], 10);
      const seriesTitle = finalizeSeriesTitle(leadingNum[2]);
      const seriesKey = normalizeSeriesKey(seriesTitle);
      if (
        episodeNumber >= 1 &&
        episodeNumber <= 400 &&
        seriesKey.length >= 2 &&
        !isGenericEpisodeOnlyTitle(seriesTitle)
      ) {
        return {
          isEpisode: true,
          hasExplicitMarker: false,
          seriesTitle,
          seriesKey,
          seasonNumber: 1,
          episodeNumber,
          episodeLabel: formatEpisodeLabel(1, episodeNumber),
        };
      }
    }

    const trailingNum = candidate.match(/^(.+?)(?:\s*[-–—]\s*|\s+)0*(\d{1,3})$/);
    if (trailingNum) {
      const episodeNumber = Number.parseInt(trailingNum[2], 10);
      const seriesTitle = finalizeSeriesTitle(trailingNum[1]);
      const seriesKey = normalizeSeriesKey(seriesTitle);
      if (
        episodeNumber >= 1 &&
        episodeNumber <= 400 &&
        seriesKey.length >= 2 &&
        !isGenericEpisodeOnlyTitle(seriesTitle)
      ) {
        return {
          isEpisode: true,
          hasExplicitMarker: false,
          seriesTitle,
          seriesKey,
          seasonNumber: 1,
          episodeNumber,
          episodeLabel: formatEpisodeLabel(1, episodeNumber),
        };
      }
    }

    // Attached trailing digits on filename stems like "FinalTable12"
    const attachedNum = candidate.match(/^([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\s'’:&-]{2,}?)0*(\d{1,3})$/);
    if (attachedNum) {
      const episodeNumber = Number.parseInt(attachedNum[2], 10);
      const seriesTitle = finalizeSeriesTitle(attachedNum[1]);
      const seriesKey = normalizeSeriesKey(seriesTitle);
      if (
        episodeNumber >= 1 &&
        episodeNumber <= 200 &&
        seriesKey.length >= 4 &&
        !isGenericEpisodeOnlyTitle(seriesTitle)
      ) {
        return {
          isEpisode: true,
          hasExplicitMarker: Boolean(genericEpisodeFallback),
          seriesTitle,
          seriesKey,
          seasonNumber: 1,
          episodeNumber,
          episodeLabel: formatEpisodeLabel(1, episodeNumber),
        };
      }
    }
  }

  if (genericEpisodeFallback) {
    return genericEpisodeFallback;
  }

  const fallbackTitle = finalizeSeriesTitle(cleanEpisodeBaseString(title || fileName)) || title || fileName;
  return {
    isEpisode: false,
    hasExplicitMarker: false,
    seriesTitle: fallbackTitle,
    seriesKey: normalizeSeriesKey(fallbackTitle),
    seasonNumber: 1,
    episodeNumber: 0,
    episodeLabel: '',
  };
}

function resolutionRank(res?: string): number {
  const r = (res || '').toUpperCase();
  if (r.includes('4K') || r.includes('2160')) return 40;
  if (r.includes('1080')) return 30;
  if (r.includes('720')) return 20;
  if (r.includes('480')) return 10;
  return 0;
}

function scoreEpisodeCandidate(ep: StreamingSeriesEpisode): number {
  let score = resolutionRank(ep.item.resolution) * 100;
  const isSplitPart = /\bparte\s*0?[12]\b/i.test(
    `${ep.item.title} ${ep.item.synopsis} ${ep.item.fileName}`
  );
  if (!isSplitPart) score += 300;
  if (ep.item.episodeTitle) score += 200;
  if (ep.item.stillUrl) score += 80;
  if (ep.item.coverUrl) score += 40;
  if (ep.item.sizeBytes > 0) score += Math.min(50, Math.floor(ep.item.sizeBytes / 10_000_000));
  return score;
}

export function deduplicateSeriesEpisodes(episodes: StreamingSeriesEpisode[]): {
  episodes: StreamingSeriesEpisode[];
  duplicateRemovedCount: number;
} {
  const byKey = new Map<string, StreamingSeriesEpisode>();
  let duplicateRemovedCount = 0;

  for (const ep of episodes) {
    const key =
      ep.episodeNumber > 0
        ? `S${ep.seasonNumber}E${ep.episodeNumber}`
        : `ID:${normalizeSeriesKey(ep.item.fileName || ep.item.id)}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, ep);
      continue;
    }
    duplicateRemovedCount++;
    const currentScore = scoreEpisodeCandidate(ep);
    const existingScore = scoreEpisodeCandidate(existing);
    if (
      currentScore > existingScore ||
      (currentScore === existingScore && ep.item.sizeBytes > existing.item.sizeBytes)
    ) {
      byKey.set(key, ep);
    }
  }

  return {
    episodes: Array.from(byKey.values()),
    duplicateRemovedCount,
  };
}

export function analyzeSeriesCompleteness(
  episodes: StreamingSeriesEpisode[],
  options?: {
    expectedSeasonCounts?: Record<number, number>;
    duplicateRemovedCount?: number;
  }
): SeriesCompletenessReport {
  const bySeason = new Map<number, Set<number>>();
  for (const ep of episodes) {
    if (ep.episodeNumber <= 0) continue;
    const set = bySeason.get(ep.seasonNumber) ?? new Set<number>();
    set.add(ep.episodeNumber);
    bySeason.set(ep.seasonNumber, set);
  }

  const missingEpisodes: MissingEpisodeInfo[] = [];
  let expectedTotalCount = 0;

  const seasons = Array.from(
    new Set([
      ...bySeason.keys(),
      ...Object.keys(options?.expectedSeasonCounts ?? {}).map((k) => Number(k)),
    ])
  )
    .filter((s) => Number.isInteger(s) && s >= 1)
    .sort((a, b) => a - b);

  for (const seasonNum of seasons) {
    const presentSet = bySeason.get(seasonNum) ?? new Set<number>();
    const maxPresent = presentSet.size > 0 ? Math.max(...presentSet) : 0;
    const tmdbExpected = options?.expectedSeasonCounts?.[seasonNum] ?? 0;
    const expectedMax = Math.max(maxPresent, tmdbExpected);
    if (expectedMax <= 0) continue;

    expectedTotalCount += expectedMax;
    for (let epNum = 1; epNum <= expectedMax; epNum++) {
      if (!presentSet.has(epNum)) {
        missingEpisodes.push({
          seasonNumber: seasonNum,
          episodeNumber: epNum,
          label: formatEpisodeLabel(seasonNum, epNum),
        });
      }
    }
  }

  return {
    hasMissingEpisodes: missingEpisodes.length > 0,
    missingEpisodes,
    duplicateRemovedCount: options?.duplicateRemovedCount ?? 0,
    expectedTotalCount: expectedTotalCount > 0 ? expectedTotalCount : undefined,
    presentCount: episodes.length,
  };
}

export function formatCleanEpisodeTitle(
  ep: Pick<StreamingSeriesEpisode, 'episodeNumber' | 'seriesTitle' | 'item'>,
  fallbackSeriesTitle?: string
): string {
  const explicitEpTitle = (ep.item.episodeTitle || '').trim();
  if (
    explicitEpTitle &&
    !/^epis[oó]dio\s+\d+$/i.test(explicitEpTitle) &&
    !/^ep\.?\s*\d+$/i.test(explicitEpTitle)
  ) {
    return explicitEpTitle;
  }

  const seriesName = (fallbackSeriesTitle || ep.seriesTitle || ep.item.seriesTitle || '').trim();
  let candidate = cleanEpisodeBaseString(ep.item.title || '');

  const seriesVariants = Array.from(
    new Set(
      [
        fallbackSeriesTitle,
        ep.seriesTitle,
        ep.item.seriesTitle,
        fallbackSeriesTitle ? cleanEpisodeBaseString(fallbackSeriesTitle) : '',
        ep.seriesTitle ? cleanEpisodeBaseString(ep.seriesTitle) : '',
        ep.item.seriesTitle ? cleanEpisodeBaseString(ep.item.seriesTitle) : '',
      ]
        .map((s) => (s || '').trim())
        .filter((s) => s.length >= 2)
    )
  ).sort((a, b) => b.length - a.length);

  for (const variant of seriesVariants) {
    const escapedSeries = variant.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    candidate = candidate.replace(new RegExp(escapedSeries, 'ig'), ' ');
  }

  candidate = candidate
    .replace(/\b(?:S|T)\s*\d{1,2}\s*[.\-_\s]*E(?:P)?\s*\d{1,4}\b/gi, ' ')
    .replace(/\b(?:temporada|season)\s*\d{1,2}\b/gi, ' ')
    .replace(/\b(?:epis[oó]dio|episode|ep\.?|cap[ií]tulo|cap\.?)\s*#?\s*\d{1,4}\b/gi, ' ')
    .replace(/^\s*0*\d{1,3}\s*$/g, ' ')
    .replace(/^[\s\-–—:|.·•]+|[\s\-–—:|.·•~]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (
    candidate.length >= 3 &&
    !/^\d+$/.test(candidate) &&
    (!seriesName || normalizeSeriesKey(candidate) !== normalizeSeriesKey(seriesName))
  ) {
    return candidate;
  }
  return `Episódio ${ep.episodeNumber}`;
}

export function mergeHubItemsIntoCatalog(
  directItems: StreamingMediaItem[],
  resolvedHubResults: OpenedHubSeriesResult[],
  options?: {
    selectedChannelId?: number | 'all';
    visibleChannelIds?: ReadonlySet<number>;
    hubEntryChannelByEntryId?: ReadonlyMap<string, number>;
  }
): StreamingMediaItem[] {
  const seenIds = new Set(directItems.map((i) => i.id));
  const merged = [...directItems];

  for (const res of resolvedHubResults) {
    if (!res || res.entry.resolveError || res.episodes.length === 0) continue;
    const hubChId =
      options?.hubEntryChannelByEntryId?.get(res.entry.id) ?? res.entry.hubChannelId;
    if (options?.visibleChannelIds && !options.visibleChannelIds.has(hubChId)) {
      continue;
    }
    if (
      options?.selectedChannelId !== undefined &&
      options.selectedChannelId !== 'all' &&
      options.selectedChannelId !== hubChId &&
      options.selectedChannelId !== res.resolvedChannelId
    ) {
      continue;
    }
    for (const ep of res.episodes) {
      if (seenIds.has(ep.id)) continue;
      seenIds.add(ep.id);
      merged.push(ep);
    }
  }

  return merged.sort((a, b) => Date.parse(b.addedAtUtc) - Date.parse(a.addedAtUtc));
}

export function createSeriesGroupFromItems(
  items: StreamingMediaItem[],
  options?: {
    seriesTitle?: string;
    seriesKey?: string;
    coverUrl?: string | null;
    backdropUrl?: string | null;
    synopsis?: string;
    tmdbSeasonEpisodeCounts?: Record<number, number>;
    cast?: TmdbCastMember[];
    tmdbId?: number;
  }
): StreamingSeriesGroup {
  const first = items[0];
  const parsedRawEpisodes: StreamingSeriesEpisode[] = items.map((item, idx) => {
    const parsed = parseSeriesEpisodeInfo(item.title, item.fileName);
    const seasonNumber = item.seasonNumber ?? parsed.seasonNumber ?? 1;
    const episodeNumber =
      item.episodeNumber ?? (parsed.episodeNumber > 0 ? parsed.episodeNumber : idx + 1);
    const seriesTitle = options?.seriesTitle || item.seriesTitle || parsed.seriesTitle || item.title;
    const seriesKey = options?.seriesKey || normalizeSeriesKey(seriesTitle) || `series-${item.id}`;
    return {
      item: {
        ...item,
        seriesTitle,
        seasonNumber,
        episodeNumber,
        episodeLabel: item.episodeLabel || formatEpisodeLabel(seasonNumber, episodeNumber),
      },
      seriesTitle,
      seriesKey,
      seasonNumber,
      episodeNumber,
      episodeLabel: item.episodeLabel || formatEpisodeLabel(seasonNumber, episodeNumber),
    };
  });

  const { episodes: dedupedEpisodes, duplicateRemovedCount } =
    deduplicateSeriesEpisodes(parsedRawEpisodes);

  dedupedEpisodes.sort((a, b) => {
    if (a.seasonNumber !== b.seasonNumber) return a.seasonNumber - b.seasonNumber;
    if (a.episodeNumber !== b.episodeNumber) return a.episodeNumber - b.episodeNumber;
    return a.item.messageId - b.item.messageId;
  });

  const seasons = Array.from(new Set(dedupedEpisodes.map((ep) => ep.seasonNumber))).sort(
    (a, b) => a - b
  );
  const title = options?.seriesTitle || dedupedEpisodes[0]?.seriesTitle || first.title;
  const seriesKey =
    options?.seriesKey || dedupedEpisodes[0]?.seriesKey || normalizeSeriesKey(title);
  const coverUrl =
    options?.coverUrl ?? dedupedEpisodes.find((e) => e.item.coverUrl)?.item.coverUrl ?? null;
  const backdropUrl =
    options?.backdropUrl ??
    dedupedEpisodes.find((e) => e.item.backdropUrl)?.item.backdropUrl ??
    coverUrl;
  const categories = getItemCategories(first);
  const latestAddedAtUtc = dedupedEpisodes.reduce(
    (latest, ep) =>
      Date.parse(ep.item.addedAtUtc) > Date.parse(latest) ? ep.item.addedAtUtc : latest,
    first.addedAtUtc
  );

  const expectedSeasonCounts: Record<number, number> = {
    ...(options?.tmdbSeasonEpisodeCounts ?? {}),
  };
  for (const ep of dedupedEpisodes) {
    if (
      ep.item.tmdbSeasonEpisodeCount &&
      ep.item.tmdbSeasonEpisodeCount > (expectedSeasonCounts[ep.seasonNumber] ?? 0)
    ) {
      expectedSeasonCounts[ep.seasonNumber] = ep.item.tmdbSeasonEpisodeCount;
    }
  }

  const completeness = analyzeSeriesCompleteness(dedupedEpisodes, {
    expectedSeasonCounts,
    duplicateRemovedCount,
  });

  const cast =
    options?.cast ??
    dedupedEpisodes.find((e) => e.item.tmdbCast && e.item.tmdbCast.length > 0)?.item.tmdbCast;
  const tmdbId =
    options?.tmdbId ?? dedupedEpisodes.find((e) => e.item.tmdbId)?.item.tmdbId;

  const bestSynopsisItem = dedupedEpisodes.find(
    (e) => e.item.synopsis && !isGenericSeriesSynopsis(e.item.synopsis)
  );
  const rawPickedSynopsis = options?.synopsis || bestSynopsisItem?.item.synopsis || first.synopsis;
  const synopsis = !isGenericSeriesSynopsis(rawPickedSynopsis)
    ? rawPickedSynopsis
    : `Temporada ${seasons[0] ?? 1} · ${dedupedEpisodes.length} ${
        dedupedEpisodes.length === 1 ? 'episódio disponível' : 'episódios disponíveis'
      } em ${first.channelTitle}.`;

  return {
    kind: 'series',
    id: `series-${first.channelId}-${seriesKey}`,
    seriesKey,
    title,
    channelId: first.channelId,
    channelTitle: first.channelTitle,
    coverUrl,
    backdropUrl,
    year: first.year,
    category: categories[0] || first.category || 'Séries',
    categories,
    synopsis,
    resolution: dedupedEpisodes.find((e) => e.item.resolution)?.item.resolution,
    episodeCount: dedupedEpisodes.length,
    seasons,
    episodes: dedupedEpisodes,
    latestAddedAtUtc,
    tmdbId,
    tmdbSeasonEpisodeCounts:
      Object.keys(expectedSeasonCounts).length > 0 ? expectedSeasonCounts : undefined,
    cast,
    completeness,
  };
}

interface ChannelIntroSeriesMeta {
  item: StreamingMediaItem;
  canonicalTitle: string;
  aliases: string[];
  synopsis: string;
  categories: string[];
  year: number | null;
  coverUrl: string | null;
}

function stripTrailerKeywords(raw: string): string {
  return raw
    .replace(/\b(?:official|oficial|trailer|teaser|dublado|legendado|netflix|hd|4k)\b/gi, ' ')
    .replace(/[\[\]()🎬📺🔥✨]+/gu, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function extractChannelIntroSeriesMeta(
  item: StreamingMediaItem
): ChannelIntroSeriesMeta | null {
  const combinedHead = `${item.title} ${item.fileName}`;
  const isTrailerOrStub =
    /\b(?:trailer|teaser)\b/i.test(combinedHead) ||
    /^video[\s\-_]*\d+$/i.test(item.title.trim());
  const syn = (item.synopsis || '').trim();
  const hasCardMarkers =
    /[🎬📺🎭📑]/u.test(syn) || /(?:g[êe]neros?|sinops[ei])\s*:/i.test(syn);

  if (!isTrailerOrStub && !hasCardMarkers) return null;
  if (!syn || isGenericSeriesSynopsis(syn)) return null;

  const aliasSet = new Set<string>();
  const addAlias = (candidate: string) => {
    const cleaned = finalizeSeriesTitle(stripTrailerKeywords(cleanEpisodeBaseString(candidate)));
    const key = normalizeSeriesKey(cleaned);
    if (key.length >= 3) {
      aliasSet.add(key);
    }
  };

  let canonicalTitle = '';
  const titleHeaderMatch = syn.match(/^(?:[🎬📺]\s*)?([^\n🎭🗂⏱📆📑]+)/u);
  if (titleHeaderMatch) {
    const headerParts = titleHeaderMatch[1]
      .replace(/\(\s*(?:19\d{2}|20\d{2})\s*\)/g, ' ')
      .split('/')
      .map((p) => finalizeSeriesTitle(stripTrailerKeywords(p)))
      .filter((p) => p.length >= 2);
    for (const part of headerParts) {
      addAlias(part);
    }
    if (headerParts.length > 0) {
      canonicalTitle =
        headerParts.find((p) => headerParts.length === 1 || !/^[a-z\s]+$/i.test(p)) ||
        headerParts[headerParts.length - 1] ||
        headerParts[0];
      if (headerParts.length >= 2) {
        canonicalTitle = headerParts[0];
      }
    }
  }

  addAlias(item.title);
  if (!canonicalTitle) {
    canonicalTitle = finalizeSeriesTitle(stripTrailerKeywords(item.title)) || item.title;
  }

  const genresMatch = syn.match(/(?:g[êe]neros?|genres?)\s*:\s*([^\n🇰🇷🇺🇲🇯🇵🇨🇳🗂⏱📆📑]+)/iu);
  const categories = genresMatch
    ? extractCategoryTags(genresMatch[1].replace(/\be\b/gi, ','))
    : [];

  const yearMatch = syn.match(/\(\s*(19\d{2}|20\d{2})\s*\)/);
  const year = yearMatch ? Number(yearMatch[1]) : null;

  let cleanSynopsis = '';
  const sinopseSplit = syn.split(/(?:📑\s*)?(?:sinops[ei]|plot)\s*:\s*/iu);
  if (sinopseSplit.length > 1) {
    cleanSynopsis = sinopseSplit.slice(1).join(' ').replace(/\s{2,}/g, ' ').trim();
  } else {
    const stripped = syn
      .replace(/^(?:[🎬📺]\s*)?[^\n🎭]+/u, '')
      .replace(/🎭\s*(?:g[êe]neros?|genres?)\s*:[^🇰🇷🇺🇲🇯🇵🇨🇳🗂⏱📆📑\n]+/giu, '')
      .replace(/[🇰🇷🇺🇲🇯🇵🇨🇳🗂⏱📆📑]+[^A-Za-zÀ-ÿ]*[^\n]*/gu, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (stripped.length >= 20) {
      cleanSynopsis = stripped;
    } else if (categories.length > 0) {
      cleanSynopsis = `${canonicalTitle} · Gêneros: ${categories.join(', ')}.`;
    }
  }

  return {
    item,
    canonicalTitle,
    aliases: Array.from(aliasSet),
    synopsis: cleanSynopsis,
    categories,
    year,
    coverUrl: item.coverUrl,
  };
}

function doesBucketMatchIntroAliases(bucketKey: string, aliases: string[]): boolean {
  if (!bucketKey) return false;
  const compactBucket = bucketKey.replace(/\s+/g, '');
  return aliases.some((alias) => {
    const compactAlias = alias.replace(/\s+/g, '');
    return (
      alias === bucketKey ||
      compactAlias === compactBucket ||
      (alias.length >= 5 && bucketKey.includes(alias)) ||
      (bucketKey.length >= 5 && alias.includes(bucketKey)) ||
      (compactAlias.length >= 6 && compactBucket.includes(compactAlias)) ||
      (compactBucket.length >= 6 && compactAlias.includes(compactBucket))
    );
  });
}

export function groupStreamingDisplayEntries(items: StreamingMediaItem[]): StreamingDisplayEntry[] {
  const introCards = items
    .map(extractChannelIntroSeriesMeta)
    .filter((c): c is ChannelIntroSeriesMeta => c !== null);
  const introByItemId = new Map(introCards.map((c) => [c.item.id, c]));

  const buckets = new Map<
    string,
    {
      channelId: number;
      seriesKey: string;
      seriesTitle: string;
      hasExplicitMarker: boolean;
      entries: Array<{ item: StreamingMediaItem; parsed: ParsedSeriesEpisodeInfo }>;
    }
  >();

  for (const item of items) {
    if (introByItemId.has(item.id)) {
      continue;
    }

    if (
      item.seriesTitle &&
      item.episodeNumber &&
      !isGenericEpisodeOnlyTitle(item.seriesTitle)
    ) {
      const sTitle = finalizeSeriesTitle(cleanEpisodeBaseString(item.seriesTitle)) || item.seriesTitle;
      const sKey = normalizeSeriesKey(sTitle);
      const bucketKey = `${item.channelId}:${sKey}`;
      const bucket = buckets.get(bucketKey) ?? {
        channelId: item.channelId,
        seriesKey: sKey,
        seriesTitle: sTitle,
        hasExplicitMarker: true,
        entries: [],
      };
      bucket.hasExplicitMarker = true;
      bucket.entries.push({
        item,
        parsed: {
          isEpisode: true,
          hasExplicitMarker: true,
          seriesTitle: sTitle,
          seriesKey: sKey,
          seasonNumber: item.seasonNumber ?? 1,
          episodeNumber: item.episodeNumber,
          episodeLabel:
            item.episodeLabel || formatEpisodeLabel(item.seasonNumber ?? 1, item.episodeNumber),
        },
      });
      buckets.set(bucketKey, bucket);
      continue;
    }

    const parsed = parseSeriesEpisodeInfo(item.title, item.fileName, item.synopsis);
    if (parsed.isEpisode && parsed.seriesKey && !isGenericEpisodeOnlyTitle(parsed.seriesTitle)) {
      const bucketKey = `${item.channelId}:${parsed.seriesKey}`;
      const bucket = buckets.get(bucketKey) ?? {
        channelId: item.channelId,
        seriesKey: parsed.seriesKey,
        seriesTitle: parsed.seriesTitle,
        hasExplicitMarker: parsed.hasExplicitMarker,
        entries: [],
      };
      bucket.hasExplicitMarker = bucket.hasExplicitMarker || parsed.hasExplicitMarker;
      bucket.entries.push({ item, parsed });
      buckets.set(bucketKey, bucket);
    } else {
      buckets.set(`single:${item.id}`, {
        channelId: item.channelId,
        seriesKey: '',
        seriesTitle: item.title,
        hasExplicitMarker: false,
        entries: [{ item, parsed }],
      });
    }
  }

  // Merge alias series buckets referenced by the same Channel Intro Card (e.g., "Final Table / A Mesa Final")
  const matchedIntroIds = new Set<string>();
  const bucketIntroMap = new Map<string, ChannelIntroSeriesMeta>();

  for (const intro of introCards) {
    const matchingKeys: string[] = [];
    for (const [bKey, bucket] of buckets.entries()) {
      if (bucket.channelId !== intro.item.channelId) continue;
      const isSeriesBucket =
        bucket.seriesKey &&
        (bucket.entries.length >= 2 || bucket.hasExplicitMarker);
      if (!isSeriesBucket) continue;
      if (doesBucketMatchIntroAliases(bucket.seriesKey, intro.aliases)) {
        matchingKeys.push(bKey);
      }
    }

    if (matchingKeys.length > 0) {
      matchedIntroIds.add(intro.item.id);
      const primaryKey = matchingKeys[0];
      const primaryBucket = buckets.get(primaryKey)!;
      const canonicalKey = normalizeSeriesKey(intro.canonicalTitle) || primaryBucket.seriesKey;
      primaryBucket.seriesTitle = intro.canonicalTitle || primaryBucket.seriesTitle;
      primaryBucket.seriesKey = canonicalKey;

      for (let i = 1; i < matchingKeys.length; i++) {
        const secondaryKey = matchingKeys[i];
        const secondary = buckets.get(secondaryKey);
        if (secondary) {
          primaryBucket.entries.push(...secondary.entries);
          primaryBucket.hasExplicitMarker =
            primaryBucket.hasExplicitMarker || secondary.hasExplicitMarker;
          buckets.delete(secondaryKey);
        }
      }
      bucketIntroMap.set(primaryKey, intro);
    }
  }

  // Re-emit unmatched intro cards as standalone movie entries
  for (const intro of introCards) {
    if (!matchedIntroIds.has(intro.item.id)) {
      buckets.set(`single:${intro.item.id}`, {
        channelId: intro.item.channelId,
        seriesKey: '',
        seriesTitle: intro.item.title,
        hasExplicitMarker: false,
        entries: [
          {
            item: intro.item,
            parsed: parseSeriesEpisodeInfo(intro.item.title, intro.item.fileName),
          },
        ],
      });
    }
  }

  const output: Array<{ sortTime: number; entry: StreamingDisplayEntry }> = [];

  for (const [bKey, bucket] of buckets.entries()) {
    const shouldGroupAsSeries =
      bucket.seriesKey &&
      (bucket.entries.length >= 2 || (bucket.entries.length === 1 && bucket.hasExplicitMarker));

    if (shouldGroupAsSeries) {
      const intro = bucketIntroMap.get(bKey);
      const hasRichEpisodeSynopsis = bucket.entries.some(
        (e) => e.item.synopsis && !isGenericSeriesSynopsis(e.item.synopsis)
      );
      const hasTmdb = bucket.entries.some((e) => Boolean(e.item.tmdbId));
      const group = createSeriesGroupFromItems(
        bucket.entries.map((e) => ({
          ...e.item,
          seriesTitle: bucket.seriesTitle || e.parsed.seriesTitle,
          seasonNumber: e.parsed.seasonNumber,
          episodeNumber: e.parsed.episodeNumber,
          episodeLabel: e.parsed.episodeLabel,
        })),
        {
          seriesTitle: bucket.seriesTitle || bucket.entries[0].parsed.seriesTitle,
          seriesKey: bucket.seriesKey || bucket.entries[0].parsed.seriesKey,
          synopsis: !hasTmdb && !hasRichEpisodeSynopsis && intro?.synopsis ? intro.synopsis : undefined,
        }
      );

      if (intro) {
        if (!group.tmdbId && intro.coverUrl) {
          group.coverUrl = intro.coverUrl;
          group.backdropUrl = intro.coverUrl;
        }
        if (!group.tmdbId && intro.synopsis && !hasRichEpisodeSynopsis) {
          group.synopsis = intro.synopsis;
        }
        if (
          intro.categories.length > 0 &&
          (group.categories.length === 0 ||
            group.categories[0] === 'Acervo Pessoal' ||
            /^Legendado/i.test(group.categories[0]) ||
            intro.categories.length > group.categories.length)
        ) {
          group.categories = intro.categories;
          group.category = intro.categories[0];
        }
        if (intro.year) {
          group.year = intro.year;
        }
      }

      output.push({
        sortTime: Date.parse(group.latestAddedAtUtc) || 0,
        entry: group,
      });
    } else {
      for (const { item } of bucket.entries) {
        output.push({
          sortTime: Date.parse(item.addedAtUtc) || 0,
          entry: {
            kind: 'movie',
            id: item.id,
            item,
          },
        });
      }
    }
  }

  output.sort((a, b) => b.sortTime - a.sortTime);
  return output.map((o) => o.entry);
}

export interface ParsedTelegramLinkTarget {
  normalizedUrl: string;
  linkKind: HubLinkKind;
  inviteHash?: string;
  username?: string;
  targetChannelShortId?: number;
  targetMessageId?: number;
}

const SKIP_TELEGRAM_PATH_SEGMENTS = new Set([
  'share',
  'addstickers',
  'addemoji',
  'proxy',
  'socks',
  'boost',
  'iv',
  'setlanguage',
  'bg',
  'addtheme',
  'login',
  'confirm',
]);

export function parseTelegramLinkTarget(rawUrl: string): ParsedTelegramLinkTarget | null {
  const cleaned = rawUrl.trim().replace(/[.,;:!?)\]}'"»”]+$/g, '');
  if (!cleaned) return null;

  if (/^tg:\/\/join\?/i.test(cleaned)) {
    try {
      const u = new URL(cleaned);
      const invite = u.searchParams.get('invite')?.trim();
      if (invite) {
        return {
          normalizedUrl: `https://t.me/+${invite}`,
          linkKind: 'invite',
          inviteHash: invite,
        };
      }
    } catch {
      return null;
    }
  }

  if (/^tg:\/\/resolve\?/i.test(cleaned)) {
    try {
      const u = new URL(cleaned);
      const domain = u.searchParams.get('domain')?.trim();
      const post = Number.parseInt(u.searchParams.get('post') || '', 10);
      if (domain && !SKIP_TELEGRAM_PATH_SEGMENTS.has(domain.toLowerCase())) {
        if (Number.isInteger(post) && post > 0) {
          return {
            normalizedUrl: `https://t.me/${domain}/${post}`,
            linkKind: 'username_message',
            username: domain,
            targetMessageId: post,
          };
        }
        return {
          normalizedUrl: `https://t.me/${domain}`,
          linkKind: 'username',
          username: domain,
        };
      }
    } catch {
      return null;
    }
  }

  const withProto = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  let parsed: URL;
  try {
    parsed = new URL(withProto);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== 't.me' && host !== 'telegram.me' && host !== 'telegram.dog') {
    return null;
  }

  const parts = parsed.pathname.split('/').filter(Boolean);
  if (parts.length === 0) return null;

  const first = parts[0];
  if (first.startsWith('+')) {
    const hash = first.slice(1).trim();
    if (!hash) return null;
    return {
      normalizedUrl: `https://t.me/+${hash}`,
      linkKind: 'invite',
      inviteHash: hash,
    };
  }

  if (first.toLowerCase() === 'joinchat' && parts[1]) {
    return {
      normalizedUrl: `https://t.me/+${parts[1]}`,
      linkKind: 'invite',
      inviteHash: parts[1],
    };
  }

  if (first.toLowerCase() === 'c' && parts[1]) {
    const shortId = Number.parseInt(parts[1], 10);
    const msgId = parts[2] ? Number.parseInt(parts[2], 10) : NaN;
    if (Number.isInteger(shortId) && shortId > 0 && Number.isInteger(msgId) && msgId > 0) {
      return {
        normalizedUrl: `https://t.me/c/${shortId}/${msgId}`,
        linkKind: 'private_message',
        targetChannelShortId: shortId,
        targetMessageId: msgId,
      };
    }
    return null;
  }

  const effectiveParts = first.toLowerCase() === 's' ? parts.slice(1) : parts;
  const username = effectiveParts[0];
  if (!username || SKIP_TELEGRAM_PATH_SEGMENTS.has(username.toLowerCase())) {
    return null;
  }
  if (!/^[a-zA-Z][a-zA-Z0-9_]{3,}$/.test(username)) {
    return null;
  }

  const maybeMsgId = effectiveParts[1] ? Number.parseInt(effectiveParts[1], 10) : NaN;
  if (Number.isInteger(maybeMsgId) && maybeMsgId > 0) {
    return {
      normalizedUrl: `https://t.me/${username}/${maybeMsgId}`,
      linkKind: 'username_message',
      username,
      targetMessageId: maybeMsgId,
    };
  }

  return {
    normalizedUrl: `https://t.me/${username}`,
    linkKind: 'username',
    username,
  };
}

export function extractTelegramUrls(text: string, extraUrls: string[] = []): ParsedTelegramLinkTarget[] {
  const candidates: string[] = [...extraUrls];
  const regex = /(?:https?:\/\/)?(?:t\.me|telegram\.me|telegram\.dog)\/[^\s<>"'`]+|tg:\/\/(?:join|resolve)\?[^\s<>"'`]+/gi;
  for (const match of text.matchAll(regex)) {
    if (match[0]) candidates.push(match[0]);
  }

  const seen = new Set<string>();
  const results: ParsedTelegramLinkTarget[] = [];
  for (const raw of candidates) {
    const parsed = parseTelegramLinkTarget(raw);
    if (!parsed) continue;
    const key = parsed.normalizedUrl.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      results.push(parsed);
    }
  }
  return results;
}

const HUB_CTA_LINE_RE =
  /^(?:clique\s+aqui(?:\s+para\s+assistir)?|assista\s+aqui|acesse\s+aqui|entre\s+no\s+canal|canal\s+(?:da\s+s[eé]rie|completo)|link\s+abaixo|dispon[ií]vel\s+aqui|watch\s+here|click\s+here)\s*:?\s*$/i;

export function cleanHubEntryTitle(caption: string, fallbackTitle = 'Canal vinculado'): string {
  const lines = caption
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/(?:https?:\/\/)?(?:t\.me|telegram\.me|telegram\.dog)\/\S+/gi, '')
        .replace(/tg:\/\/\S+/gi, '')
        .replace(/@[a-z0-9_]{3,}/gi, '')
        .replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s\-–—•👉👇🎬📺🔗✨🔥❤️💥]+/gu, '')
        .replace(/[\p{Extended_Pictographic}\uFE0F\u200D\s]+$/gu, '')
        .trim()
    )
    .filter((line) => line.length > 0 && !HUB_CTA_LINE_RE.test(line));

  if (lines.length === 0) return fallbackTitle;
  return lines[0].slice(0, 120);
}

export function isVideoFilename(name: string, mimeType?: string): boolean {
  const mime = (mimeType || '').toLowerCase();
  if (mime.startsWith('video/')) return true;
  return VIDEO_EXT_RE.test(name.trim());
}

export function formatDurationCompact(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  if (total === 0) return '—';
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}min`;
  }
  if (mins > 0) {
    return `${mins}min ${String(secs).padStart(2, '0')}s`;
  }
  return `${secs}s`;
}

const CATEGORY_LABEL_RE = /^(?:categori[ae]s?|g[êe]neros?|genres?)\s*:\s*(.+)$/i;
const SYNOPSIS_LABEL_RE = /^(?:sinops[ei]|descri[çc][ãa]o|descripci[óo]n|resum[eo]n?|plot|synopsis)\s*:\s*(.*)$/i;
const TITLE_LABEL_RE = /^(?:t[íi]tulo|filme|pel[íi]cula|movie|nome)\s*:\s*(.+)$/i;
const YEAR_LABEL_RE = /^(?:ano|a[ñn]o|year|lan[çc]amento)\s*:\s*(19\d{2}|20\d{2})\b/i;

function cleanChannelNoiseLines(lines: string[]): string[] {
  return lines.filter((line) => {
    const t = line.trim();
    if (!t) return false;
    if (/^@[a-z0-9_]{3,}$/i.test(t)) return false;
    if (/^(?:https?:\/\/)?t\.me\/\S+$/i.test(t)) return false;
    return true;
  });
}

function formatSingleCategoryToken(rawToken: string): string {
  const spaced = rawToken
    .replace(/^#/, '')
    .replace(/[_]+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!spaced) return '';
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function extractCategoryTags(raw: string): string[] {
  const withoutLabels = raw
    .replace(/^(?:categori[ae]s?|g[êe]neros?|genres?)\s*:\s*/i, '')
    .trim();
  if (!withoutLabels) return ['Acervo Pessoal'];

  const hashTags = Array.from(withoutLabels.matchAll(/#([\p{L}\p{N}_-]+)/gu)).map((m) =>
    formatSingleCategoryToken(m[1])
  );
  const rawTokens =
    hashTags.length > 0
      ? hashTags
      : withoutLabels
          .split(/[,/|·•]+/)
          .map((s) => formatSingleCategoryToken(s));

  const seen = new Set<string>();
  const result: string[] = [];
  for (const token of rawTokens) {
    if (!token) continue;
    const key = token.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(token);
    }
  }
  return result.length > 0 ? result : ['Acervo Pessoal'];
}

export function getItemCategories(
  item: Pick<StreamingMediaItem, 'category' | 'categories'>
): string[] {
  if (Array.isArray(item.categories) && item.categories.length > 0) {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const c of item.categories) {
      const formatted = formatSingleCategoryToken(c);
      if (formatted && !seen.has(formatted.toLowerCase())) {
        seen.add(formatted.toLowerCase());
        out.push(formatted);
      }
    }
    if (out.length > 0) return out;
  }
  return extractCategoryTags(item.category || 'Acervo Pessoal');
}

export function pickBestStreamingCaption(
  videoCaption?: string | null,
  pairedPhotoCaption?: string | null
): string {
  const v = (videoCaption || '').trim();
  const p = (pairedPhotoCaption || '').trim();
  const score = (text: string): number => {
    if (!text || text.startsWith('TD1|')) return 0;
    let s = text.length;
    if (/(?:sinops[ei]|categori[ae]|g[êe]nero|descri[çc][ãa]o|descripci[óo]n)/i.test(text)) s += 500;
    if (/\b(19\d{2}|20\d{2})\b/.test(text)) s += 100;
    return s;
  };
  return score(p) > score(v) ? p : v;
}

export function parseVideoTitleAndMetadata(
  fileName: string,
  caption = '',
  fallbackYear = new Date().getUTCFullYear()
): ParsedVideoMeta {
  const cleanCaption = caption.trim();

  // 1. Pipe-delimited caption format: "Title | Category1, Category2 | Synopsis"
  if (cleanCaption.includes('|') && !cleanCaption.startsWith('TD1|')) {
    const parts = cleanCaption.split('|').map((p) => p.trim()).filter(Boolean);
    const titlePart = parts[0] || fileName;
    const categories = extractCategoryTags(parts[1] || 'Acervo Pessoal');
    const synopsisPart = parts.slice(2).join(' · ') || 'Transmitido diretamente do seu canal privado no Telegram.';
    const yearMatch = titlePart.match(/\b(19\d{2}|20\d{2})\b/);
    const resMatch = `${titlePart} ${fileName}`.match(/\b(2160p|4K|1080p|720p|480p)\b/i);
    const strippedTitle = titlePart
      .replace(/\(\s*(19\d{2}|20\d{2})\s*\)/g, '')
      .replace(/\b(2160p|4K|1080p|720p|480p)\b/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();

    return {
      title: strippedTitle || fileName.replace(VIDEO_EXT_RE, ''),
      category: categories[0],
      categories,
      year: yearMatch ? Number(yearMatch[1]) : fallbackYear,
      resolution: resMatch ? resMatch[1].toUpperCase() : undefined,
      synopsis: synopsisPart,
    };
  }

  // 2. Multi-line Telegram movie channel card format:
  //    "A Lagoa Azul (1980)\nCategoria: #Romance #Aventura\n\nSinopse: ..."
  if (cleanCaption && !cleanCaption.startsWith('TD1|')) {
    const rawLines = cleanCaption.split(/\r?\n/);
    const hasStructuredLabels = rawLines.some(
      (line) =>
        CATEGORY_LABEL_RE.test(line.trim()) ||
        SYNOPSIS_LABEL_RE.test(line.trim()) ||
        TITLE_LABEL_RE.test(line.trim())
    );

    if (hasStructuredLabels) {
      const cleanedLines = cleanChannelNoiseLines(rawLines);
      let rawTitleLine = '';
      let categories: string[] = ['Acervo Pessoal'];
      let hasExplicitCategories = false;
      let explicitYear: number | null = null;
      const synopsisChunks: string[] = [];
      let readingSynopsis = false;

      for (const rawLine of cleanedLines) {
        const line = rawLine.trim();
        const titleMatch = line.match(TITLE_LABEL_RE);
        if (titleMatch) {
          rawTitleLine = titleMatch[1].trim();
          readingSynopsis = false;
          continue;
        }
        const catMatch = line.match(CATEGORY_LABEL_RE);
        if (catMatch) {
          categories = extractCategoryTags(catMatch[1]);
          hasExplicitCategories = true;
          readingSynopsis = false;
          continue;
        }
        const yearOnlyMatch = line.match(YEAR_LABEL_RE);
        if (yearOnlyMatch) {
          explicitYear = Number(yearOnlyMatch[1]);
          readingSynopsis = false;
          continue;
        }
        const synMatch = line.match(SYNOPSIS_LABEL_RE);
        if (synMatch) {
          readingSynopsis = true;
          if (synMatch[1].trim()) {
            synopsisChunks.push(synMatch[1].trim());
          }
          continue;
        }
        if (readingSynopsis) {
          synopsisChunks.push(line);
          continue;
        }
        if (!rawTitleLine && !/^#/.test(line)) {
          rawTitleLine = line;
        } else if (/^#/.test(line) && !hasExplicitCategories) {
          categories = extractCategoryTags(line);
          hasExplicitCategories = true;
        }
      }

      if (rawTitleLine) {
        const cleanedTitleSource = rawTitleLine.replace(/^[\p{Extended_Pictographic}\s]+/gu, '').trim();
        const yearMatches = Array.from(cleanedTitleSource.matchAll(/\(?\b(19\d{2}|20\d{2})\b\)?/g));
        const lastYearMatch = yearMatches.length > 0 ? yearMatches[yearMatches.length - 1] : null;
        const year = explicitYear ?? (lastYearMatch ? Number(lastYearMatch[1]) : fallbackYear);
        let title = cleanedTitleSource;
        if (lastYearMatch && lastYearMatch.index !== undefined) {
          title =
            cleanedTitleSource.slice(0, lastYearMatch.index) +
            cleanedTitleSource.slice(lastYearMatch.index + lastYearMatch[0].length);
        }
        title = title
          .replace(/\b(2160p|4K|1080p|720p|480p)\b/gi, '')
          .replace(/[-–—\s]+$/g, '')
          .replace(/\s{2,}/g, ' ')
          .trim();

        const resMatch = `${rawTitleLine} ${fileName}`.match(/\b(2160p|4K|1080p|720p|480p)\b/i);
        const synopsis =
          synopsisChunks.join(' ').replace(/\s{2,}/g, ' ').trim() ||
          'Transmitido diretamente do seu canal privado no Telegram.';

        return {
          title: title || cleanedTitleSource || fileName.replace(VIDEO_EXT_RE, ''),
          category: categories[0],
          categories,
          year,
          resolution: resMatch ? (resMatch[1].toUpperCase() === '2160P' ? '4K' : resMatch[1].toUpperCase()) : undefined,
          synopsis,
        };
      }
    }
  }

  // 3. Filename + optional plain caption fallback
  const baseName = fileName.replace(VIDEO_EXT_RE, '');
  const normalized = baseName.replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();
  const yearMatches = Array.from(normalized.matchAll(/\(?\b(19\d{2}|20\d{2})\b\)?/g));
  const lastYearMatch = yearMatches.length > 0 ? yearMatches[yearMatches.length - 1] : null;
  const resMatch = normalized.match(/\b(2160p|4K|1080p|720p|480p)\b/i);

  let withoutReleaseYear = normalized;
  if (lastYearMatch && lastYearMatch.index !== undefined) {
    withoutReleaseYear =
      normalized.slice(0, lastYearMatch.index) +
      normalized.slice(lastYearMatch.index + lastYearMatch[0].length);
  }

  let cleanTitle = withoutReleaseYear
    .replace(/\b(2160p|4K|1080p|720p|480p|WEB-DL|WEBRip|BluRay|HDR|x264|x265|HEVC)\b/gi, '')
    .replace(/[-–—\s]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!cleanTitle) {
    cleanTitle = baseName || 'Vídeo sem título';
  }

  const cleanedPlainCaption = cleanChannelNoiseLines(cleanCaption.split(/\r?\n/)).join(' ').trim();
  const synopsis =
    cleanedPlainCaption && !cleanCaption.startsWith('TD1|')
      ? cleanedPlainCaption
      : `Reprodução direta sob demanda via streaming HTTP Range a partir do canal no Telegram.`;

  return {
    title: cleanTitle,
    category: 'Acervo Pessoal',
    categories: ['Acervo Pessoal'],
    year: lastYearMatch ? Number(lastYearMatch[1]) : fallbackYear,
    resolution: resMatch ? (resMatch[1].toUpperCase() === '2160P' ? '4K' : resMatch[1].toUpperCase()) : undefined,
    synopsis,
  };
}

export function filterStreamingItems(
  items: StreamingMediaItem[],
  options: {
    selectedChannelId: number | 'all';
    category: string;
    year?: number | 'all';
    query: string;
  }
): StreamingMediaItem[] {
  const q = options.query.trim().toLowerCase();
  const cat = options.category.trim().toLowerCase();
  const yearFilter = options.year ?? 'all';

  return items.filter((item) => {
    if (options.selectedChannelId !== 'all' && item.channelId !== options.selectedChannelId) {
      return false;
    }
    if (cat && cat !== 'todos') {
      const itemCats = getItemCategories(item);
      if (!itemCats.some((c) => c.toLowerCase() === cat)) {
        return false;
      }
    }
    if (yearFilter !== 'all' && item.year !== yearFilter) {
      return false;
    }
    if (q) {
      const itemCats = getItemCategories(item).join(' ');
      const haystack = `${item.title} ${item.seriesTitle || ''} ${itemCats} ${item.year} ${item.synopsis} ${item.channelTitle} ${item.fileName}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function getStreamingCategories(items: StreamingMediaItem[]): string[] {
  const seen = new Set<string>();
  const cats: string[] = [];
  for (const item of items) {
    for (const c of getItemCategories(item)) {
      const trimmed = c.trim();
      if (trimmed && !seen.has(trimmed.toLowerCase())) {
        seen.add(trimmed.toLowerCase());
        cats.push(trimmed);
      }
    }
  }
  return ['Todos', ...cats];
}

export function getStreamingYears(items: StreamingMediaItem[]): number[] {
  const years = new Set<number>();
  for (const item of items) {
    if (Number.isInteger(item.year) && item.year >= 1900 && item.year <= 2100) {
      years.add(item.year);
    }
  }
  return Array.from(years).sort((a, b) => b - a);
}

export function groupStreamingItemsByCategory(
  items: StreamingMediaItem[]
): Array<{ category: string; items: StreamingMediaItem[] }> {
  const groups = new Map<string, { label: string; items: StreamingMediaItem[] }>();
  for (const item of items) {
    for (const cat of getItemCategories(item)) {
      const key = cat.toLowerCase();
      let bucket = groups.get(key);
      if (!bucket) {
        bucket = { label: cat, items: [] };
        groups.set(key, bucket);
      }
      if (!bucket.items.some((existing) => existing.id === item.id)) {
        bucket.items.push(item);
      }
    }
  }
  return Array.from(groups.values()).map((g) => ({
    category: g.label,
    items: g.items,
  }));
}

export function isChannelOwnerOrAdmin(
  ch: Pick<StreamingChannel, 'isOwnerOrAdmin' | 'isCreator' | 'isAdmin' | 'isDedicatedFolderChannel'>
): boolean {
  return Boolean(
    ch.isOwnerOrAdmin || ch.isCreator || ch.isAdmin || ch.isDedicatedFolderChannel
  );
}

export function filterEligibleStreamingChannels(
  channels: StreamingChannel[],
  options?: {
    explicitAllowedIds?: ReadonlySet<number>;
  }
): {
  eligible: StreamingChannel[];
  hiddenAdminCount: number;
} {
  const explicitAllowed = options?.explicitAllowedIds;
  const eligible: StreamingChannel[] = [];
  let hiddenAdminCount = 0;

  for (const ch of channels) {
    const ownedOrAdmin = isChannelOwnerOrAdmin(ch);
    if (ownedOrAdmin && !(explicitAllowed && explicitAllowed.has(ch.id))) {
      hiddenAdminCount++;
      continue;
    }
    eligible.push({ ...ch });
  }

  return { eligible, hiddenAdminCount };
}

export function resolveCuratedStreamingChannels(
  eligibleChannels: StreamingChannel[],
  enabledChannelIds: readonly number[] | null
): {
  availableChannels: StreamingChannel[];
  visibleChannels: StreamingChannel[];
} {
  const enabledSet =
    enabledChannelIds === null ? null : new Set<number>(enabledChannelIds);

  const availableChannels = eligibleChannels.map((ch) => ({
    ...ch,
    isEnabled: enabledSet === null ? true : enabledSet.has(ch.id),
  }));

  const visibleChannels = availableChannels.filter((ch) => ch.isEnabled);

  return { availableChannels, visibleChannels };
}

export const DEMO_HUB_CHANNEL_ID = 8800103;

export function getDemoHubEntries(hubChannelId: number): StreamingHubEntry[] {
  if (hubChannelId !== DEMO_HUB_CHANNEL_ID) return [];
  const now = Date.now();
  const isoAgo = (days: number) => new Date(now - days * 86_400_000).toISOString();

  return [
    {
      id: 'hub-demo-8800103-101',
      hubChannelId: DEMO_HUB_CHANNEL_ID,
      hubChannelTitle: 'Central · Doramas & Séries',
      messageId: 101,
      title: 'O Rei Eterno',
      synopsis: 'Série completa dublada · Canal vinculado pela central de doramas.',
      coverUrl: '/src/assets/images/poster_codigo_sombra_1796509322536.jpg',
      targetUrl: 'https://t.me/doramasaleatorio/335',
      linkKind: 'username_message',
      username: 'doramasaleatorio',
      targetMessageId: 335,
      addedAtUtc: isoAgo(1),
    },
    {
      id: 'hub-demo-8800103-102',
      hubChannelId: DEMO_HUB_CHANNEL_ID,
      hubChannelTitle: 'Central · Doramas & Séries',
      messageId: 102,
      title: 'Entre os Nossos Passos',
      synopsis: 'Canal exclusivo com todos os episódios dublados em 1080p.',
      coverUrl: '/src/assets/images/poster_ultimo_sinal_1796509323391.jpg',
      targetUrl: 'https://t.me/+FkRN6VPNrG4wMmQx',
      linkKind: 'invite',
      inviteHash: 'FkRN6VPNrG4wMmQx',
      addedAtUtc: isoAgo(2),
    },
    {
      id: 'hub-demo-8800103-103',
      hubChannelId: DEMO_HUB_CHANNEL_ID,
      hubChannelTitle: 'Central · Doramas & Séries',
      messageId: 103,
      title: 'Uma Loja para Assassinos',
      synopsis: 'Temporada completa organizada em episódios sob demanda.',
      coverUrl: '/src/assets/images/poster_cidade_submersa_1796509323133.jpg',
      targetUrl: 'https://t.me/doramasaleatorio/812',
      linkKind: 'username_message',
      username: 'doramasaleatorio',
      targetMessageId: 812,
      addedAtUtc: isoAgo(3),
    },
  ];
}

export function resolveDemoHubEntry(entryId: string): OpenedHubSeriesResult | null {
  const entry = getDemoHubEntries(DEMO_HUB_CHANNEL_ID).find((e) => e.id === entryId);
  if (!entry) return null;

  const now = Date.now();
  const isoAgo = (days: number) => new Date(now - days * 86_400_000).toISOString();

  const specByEntry: Record<
    string,
    {
      channelId: number;
      channelTitle: string;
      year: number;
      categories: string[];
      asset: string;
      seriesSynopsis: string;
      expectedSeasonCount: number;
      cast: TmdbCastMember[];
      episodesSpec: Array<{ ep: number; title: string; overview: string }>;
    }
  > = {
    'hub-demo-8800103-101': {
      channelId: 8809335,
      channelTitle: 'Doramas Aleatório · O Rei Eterno',
      year: 2024,
      categories: ['Drama', 'Fantasia'],
      asset: 'public/assets/demo-streams/noir.mp4',
      seriesSynopsis:
        'O imperador coreano Lee Gon atravessa um portal dimensional e encontra a detetive Jung Tae-eul em um mundo paralelo onde forças sombrias ameaçam o equilíbrio entre os dois reinos.',
      expectedSeasonCount: 4,
      cast: [
        { name: 'Lee Min-ho', character: 'Lee Gon', profileUrl: null },
        { name: 'Kim Go-eun', character: 'Jung Tae-eul', profileUrl: null },
        { name: 'Woo Do-hwan', character: 'Jo Yeong', profileUrl: null },
      ],
      episodesSpec: [
        {
          ep: 1,
          title: 'O Portão dos Dois Mundos',
          overview:
            'Durante uma perseguição noturna, o jovem rei descobre a fenda entre realidades e uma credencial policial vinda do outro lado.',
        },
        {
          ep: 2,
          title: 'O Cavalo Branco em Seul',
          overview:
            'Lee Gon cruza a floresta de bambus e reencontra Tae-eul no centro de Seul, mas suas histórias não coincidem.',
        },
        {
          ep: 3,
          title: 'Lágrimas da Imperatriz',
          overview:
            'Investigações sobre o tio traidor revelam que objetos e pessoas podem atravessar a fenda temporal.',
        },
        {
          ep: 4,
          title: 'A Balança do Destino',
          overview:
            'Para provar sua origem real, o imperador conduz a detetive pelo portal enquanto um assassino aguarda nas sombras.',
        },
      ],
    },
    'hub-demo-8800103-102': {
      channelId: 8809440,
      channelTitle: 'Entre os Nossos Passos (Dublado)',
      year: 2025,
      categories: ['Romance', 'Drama'],
      asset: 'public/assets/demo-streams/horizonte.mp4',
      seriesSynopsis:
        'Dois jovens arquitetos que perderam o contato há sete anos se reencontram no projeto de restauração de uma antiga estação ferroviária em Seul.',
      expectedSeasonCount: 3,
      cast: [
        { name: 'Park Bo-gum', character: 'Min-jun', profileUrl: null },
        { name: 'Suzy', character: 'Seo-yeon', profileUrl: null },
      ],
      episodesSpec: [
        {
          ep: 1,
          title: 'A Primeira Chuva na Plataforma',
          overview:
            'Uma tempestade inesperada obriga dois antigos colegas a dividirem o mesmo abrigo e reabrir memórias esquecidas.',
        },
        {
          ep: 2,
          title: 'Cartas Não Enviadas',
          overview:
            'Entre plantas antigas e arquivos de projeto, surgem bilhetes guardados desde a formatura.',
        },
        {
          ep: 3,
          title: 'Sob as Luzes de Seul',
          overview:
            'A inauguração do pavilhão coloca ambos diante da escolha entre seguir carreiras distantes ou recomeçar juntos.',
        },
      ],
    },
    'hub-demo-8800103-103': {
      channelId: 8809812,
      channelTitle: 'Doramas Aleatório · Uma Loja para Assassinos',
      year: 2025,
      categories: ['Ação', 'Suspense'],
      asset: 'public/assets/demo-streams/cosmos.mp4',
      seriesSynopsis:
        'Após a morte repentina de seu tio, uma universitária herda um armazém misterioso e descobre em menos de 24 horas que o local abastece assassinos profissionais.',
      expectedSeasonCount: 4,
      cast: [
        { name: 'Lee Dong-wook', character: 'Jeong Jin-man', profileUrl: null },
        { name: 'Kim Hye-jun', character: 'Jeong Ji-an', profileUrl: null },
      ],
      // Intentionally omits Ep. 03 to demonstrate missing-episode warning on open!
      episodesSpec: [
        {
          ep: 1,
          title: 'Código Verde',
          overview:
            'Ji-an recebe a notícia sobre seu tio e retorna à casa isolada onde cresceu, sem imaginar que drones e franco-atiradores já cercam o perímetro.',
        },
        {
          ep: 2,
          title: 'O Manual de Sobrevivência',
          overview:
            'Ao acessar os servidores ocultos do porão, Ji-an descobre a senha vermelha e os verdadeiros clientes de Murthehelp.',
        },
        {
          ep: 4,
          title: 'Cerco ao Armazém',
          overview:
            'Com a chegada do esquadrão tático de Bale, aliados improváveis emergem dos túneis subterrâneos para defender a loja.',
        },
      ],
    },
  };

  const spec = specByEntry[entry.id];
  if (!spec) return null;

  const episodes: StreamingMediaItem[] = spec.episodesSpec.map((epSpec, idx) => {
    const ep = epSpec.ep;
    const epStr = String(ep).padStart(2, '0');
    return {
      id: `demo-hub-${spec.channelId}-${ep}`,
      channelId: spec.channelId,
      channelTitle: spec.channelTitle,
      messageId: 7000 + ep,
      title: `${entry.title} - Ep ${epStr}`,
      fileName: `${entry.title.replace(/\s+/g, '.')}.S01E${epStr}.1080p.mp4`,
      synopsis: spec.seriesSynopsis,
      category: spec.categories[0],
      categories: spec.categories,
      year: spec.year,
      durationSeconds: 3120 + idx * 180,
      sizeBytes: 626_000,
      contentType: 'video/mp4',
      resolution: '1080p',
      coverUrl: entry.coverUrl,
      backdropUrl: entry.coverUrl,
      addedAtUtc: isoAgo(spec.episodesSpec.length - idx),
      source: 'demo',
      demoAssetPath: spec.asset,
      seriesTitle: entry.title,
      seasonNumber: 1,
      episodeNumber: ep,
      episodeLabel: formatEpisodeLabel(1, ep),
      episodeTitle: epSpec.title,
      episodeOverview: epSpec.overview,
      tmdbSeasonEpisodeCount: spec.expectedSeasonCount,
      tmdbCast: spec.cast,
    };
  });

  return {
    entry: {
      ...entry,
      synopsis: spec.seriesSynopsis,
      cachedEpisodeCount: episodes.length,
      resolvedChannelId: spec.channelId,
      resolvedChannelTitle: spec.channelTitle,
    },
    resolvedChannelId: spec.channelId,
    resolvedChannelTitle: spec.channelTitle,
    episodes,
  };
}

export function createDemoStreamingData(): {
  channels: StreamingChannel[];
  items: StreamingMediaItem[];
} {
  const now = Date.now();
  const isoAgo = (days: number) => new Date(now - days * 86_400_000).toISOString();

  const channels: StreamingChannel[] = [
    {
      id: 8800101,
      title: 'CineDrive · Filmes 4K',
      description: 'Canal inscrito de filmes, séries e ficção científica em alta definição.',
      itemCount: 8,
      isDedicatedFolderChannel: false,
      isOwnerOrAdmin: false,
      isCreator: false,
      isAdmin: false,
      isSelected: true,
    },
    {
      id: 8800102,
      title: 'Acervo · Documentários & Estúdio',
      description: 'Canal inscrito de cinema documental e ensaios visuais.',
      itemCount: 2,
      isDedicatedFolderChannel: false,
      isOwnerOrAdmin: false,
      isCreator: false,
      isAdmin: false,
      isSelected: false,
    },
    {
      id: DEMO_HUB_CHANNEL_ID,
      title: 'Central · Doramas & Séries',
      description: 'Canal central com links de convite para abrir séries completas.',
      itemCount: 3,
      isDedicatedFolderChannel: false,
      isOwnerOrAdmin: false,
      isCreator: false,
      isAdmin: false,
      isSelected: false,
    },
    {
      id: 778899042,
      title: 'TeleDisco · Cursos-e-Videos',
      description: 'Canal dedicado onde você é proprietário (ocultado do seletor de filmes).',
      itemCount: 1,
      isDedicatedFolderChannel: true,
      isOwnerOrAdmin: true,
      isCreator: true,
      isAdmin: true,
      isSelected: false,
    },
    {
      id: 778899099,
      title: 'Armazenamento Pessoal (Admin)',
      description: 'Canal próprio de backups (ocultado por você ser dono/admin).',
      itemCount: 0,
      isDedicatedFolderChannel: false,
      isOwnerOrAdmin: true,
      isCreator: true,
      isAdmin: true,
      isSelected: false,
    },
  ];

  const rezeroEpisodesMeta = [
    {
      ep: 1,
      title: 'O Fim do Começo e o Começo do Fim',
      overview:
        'Subaru Natsuki sai de uma loja de conveniência e desperta em uma capital medieval repleta de semi-humanos, onde conhece uma misteriosa garota de cabelos prateados.',
    },
    {
      ep: 2,
      title: 'Reunião com a Bruxa',
      overview:
        'Após descobrir sua maldição do Retorno pela Morte, Subaru tenta evitar a emboscada na casa de saques enquanto busca aliados.',
    },
    {
      ep: 3,
      title: 'Começando a Vida em Outro Mundo do Zero',
      overview:
        'Com ajuda de Reinhard, o confronto final contra Elsa define o destino de Emilia e dos segredos da insígnia real.',
    },
    {
      ep: 4,
      title: 'A Mansão Roswaal',
      overview:
        'Recuperado dos ferimentos, Subaru é levado à propriedade isolada do marquês Roswaal, onde conhece as gêmeas Ram e Rem.',
    },
  ];

  const items: StreamingMediaItem[] = [
    {
      id: 'demo-stream-1',
      channelId: 8800101,
      channelTitle: 'CineDrive · Filmes 4K',
      messageId: 401,
      title: 'Horizonte Zero',
      fileName: 'Horizonte.Zero.2026.4K.mp4',
      synopsis:
        'Uma engenheira orbital intercepta um sinal anômalo vindo da órbita de um exoplaneta anelado e precisa decidir entre concluir a missão ou revelar o que a estação oculta.',
      category: 'Ficção Científica',
      categories: ['Ficção Científica', 'Aventura'],
      year: 2026,
      durationSeconds: 8280,
      sizeBytes: 626_000,
      contentType: 'video/mp4',
      resolution: '4K',
      coverUrl: '/src/assets/images/poster_horizonte_zero_1796509322136.jpg',
      backdropUrl: '/src/assets/images/cinema_hero_horizonte_1796509321601.jpg',
      addedAtUtc: isoAgo(1),
      source: 'demo',
      demoAssetPath: 'public/assets/demo-streams/horizonte.mp4',
      tmdbCast: [
        { name: 'Clara Vasconcelos', character: 'Cmdt. Helena Vance', profileUrl: null },
        { name: 'Rafael Monteiro', character: 'Dr. Lucas Meyer', profileUrl: null },
        { name: 'Sofia Nogueira', character: 'IA Aurora', profileUrl: null },
      ],
    },
    {
      id: 'demo-stream-2',
      channelId: 8800101,
      channelTitle: 'CineDrive · Filmes 4K',
      messageId: 402,
      title: 'Código da Sombra',
      fileName: 'Codigo.da.Sombra.2025.1080p.mp4',
      synopsis:
        'Sob chuva incessante nas vielas noturnas, um investigador de arquivos criptografados segue pistas apagadas de uma rede clandestina de transmissão.',
      category: 'Suspense',
      categories: ['Suspense', 'Mistério'],
      year: 2025,
      durationSeconds: 6900,
      sizeBytes: 48_000,
      contentType: 'video/mp4',
      resolution: '1080p',
      coverUrl: '/src/assets/images/poster_codigo_sombra_1796509322536.jpg',
      backdropUrl: '/src/assets/images/poster_codigo_sombra_1796509322536.jpg',
      addedAtUtc: isoAgo(3),
      source: 'demo',
      demoAssetPath: 'public/assets/demo-streams/noir.mp4',
      tmdbCast: [
        { name: 'Mateus Ribeiro', character: 'Inspetor Dante', profileUrl: null },
        { name: 'Camila Duarte', character: 'Vera Salles', profileUrl: null },
      ],
    },
    {
      id: 'demo-stream-3',
      channelId: 8800101,
      channelTitle: 'CineDrive · Filmes 4K',
      messageId: 403,
      title: 'A Cidade Submersa',
      fileName: 'A.Cidade.Submersa.2026.4K.mp4',
      synopsis:
        'Uma expedição batimétrica encontra arcos monumentais intactos nas profundezas abissais, preservados por correntes térmicas milenares.',
      category: 'Mistério',
      categories: ['Mistério', 'Aventura'],
      year: 2026,
      durationSeconds: 7440,
      sizeBytes: 1_678_000,
      contentType: 'video/mp4',
      resolution: '4K',
      coverUrl: '/src/assets/images/poster_cidade_submersa_1796509323133.jpg',
      backdropUrl: '/src/assets/images/poster_cidade_submersa_1796509323133.jpg',
      addedAtUtc: isoAgo(5),
      source: 'demo',
      demoAssetPath: 'public/assets/demo-streams/cosmos.mp4',
      tmdbCast: [
        { name: 'Bruno Tavares', character: 'Cap. Aris', profileUrl: null },
        { name: 'Marina Lemos', character: 'Dra. Coral', profileUrl: null },
      ],
    },
    {
      id: 'demo-stream-4',
      channelId: 8800101,
      channelTitle: 'CineDrive · Filmes 4K',
      messageId: 404,
      title: 'O Último Sinal',
      fileName: 'O.Ultimo.Sinal.2024.1080p.mp4',
      synopsis:
        'Isolado em um observatório brutalista no topo de uma cordilheira, um operador de rádio capta ecos de uma transmissão enviada décadas atrás.',
      category: 'Drama',
      categories: ['Drama', 'Ficção Científica'],
      year: 2024,
      durationSeconds: 6120,
      sizeBytes: 626_000,
      contentType: 'video/mp4',
      resolution: '1080p',
      coverUrl: '/src/assets/images/poster_ultimo_sinal_1796509323391.jpg',
      backdropUrl: '/src/assets/images/poster_ultimo_sinal_1796509323391.jpg',
      addedAtUtc: isoAgo(9),
      source: 'demo',
      demoAssetPath: 'public/assets/demo-streams/horizonte.mp4',
      tmdbCast: [
        { name: 'Henrique Costa', character: 'Elias', profileUrl: null },
      ],
    },
    // Demo multi-episode series (grouped automatically into 1 Series Card)
    ...rezeroEpisodesMeta.map(({ ep, title: epTitle, overview }) => {
      const epStr = String(ep).padStart(2, '0');
      return {
        id: `demo-rezero-${ep}`,
        channelId: 8800101,
        channelTitle: 'CineDrive · Filmes 4K',
        messageId: 410 + ep,
        title: `${epStr} ReZero`,
        fileName: `${epStr} ReZero.mp4`,
        synopsis:
          'Subaru Natsuki é transportado repentinamente para um mundo de fantasia e descobre o poder de retornar no tempo sempre que morre.',
        category: 'Anime & Séries',
        categories: ['Anime & Séries', 'Fantasia'],
        year: 2024,
        durationSeconds: 1500 + ep * 45,
        sizeBytes: 626_000,
        contentType: 'video/mp4',
        resolution: '1080p',
        coverUrl: '/src/assets/images/poster_horizonte_zero_1796509322136.jpg',
        backdropUrl: '/src/assets/images/cinema_hero_horizonte_1796509321601.jpg',
        addedAtUtc: isoAgo(2 + ep * 0.1),
        source: 'demo' as const,
        demoAssetPath: ep % 2 === 1 ? 'public/assets/demo-streams/horizonte.mp4' : 'public/assets/demo-streams/cosmos.mp4',
        episodeTitle: epTitle,
        episodeOverview: overview,
        tmdbSeasonEpisodeCount: 4,
        tmdbCast: [
          { name: 'Yusuke Kobayashi', character: 'Subaru Natsuki (Voz)', profileUrl: null },
          { name: 'Rie Takahashi', character: 'Emilia (Voz)', profileUrl: null },
          { name: 'Inori Minase', character: 'Rem (Voz)', profileUrl: null },
        ],
      };
    }),
    {
      id: 'demo-stream-5',
      channelId: 8800102,
      channelTitle: 'Acervo · Documentários & Estúdio',
      messageId: 501,
      title: 'Arquitetura do Som',
      fileName: 'Arquitetura.do.Som.2025.4K.mp4',
      synopsis:
        'Documentário íntimo sobre engenheiros de masterização que preservam válvulas analógicas e fitas magnéticas em estúdios de concreto.',
      category: 'Documentário',
      categories: ['Documentário'],
      year: 2025,
      durationSeconds: 5100,
      sizeBytes: 48_000,
      contentType: 'video/mp4',
      resolution: '4K',
      coverUrl: '/src/assets/images/poster_arquitetura_som_1796509323397.jpg',
      backdropUrl: '/src/assets/images/poster_arquitetura_som_1796509323397.jpg',
      addedAtUtc: isoAgo(4),
      source: 'demo',
      demoAssetPath: 'public/assets/demo-streams/noir.mp4',
    },
    {
      id: 'demo-stream-6',
      channelId: 8800102,
      channelTitle: 'Acervo · Documentários & Estúdio',
      messageId: 502,
      title: 'Cosmos em Órbita',
      fileName: 'Cosmos.em.Orbita.2026.4K.mp4',
      synopsis:
        'Ensaio visual sobre telescópios terrestres, observação profunda do espaço e a geometria silenciosa dos sistemas planetários.',
      category: 'Documentário',
      categories: ['Documentário', 'Ficção Científica'],
      year: 2026,
      durationSeconds: 4320,
      sizeBytes: 1_678_000,
      contentType: 'video/mp4',
      resolution: '4K',
      coverUrl: '/src/assets/images/cinema_hero_horizonte_1796509321601.jpg',
      backdropUrl: '/src/assets/images/cinema_hero_horizonte_1796509321601.jpg',
      addedAtUtc: isoAgo(7),
      source: 'demo',
      demoAssetPath: 'public/assets/demo-streams/cosmos.mp4',
    },
    {
      id: 'demo-stream-7',
      channelId: 778899042,
      channelTitle: 'TeleDisco · Cursos-e-Videos',
      messageId: 601,
      title: 'Aula 07 — Edição e Streaming',
      fileName: 'Aula-07-Edicao-Video.mp4',
      synopsis:
        'Módulo prático do canal dedicado de cursos mostrando pipeline de codificação H.264 com moov atom otimizado para streaming instantâneo.',
      category: 'Cursos',
      categories: ['Cursos'],
      year: 2026,
      durationSeconds: 2640,
      sizeBytes: 626_000,
      contentType: 'video/mp4',
      resolution: '1080p',
      coverUrl: '/src/assets/images/poster_arquitetura_som_1796509323397.jpg',
      backdropUrl: '/src/assets/images/poster_arquitetura_som_1796509323397.jpg',
      addedAtUtc: isoAgo(5),
      source: 'demo',
      demoAssetPath: 'public/assets/demo-streams/horizonte.mp4',
    },
  ];

  return { channels, items };
}

export function isHubEntryVerified(entry: StreamingHubEntry): boolean {
  return entry.cachedEpisodeCount !== undefined && !entry.resolveError;
}

export function partitionHubEntriesForVerify(
  entries: StreamingHubEntry[],
  requestedIds?: string[]
): {
  scopedEntries: StreamingHubEntry[];
  alreadyOpen: StreamingHubEntry[];
  missing: StreamingHubEntry[];
} {
  const idSet =
    requestedIds && requestedIds.length > 0 ? new Set(requestedIds) : null;
  const scopedEntries = idSet
    ? entries.filter((entry) => idSet.has(entry.id))
    : entries;

  const alreadyOpen: StreamingHubEntry[] = [];
  const missing: StreamingHubEntry[] = [];

  for (const entry of scopedEntries) {
    if (isHubEntryVerified(entry)) {
      alreadyOpen.push(entry);
    } else {
      missing.push(entry);
    }
  }

  return { scopedEntries, alreadyOpen, missing };
}

