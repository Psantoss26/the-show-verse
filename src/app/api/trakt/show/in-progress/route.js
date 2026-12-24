// /src/app/api/trakt/show/in-progress/route.js
// Devuelve las series que el usuario está viendo activamente (en progreso)
import { readRequestLanguage } from "@/lib/language/language.server";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  readTraktCookies,
  tokenIsExpired,
  refreshAccessToken,
  setTraktCookies,
  traktFetch,
} from "@/lib/trakt/server";
import { backendFetchJson, setBackendAuthCookies, hasBackendCredentials } from "@/lib/backend/server";
import {
  degradedUserDataResponse,
  shouldReportBackendDegraded,
} from "@/lib/backend/userDataAvailability";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

const TMDB_KEY =
  process.env.TMDB_API_KEY || process.env.NEXT_PUBLIC_TMDB_API_KEY;
const TMDB_BASE = "https://api.themoviedb.org/3";

// ---------------------------------------------------------------------------
// Caché en memoria del lado servidor (por instancia Node). Permite que cargas
// sucesivas dentro de la misma instancia sean prácticamente instantáneas.
// Clave: primeros 24 caracteres del access token (suficiente para unicidad).
// ---------------------------------------------------------------------------
const _progressCache = new Map(); // cacheKey -> { ts, data }
const CACHE_VERSION = "v5";
const CACHE_TTL_MS = 3 * 60 * 1000; // 3 minutos

function _getCacheKey(token, language) {
  return typeof token === "string" && token.length > 0
    ? `${CACHE_VERSION}:${language}:${token.slice(0, 24)}`
    : null;
}

function _readCache(key) {
  if (!key) return null;
  const entry = _progressCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > CACHE_TTL_MS) {
    _progressCache.delete(key);
    return null;
  }
  return entry.data;
}

function _writeCache(key, data) {
  if (!key) return;
  // Limitar tamaño máximo para evitar fugas de memoria
  if (_progressCache.size >= 200) {
    _progressCache.delete(_progressCache.keys().next().value);
  }
  _progressCache.set(key, { ts: Date.now(), data });
}

export function invalidateInProgressCache(token) {
  for (const language of ["es-ES", "en-US"]) {
    const key = _getCacheKey(token, language);
    if (key) _progressCache.delete(key);
  }
}

async function safeJson(res) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

async function fetchTmdbShow(tmdbId) {
  if (!TMDB_KEY || !tmdbId) return null;
  const language = (await readRequestLanguage()).tmdb;
  const url = `${TMDB_BASE}/tv/${encodeURIComponent(tmdbId)}?api_key=${encodeURIComponent(TMDB_KEY)}&language=${language}`;
  const res = await fetch(url, { next: { revalidate: 60 * 60 * 24 } });
  if (!res.ok) return null;
  const j = await safeJson(res);
  if (!j) return null;
  return {
    name: j?.name || null,
    poster_path: j?.poster_path || null,
    backdrop_path: j?.backdrop_path || null,
    first_air_date: j?.first_air_date || null,
    vote_average: j?.vote_average || null,
    overview: j?.overview || null,
    number_of_seasons: j?.number_of_seasons || null,
    number_of_episodes: j?.number_of_episodes || null,
    genres: (j?.genres || []).map((g) => g.name),
    status: j?.status || null,
    networks: (j?.networks || []).map((n) => ({
      name: n.name,
      logo_path: n.logo_path,
    })),
    seasons: j?.seasons || [],
  };
}

function positiveNumber(value) {
  const number = Number(value || 0);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function getRegularEpisodeCount(tmdb) {
  const seasons = Array.isArray(tmdb?.seasons) ? tmdb.seasons : [];
  const total = seasons.reduce((sum, season) => {
    const seasonNumber = Number(season?.season_number);
    const episodeCount = positiveNumber(season?.episode_count);
    return seasonNumber > 0 ? sum + episodeCount : sum;
  }, 0);

  return total || positiveNumber(tmdb?.number_of_episodes);
}

function getItemTmdbId(item) {
  return positiveNumber(item?.tmdbId || item?.tmdb_id || item?.id);
}

function calculateProgressPct(completed, total, fallbackPct) {
  if (total > 0) {
    return Math.min(100, Math.max(0, Math.round((completed / total) * 100)));
  }

  const pct = Number(fallbackPct);
  return Number.isFinite(pct) ? Math.min(100, Math.max(0, Math.round(pct))) : 0;
}

function normalizeEpisodeRef(value) {
  const season = Number(value?.season ?? value?.season_number);
  const number = Number(value?.number ?? value?.episode ?? value?.episode_number);
  if (!Number.isFinite(season) || !Number.isFinite(number)) return null;
  if (season <= 0 || number <= 0) return null;
  return {
    season,
    number,
    title: value?.title || value?.name || null,
  };
}

function episodeRefFromLinearPosition(tmdb, position) {
  const target = Number(position);
  if (!Number.isFinite(target) || target <= 0) return null;

  let offset = target;
  const seasons = (Array.isArray(tmdb?.seasons) ? tmdb.seasons : [])
    .map((season) => ({
      season: Number(season?.season_number),
      count: positiveNumber(season?.episode_count),
    }))
    .filter((season) => season.season > 0 && season.count > 0)
    .sort((a, b) => a.season - b.season);

  for (const season of seasons) {
    if (offset <= season.count) {
      return { season: season.season, number: offset, title: null };
    }
    offset -= season.count;
  }

  return null;
}

function mergeBackendProgressCandidates(...lists) {
  const byTmdbId = new Map();

  for (const item of lists.flat()) {
    const tmdbId = getItemTmdbId(item);
    if (!tmdbId) continue;

    const existing = byTmdbId.get(tmdbId);
    byTmdbId.set(tmdbId, existing ? { ...item, ...existing } : item);
  }

  return Array.from(byTmdbId.values());
}

function normalizeBackendFastInProgressItem(item) {
  const tmdbId = getItemTmdbId(item);
  const completed = positiveNumber(item?.completed);
  const aired = positiveNumber(item?.aired || item?.total_episodes || item?.totalEpisodes);
  return {
    ...item,
    tmdbId: item?.tmdbId || tmdbId || null,
    aired,
    completed,
    pct: calculateProgressPct(completed, aired, item?.pct),
    nextEpisode:
      normalizeEpisodeRef(item?.nextEpisode) ||
      normalizeEpisodeRef(item?.next_episode) ||
      null,
    lastEpisode:
      normalizeEpisodeRef(item?.lastEpisode) ||
      normalizeEpisodeRef(item?.last_episode) ||
      null,
    hasKnownAired: Boolean(item?.hasKnownAired ?? aired > 0),
    title_es: item?.title_es || item?.title || item?.name || null,
    poster_path: item?.poster_path || item?.posterPath || null,
    backdrop_path: item?.backdrop_path || item?.backdropPath || null,
    first_air_date: item?.first_air_date || item?.firstAirDate || null,
    vote_average: item?.vote_average ?? item?.voteAverage ?? null,
    overview: item?.overview || null,
    number_of_seasons: item?.number_of_seasons || item?.numberOfSeasons || null,
    total_episodes: aired || item?.total_episodes || item?.totalEpisodes || null,
    genres: Array.isArray(item?.genres) ? item.genres : [],
    tmdb_status: item?.tmdb_status || item?.status || null,
    networks: Array.isArray(item?.networks) ? item.networks : [],
    detailsHref: item?.detailsHref || (tmdbId ? `/details/tv/${tmdbId}` : null),
  };
}

async function normalizeBackendInProgressItem(item) {
  const tmdbId = getItemTmdbId(item);
  const currentAired = positiveNumber(item?.aired);
  const currentTotal = positiveNumber(item?.total_episodes || item?.totalEpisodes);
  const tmdb = tmdbId ? await fetchTmdbShow(tmdbId).catch(() => null) : null;

  const completed = positiveNumber(item?.completed);
  const episodeTotal =
    getRegularEpisodeCount(tmdb) || currentTotal || currentAired;
  const pct = calculateProgressPct(completed, episodeTotal, item?.pct);
  const lastEpisode =
    normalizeEpisodeRef(item?.lastEpisode) ||
    normalizeEpisodeRef(item?.last_episode) ||
    episodeRefFromLinearPosition(tmdb, completed);
  const nextEpisode =
    normalizeEpisodeRef(item?.nextEpisode) ||
    normalizeEpisodeRef(item?.next_episode) ||
    (episodeTotal <= 0 || completed < episodeTotal
      ? episodeRefFromLinearPosition(tmdb, completed + 1)
      : null);

  return {
    ...item,
    tmdbId: item?.tmdbId || tmdbId || null,
    aired: episodeTotal || currentAired,
    completed,
    pct,
    nextEpisode,
    lastEpisode,
    hasKnownAired: episodeTotal > 0,
    title_es: item?.title_es || tmdb?.name || null,
    poster_path: item?.poster_path || tmdb?.poster_path || null,
    backdrop_path: item?.backdrop_path || tmdb?.backdrop_path || null,
    first_air_date: item?.first_air_date || tmdb?.first_air_date || null,
    vote_average: item?.vote_average ?? tmdb?.vote_average ?? null,
    overview: item?.overview || tmdb?.overview || null,
    number_of_seasons: item?.number_of_seasons || tmdb?.number_of_seasons || null,
    total_episodes: episodeTotal || null,
    genres: Array.isArray(item?.genres) && item.genres.length > 0
      ? item.genres
      : (tmdb?.genres || []),
    tmdb_status: item?.tmdb_status || tmdb?.status || null,
    networks: Array.isArray(item?.networks) && item.networks.length > 0
      ? item.networks
      : (tmdb?.networks || []),
    detailsHref: item?.detailsHref || (tmdbId ? `/details/tv/${tmdbId}` : null),
  };
}

async function mapLimit(arr, limit, fn) {
  const out = new Array(arr.length);
  let i = 0;
  const workers = Array.from({ length: Math.max(1, limit) }, async () => {
    while (i < arr.length) {
      const idx = i++;
      out[idx] = await fn(arr[idx], idx);
    }
  });
  await Promise.all(workers);
  return out;
}

async function fetchShowProgress(
  token,
  traktId,
  { timeoutMs = 10000, retries = 0 } = {},
) {
  const progressRes = await traktFetch(
    `/shows/${encodeURIComponent(traktId)}/progress/watched?hidden=false&specials=false&count_specials=false`,
    { token, timeoutMs, retries },
  );

  if (!progressRes.ok) {
    const err = new Error(
      progressRes?.json?.error ||
        progressRes?.json?.message ||
        `Trakt show progress failed (${progressRes.status})`,
    );
    err.status = progressRes.status;
    throw err;
  }

  return progressRes.json || null;
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const fast = searchParams.get("fast") === "1";
  const requestedLimit = Number(searchParams.get("limit") || 0);
  const limit = Number.isFinite(requestedLimit) && requestedLimit > 0
    ? Math.min(100, Math.floor(requestedLimit))
    : null;

  const hadBackendCredentials = hasBackendCredentials(request);
  // Si el backend propio no responde, NO podemos concluir que el usuario esté
  // desconectado: ver lib/backend/userDataAvailability.js.
  let backendFailed = false;

  if (hadBackendCredentials) {
    try {
      const backendLimit = fast ? Math.max(limit || 20, 30) : 1000;
      const backend = await backendFetchJson(
        request,
        `/v1/stats/shows/in-progress?limit=${backendLimit}`,
      );
      backendFailed = !backend.ok;
      if (backend.ok) {
        const backendItems = Array.isArray(backend.json?.results)
          ? backend.json.results
          : [];

        let inProgress;
        if (fast) {
          inProgress = backendItems
            .map(normalizeBackendFastInProgressItem)
            .filter(
              (item) =>
                item.completed > 0 &&
                (!item.hasKnownAired || item.completed < item.aired),
            );
        } else {
          const completedBackend = await backendFetchJson(
            request,
            "/v1/stats/shows/completed",
          );
          const completedItems =
            completedBackend.ok && Array.isArray(completedBackend.json?.results)
              ? completedBackend.json.results
              : [];
          const candidates = mergeBackendProgressCandidates(
            backendItems,
            completedItems,
          );
          inProgress = (
            await mapLimit(candidates, 8, normalizeBackendInProgressItem)
          ).filter(
            (item) =>
              item.completed > 0 &&
              (!item.hasKnownAired || item.completed < item.aired),
          );
        }

        inProgress.sort((a, b) => {
          const ta = new Date(a.lastWatchedAt || 0).getTime();
          const tb = new Date(b.lastWatchedAt || 0).getTime();
          return tb - ta;
        });
        if (limit) inProgress = inProgress.slice(0, limit);
        const itemsWithKnownProgress = inProgress.filter((item) => Number(item.aired || 0) > 0);

        const responseData = {
          connected: true,
          items: inProgress,
          stats: {
            total: inProgress.length,
            avgProgress:
              itemsWithKnownProgress.length > 0
                ? Math.round(itemsWithKnownProgress.reduce((s, x) => s + x.pct, 0) / itemsWithKnownProgress.length)
                : 0,
            totalEpisodesWatched: inProgress.reduce((s, x) => s + x.completed, 0),
            totalEpisodesRemaining: inProgress.reduce(
              (s, x) => s + (Number(x.aired || 0) > 0 ? Math.max(0, x.aired - x.completed) : 0),
              0,
            ),
          },
          source: fast ? "backend-fast" : "backend"
        };
        const res = NextResponse.json(responseData);
        setBackendAuthCookies(res, backend, { secure: request.nextUrl.protocol === "https:" });
        return res;
      }
    } catch (e) {
      backendFailed = true;
      console.error("Failed to load in-progress from backend", e);
    }
  }

  const cookieStore = await cookies();
  const { accessToken, refreshToken, expiresAtMs } =
    readTraktCookies(cookieStore);

  if (!accessToken && !refreshToken) {
    if (
      shouldReportBackendDegraded({
        hadBackendCredentials,
        backendFailed,
        hasTraktTokens: false,
      })
    ) {
      return degradedUserDataResponse({ items: [], stats: null });
    }
    return NextResponse.json({ connected: false, items: [] });
  }

  let token = accessToken;
  let refreshedTokens = null;

  try {
    if (!token || tokenIsExpired(expiresAtMs)) {
      if (!refreshToken)
        return NextResponse.json({ connected: false, items: [] });
      refreshedTokens = await refreshAccessToken(refreshToken);
      token = refreshedTokens.access_token;
    }

    // Devolver desde caché si los datos aún son frescos (≤3 min)
    const cacheKey = _getCacheKey(token, (await readRequestLanguage()).tmdb);
    const cachedData = _readCache(cacheKey);
    if (cachedData) {
      const res = NextResponse.json(cachedData);
      if (refreshedTokens) setTraktCookies(res, refreshedTokens);
      return res;
    }

    // 1. Obtener todas las series vistas por el usuario
    const watchedRes = await traktFetch(
      "/sync/watched/shows?extended=noseasons",
      {
        token,
        timeoutMs: 15000,
        retries: 1,
      },
    );
    if (!watchedRes.ok)
      throw new Error(`Trakt watched shows failed (${watchedRes.status})`);

    const watchedShowsRaw = Array.isArray(watchedRes.json)
      ? watchedRes.json
      : [];
    const watchedShows = watchedShowsRaw.filter((item, index, arr) => {
      const traktId = item?.show?.ids?.trakt;
      if (!traktId) return false;
      return (
        arr.findIndex(
          (candidate) => candidate?.show?.ids?.trakt === traktId,
        ) === index
      );
    });

    // 2. Progreso detallado de cada serie (concurrencia 8 para reducir tiempo a la mitad)
    const progressResults = await mapLimit(watchedShows, 8, async (item) => {
      const show = item?.show;
      const traktId = show?.ids?.trakt;
      const tmdbId = show?.ids?.tmdb;
      if (!traktId || !tmdbId) return null;

      try {
        const progress = await fetchShowProgress(token, traktId, {
          timeoutMs: 10000,
          retries: 0,
        });
        const aired = progress?.aired || 0;
        const completed = progress?.completed || 0;

        if (completed <= 0) return null;

        const pct = aired > 0 ? Math.round((completed / aired) * 100) : 0;
        const nextEp = progress?.next_episode || null;
        const lastEp = progress?.last_episode || null;
        const lastWatchedAt =
          progress?.last_watched_at || item?.last_watched_at || null;

        return {
          traktId,
          tmdbId,
          title: show?.title || "Sin título",
          year: show?.year || null,
          aired,
          completed,
          pct,
          nextEpisode: nextEp
            ? {
                season: nextEp.season,
                number: nextEp.number,
                title: nextEp.title || null,
              }
            : null,
          lastEpisode: lastEp
            ? {
                season: lastEp.season,
                number: lastEp.number,
                title: lastEp.title || null,
              }
            : null,
          lastWatchedAt,
        };
      } catch {
        return null;
      }
    });

    const inProgress = progressResults.filter(Boolean);

    // Ordenar por último visto (más reciente primero)
    inProgress.sort((a, b) => {
      const ta = new Date(a.lastWatchedAt || 0).getTime();
      const tb = new Date(b.lastWatchedAt || 0).getTime();
      return tb - ta;
    });

    // 3. Enriquecer con datos de TMDb (ya están en caché ISR de Next.js)
    const enrichedItems = await mapLimit(inProgress, 8, async (item) => {
      const tmdb = await fetchTmdbShow(item.tmdbId).catch(() => null);
      const episodeTotal =
        getRegularEpisodeCount(tmdb) || positiveNumber(item.aired);
      const pct = calculateProgressPct(item.completed, episodeTotal, item.pct);

      return {
        ...item,
        aired: episodeTotal || item.aired,
        pct,
        hasKnownAired: episodeTotal > 0,
        title_es: tmdb?.name || null,
        poster_path: tmdb?.poster_path || null,
        backdrop_path: tmdb?.backdrop_path || null,
        first_air_date: tmdb?.first_air_date || null,
        vote_average: tmdb?.vote_average || null,
        overview: tmdb?.overview || null,
        number_of_seasons: tmdb?.number_of_seasons || null,
        total_episodes: episodeTotal || null,
        genres: tmdb?.genres || [],
        tmdb_status: tmdb?.status || null,
        networks: tmdb?.networks || [],
        detailsHref: `/details/tv/${item.tmdbId}`,
      };
    });
    const enriched = enrichedItems.filter(
      (item) =>
        item.completed > 0 &&
        (!item.hasKnownAired || item.completed < item.aired),
    );

    const responseData = {
      connected: true,
      items: enriched,
      stats: {
        total: enriched.length,
        avgProgress:
          enriched.length > 0
            ? Math.round(
                enriched.reduce((s, x) => s + x.pct, 0) / enriched.length,
              )
            : 0,
        totalEpisodesWatched: enriched.reduce((s, x) => s + x.completed, 0),
        totalEpisodesRemaining: enriched.reduce(
          (s, x) => s + (x.aired - x.completed),
          0,
        ),
      },
    };

    // Guardar en caché servidor para las siguientes cargas
    _writeCache(cacheKey, responseData);

    const res = NextResponse.json(responseData);
    if (refreshedTokens) setTraktCookies(res, refreshedTokens);
    return res;
  } catch (e) {
    const res = NextResponse.json(
      {
        connected: true,
        error: e?.message || "Error cargando series en progreso",
        items: [],
      },
      { status: 500 },
    );
    if (refreshedTokens) setTraktCookies(res, refreshedTokens);
    return res;
  }
}
