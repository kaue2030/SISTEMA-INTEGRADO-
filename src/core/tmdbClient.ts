import { StreamingMediaItem, TmdbCastMember } from './types';

export interface TmdbMovieMatch {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title: string;
  year: number | null;
  overview: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  genres: string[];
}

export interface TmdbEpisodeMeta {
  seasonNumber: number;
  episodeNumber: number;
  title: string;
  overview: string;
  stillUrl: string | null;
  runtimeSeconds: number;
}

export interface TmdbMediaDetails {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title: string;
  year: number | null;
  overview: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  genres: string[];
  cast: TmdbCastMember[];
  seasonEpisodeCounts: Record<number, number>;
}

export interface TmdbSeasonEpisodesResult {
  tmdbShowId: number;
  seasonNumber: number;
  expectedEpisodeCount: number;
  episodesByNumber: Record<number, TmdbEpisodeMeta>;
}

export const TMDB_GENRE_MAP: Record<number, string> = {
  28: 'Ação',
  12: 'Aventura',
  16: 'Animação',
  35: 'Comédia',
  80: 'Crime',
  99: 'Documentário',
  18: 'Drama',
  10751: 'Família',
  14: 'Fantasia',
  36: 'História',
  27: 'Terror',
  10402: 'Música',
  9648: 'Mistério',
  10749: 'Romance',
  878: 'Ficção Científica',
  10770: 'Cinema TV',
  53: 'Suspense',
  10752: 'Guerra',
  37: 'Faroeste',
  // TV genres
  10759: 'Ação e Aventura',
  10762: 'Infantil',
  10763: 'Notícias',
  10764: 'Reality',
  10765: 'Ficção Científica',
  10766: 'Novela',
  10767: 'Talk Show',
  10768: 'Guerra e Política',
};

const tmdbCache = new Map<string, TmdbMovieMatch | null>();
const tmdbDetailsCache = new Map<string, TmdbMediaDetails | null>();
const tmdbSeasonCache = new Map<string, TmdbSeasonEpisodesResult | null>();

export function isTmdbConfigured(rawKey?: string | null): boolean {
  const k = (rawKey || '').trim();
  if (!k) return false;
  if (k === 'MY_TMDB_API_KEY' || k === 'YOUR_TMDB_API_KEY') return false;
  return k.length >= 16;
}

export function buildTmdbImageUrl(
  filePath: string | null | undefined,
  size: 'w185' | 'w300' | 'w500' | 'w780' | 'w1280' = 'w500'
): string | null {
  if (!filePath || typeof filePath !== 'string') return null;
  const clean = filePath.trim();
  if (!clean.startsWith('/')) return null;
  return `https://image.tmdb.org/t/p/${size}${clean}`;
}

export function isGenericStreamingSynopsis(synopsis?: string | null): boolean {
  const s = (synopsis || '').trim();
  if (!s) return true;
  return (
    s.startsWith('Reprodução direta sob demanda') ||
    s.startsWith('Transmitido diretamente do seu canal privado') ||
    s.startsWith('Canal vinculado via ') ||
    /^Epis[oó]dio\s+\d+\s+de\s+/i.test(s)
  );
}

export function shouldPreferTmdbSynopsis(
  localSynopsis?: string | null,
  tmdbOverview?: string | null,
  manualEdited = false
): boolean {
  if (manualEdited) return false;
  const tmdb = (tmdbOverview || '').trim();
  if (tmdb.length < 20) return false;

  const local = (localSynopsis || '').trim();
  if (isGenericStreamingSynopsis(local)) return true;

  const looksNoisyOrTechnical =
    /(?:https?:\/\/|t\.me\/|@[a-z0-9_]+|#\w+|dublado|legendado|1080p|720p|4k|web-?dl|canal vinculado)/i.test(
      local
    );
  if (looksNoisyOrTechnical && local.length < 220) return true;
  if (local.length < 110) return true;

  // Prefer TMDB editorial synopsis whenever it is comparably rich or richer
  return tmdb.length >= Math.floor(local.length * 0.75);
}

export function needsTmdbEnrichment(item: StreamingMediaItem): boolean {
  if (!item.coverUrl) return true;
  if (isGenericStreamingSynopsis(item.synopsis)) return true;
  if (item.category === 'Acervo Pessoal' && (!item.categories || item.categories.length <= 1)) {
    return true;
  }
  if (!item.manualEdited && !item.tmdbId) return true;
  if (item.seriesTitle && item.episodeNumber && !item.episodeTitle) return true;
  return false;
}

export function mapTmdbSearchResultToMatch(
  raw: Record<string, unknown>
): TmdbMovieMatch | null {
  const mediaTypeRaw = raw.media_type;
  if (mediaTypeRaw && mediaTypeRaw !== 'movie' && mediaTypeRaw !== 'tv') {
    return null;
  }
  const mediaType: 'movie' | 'tv' =
    mediaTypeRaw === 'tv' || (!raw.title && typeof raw.name === 'string') ? 'tv' : 'movie';

  const id = Number(raw.id);
  const rawTitle =
    typeof raw.title === 'string'
      ? raw.title
      : typeof raw.name === 'string'
        ? raw.name
        : typeof raw.original_title === 'string'
          ? raw.original_title
          : '';
  const title = rawTitle.trim();
  if (!Number.isFinite(id) || !title) return null;

  const dateStr =
    typeof raw.release_date === 'string'
      ? raw.release_date
      : typeof raw.first_air_date === 'string'
        ? raw.first_air_date
        : '';
  const yearMatch = dateStr.match(/^(\d{4})/);
  const year = yearMatch ? Number(yearMatch[1]) : null;

  const genreIds = Array.isArray(raw.genre_ids)
    ? raw.genre_ids.map((g) => Number(g)).filter((g) => Number.isFinite(g))
    : [];
  const genres: string[] = [];
  const seen = new Set<string>();
  for (const gid of genreIds) {
    const label = TMDB_GENRE_MAP[gid];
    if (label && !seen.has(label.toLowerCase())) {
      seen.add(label.toLowerCase());
      genres.push(label);
    }
  }

  const overview = typeof raw.overview === 'string' ? raw.overview.trim() : '';

  return {
    tmdbId: id,
    mediaType,
    title,
    year,
    overview,
    posterUrl: buildTmdbImageUrl(
      typeof raw.poster_path === 'string' ? raw.poster_path : null,
      'w500'
    ),
    backdropUrl: buildTmdbImageUrl(
      typeof raw.backdrop_path === 'string' ? raw.backdrop_path : null,
      'w1280'
    ),
    genres,
  };
}

export function mapTmdbDetailsPayload(
  raw: Record<string, unknown>,
  mediaType: 'movie' | 'tv'
): TmdbMediaDetails | null {
  const id = Number(raw.id);
  const title = (
    typeof raw.title === 'string'
      ? raw.title
      : typeof raw.name === 'string'
        ? raw.name
        : ''
  ).trim();
  if (!Number.isFinite(id) || !title) return null;

  const dateStr =
    typeof raw.release_date === 'string'
      ? raw.release_date
      : typeof raw.first_air_date === 'string'
        ? raw.first_air_date
        : '';
  const yearMatch = dateStr.match(/^(\d{4})/);
  const year = yearMatch ? Number(yearMatch[1]) : null;

  const genres: string[] = [];
  const seenGenres = new Set<string>();
  if (Array.isArray(raw.genres)) {
    for (const g of raw.genres) {
      if (!g || typeof g !== 'object') continue;
      const gRec = g as Record<string, unknown>;
      const mapped = TMDB_GENRE_MAP[Number(gRec.id)] || (typeof gRec.name === 'string' ? gRec.name.trim() : '');
      if (mapped && !seenGenres.has(mapped.toLowerCase())) {
        seenGenres.add(mapped.toLowerCase());
        genres.push(mapped);
      }
    }
  }

  const creditsRaw = raw.credits as { cast?: unknown[] } | undefined;
  const castList = Array.isArray(creditsRaw?.cast) ? creditsRaw!.cast : [];
  const cast: TmdbCastMember[] = [];
  for (const c of castList.slice(0, 10)) {
    if (!c || typeof c !== 'object') continue;
    const cRec = c as Record<string, unknown>;
    const name = typeof cRec.name === 'string' ? cRec.name.trim() : '';
    if (!name) continue;
    cast.push({
      name,
      character: typeof cRec.character === 'string' ? cRec.character.trim() || undefined : undefined,
      profileUrl: buildTmdbImageUrl(
        typeof cRec.profile_path === 'string' ? cRec.profile_path : null,
        'w185'
      ),
    });
  }

  const seasonEpisodeCounts: Record<number, number> = {};
  if (mediaType === 'tv' && Array.isArray(raw.seasons)) {
    for (const s of raw.seasons) {
      if (!s || typeof s !== 'object') continue;
      const sRec = s as Record<string, unknown>;
      const seasonNum = Number(sRec.season_number);
      const epCount = Number(sRec.episode_count);
      if (Number.isInteger(seasonNum) && seasonNum >= 1 && Number.isInteger(epCount) && epCount > 0) {
        seasonEpisodeCounts[seasonNum] = epCount;
      }
    }
  }

  return {
    tmdbId: id,
    mediaType,
    title,
    year,
    overview: typeof raw.overview === 'string' ? raw.overview.trim() : '',
    posterUrl: buildTmdbImageUrl(
      typeof raw.poster_path === 'string' ? raw.poster_path : null,
      'w500'
    ),
    backdropUrl: buildTmdbImageUrl(
      typeof raw.backdrop_path === 'string' ? raw.backdrop_path : null,
      'w1280'
    ),
    genres,
    cast,
    seasonEpisodeCounts,
  };
}

export function mapTmdbSeasonPayload(
  raw: Record<string, unknown>,
  tmdbShowId: number,
  seasonNumber: number
): TmdbSeasonEpisodesResult {
  const episodesRaw = Array.isArray(raw.episodes) ? raw.episodes : [];
  const episodesByNumber: Record<number, TmdbEpisodeMeta> = {};

  for (const ep of episodesRaw) {
    if (!ep || typeof ep !== 'object') continue;
    const rec = ep as Record<string, unknown>;
    const epNum = Number(rec.episode_number);
    if (!Number.isInteger(epNum) || epNum <= 0) continue;
    const runtimeMin = Number(rec.runtime);
    episodesByNumber[epNum] = {
      seasonNumber,
      episodeNumber: epNum,
      title: typeof rec.name === 'string' ? rec.name.trim() : `Episódio ${epNum}`,
      overview: typeof rec.overview === 'string' ? rec.overview.trim() : '',
      stillUrl: buildTmdbImageUrl(
        typeof rec.still_path === 'string' ? rec.still_path : null,
        'w500'
      ),
      runtimeSeconds: Number.isFinite(runtimeMin) && runtimeMin > 0 ? Math.round(runtimeMin * 60) : 0,
    };
  }

  return {
    tmdbShowId,
    seasonNumber,
    expectedEpisodeCount: Object.keys(episodesByNumber).length,
    episodesByNumber,
  };
}

async function fetchTmdbJson(
  endpointPath: string,
  params: Record<string, string>,
  apiKeyOrToken: string
): Promise<Record<string, unknown>> {
  const url = new URL(`https://api.themoviedb.org/3${endpointPath}`);
  const isJwt = apiKeyOrToken.startsWith('eyJ') || apiKeyOrToken.includes('.');
  for (const [k, v] of Object.entries(params)) {
    if (v) url.searchParams.set(k, v);
  }
  if (!isJwt) {
    url.searchParams.set('api_key', apiKeyOrToken);
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (isJwt) {
    headers.Authorization = `Bearer ${apiKeyOrToken}`;
  }

  const res = await fetch(url.toString(), {
    headers,
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`TMDB HTTP ${res.status}`);
  }
  return (await res.json()) as Record<string, unknown>;
}

export async function searchTmdbMatches(
  query: string,
  year?: number,
  apiKeyOrToken?: string | null,
  preferredType?: 'movie' | 'tv'
): Promise<TmdbMovieMatch[]> {
  const key = (apiKeyOrToken || '').trim();
  if (!isTmdbConfigured(key)) {
    throw new Error(
      'Chave TMDB_API_KEY não configurada no ambiente do servidor.'
    );
  }

  const cleanQuery = query.trim();
  if (!cleanQuery) return [];

  const runSearch = async (language: string): Promise<TmdbMovieMatch[]> => {
    const endpoint = preferredType === 'tv' ? '/search/tv' : preferredType === 'movie' ? '/search/movie' : '/search/multi';
    const data = await fetchTmdbJson(
      endpoint,
      {
        query: cleanQuery,
        language,
        include_adult: 'false',
        page: '1',
      },
      key
    );
    const results = Array.isArray(data.results) ? data.results : [];
    const mapped = results
      .map((r) => {
        const rec = r as Record<string, unknown>;
        if (preferredType && !rec.media_type) {
          return mapTmdbSearchResultToMatch({ ...rec, media_type: preferredType });
        }
        return mapTmdbSearchResultToMatch(rec);
      })
      .filter((m): m is TmdbMovieMatch => m !== null);

    if (year && Number.isFinite(year)) {
      mapped.sort((a, b) => {
        const aExact = a.year === year ? 1 : 0;
        const bExact = b.year === year ? 1 : 0;
        if (aExact !== bExact) return bExact - aExact;
        const aPoster = a.posterUrl ? 1 : 0;
        const bPoster = b.posterUrl ? 1 : 0;
        return bPoster - aPoster;
      });
    }
    return mapped.slice(0, 6);
  };

  let matches = await runSearch('pt-BR');
  if (matches.length === 0) {
    matches = await runSearch('es-ES');
  } else if (matches.some((m) => !m.overview)) {
    const fallback = await runSearch('es-ES');
    const byId = new Map(fallback.map((f) => [`${f.mediaType}:${f.tmdbId}`, f]));
    matches = matches.map((m) => {
      if (m.overview) return m;
      const alt = byId.get(`${m.mediaType}:${m.tmdbId}`);
      return alt?.overview ? { ...m, overview: alt.overview } : m;
    });
  }

  return matches;
}

export async function lookupBestTmdbMatch(
  title: string,
  year?: number,
  apiKeyOrToken?: string | null,
  preferredType?: 'movie' | 'tv'
): Promise<TmdbMovieMatch | null> {
  const key = (apiKeyOrToken || '').trim();
  if (!isTmdbConfigured(key)) return null;

  const cleanTitle = title.trim();
  if (!cleanTitle) return null;

  const cacheKey = `${preferredType || 'multi'}::${cleanTitle.toLowerCase()}::${year || ''}`;
  if (tmdbCache.has(cacheKey)) {
    return tmdbCache.get(cacheKey) ?? null;
  }

  try {
    let matches = await searchTmdbMatches(cleanTitle, year, key, preferredType);
    if (matches.length === 0 && preferredType) {
      matches = await searchTmdbMatches(cleanTitle, year, key);
    }
    const best = matches.find((m) => m.posterUrl || m.overview) ?? matches[0] ?? null;
    tmdbCache.set(cacheKey, best);
    return best;
  } catch {
    return null;
  }
}

export async function fetchTmdbDetailsWithCast(
  tmdbId: number,
  mediaType: 'movie' | 'tv',
  apiKeyOrToken?: string | null
): Promise<TmdbMediaDetails | null> {
  const key = (apiKeyOrToken || '').trim();
  if (!isTmdbConfigured(key) || !Number.isFinite(tmdbId)) return null;

  const cacheKey = `${mediaType}:${tmdbId}`;
  if (tmdbDetailsCache.has(cacheKey)) {
    return tmdbDetailsCache.get(cacheKey) ?? null;
  }

  try {
    const rawPt = await fetchTmdbJson(
      `/${mediaType}/${tmdbId}`,
      { language: 'pt-BR', append_to_response: 'credits' },
      key
    );
    const details = mapTmdbDetailsPayload(rawPt, mediaType);
    if (!details) {
      tmdbDetailsCache.set(cacheKey, null);
      return null;
    }
    if (!details.overview) {
      try {
        const rawEs = await fetchTmdbJson(`/${mediaType}/${tmdbId}`, { language: 'es-ES' }, key);
        const esOverview = typeof rawEs.overview === 'string' ? rawEs.overview.trim() : '';
        if (esOverview) details.overview = esOverview;
      } catch {
        // Ignore fallback failure
      }
    }
    tmdbDetailsCache.set(cacheKey, details);
    return details;
  } catch {
    return null;
  }
}

export async function fetchTmdbSeasonEpisodes(
  tmdbShowId: number,
  seasonNumber: number,
  apiKeyOrToken?: string | null
): Promise<TmdbSeasonEpisodesResult | null> {
  const key = (apiKeyOrToken || '').trim();
  if (!isTmdbConfigured(key) || !Number.isFinite(tmdbShowId) || !Number.isInteger(seasonNumber)) {
    return null;
  }

  const cacheKey = `${tmdbShowId}:S${seasonNumber}`;
  if (tmdbSeasonCache.has(cacheKey)) {
    return tmdbSeasonCache.get(cacheKey) ?? null;
  }

  try {
    const rawPt = await fetchTmdbJson(
      `/tv/${tmdbShowId}/season/${seasonNumber}`,
      { language: 'pt-BR' },
      key
    );
    const mapped = mapTmdbSeasonPayload(rawPt, tmdbShowId, seasonNumber);

    const needsFallback = Object.values(mapped.episodesByNumber).some(
      (ep) => !ep.overview || /^Epis[oó]dio\s+\d+$/i.test(ep.title)
    );
    if (needsFallback) {
      try {
        const rawEs = await fetchTmdbJson(
          `/tv/${tmdbShowId}/season/${seasonNumber}`,
          { language: 'es-ES' },
          key
        );
        const mappedEs = mapTmdbSeasonPayload(rawEs, tmdbShowId, seasonNumber);
        for (const [epNumStr, epPt] of Object.entries(mapped.episodesByNumber)) {
          const epNum = Number(epNumStr);
          const epEs = mappedEs.episodesByNumber[epNum];
          if (!epEs) continue;
          if (/^Epis[oó]dio\s+\d+$/i.test(epPt.title) && epEs.title) {
            epPt.title = epEs.title;
          }
          if (!epPt.overview && epEs.overview) {
            epPt.overview = epEs.overview;
          }
        }
      } catch {
        // Ignore Spanish fallback error
      }
    }

    tmdbSeasonCache.set(cacheKey, mapped);
    return mapped;
  } catch {
    return null;
  }
}
