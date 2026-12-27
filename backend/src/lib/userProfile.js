// src/lib/userProfile.js
// Lógica de perfiles sociales (Phases 1 y 2). Las funciones PURAS (sin BD) se
// exportan aparte para poder testearlas con node:test; `buildUserProfile` y los
// lectores de sección (`getUser*`) hacen las consultas que consume /u/[username].

import { publicPlanBadge } from './billing/plans.js';
import { and, asc, count, desc, eq, gte, ilike, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import {
  users,
  follows,
  profileFavorites,
  watchHistory,
  userRatings,
  watchlist,
  favorites,
  userLists,
  userListItems,
  titleComments,
  tmdbCache,
  commentLikes,
  listLikes,
  collectionLikes,
  actorLikes,
  communityLists,
  communityListItems,
} from '../db/schema.js';
import { getTitlePoster } from './tmdbPoster.js';
import { summarizeFollowingWindow, summarizeOwnWindow } from './socialSummaryCore.js';
import { pickByLanguageLadder } from './imageLanguageLadder.js';
import { getTmdbCollection } from './tmdbCollection.js';
import { getTmdbPerson } from './tmdbPerson.js';
import { getMediaMetadataMap, metadataFor } from '../utils/mediaMetadata.js';
import {
  countCompletedShows,
  getCompletedShowsCount,
  mediaCacheKeys,
} from './completedShows.js';
import { getLevelState, getLevelSummaries } from '../level/store.js';

// Re-exportadas: el recuento de series completadas se movió a su propio módulo
// para que level/stats.js pueda usarlo sin crear un ciclo de imports, pero el
// perfil sigue siendo su punto de entrada histórico.
export { countCompletedShows, getCompletedShowsCount };

const RECENT_WATCHED_SCAN = 80; // filas a escanear para deduplicar por título
// Dos filas de cinco en «Actividad reciente» del Perfil.
const RECENT_WATCHED_LIMIT = 10;
const WATCHLIST_PREVIEW_LIMIT = 5;
const FOLLOWING_PREVIEW_LIMIT = 12;
export const PROFILE_FAVORITES_MAX = 5;
export const PROFILE_FAVORITES_TOTAL_MAX = PROFILE_FAVORITES_MAX * 2;
const LIST_PREVIEW_LIMIT = 5;
const PROFILE_ANALYTICS_HISTORY_LIMIT = 1500;
const DEFAULT_MOVIE_RUNTIME_MINS = 100;
const DEFAULT_EPISODE_RUNTIME_MINS = 45;
const PROFILE_ENGLISH_POSTER_TTL_MS = 1000 * 60 * 60 * 24 * 30;
const PROFILE_ENGLISH_POSTER_FETCH_CONCURRENCY = 8;
// Espera máxima por portadas que ya tienen otra guardada (de otro idioma).
const POSTER_LANGUAGE_MAX_WAIT_MS = 1500;
// v3: escalera de idioma con español e idioma original (v2 guardaba `null`
// para los títulos sin arte inglés ni sin idioma). v4: dentro de cada idioma,
// el primer póster de TMDb en vez del más votado. v5: galería `/images`
// completa (con `append_to_response=images` TMDb devolvía a veces solo el
// inglés y los títulos sin póster inglés se quedaban sin escalera). v6: en
// español, el arte de España antes que el de otros países.
const PROFILE_ENGLISH_POSTER_POLICY_VERSION = 'v6';
const profileEnglishPosterMemory = new Map();

// Normaliza limit/offset de una sección paginada (cotas defensivas).
export function pageParams({ limit, offset } = {}) {
  return {
    limit: Math.min(60, Math.max(1, Number(limit) || 30)),
    offset: Math.max(0, Number(offset) || 0),
  };
}

// Empaqueta una página: pide `limit+1` para saber si hay más sin un COUNT extra.
export function packPage(rows, limit, offset) {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  return { items, hasMore, offset: offset + items.length };
}

// ─────────────────────────────────────────────
// PURE HELPERS (testeables sin BD)
// ─────────────────────────────────────────────

// Clave estable de un título para deduplicar/relacionar (mismo criterio que en
// el frontend: `mediaType:tmdbId`).
export function titleKey(mediaType, tmdbId) {
  return `${mediaType}:${Number(tmdbId)}`;
}

export function profileEnglishPosterCacheKey(mediaType, tmdbId) {
  // La clave forma parte del contrato del selector. Si cambia el criterio de
  // idioma, una decisión antigua no puede seguir considerándose válida solo
  // porque aún no haya vencido su TTL.
  return `profile:english-poster:${PROFILE_ENGLISH_POSTER_POLICY_VERSION}:${titleKey(mediaType, tmdbId)}`;
}

// Escalera de idioma de toda la app (inglés → español → idioma original → sin
// idioma, ver imageLanguageLadder.js); dentro de cada idioma, el PRIMERO de
// TMDb, que es su póster principal.
// `null` si no hay ninguno. Antes excluía el español a propósito, y un título
// con pósters SOLO en español («Señor, dame paciencia») salía sin póster en
// el Perfil y las notificaciones. Se exporta para cubrir el criterio sin
// requerir red en los tests.
export function pickLadderPosterPath(posters, originalLanguage, artLanguage = null) {
  return pickByLanguageLadder(posters, (tier) => tier[0], { originalLanguage, artLanguage })?.file_path || null;
}

export function applyResolvedEnglishPosterPaths(
  items,
  resolvedPosters,
  { strict = false } = {},
) {
  const resolved =
    resolvedPosters instanceof Map ? resolvedPosters : new Map();
  return (Array.isArray(items) ? items : []).map((item) => {
    const key = titleKey(item?.mediaType, item?.tmdbId);
    if (resolved.has(key)) {
      return { ...item, posterPath: resolved.get(key) || null };
    }
    return strict ? { ...item, posterPath: null } : item;
  });
}

export function applyEnglishPostersToProfileOverview(
  { favoriteMovies = [], favoriteSeries = [], recentWatched = [] } = {},
  resolvedPosters,
) {
  const applyFinalPoster = (items) => applyResolvedEnglishPosterPaths(
    items,
    resolvedPosters,
    { strict: true },
  );
  return {
    favoriteMovies: applyFinalPoster(favoriteMovies),
    favoriteSeries: applyFinalPoster(favoriteSeries),
    recentWatched: applyFinalPoster(recentWatched),
  };
}

// Tope de títulos que se piden a TMDb a la vez en todo el proceso: el feed
// resuelve las portadas de hasta 50 cuentas en paralelo.
let activePosterFetches = 0;
const waitingPosterFetches = [];

async function withPosterSlot(task) {
  if (activePosterFetches < PROFILE_ENGLISH_POSTER_FETCH_CONCURRENCY) activePosterFetches += 1;
  else await new Promise((resolve) => { waitingPosterFetches.push(resolve); });
  try {
    return await task();
  } finally {
    // El hueco pasa directamente al siguiente de la cola.
    const next = waitingPosterFetches.shift();
    if (next) next();
    else activePosterFetches -= 1;
  }
}

// Pide a TMDb la portada de un título y la guarda. `undefined` si TMDb falla.
// La galería trae todos los idiomas, así que se guarda la elección de cada uno:
// cambiar de idioma no vuelve a pedir nada.
async function fetchPosterChoice(db, item) {
  const apiKey = process.env.TMDB_API_KEY;
  let data;
  try {
    // La ficha (`original_language` para la escalera) y la galería
    // `/images` SIN filtro de idioma, por separado: pedidas juntas con
    // `append_to_response=images`, TMDb las devuelve a veces filtradas
    // solo al inglés.
    const base = `https://api.themoviedb.org/3/${item.mediaType}/${item.tmdbId}`;
    const [details, images] = await Promise.all([
      fetch(`${base}?api_key=${apiKey}`, { signal: AbortSignal.timeout(8000) }),
      fetch(`${base}/images?api_key=${apiKey}`, { signal: AbortSignal.timeout(8000) }),
    ]);
    if (!details.ok || !images.ok) return undefined;
    const [payload, gallery] = await Promise.all([details.json(), images.json()]);
    const pick = (artLanguage) =>
      pickLadderPosterPath(gallery?.posters, payload?.original_language, artLanguage);
    data = { posterPath: pick(null), byLanguage: { es: pick('es'), en: pick('en') } };
  } catch {
    // Se conserva el póster de historial si TMDb no está disponible.
    return undefined;
  }

  const fetchedAt = new Date();
  const expiresAt = new Date(fetchedAt.getTime() + PROFILE_ENGLISH_POSTER_TTL_MS);
  profileEnglishPosterMemory.set(titleKey(item.mediaType, item.tmdbId), { data, expiresAt });
  await db
    .insert(tmdbCache)
    .values({
      cacheKey: profileEnglishPosterCacheKey(item.mediaType, item.tmdbId),
      data,
      fetchedAt,
      expiresAt,
    })
    .onConflictDoUpdate({
      target: tmdbCache.cacheKey,
      set: { data, fetchedAt, expiresAt },
    })
    .catch(() => {});
  return data;
}

// Títulos que ya se están pidiendo, para que otra carga simultánea espere la
// misma respuesta en vez de repetirla.
const refreshingPosters = new Map();

function refreshPosterChoice(db, item) {
  const key = titleKey(item.mediaType, item.tmdbId);
  if (!refreshingPosters.has(key)) {
    refreshingPosters.set(key, withPosterSlot(() => fetchPosterChoice(db, item))
      .catch(() => undefined)
      .finally(() => refreshingPosters.delete(key)));
  }
  return refreshingPosters.get(key);
}

// Portada guardada para ese idioma. `undefined` si no se decidió ninguna (filas
// anteriores al selector de idioma); null si se decidió que no hay.
function savedPosterPath(data, artLanguage) {
  return artLanguage ? data?.byLanguage?.[artLanguage] : data?.posterPath;
}

// `artLanguage` ('es' | 'en'): idioma de portadas de quien mira
// (viewerArtLanguage); sin él, el orden de siempre.
export async function resolveEnglishPosterPaths(
  db,
  items,
  { artLanguage = null, maxWaitMs = POSTER_LANGUAGE_MAX_WAIT_MS } = {},
) {
  const entries = [...new Map(
    (items || [])
      .filter((item) => Number(item?.tmdbId) && ['movie', 'tv'].includes(item?.mediaType))
      .map((item) => [titleKey(item.mediaType, item.tmdbId), item]),
  ).values()];
  if (!entries.length) return new Map();

  const now = new Date();
  const resolved = new Map();
  // Portadas que valen mientras llega la buena: caducadas o de otro idioma.
  const expired = new Map();
  const otherLanguage = new Map();
  const read = (key, data, expiresAt) => {
    const posterPath = savedPosterPath(data, artLanguage);
    if (expiresAt > now && posterPath !== undefined) {
      resolved.set(key, posterPath);
      return;
    }
    // Una portada caducada sigue valiendo; un «no hay portada», no.
    if (posterPath) expired.set(key, posterPath);
    else if (posterPath === undefined && data?.posterPath) otherLanguage.set(key, data.posterPath);
  };

  const keyByCacheKey = new Map();
  for (const item of entries) {
    const key = titleKey(item.mediaType, item.tmdbId);
    keyByCacheKey.set(profileEnglishPosterCacheKey(item.mediaType, item.tmdbId), key);
    const memory = profileEnglishPosterMemory.get(key);
    if (memory?.expiresAt > now) read(key, memory.data, memory.expiresAt);
  }

  try {
    const cachedRows = await db
      .select({ cacheKey: tmdbCache.cacheKey, data: tmdbCache.data, expiresAt: tmdbCache.expiresAt })
      .from(tmdbCache)
      .where(inArray(tmdbCache.cacheKey, [...keyByCacheKey.keys()]));
    for (const row of cachedRows) {
      const key = keyByCacheKey.get(row.cacheKey);
      const expiresAt = new Date(row.expiresAt);
      const hasPosterDecision = Object.hasOwn(row?.data || {}, 'posterPath');
      if (!key || resolved.has(key) || Number.isNaN(expiresAt.getTime()) || !hasPosterDecision) continue;
      read(key, row.data, expiresAt);
      if (expiresAt > now) profileEnglishPosterMemory.set(key, { data: row.data, expiresAt });
    }
  } catch {
    // La caché es una optimización: un fallo de lectura no bloquea el perfil.
  }

  const unresolved = entries.filter((item) => !resolved.has(titleKey(item.mediaType, item.tmdbId)));
  for (const [key, posterPath] of [...otherLanguage, ...expired]) {
    if (!resolved.has(key)) resolved.set(key, posterPath);
  }
  if (!process.env.TMDB_API_KEY) return resolved;

  // Las caducadas ya van en la respuesta: esperar a TMDb por ellas retrasaba el
  // Perfil hasta 1,7 s. Se espera por los títulos sin portada guardada y, solo
  // un rato, por los que la tienen de otro idioma.
  const missing = [];
  const translating = [];
  let answered = false;
  for (const item of unresolved) {
    const key = titleKey(item.mediaType, item.tmdbId);
    const request = refreshPosterChoice(db, item);
    if (expired.has(key)) continue;
    (otherLanguage.has(key) ? translating : missing).push(request.then((data) => {
      if (data !== undefined && !answered) resolved.set(key, savedPosterPath(data, artLanguage));
    }));
  }
  if (translating.length) {
    let timer;
    const limit = new Promise((resolve) => { timer = setTimeout(resolve, maxWaitMs); });
    await Promise.race([Promise.all(translating), limit]);
    clearTimeout(timer);
  }
  await Promise.all(missing);
  answered = true;
  return resolved;
}

// ¿Puede `followerId` seguir a `followingId`? No a uno mismo, ambos requeridos.
export function canFollow(followerId, followingId) {
  return Boolean(followerId) && Boolean(followingId) && followerId !== followingId;
}

// Histograma de puntuaciones en 10 barras (1..10) al estilo del panel de stats.
// Cada nota real (1-10) se redondea a su entero más cercano y se acota a [1,10].
export function buildRatingHistogram(ratingValues) {
  const buckets = Array.from({ length: 10 }, () => 0);
  for (const raw of Array.isArray(ratingValues) ? ratingValues : []) {
    const value = Number(raw);
    // Solo cuentan notas reales (1-10). Un 0/null/NaN o algo fuera de rango NO
    // se acota dentro de un cubo: se ignora, para no inflar la primera barra.
    if (!Number.isFinite(value) || value < 1 || value > 10) continue;
    const idx = Math.round(value) - 1;
    buckets[idx] += 1;
  }
  return buckets;
}

// Deduplica filas de historial (ya ordenadas por watchedAt desc) por título,
// conservando la primera aparición (la más reciente), hasta `limit`.
export function dedupeRecentWatched(rows, limit = RECENT_WATCHED_LIMIT) {
  const seen = new Set();
  const out = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    if (row?.tmdbId == null || !row?.mediaType) continue;
    const key = titleKey(row.mediaType, row.tmdbId);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
    if (out.length >= limit) break;
  }
  return out;
}

// «Marcar serie» crea una fila de historial por episodio para conservar el
// progreso. Todas comparten activityGroup y se leen como una única actividad.
export function collapseGroupedWatchActivity(rows) {
  const singles = [];
  const grouped = new Map();

  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row?.activityGroup) {
      singles.push(row);
      continue;
    }
    if (!grouped.has(row.activityGroup)) {
      grouped.set(row.activityGroup, {
        ...row,
        season: null,
        episode: null,
        completedShow: true,
      });
    }
  }

  return [...singles, ...grouped.values()];
}

// Valida y normaliza la selección curada de favoritos del perfil: descarta
// entradas mal formadas, deduplica por título, recorta a `max` y reasigna
// `position` 0..n según el orden recibido. Cuando se recibe `mediaType`, la
// selección queda limitada a esa fila (películas o series).
export function normalizeProfileFavorites(items, max = PROFILE_FAVORITES_MAX, mediaType = null) {
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(items) ? items : []) {
    const tmdbId = Number(raw?.tmdbId);
    if (!Number.isInteger(tmdbId) || tmdbId <= 0) continue;
    const itemMediaType = raw?.mediaType;
    if (itemMediaType !== 'movie' && itemMediaType !== 'tv') continue;
    if (mediaType && itemMediaType !== mediaType) continue;
    const key = titleKey(itemMediaType, tmdbId);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      tmdbId,
      mediaType: itemMediaType,
      title: typeof raw.title === 'string' ? raw.title.slice(0, 512) : null,
      posterPath:
        typeof raw.posterPath === 'string' && raw.posterPath.startsWith('/')
          ? raw.posterPath
          : null,
      position: out.length,
    });
    if (out.length >= max) break;
  }
  return out;
}

// Cuenta series realmente terminadas usando el mismo criterio que la página
// Completadas: todos los episodios emitidos conocidos deben tener al menos un
// visionado. Los rewatches se contabilizan como plays adicionales, no como
// nuevas series completadas.

function publicMonthLabel(date) {
  return new Intl.DateTimeFormat('es-ES', { month: 'short' })
    .format(date)
    .replace('.', '');
}

function ratingDistribution(values) {
  const distribution = {};
  for (const raw of values || []) {
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 1 || value > 10) continue;
    const key = String(Math.round(value * 2) / 2).replace(/\.0$/, '');
    distribution[key] = (distribution[key] || 0) + 1;
  }
  return distribution;
}

// Solo los géneros de cada ficha: la ficha entera (créditos, vídeos…) son
// decenas de MB para un historial largo.
export async function getGenresByCacheKey(db, cacheKeys) {
  if (!cacheKeys.length) return new Map();
  const rows = await db
    .select({ cacheKey: tmdbCache.cacheKey, genres: sql`${tmdbCache.data}->'genres'` })
    .from(tmdbCache)
    .where(inArray(tmdbCache.cacheKey, cacheKeys));
  return new Map(rows.map(({ cacheKey, genres }) => [cacheKey, { genres }]));
}

// Métricas públicas ya agregadas. El perfil social nunca recibe eventos de
// visionado individuales: solo los conjuntos necesarios para las gráficas.
async function buildPublicProfileAnalytics(db, targetId, ratingValues) {
  const history = await db
    .select({
      tmdbId: watchHistory.tmdbId,
      mediaType: watchHistory.mediaType,
      season: watchHistory.season,
      episode: watchHistory.episode,
      watchedAt: watchHistory.watchedAt,
      runtimeMins: watchHistory.runtimeMins,
    })
    .from(watchHistory)
    .where(eq(watchHistory.userId, targetId))
    .orderBy(desc(watchHistory.watchedAt))
    .limit(PROFILE_ANALYTICS_HISTORY_LIMIT);

  const cacheKeys = [...new Set(history.flatMap((row) => mediaCacheKeys(row.mediaType, row.tmdbId)))];
  const metadata = await getGenresByCacheKey(db, cacheKeys);

  const now = new Date();
  const months = new Map();
  for (let index = 11; index >= 0; index -= 1) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - index, 1));
    const key = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
    months.set(key, { date: key, label: publicMonthLabel(date), movies: 0, episodes: 0, total: 0 });
  }

  const dayOfWeek = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'].map((name) => ({ name, value: 0 }));
  const hourOfDay = Array.from({ length: 24 }, (_, hour) => ({ name: `${hour}h`, value: 0 }));
  const dayKeys = new Set();
  const genreCounts = {};
  const watchedShows = new Set();
  const currentMonthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const thisMonth = { movies: 0, episodes: 0, total: 0, minutes: 0 };
  let movieMinutes = 0;
  let episodeMinutes = 0;

  for (const row of history) {
    const watchedAt = new Date(row.watchedAt);
    if (Number.isNaN(watchedAt.getTime()) || watchedAt > now) continue;

    const key = `${watchedAt.getUTCFullYear()}-${String(watchedAt.getUTCMonth() + 1).padStart(2, '0')}`;
    const month = months.get(key);
    if (month) {
      if (row.mediaType === 'movie') month.movies += 1;
      else month.episodes += 1;
      month.total += 1;
    }
    dayOfWeek[watchedAt.getUTCDay()].value += 1;
    hourOfDay[watchedAt.getUTCHours()].value += 1;
    dayKeys.add(`${watchedAt.getUTCFullYear()}-${String(watchedAt.getUTCMonth() + 1).padStart(2, '0')}-${String(watchedAt.getUTCDate()).padStart(2, '0')}`);

    const fallbackRuntime = row.mediaType === 'movie'
      ? DEFAULT_MOVIE_RUNTIME_MINS
      : row.season != null && row.episode != null
        ? DEFAULT_EPISODE_RUNTIME_MINS
        : 0;
    const runtime = Math.max(0, Number(row.runtimeMins || fallbackRuntime));
    if (row.mediaType === 'movie') movieMinutes += runtime;
    else {
      episodeMinutes += runtime;
      watchedShows.add(row.tmdbId);
    }
    if (key === currentMonthKey) {
      if (row.mediaType === 'movie') thisMonth.movies += 1;
      else thisMonth.episodes += 1;
      thisMonth.total += 1;
      thisMonth.minutes += runtime;
    }

    const cached = metadata.get(`tmdb:${row.mediaType === 'movie' ? 'movie' : 'tv'}:${row.tmdbId}`)
      || metadata.get(`${row.mediaType === 'movie' ? 'movie' : 'tv'}:${row.tmdbId}`)
      || {};
    for (const genre of Array.isArray(cached.genres) ? cached.genres : []) {
      const name = typeof genre === 'string' ? genre : genre?.name;
      if (name) genreCounts[name] = (genreCounts[name] || 0) + 1;
    }
  }

  const sortedDays = [...dayKeys].sort();
  let bestStreak = 0;
  let currentRun = 0;
  let previous = null;
  for (const key of sortedDays) {
    const time = new Date(`${key}T12:00:00Z`).getTime();
    currentRun = previous != null && time - previous === 86400000 ? currentRun + 1 : 1;
    bestStreak = Math.max(bestStreak, currentRun);
    previous = time;
  }
  const dateKey = (date) => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
  const streakCursor = new Date(now);
  if (!dayKeys.has(dateKey(streakCursor))) streakCursor.setUTCDate(streakCursor.getUTCDate() - 1);
  let currentStreak = 0;
  while (dayKeys.has(dateKey(streakCursor))) {
    currentStreak += 1;
    streakCursor.setUTCDate(streakCursor.getUTCDate() - 1);
  }

  const ratings = ratingDistribution(ratingValues);
  const totalRatings = Object.values(ratings).reduce((sum, value) => sum + value, 0);
  const averageRating = totalRatings
    ? Object.entries(ratings).reduce((sum, [score, amount]) => sum + Number(score) * amount, 0) / totalRatings
    : null;
  const monthlyActivity = [...months.values()];
  const topDay = dayOfWeek.reduce((best, item) => item.value > (best?.value || 0) ? item : best, null);
  const peakHour = hourOfDay.reduce((best, item) => item.value > (best?.value || 0) ? item : best, null);
  const genres = Object.entries(genreCounts)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);
  const bestMonth = monthlyActivity.reduce((best, item) => item.total > (best?.total || 0) ? item : best, null);
  const totalActivity = monthlyActivity.reduce((sum, item) => sum + item.total, 0);

  return {
    totalMinutes: movieMinutes + episodeMinutes,
    shows: watchedShows.size,
    formattedTotalTime: `${Math.floor((movieMinutes + episodeMinutes) / 60)}h ${(movieMinutes + episodeMinutes) % 60}m`,
    thisMonth,
    monthlyActivity,
    timeDistribution: [
      { name: 'Películas', value: movieMinutes, color: '#3b82f6' },
      { name: 'Series', value: episodeMinutes, color: '#a855f7' },
    ],
    dayOfWeek,
    hourOfDay,
    genres,
    ratings: Object.entries(ratings)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => Number(a.name) - Number(b.name)),
    insights: {
      currentStreak,
      bestStreak,
      averageRating,
      topGenre: genres[0] || null,
      topDay: topDay?.value ? topDay : null,
      peakHour: peakHour?.value ? peakHour : null,
      bestMonth: bestMonth?.total ? bestMonth : null,
      weeklyAverage: totalActivity ? Math.round((totalActivity / 52) * 10) / 10 : 0,
    },
  };
}

// ─────────────────────────────────────────────
// DB HELPERS
// ─────────────────────────────────────────────

const PUBLIC_USER_COLUMNS = {
  id: users.id,
  username: users.username,
  displayName: users.displayName,
  avatarUrl: users.avatarUrl,
  bio: users.bio,
  createdAt: users.createdAt,
  // Solo para calcular la insignia de plan (publicPlanBadge); no se envían.
  plan: users.plan,
  planExpiresAt: users.planExpiresAt,
};

// Resuelve un usuario por username (case-insensitive) a sus columnas públicas.
export async function findUserByUsername(db, username) {
  if (!username) return null;
  const [row] = await db
    .select(PUBLIC_USER_COLUMNS)
    .from(users)
    .where(and(eq(sql`lower(${users.username})`, String(username).toLowerCase()), eq(users.isActive, true)))
    .limit(1);
  return row || null;
}

// ¿`viewerId` sigue a `targetId`?
export async function isFollowing(db, viewerId, targetId) {
  if (!viewerId || !targetId || viewerId === targetId) return false;
  const [row] = await db
    .select({ id: follows.id })
    .from(follows)
    .where(and(eq(follows.followerId, viewerId), eq(follows.followingId, targetId)))
    .limit(1);
  return Boolean(row);
}

// Agrega el perfil público de `targetUserId` visto por `viewerId` (opcional).
// `artLanguage`: idioma de portadas de quien mira (viewerArtLanguage).
export async function buildUserProfile(db, targetUser, viewerId = null, { artLanguage = null } = {}) {
  const targetId = targetUser.id;
  const yearStart = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1));

  const [
    filmsRows,
    thisYearRows,
    episodesRows,
    completedShows,
    followersRows,
    followingRows,
    totalRatingsRows,
    favoriteRows,
    recentRows,
    ratingValueRows,
    pendingPreviewRows,
    followingPreviewRows,
    followingState,
    sectionCounts,
    sectionHighlights,
  ] = await Promise.all([
    // Películas vistas (títulos de película únicos).
    db
      .select({ n: sql`COUNT(DISTINCT ${watchHistory.tmdbId})`.mapWith(Number) })
      .from(watchHistory)
      .where(and(eq(watchHistory.userId, targetId), eq(watchHistory.mediaType, 'movie'))),
    // Películas vistas este año.
    db
      .select({ n: sql`COUNT(DISTINCT ${watchHistory.tmdbId})`.mapWith(Number) })
      .from(watchHistory)
      .where(
        and(
          eq(watchHistory.userId, targetId),
          eq(watchHistory.mediaType, 'movie'),
          gte(watchHistory.watchedAt, yearStart),
        ),
      ),
    // Episodios de serie vistos.
    db
      .select({ n: count() })
      .from(watchHistory)
      .where(
        and(
          eq(watchHistory.userId, targetId),
          eq(watchHistory.mediaType, 'tv'),
          isNotNull(watchHistory.season),
          isNotNull(watchHistory.episode),
        ),
      ),
    // Series completadas: comparte el criterio de progreso de /completed.
    getCompletedShowsCount(db, targetId),
    db.select({ n: count() }).from(follows).where(eq(follows.followingId, targetId)),
    db.select({ n: count() }).from(follows).where(eq(follows.followerId, targetId)),
    db.select({ n: count() }).from(userRatings).where(eq(userRatings.userId, targetId)),
    // Favoritos curados (≤5 películas y ≤5 series, por posición).
    db
      .select()
      .from(profileFavorites)
      .where(eq(profileFavorites.userId, targetId))
      .orderBy(profileFavorites.position)
      .limit(PROFILE_FAVORITES_TOTAL_MAX),
    // Historial reciente (se deduplica por título después).
    db
      .select()
      .from(watchHistory)
      .where(eq(watchHistory.userId, targetId))
      .orderBy(desc(watchHistory.watchedAt))
      .limit(RECENT_WATCHED_SCAN),
    // Notas para el histograma.
    db.select({ rating: userRatings.rating }).from(userRatings).where(eq(userRatings.userId, targetId)),
    // Últimos títulos añadidos a Pendientes para la vista previa lateral.
    db
      .select({
        tmdbId: watchlist.tmdbId,
        mediaType: watchlist.mediaType,
        title: watchlist.title,
        posterPath: watchlist.posterPath,
        addedAt: watchlist.addedAt,
      })
      .from(watchlist)
      .where(eq(watchlist.userId, targetId))
      .orderBy(desc(watchlist.addedAt))
      .limit(WATCHLIST_PREVIEW_LIMIT),
    // Avatares de "siguiendo" para la tira del perfil.
    db
      .select({
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
      })
      .from(follows)
      .innerJoin(users, eq(users.id, follows.followingId))
      .where(eq(follows.followerId, targetId))
      .orderBy(desc(follows.createdAt))
      .limit(FOLLOWING_PREVIEW_LIMIT),
    isFollowing(db, viewerId, targetId),
    // Conteos de las secciones (Phase 2) para la barra de pestañas.
    buildSectionCounts(db, targetId, { includePrivateLists: Boolean(viewerId && viewerId === targetId) }),
    // Segundo dato de las tarjetas de cabecera de cada sección.
    buildSectionHighlights(db, targetId, new Date(), {
      includePrivateLists: Boolean(viewerId && viewerId === targetId),
    }),
  ]);

  const recentWatched = dedupeRecentWatched(recentRows, RECENT_WATCHED_LIMIT);
  // El nivel se calcula (o se lee de su caché) aquí para que la cabecera del
  // perfil llegue completa. Si algo falla, el perfil se sirve sin insignia: el
  // XP nunca debe tumbar la página.
  const levelSummary = await getLevelState(db, targetId)
    .then((state) => ({
      xp: state.xp,
      level: state.level,
      tier: state.tier,
      percent: state.progress.percent,
      xpToNextLevel: state.progress.xpToNextLevel,
      isMax: state.progress.isMax,
      achievementsUnlocked: state.achievements.unlockedCount,
      achievementsTotal: state.achievements.total,
      streak: state.streaks.current,
    }))
    .catch(() => null);
  const analytics = await buildPublicProfileAnalytics(
    db,
    targetId,
    ratingValueRows.map((row) => row.rating),
  );

  // Notas del usuario para los títulos vistos recientemente.
  let ratingByKey = new Map();
  if (recentWatched.length) {
    const ids = [...new Set(recentWatched.map((r) => Number(r.tmdbId)))];
    const ratingRows = await db
      .select({
        tmdbId: userRatings.tmdbId,
        mediaType: userRatings.mediaType,
        rating: userRatings.rating,
      })
      .from(userRatings)
      .where(
        and(
          eq(userRatings.userId, targetId),
          inArray(userRatings.tmdbId, ids),
          inArray(userRatings.mediaType, ['movie', 'tv']),
        ),
      );
    ratingByKey = new Map(
      ratingRows.map((r) => [titleKey(r.mediaType, r.tmdbId), Number(r.rating)]),
    );
  }

  // "Últimos visionados" del perfil: mismo problema de póster ausente que la
  // pestaña Visionados → se rellena desde otras tablas / TMDb.
  const recentWatchedItems = recentWatched.map((r) => ({
    tmdbId: r.tmdbId,
    mediaType: r.mediaType,
    title: r.title,
    posterPath: r.posterPath,
    watchedAt: r.watchedAt,
    rating: ratingByKey.get(titleKey(r.mediaType, r.tmdbId)) ?? null,
  }));
  await fillMissingPosters(db, targetId, recentWatchedItems);

  const pendingPreview = pendingPreviewRows.map((item) => ({
    tmdbId: item.tmdbId,
    mediaType: item.mediaType,
    title: item.title,
    posterPath: item.posterPath,
    addedAt: item.addedAt,
  }));
  await fillMissingPosters(db, targetId, pendingPreview);

  const serializeProfileFavorite = (favorite) => ({
    tmdbId: favorite.tmdbId,
    mediaType: favorite.mediaType,
    title: favorite.title,
    posterPath: favorite.posterPath,
  });
  const favoriteMovies = normalizeProfileFavorites(
    favoriteRows.filter((favorite) => favorite.mediaType === 'movie'),
    PROFILE_FAVORITES_MAX,
    'movie',
  ).map(serializeProfileFavorite);
  const favoriteSeries = normalizeProfileFavorites(
    favoriteRows.filter((favorite) => favorite.mediaType === 'tv'),
    PROFILE_FAVORITES_MAX,
    'tv',
  ).map(serializeProfileFavorite);
  // La portada que consume la cabecera de Perfil debe llegar ya decidida desde
  // la API. Si se envía primero el posterPath persistido y el cliente consulta
  // /images después, se llega a pintar la portada española antes de sustituirla
  // por la inglesa. Resolver las tres filas juntas aprovecha la caché compartida
  // y permite que el primer frame visible contenga únicamente el artwork final.
  const profileEnglishPosters = await resolveEnglishPosterPaths(db, [
    ...favoriteMovies,
    ...favoriteSeries,
    ...recentWatchedItems,
  ], { artLanguage });
  const {
    favoriteMovies: resolvedFavoriteMovies,
    favoriteSeries: resolvedFavoriteSeries,
    recentWatched: resolvedRecentWatched,
  } = applyEnglishPostersToProfileOverview(
    { favoriteMovies, favoriteSeries, recentWatched: recentWatchedItems },
    profileEnglishPosters,
  );

  return {
    user: {
      id: targetUser.id,
      username: targetUser.username,
      displayName: targetUser.displayName || targetUser.username,
      avatarUrl: targetUser.avatarUrl || null,
      bio: targetUser.bio || null,
      memberSince: targetUser.createdAt || null,
      plan: publicPlanBadge(targetUser),
    },
    isSelf: Boolean(viewerId && viewerId === targetId),
    isFollowing: Boolean(followingState),
    // Nivel resumido para la cabecera: la insignia y la barra de XP se pintan en
    // el primer render, sin una segunda petición. El detalle (desglose y logros)
    // lo sirve /users/:username/level.
    level: levelSummary,
    counts: {
      films: filmsRows[0]?.n || 0,
      thisYear: thisYearRows[0]?.n || 0,
      followers: followersRows[0]?.n || 0,
      following: followingRows[0]?.n || 0,
    },
    // `favorites` se conserva para clientes anteriores; los nuevos clientes
    // consumen las dos filas explícitas para no mezclar películas y series.
    favorites: [...resolvedFavoriteMovies, ...resolvedFavoriteSeries].slice(0, PROFILE_FAVORITES_MAX),
    favoriteMovies: resolvedFavoriteMovies,
    favoriteSeries: resolvedFavoriteSeries,
    recentWatched: resolvedRecentWatched,
    pendingPreview,
    followingPreview: followingPreviewRows.map((u) => ({
      username: u.username,
      displayName: u.displayName || u.username,
      avatarUrl: u.avatarUrl || null,
    })),
    stats: {
      films: filmsRows[0]?.n || 0,
      episodes: episodesRows[0]?.n || 0,
      completedShows,
      thisYear: thisYearRows[0]?.n || 0,
      totalRatings: totalRatingsRows[0]?.n || 0,
      ratingHistogram: buildRatingHistogram(ratingValueRows.map((r) => r.rating)),
    },
    analytics,
    // Conteos por sección para las pestañas del perfil (Phase 2).
    sections: sectionCounts,
    sectionHighlights,
  };
}

// ─────────────────────────────────────────────
// SECCIONES (Phase 2): conteos + lectores paginados por usuario
// ─────────────────────────────────────────────

// Datos propios de cada sección para las tarjetas de la cabecera (el otro, el
// número de elementos, sale de `buildSectionCounts`).
export function mapSectionHighlights(raw = {}) {
  const average = (value) => (value == null ? null : Math.round(Number(value) * 10) / 10);
  return {
    reviewLikes: Number(raw.reviewLikes) || 0,
    favoritesAverage: average(raw.favoritesAverage),
    watchlistThisMonth: Number(raw.watchlistThisMonth) || 0,
    activityThisMonth: Number(raw.activityThisMonth) || 0,
    ratingsAverage: average(raw.ratingsAverage),
  };
}

export async function buildSectionHighlights(db, targetId, now = new Date(), { includePrivateLists = false } = {}) {
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  // Solo notas de título (no de temporadas ni episodios): lo que cuenta
  // la sección Puntuaciones.
  const titleRatings = and(
    eq(userRatings.userId, targetId),
    inArray(userRatings.mediaType, ['movie', 'tv']),
    isNull(userRatings.season),
    isNull(userRatings.episode),
  );
  // Redondeada en SQL con decimales exactos: en coma flotante un 8,35 salía 8,3.
  const averageRating = sql`ROUND(AVG(${userRatings.rating}::numeric), 1)`;
  const [likes, favoriteRatings, pending, ratings, activityThisMonth] = await Promise.all([
    db
      .select({ n: sql`COALESCE(SUM(${titleComments.likes}), 0)`.mapWith(Number) })
      .from(titleComments)
      .where(and(eq(titleComments.userId, targetId), eq(titleComments.source, 'native'))),
    db
      .select({ n: averageRating })
      .from(userRatings)
      .innerJoin(
        favorites,
        and(
          eq(favorites.userId, userRatings.userId),
          eq(favorites.tmdbId, userRatings.tmdbId),
          eq(favorites.mediaType, userRatings.mediaType),
        ),
      )
      .where(titleRatings),
    db
      .select({ n: count() })
      .from(watchlist)
      .where(and(eq(watchlist.userId, targetId), gte(watchlist.addedAt, monthStart))),
    db.select({ n: averageRating }).from(userRatings).where(titleRatings),
    countProfileActivity(db, targetId, { includePrivateLists, since: monthStart }),
  ]);
  return mapSectionHighlights({
    reviewLikes: likes[0]?.n,
    favoritesAverage: favoriteRatings[0]?.n,
    watchlistThisMonth: pending[0]?.n,
    ratingsAverage: ratings[0]?.n,
    activityThisMonth,
  });
}

// Actividades del perfil (las de la pestaña Actividad). Con `since`, solo las
// fechadas desde entonces: la tarjeta «Este mes».
async function countProfileActivity(db, targetId, { includePrivateLists = false, since = null } = {}) {
  const listVisibility = includePrivateLists
    ? eq(userLists.userId, targetId)
    : and(eq(userLists.userId, targetId), eq(userLists.isPublic, true));
  const during = (column, ...conditions) => and(...conditions, since ? gte(column, since) : undefined);
  const sources = await Promise.all([
    db.select({ n: count() }).from(titleComments).where(during(titleComments.createdAt, eq(titleComments.userId, targetId), eq(titleComments.source, 'native'))),
    db
      .select({
        n: sql`count(distinct coalesce(${watchHistory.activityGroup}, ${watchHistory.id}::text))`,
      })
      .from(watchHistory)
      .where(during(watchHistory.watchedAt, eq(watchHistory.userId, targetId))),
    db.select({ n: count() }).from(watchlist).where(during(watchlist.addedAt, eq(watchlist.userId, targetId))),
    db.select({ n: count() }).from(favorites).where(during(favorites.addedAt, eq(favorites.userId, targetId))),
    db.select({ n: count() }).from(userRatings).where(during(userRatings.ratedAt, eq(userRatings.userId, targetId))),
    db.select({ n: count() }).from(userLists).where(during(userLists.createdAt, listVisibility)),
    db
      .select({ n: count() })
      .from(userListItems)
      .innerJoin(userLists, eq(userLists.id, userListItems.listId))
      .where(during(
        userListItems.addedAt,
        eq(userListItems.addedBy, targetId),
        includePrivateLists ? undefined : eq(userLists.isPublic, true),
      )),
    // Me gusta: en reseñas, listas de la comunidad, colecciones y actores.
    db.select({ n: count() }).from(commentLikes).where(during(commentLikes.createdAt, eq(commentLikes.userId, targetId))),
    db.select({ n: count() }).from(listLikes).where(during(listLikes.createdAt, eq(listLikes.userId, targetId))),
    db.select({ n: count() }).from(collectionLikes).where(during(collectionLikes.createdAt, eq(collectionLikes.userId, targetId))),
    db.select({ n: count() }).from(actorLikes).where(during(actorLikes.createdAt, eq(actorLikes.userId, targetId))),
    // Seguimientos en los dos sentidos, solo con cuentas activas (como el feed).
    db
      .select({ n: count() })
      .from(follows)
      .innerJoin(users, eq(users.id, follows.followingId))
      .where(during(follows.createdAt, eq(follows.followerId, targetId), eq(users.isActive, true))),
    db
      .select({ n: count() })
      .from(follows)
      .innerJoin(users, eq(users.id, follows.followerId))
      .where(during(follows.createdAt, eq(follows.followingId, targetId), eq(users.isActive, true))),
  ]);
  return sources.reduce((total, rows) => total + Number(rows[0]?.n || 0), 0);
}

// Conteos de cada sección para la barra de pestañas.
export async function buildSectionCounts(db, targetId, { includePrivateLists = false } = {}) {
  const distinctWatched = sql`COUNT(DISTINCT (${watchHistory.mediaType} || ':' || ${watchHistory.tmdbId}))`.mapWith(Number);
  const listVisibility = includePrivateLists
    ? eq(userLists.userId, targetId)
    : and(eq(userLists.userId, targetId), eq(userLists.isPublic, true));
  const [reviews, watched, watchlistC, favoritesC, ratingsC, listsC, activity] = await Promise.all([
    db
      .select({ n: count() })
      .from(titleComments)
      .where(and(eq(titleComments.userId, targetId), eq(titleComments.source, 'native'))),
    db.select({ n: distinctWatched }).from(watchHistory).where(eq(watchHistory.userId, targetId)),
    db.select({ n: count() }).from(watchlist).where(eq(watchlist.userId, targetId)),
    db.select({ n: count() }).from(favorites).where(eq(favorites.userId, targetId)),
    // Puntuaciones a nivel título (no episodios): lo que muestra la sección.
    db
      .select({ n: count() })
      .from(userRatings)
      .where(
        and(
          eq(userRatings.userId, targetId),
          inArray(userRatings.mediaType, ['movie', 'tv']),
          isNull(userRatings.season),
          isNull(userRatings.episode),
        ),
      ),
    db
      .select({ n: count() })
      .from(userLists)
      .where(listVisibility),
    countProfileActivity(db, targetId, { includePrivateLists }),
  ]);
  return {
    reviews: reviews[0]?.n || 0,
    watched: watched[0]?.n || 0,
    watchlist: watchlistC[0]?.n || 0,
    favorites: favoritesC[0]?.n || 0,
    ratings: ratingsC[0]?.n || 0,
    lists: listsC[0]?.n || 0,
    activity,
  };
}

// Metadatos (título/póster) cacheados en las tablas del usuario para un conjunto
// de títulos. `title_comments` no cachea esos datos, así que se resuelven desde
// favorites/watch_history/user_ratings/watchlist para el mismo tmdb_id.
async function resolveTitleMetadata(db, targetId, keys) {
  const ids = [...new Set(keys.map((k) => Number(k.tmdbId)))].filter(Boolean);
  if (!ids.length) return new Map();
  const sources = [
    db.select({ tmdbId: favorites.tmdbId, mediaType: favorites.mediaType, title: favorites.title, posterPath: favorites.posterPath }).from(favorites).where(and(eq(favorites.userId, targetId), inArray(favorites.tmdbId, ids))),
    db.select({ tmdbId: watchlist.tmdbId, mediaType: watchlist.mediaType, title: watchlist.title, posterPath: watchlist.posterPath }).from(watchlist).where(and(eq(watchlist.userId, targetId), inArray(watchlist.tmdbId, ids))),
    db.select({ tmdbId: userRatings.tmdbId, mediaType: userRatings.mediaType, title: userRatings.title, posterPath: userRatings.posterPath }).from(userRatings).where(and(eq(userRatings.userId, targetId), inArray(userRatings.tmdbId, ids))),
    db.select({ tmdbId: watchHistory.tmdbId, mediaType: watchHistory.mediaType, title: watchHistory.title, posterPath: watchHistory.posterPath }).from(watchHistory).where(and(eq(watchHistory.userId, targetId), inArray(watchHistory.tmdbId, ids))),
  ];
  const results = await Promise.all(sources);
  const map = new Map();
  for (const rows of results) {
    for (const r of rows) {
      const key = titleKey(r.mediaType, r.tmdbId);
      const existing = map.get(key);
      // Prioriza la primera fuente con póster; completa título si falta.
      if (!existing) map.set(key, { title: r.title || null, posterPath: r.posterPath || null });
      else {
        if (!existing.posterPath && r.posterPath) existing.posterPath = r.posterPath;
        if (!existing.title && r.title) existing.title = r.title;
      }
    }
  }
  return map;
}

/**
 * Normaliza los títulos que se MUESTRAN al idioma del producto (es-ES).
 *
 * Las tablas del usuario guardan el título con el que llegó cada fila, y los
 * imports de Trakt/Netflix lo escribieron en inglés. Como `resolveTitleMetadata`
 * se queda con el de la primera tabla que lo tenga, una misma serie podía
 * aparecer como "House of the Dragon" (de Pendientes) aunque el historial y el
 * caché de TMDb tuvieran "La casa del dragón".
 *
 * Aquí no se toca lo almacenado: se sustituye solo lo que se envía, usando TMDb
 * en es-ES como fuente autorizada. Es el mismo planteamiento que ya se usa con el
 * artwork (`resolveEnglishPosterPaths`): decidir en la lectura, no en la escritura.
 *
 * Puro: recibe el mapa de metadatos ya resuelto. Muta y devuelve los items.
 */
export function applySpanishTitles(items, metadataByKey) {
  if (!Array.isArray(items) || !(metadataByKey instanceof Map)) return items;

  for (const item of items) {
    if (!item?.tmdbId || !item?.mediaType) continue;
    const meta = metadataFor(metadataByKey, item.mediaType, item.tmdbId);
    if (!meta) continue;
    const localized = item.mediaType === 'movie' ? meta.title : meta.name;
    // Un metadato sin título localizado no debe vaciar el que ya había.
    if (localized) item.title = localized;
  }
  return items;
}

// Rellena `posterPath` y `title` cuando falten en los items de un perfil.
// Los visionados (watch_history) suelen guardarse sin poster_path, así que:
//   1) se busca el póster en otras tablas del usuario (favoritos, watchlist,
//      puntuaciones…) — sin coste de red;
//   2) lo que siga sin póster se resuelve en TMDb: para 'tv' el póster de la SERIE
//      (episodios agrupados por serie), para 'movie' el de la película.
// Muta y devuelve los mismos items. No-op si todos ya tienen ambos datos.
export async function fillMissingPosters(db, targetId, items) {
  const missing = items.filter((i) => !i.posterPath || !i.title);
  if (!missing.length) return items;

  // 1) Referencia cruzada con el resto de tablas del usuario.
  const meta = await resolveTitleMetadata(db, targetId, missing);
  for (const it of missing) {
    const m = meta.get(titleKey(it.mediaType, it.tmdbId));
    if (m) {
      if (!it.posterPath && m.posterPath) it.posterPath = m.posterPath;
      if (!it.title && m.title) it.title = m.title;
    }
  }

  // 2) Lo que aún falte → metadatos de TMDb. Además del póster permite que una
  // reseña o actividad recién creada muestre el título aunque no estuviera aún
  // en otra tabla del usuario.
  const unresolved = missing.filter((i) => !i.posterPath || !i.title);
  if (unresolved.length) {
    const metadata = await getMediaMetadataMap(unresolved).catch(() => new Map());
    for (const item of unresolved) {
      const meta = metadataFor(metadata, item.mediaType, item.tmdbId);
      if (!meta) continue;
      if (!item.posterPath) item.posterPath = meta.poster_path || null;
      if (!item.title) {
        item.title = item.mediaType === 'movie'
          ? meta.title || meta.original_title || null
          : meta.name || meta.original_name || null;
      }
    }
  }

  // 3) Fallback ligero para los pósters que sigan sin resolverse.
  const stillMissing = missing.filter((i) => !i.posterPath);
  if (stillMissing.length) {
    const posters = await Promise.all(
      stillMissing.map((i) => getTitlePoster({ tmdbId: i.tmdbId, mediaType: i.mediaType })),
    );
    stillMissing.forEach((it, idx) => {
      if (posters[idx]) it.posterPath = posters[idx];
    });
  }
  return items;
}

// Reseñas nativas del usuario (+ su nota del título + título/póster best-effort).
export async function getUserReviews(db, targetId, opts = {}) {
  const { limit, offset } = pageParams(opts);
  // Inyectable únicamente para pruebas; en producción completa los datos desde
  // las tablas del usuario y, si no existen ahí, desde TMDb.
  const hydrateMissing = typeof opts.hydrateMissing === 'function'
    ? opts.hydrateMissing
    : fillMissingPosters;
  const loadTitleMetadata = typeof opts.loadTitleMetadata === 'function'
    ? opts.loadTitleMetadata
    : getMediaMetadataMap;
  const rows = await db
    .select({
      id: titleComments.id,
      tmdbId: titleComments.tmdbId,
      mediaType: titleComments.mediaType,
      body: titleComments.body,
      spoiler: titleComments.spoiler,
      likes: titleComments.likes,
      createdAt: titleComments.createdAt,
    })
    .from(titleComments)
    .where(and(eq(titleComments.userId, targetId), eq(titleComments.source, 'native')))
    // El id desempata en todas las listas por páginas: una importación deja
    // cientos de filas con la misma fecha y, sin él, Postgres las ordena de otra
    // forma en cada página (títulos repetidos en una y ausentes en otra).
    .orderBy(desc(titleComments.createdAt), desc(titleComments.id))
    .limit(limit + 1)
    .offset(offset);

  const page = packPage(rows, limit, offset);
  if (!page.items.length) return page;

  const [meta, ratingRows] = await Promise.all([
    resolveTitleMetadata(db, targetId, page.items),
    db
      .select({ tmdbId: userRatings.tmdbId, mediaType: userRatings.mediaType, rating: userRatings.rating })
      .from(userRatings)
      .where(and(eq(userRatings.userId, targetId), inArray(userRatings.tmdbId, page.items.map((r) => Number(r.tmdbId))), inArray(userRatings.mediaType, ['movie', 'tv']))),
  ]);
  const ratingByKey = new Map(ratingRows.map((r) => [titleKey(r.mediaType, r.tmdbId), Number(r.rating)]));

  page.items = page.items.map((r) => {
    const key = titleKey(r.mediaType, r.tmdbId);
    const m = meta.get(key) || {};
    return {
      id: r.id,
      tmdbId: r.tmdbId,
      mediaType: r.mediaType,
      title: m.title || null,
      posterPath: m.posterPath || null,
      body: r.body,
      spoiler: r.spoiler,
      likes: r.likes,
      createdAt: r.createdAt,
      rating: ratingByKey.get(key) ?? null,
    };
  });
  // Una reseña puede existir sin que el usuario haya añadido el título a otra
  // lista. En ese caso resolveTitleMetadata no tiene de dónde sacar el título
  // ni el póster, así que completamos ambos antes de responder al perfil.
  await hydrateMissing(db, targetId, page.items);
  // Las reseñas enseñan la portada guardada; solo se cambia si quien mira ha
  // elegido idioma.
  if (opts.artLanguage) {
    const posters = await resolveEnglishPosterPaths(db, page.items, { artLanguage: opts.artLanguage });
    for (const item of page.items) {
      item.posterPath = posters.get(titleKey(item.mediaType, item.tmdbId)) || item.posterPath;
    }
  }
  // Como en Actividad: el título guardado puede venir en inglés de los imports,
  // así que el que se muestra se normaliza a es-ES con TMDb. Best-effort: si
  // falla, se envían los títulos almacenados.
  const titleMetadata = await Promise.resolve()
    .then(() => loadTitleMetadata(page.items))
    .catch(() => new Map());
  applySpanishTitles(page.items, titleMetadata);
  return page;
}

// Genérico para watchlist/favorites (misma forma: título + póster + addedAt).
// Las entradas antiguas pueden no conservar el artwork cacheado; se completa
// antes de responder para que las vistas de Perfil no reemplacen portadas por
// tarjetas de texto al refrescar su previa lateral.
async function getSimpleTitleList(db, table, targetId, opts) {
  const { limit, offset } = pageParams(opts);
  const rows = await db
    .select({
      tmdbId: table.tmdbId,
      mediaType: table.mediaType,
      title: table.title,
      posterPath: table.posterPath,
      addedAt: table.addedAt,
    })
    .from(table)
    .where(eq(table.userId, targetId))
    .orderBy(desc(table.addedAt), desc(table.id))
    .limit(limit + 1)
    .offset(offset);
  const page = packPage(rows, limit, offset);
  await fillMissingPosters(db, targetId, page.items);
  return page;
}

export async function getUserWatchlist(db, targetId, opts = {}) {
  const page = await getSimpleTitleList(db, watchlist, targetId, opts);
  const englishPosters = await resolveEnglishPosterPaths(db, page.items, { artLanguage: opts.artLanguage });
  page.items = applyResolvedEnglishPosterPaths(
    page.items,
    englishPosters,
    { strict: true },
  );
  return page;
}

export async function getUserFavorites(db, targetId, opts = {}) {
  const page = await getSimpleTitleList(db, favorites, targetId, opts);
  const englishPosters = await resolveEnglishPosterPaths(db, page.items, { artLanguage: opts.artLanguage });
  page.items = applyResolvedEnglishPosterPaths(
    page.items,
    englishPosters,
    { strict: true },
  );
  return page;
}

// Puntuaciones a nivel título, más recientes primero.
export async function getUserRatings(db, targetId, opts = {}) {
  const { limit, offset } = pageParams(opts);
  const rows = await db
    .select({
      id: userRatings.id,
      tmdbId: userRatings.tmdbId,
      mediaType: userRatings.mediaType,
      title: userRatings.title,
      posterPath: userRatings.posterPath,
      rating: userRatings.rating,
      ratedAt: userRatings.ratedAt,
    })
    .from(userRatings)
    .where(
      and(
        eq(userRatings.userId, targetId),
        inArray(userRatings.mediaType, ['movie', 'tv']),
        isNull(userRatings.season),
        isNull(userRatings.episode),
      ),
    )
    .orderBy(desc(userRatings.ratedAt), desc(userRatings.id))
    .limit(limit + 1)
    .offset(offset);
  const page = packPage(rows, limit, offset);
  page.items = page.items.map((r) => ({ ...r, rating: Number(r.rating) }));
  const englishPosters = await resolveEnglishPosterPaths(db, page.items, { artLanguage: opts.artLanguage });
  page.items = applyResolvedEnglishPosterPaths(
    page.items,
    englishPosters,
    { strict: true },
  );
  return page;
}

// Diario: registros reales de historial, no títulos deduplicados. Así una serie
// conserva cada episodio que se ha visto; el cliente puede colapsar episodios
// consecutivos igual que Historial sin perder el detalle al desplegarlos.
// Clave de un visionado concreto: la película, o la serie con su temporada y
// episodio (un episodio visto dos veces es un rewatch; dos episodios distintos
// de la misma serie, no).
function watchKey(r) {
  return `${r.mediaType}:${Number(r.tmdbId)}:${r.season ?? ''}:${r.episode ?? ''}`;
}

// Primera vez que el usuario vio cada título (o episodio) de la página.
async function loadFirstWatchTimes(db, targetId, items) {
  const rows = await db
    .select({
      tmdbId: watchHistory.tmdbId,
      mediaType: watchHistory.mediaType,
      season: watchHistory.season,
      episode: watchHistory.episode,
      first: sql`min(${watchHistory.watchedAt})`.mapWith(watchHistory.watchedAt),
    })
    .from(watchHistory)
    .where(and(eq(watchHistory.userId, targetId), inArray(watchHistory.tmdbId, [...new Set(items.map((r) => Number(r.tmdbId)))])))
    .groupBy(watchHistory.tmdbId, watchHistory.mediaType, watchHistory.season, watchHistory.episode);
  return new Map(rows.map((r) => [watchKey(r), r.first]));
}

// Rewatch = ya se había visto ANTES de este visionado. Estrictamente antes:
// los duplicados de un import con el mismo instante no cuentan como volver a verlo.
function isRewatch(r, firstWatchByKey) {
  const first = firstWatchByKey.get(watchKey(r));
  if (!first || !r.watchedAt) return false;
  return new Date(r.watchedAt).getTime() > new Date(first).getTime();
}

export async function getUserWatched(db, targetId, opts = {}) {
  const { limit, offset } = pageParams(opts);
  // Inyectable únicamente para pruebas (como en getUserReviews).
  const loadTitleMetadata = typeof opts.loadTitleMetadata === 'function'
    ? opts.loadTitleMetadata
    : getMediaMetadataMap;
  const rows = await db
    .select({
      id: watchHistory.id,
      tmdbId: watchHistory.tmdbId,
      mediaType: watchHistory.mediaType,
      season: watchHistory.season,
      episode: watchHistory.episode,
      title: watchHistory.title,
      posterPath: watchHistory.posterPath,
      activityGroup: watchHistory.activityGroup,
      watchedAt: watchHistory.watchedAt,
    })
    .from(watchHistory)
    .where(eq(watchHistory.userId, targetId))
    // Las series completadas insertan varios episodios con la misma fecha.
    // El ID deja el orden totalmente determinado entre páginas y evita que
    // `offset` devuelva otra combinación de tarjetas en cada carga.
    .orderBy(desc(watchHistory.watchedAt), desc(watchHistory.createdAt), desc(watchHistory.id))
    .limit(limit + 1)
    .offset(offset);

  const page = packPage(rows, limit, offset);
  if (!page.items.length) return page;

  const ratingRows = await db
    .select({ tmdbId: userRatings.tmdbId, mediaType: userRatings.mediaType, rating: userRatings.rating })
    .from(userRatings)
    .where(and(eq(userRatings.userId, targetId), inArray(userRatings.tmdbId, page.items.map((r) => Number(r.tmdbId))), inArray(userRatings.mediaType, ['movie', 'tv'])));
  const ratingByKey = new Map(ratingRows.map((r) => [titleKey(r.mediaType, r.tmdbId), Number(r.rating)]));
  const firstWatchByKey = await loadFirstWatchTimes(db, targetId, page.items);

  page.items = page.items.map((r) => ({
    id: r.id,
    tmdbId: r.tmdbId,
    mediaType: r.mediaType,
    season: r.season,
    episode: r.episode,
    title: r.title,
    posterPath: r.posterPath,
    activityGroup: r.activityGroup,
    watchedAt: r.watchedAt,
    rating: ratingByKey.get(titleKey(r.mediaType, r.tmdbId)) ?? null,
    rewatch: isRewatch(r, firstWatchByKey),
  }));
  // watch_history se guarda a menudo sin póster: se resuelve aquí (serie/película).
  await fillMissingPosters(db, targetId, page.items);
  // Como en Actividad y Reseñas: el título guardado en watch_history puede venir
  // en inglés de los imports, así que el que se muestra se normaliza a es-ES con
  // TMDb. Best-effort: si falla, se envían los títulos almacenados.
  const titleMetadata = await Promise.resolve()
    .then(() => loadTitleMetadata(page.items))
    .catch(() => new Map());
  applySpanishTitles(page.items, titleMetadata);
  // Diario recibe la misma selección de portada inglesa de DetailsClient antes
  // de responder. Así la UI no necesita renderizar artwork español, placeholders
  // ni una segunda pasada visual para sustituir cada tarjeta.
  const englishPosters = await resolveEnglishPosterPaths(db, page.items, { artLanguage: opts.artLanguage });
  page.items = page.items.map((item) => ({
    ...item,
    posterPath: englishPosters.get(titleKey(item.mediaType, item.tmdbId)) || item.posterPath,
  }));
  return page;
}

// Listas PÚBLICAS del usuario, con conteo y pósters de preview.
export async function getUserLists(db, targetId, opts = {}) {
  const { limit, offset, includePrivateLists = false } = opts;
  const page = pageParams({ limit, offset });
  const listVisibility = includePrivateLists
    ? eq(userLists.userId, targetId)
    : and(eq(userLists.userId, targetId), eq(userLists.isPublic, true));
  const rows = await db
    .select({
      id: userLists.id,
      name: userLists.name,
      description: userLists.description,
      isPublic: userLists.isPublic,
      updatedAt: userLists.updatedAt,
    })
    .from(userLists)
    .where(listVisibility)
    .orderBy(desc(userLists.updatedAt), desc(userLists.id))
    .limit(page.limit + 1)
    .offset(page.offset);

  const result = packPage(rows, page.limit, page.offset);
  if (!result.items.length) return result;

  const listIds = result.items.map((l) => l.id);
  // Conteo exacto (grouped count) + pósters de preview, en paralelo. Se evita el
  // subquery correlacionado (frágil al interpolar la columna con Drizzle).
  const [countRows, previewRows] = await Promise.all([
    db
      .select({ listId: userListItems.listId, n: count() })
      .from(userListItems)
      .where(inArray(userListItems.listId, listIds))
      .groupBy(userListItems.listId),
    db
      .select({
        listId: userListItems.listId,
        posterPath: userListItems.posterPath,
        position: userListItems.position,
        addedAt: userListItems.addedAt,
      })
      .from(userListItems)
      .where(inArray(userListItems.listId, listIds))
      .orderBy(asc(userListItems.position), desc(userListItems.addedAt)),
  ]);

  const countByList = new Map(countRows.map((r) => [r.listId, r.n]));
  const previewByList = new Map();
  for (const p of previewRows) {
    if (!p.posterPath) continue;
    const arr = previewByList.get(p.listId) || [];
    if (arr.length < LIST_PREVIEW_LIMIT) arr.push(p.posterPath);
    previewByList.set(p.listId, arr);
  }

  result.items = result.items.map((l) => ({
    id: l.id,
    name: l.name,
    description: l.description || null,
    isPublic: Boolean(l.isPublic),
    itemCount: countByList.get(l.id) || 0,
    updatedAt: l.updatedAt,
    previewPosters: previewByList.get(l.id) || [],
  }));
  return result;
}

// ─── Me gusta en la actividad ───────────────────────────────────────────────
const LIKE_EXCERPT_MAX = 160;

/** Ruta de TMDb ("/a.jpg") de una URL de imagen de TMDb, o null. */
export function tmdbImagePath(url) {
  const match = String(url || '').match(/image\.tmdb\.org\/t\/p\/[^/]+(\/[^/?#]+)$/);
  return match ? match[1] : null;
}

/** Fragmento de una reseña para la actividad (nunca el texto con spoilers). */
export function likeExcerpt(body, spoiler) {
  if (spoiler) return null;
  const text = String(body || '').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return text.length > LIKE_EXCERPT_MAX ? `${text.slice(0, LIKE_EXCERPT_MAX - 1).trimEnd()}…` : text;
}

/** Me gusta en una reseña → evento de actividad (con la ficha de la reseña). */
export function mapReviewLikeEvent(row) {
  return {
    id: `like-review:${row.id}`,
    type: 'like_review',
    commentId: row.commentId,
    tmdbId: row.tmdbId,
    mediaType: row.mediaType,
    title: null,
    posterPath: null,
    excerpt: likeExcerpt(row.body, row.spoiler),
    spoiler: Boolean(row.spoiler),
    // Solo las reseñas de la app enlazan a un perfil de aquí; las de Trakt
    // llevan el nombre de su autor en Trakt.
    reviewAuthor: {
      name: row.authorName || row.authorUsername || null,
      username: row.authorSource === 'native' ? row.authorUsername || null : null,
    },
    createdAt: row.createdAt,
  };
}

/** Me gusta en una lista de la comunidad → evento de actividad. */
export function mapListLikeEvent(row) {
  const posters = Array.isArray(row.previewPosters) ? row.previewPosters : [];
  return {
    id: `like-list:${row.id}`,
    type: 'like_list',
    listId: row.listId,
    name: row.name || null,
    posterPath: posters.map(tmdbImagePath).find(Boolean) || null,
    listOwner: {
      name: row.ownerName || row.ownerUsername || null,
      username: row.listSource === 'user' ? row.ownerUsername || null : null,
    },
    createdAt: row.createdAt,
  };
}

/** Nombre y póster de las colecciones con me gusta de la página (best-effort). */
async function hydrateCollectionLikes(db, items) {
  const pending = items.filter((item) => item.type === 'like_collection');
  if (!pending.length) return;
  const ids = [...new Set(pending.map((item) => item.collectionId))];
  const collections = new Map(
    await Promise.all(ids.map(async (id) => [id, await getTmdbCollection(db, id).catch(() => null)])),
  );
  for (const item of pending) {
    const collection = collections.get(item.collectionId);
    item.name = collection?.name || null;
    item.posterPath = collection?.poster_path || null;
  }
}

/** Nombre y foto de los actores con me gusta de la página (best-effort). */
async function hydrateActorLikes(db, items) {
  const pending = items.filter((item) => item.type === 'like_actor');
  if (!pending.length) return;
  const ids = [...new Set(pending.map((item) => item.personId))];
  const people = new Map(
    await Promise.all(ids.map(async (id) => [id, await getTmdbPerson(db, id).catch(() => null)])),
  );
  for (const item of pending) {
    const person = people.get(item.personId);
    item.name = person?.name || null;
    item.posterPath = person?.profile_path || null;
  }
}

// Títulos de cabeza de cada lista para su portada en la vista «Lista con
// backdrop» de la Actividad (Perfil y Social): la misma estantería de pósters
// que el modo backdrop de su página de detalles, que usa sus 48 primeros.
export const ACTIVITY_LIST_PREVIEW_ITEMS = 48;

/** id de la lista de una acción: la lista creada ("list:<id>") o la del me gusta. */
export function activityListRef(item) {
  if (item?.type === 'list') {
    const id = String(item.id || '').split('list:').pop();
    return id ? { source: 'user', id } : null;
  }
  if (item?.type === 'like_list' && item.listId) return { source: 'community', id: String(item.listId) };
  return null;
}

/**
 * Reparte las filas (ya ordenadas por lista y posición) entre las acciones de
 * lista: `previewItems` = sus primeros títulos `{ tmdbId, mediaType, posterPath }`.
 */
export function applyListPreviewItems(items, rowsBySource, limit = ACTIVITY_LIST_PREVIEW_ITEMS) {
  const grouped = { user: new Map(), community: new Map() };
  for (const source of ['user', 'community']) {
    for (const row of rowsBySource?.[source] || []) {
      const key = String(row.listId);
      const list = grouped[source].get(key) || [];
      if (list.length >= limit) continue;
      list.push({ tmdbId: Number(row.tmdbId), mediaType: row.mediaType, posterPath: row.posterPath || null });
      grouped[source].set(key, list);
    }
  }
  for (const item of items || []) {
    const ref = activityListRef(item);
    if (ref) item.previewItems = grouped[ref.source].get(ref.id) || [];
  }
}

async function readListHeads(db, table, ids, limit) {
  if (!ids.length) return [];
  const ranked = db
    .select({
      listId: table.listId,
      tmdbId: table.tmdbId,
      mediaType: table.mediaType,
      posterPath: table.posterPath,
      position: table.position,
      rank: sql`row_number() over (partition by ${table.listId} order by ${table.position} asc, ${table.addedAt} desc)`.as('rank'),
    })
    .from(table)
    .where(inArray(table.listId, ids))
    .as('ranked');
  return db
    .select()
    .from(ranked)
    .where(sql`${ranked.rank} <= ${limit}`)
    .orderBy(asc(ranked.listId), asc(ranked.rank));
}

async function hydrateListPreviewItems(db, items) {
  const refs = (items || []).map(activityListRef).filter(Boolean);
  if (!refs.length) return;
  const idsOf = (source) => [...new Set(refs.filter((ref) => ref.source === source).map((ref) => ref.id))];
  try {
    const [user, community] = await Promise.all([
      readListHeads(db, userListItems, idsOf('user'), ACTIVITY_LIST_PREVIEW_ITEMS),
      readListHeads(db, communityListItems, idsOf('community'), ACTIVITY_LIST_PREVIEW_ITEMS),
    ]);
    applyListPreviewItems(items, { user, community });
  } catch {
    // Best-effort: sin títulos la fila enseña el póster de la lista.
  }
}

const FOLLOW_USER_FIELDS = {
  userId: users.id,
  username: users.username,
  displayName: users.displayName,
  avatarUrl: users.avatarUrl,
};

// Seguimiento en la actividad: `follow` (la cuenta empezó a seguir a
// `targetUser`) o `follower` (`targetUser` empezó a seguir a la cuenta).
function mapFollowEvent(row, type) {
  return {
    id: `${type}:${row.followId}`,
    type,
    targetUser: {
      id: row.userId,
      username: row.username,
      displayName: row.displayName || row.username,
      avatarUrl: row.avatarUrl || null,
    },
    createdAt: row.createdAt,
  };
}

// Actividad pública del perfil. Se deriva de los registros ya persistidos en vez
// de duplicarlos en otra tabla: así incluye también la actividad anterior a esta
// vista y siempre refleja el estado real de cada sección.
export async function getUserActivity(db, targetId, opts = {}) {
  const { limit, offset } = pageParams(opts);
  // Cada fuente se consulta hasta el punto que necesita la página. El tope evita
  // que una URL manipulada convierta el feed en una consulta desproporcionada.
  const sourceLimit = Math.min(1000, Math.max(limit + offset + 1, limit + 1));

  const [
    reviewRows,
    watchedRows,
    watchlistRows,
    favoriteRows,
    ratingRows,
    listRows,
    listItemRows,
    reviewLikeRows,
    listLikeRows,
    collectionLikeRows,
    actorLikeRows,
    followingRows,
    followerRows,
  ] = await Promise.all([
    db
      .select({
        id: titleComments.id,
        tmdbId: titleComments.tmdbId,
        mediaType: titleComments.mediaType,
        body: titleComments.body,
        spoiler: titleComments.spoiler,
        createdAt: titleComments.createdAt,
      })
      .from(titleComments)
      .where(and(eq(titleComments.userId, targetId), eq(titleComments.source, 'native')))
      .orderBy(desc(titleComments.createdAt))
      .limit(sourceLimit),
    db
      .select({
        id: watchHistory.id,
        tmdbId: watchHistory.tmdbId,
        mediaType: watchHistory.mediaType,
        season: watchHistory.season,
        episode: watchHistory.episode,
        title: watchHistory.title,
        posterPath: watchHistory.posterPath,
        activityGroup: watchHistory.activityGroup,
        createdAt: watchHistory.watchedAt,
      })
      .from(watchHistory)
      .where(eq(watchHistory.userId, targetId))
      .orderBy(desc(watchHistory.watchedAt))
      .limit(sourceLimit),
    db
      .select({
        id: watchlist.id,
        tmdbId: watchlist.tmdbId,
        mediaType: watchlist.mediaType,
        title: watchlist.title,
        posterPath: watchlist.posterPath,
        createdAt: watchlist.addedAt,
      })
      .from(watchlist)
      .where(eq(watchlist.userId, targetId))
      .orderBy(desc(watchlist.addedAt))
      .limit(sourceLimit),
    db
      .select({
        id: favorites.id,
        tmdbId: favorites.tmdbId,
        mediaType: favorites.mediaType,
        title: favorites.title,
        posterPath: favorites.posterPath,
        createdAt: favorites.addedAt,
      })
      .from(favorites)
      .where(eq(favorites.userId, targetId))
      .orderBy(desc(favorites.addedAt))
      .limit(sourceLimit),
    db
      .select({
        id: userRatings.id,
        tmdbId: userRatings.tmdbId,
        mediaType: userRatings.mediaType,
        season: userRatings.season,
        episode: userRatings.episode,
        title: userRatings.title,
        posterPath: userRatings.posterPath,
        rating: userRatings.rating,
        createdAt: userRatings.ratedAt,
      })
      .from(userRatings)
      .where(eq(userRatings.userId, targetId))
      .orderBy(desc(userRatings.ratedAt))
      .limit(sourceLimit),
    db
      .select({ id: userLists.id, name: userLists.name, createdAt: userLists.createdAt })
      .from(userLists)
      .where(and(eq(userLists.userId, targetId), eq(userLists.isPublic, true)))
      .orderBy(desc(userLists.createdAt))
      .limit(sourceLimit),
    db
      .select({
        id: userListItems.id,
        tmdbId: userListItems.tmdbId,
        mediaType: userListItems.mediaType,
        title: userListItems.title,
        posterPath: userListItems.posterPath,
        listId: userLists.id,
        listName: userLists.name,
        createdAt: userListItems.addedAt,
      })
      .from(userListItems)
      .innerJoin(userLists, eq(userLists.id, userListItems.listId))
      // Quien lo añadió, no el dueño: la lista puede ser colaborativa.
      .where(and(eq(userListItems.addedBy, targetId), eq(userLists.isPublic, true)))
      .orderBy(desc(userListItems.addedAt))
      .limit(sourceLimit),
    // Me gusta en reseñas (de la app o de Trakt) de una ficha: el título se
    // hidrata como el resto de eventos con título.
    db
      .select({
        id: commentLikes.id,
        commentId: titleComments.id,
        tmdbId: titleComments.tmdbId,
        mediaType: titleComments.mediaType,
        body: titleComments.body,
        spoiler: titleComments.spoiler,
        authorName: titleComments.authorName,
        authorUsername: titleComments.authorUsername,
        authorSource: titleComments.source,
        createdAt: commentLikes.createdAt,
      })
      .from(commentLikes)
      .innerJoin(titleComments, eq(titleComments.id, commentLikes.commentId))
      .where(eq(commentLikes.userId, targetId))
      .orderBy(desc(commentLikes.createdAt))
      .limit(sourceLimit),
    // Me gusta en listas de la comunidad (de Trakt o de otros miembros).
    db
      .select({
        id: listLikes.id,
        listId: communityLists.id,
        name: communityLists.name,
        ownerName: communityLists.ownerName,
        ownerUsername: communityLists.ownerUsername,
        listSource: communityLists.source,
        previewPosters: communityLists.previewPosters,
        createdAt: listLikes.createdAt,
      })
      .from(listLikes)
      .innerJoin(communityLists, eq(communityLists.id, listLikes.listId))
      .where(eq(listLikes.userId, targetId))
      .orderBy(desc(listLikes.createdAt))
      .limit(sourceLimit),
    // Me gusta en colecciones de TMDb: solo guardan el id; nombre y póster se
    // piden después, solo para las de la página.
    db
      .select({ id: collectionLikes.id, collectionId: collectionLikes.collectionId, createdAt: collectionLikes.createdAt })
      .from(collectionLikes)
      .where(eq(collectionLikes.userId, targetId))
      .orderBy(desc(collectionLikes.createdAt))
      .limit(sourceLimit),
    // Me gusta en personas de TMDb (actores, directores…): solo guardan el
    // personId; nombre y foto se piden después, solo para los de la página.
    db
      .select({ id: actorLikes.id, personId: actorLikes.personId, createdAt: actorLikes.createdAt })
      .from(actorLikes)
      .where(eq(actorLikes.userId, targetId))
      .orderBy(desc(actorLikes.createdAt))
      .limit(sourceLimit),
    // Seguimientos: a quién empezó a seguir y quién empezó a seguirle. Las
    // cuentas desactivadas no aparecen, igual que en sus listas de seguidores.
    db
      .select({ ...FOLLOW_USER_FIELDS, followId: follows.id, createdAt: follows.createdAt })
      .from(follows)
      .innerJoin(users, eq(users.id, follows.followingId))
      .where(and(eq(follows.followerId, targetId), eq(users.isActive, true)))
      .orderBy(desc(follows.createdAt))
      .limit(sourceLimit),
    db
      .select({ ...FOLLOW_USER_FIELDS, followId: follows.id, createdAt: follows.createdAt })
      .from(follows)
      .innerJoin(users, eq(users.id, follows.followerId))
      .where(and(eq(follows.followingId, targetId), eq(users.isActive, true)))
      .orderBy(desc(follows.createdAt))
      .limit(sourceLimit),
  ]);

  const events = [
    ...reviewRows.map((row) => ({ ...row, id: `review:${row.id}`, type: 'review' })),
    ...collapseGroupedWatchActivity(watchedRows).map((row) => ({
      ...row,
      id: row.activityGroup ? `watched-group:${row.activityGroup}` : `watched:${row.id}`,
      type: 'watched',
    })),
    ...watchlistRows.map((row) => ({ ...row, id: `watchlist:${row.id}`, type: 'watchlist' })),
    ...favoriteRows.map((row) => ({ ...row, id: `favorite:${row.id}`, type: 'favorite' })),
    ...ratingRows.map((row) => ({
      ...row,
      id: `rating:${row.id}`,
      type: 'rating',
      // La actividad conserva qué se puntuó, pero temporadas y episodios se
      // hidratan como su serie padre para resolver título y cartel de TMDb.
      ratingTarget: row.mediaType,
      mediaType: ['season', 'episode'].includes(row.mediaType) ? 'tv' : row.mediaType,
    })),
    ...listRows.map((row) => ({ ...row, id: `list:${row.id}`, type: 'list' })),
    ...listItemRows.map((row) => ({ ...row, id: `list-item:${row.id}`, type: 'list_item' })),
    ...reviewLikeRows.map(mapReviewLikeEvent),
    ...listLikeRows.map(mapListLikeEvent),
    ...collectionLikeRows.map((row) => ({
      id: `like-collection:${row.id}`,
      type: 'like_collection',
      collectionId: Number(row.collectionId),
      name: null,
      posterPath: null,
      createdAt: row.createdAt,
    })),
    ...actorLikeRows.map((row) => ({
      id: `like-actor:${row.id}`,
      type: 'like_actor',
      personId: Number(row.personId),
      name: null,
      posterPath: null,
      createdAt: row.createdAt,
    })),
    ...followingRows.map((row) => mapFollowEvent(row, 'follow')),
    ...followerRows.map((row) => mapFollowEvent(row, 'follower')),
  ];

  events.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const page = packPage(events.slice(offset, offset + limit + 1), limit, offset);

  const titleEvents = page.items.filter((item) => item.tmdbId && item.mediaType);
  const reviewItems = page.items.filter((item) => item.type === 'review');
  const reviewRatingRows = reviewItems.length
    ? await db
        .select({ tmdbId: userRatings.tmdbId, mediaType: userRatings.mediaType, rating: userRatings.rating })
        .from(userRatings)
        .where(and(
          eq(userRatings.userId, targetId),
          inArray(userRatings.tmdbId, reviewItems.map((item) => Number(item.tmdbId))),
          inArray(userRatings.mediaType, ['movie', 'tv']),
        ))
    : [];
  const reviewRatingByKey = new Map(
    reviewRatingRows.map((row) => [titleKey(row.mediaType, row.tmdbId), Number(row.rating)]),
  );
  for (const item of reviewItems) {
    item.rating = reviewRatingByKey.get(titleKey(item.mediaType, item.tmdbId)) ?? null;
  }
  await Promise.all([
    fillMissingPosters(db, targetId, titleEvents),
    hydrateCollectionLikes(db, page.items),
    hydrateActorLikes(db, page.items),
    hydrateListPreviewItems(db, page.items),
  ]);
  // Después de rellenar: los títulos guardados en las tablas del usuario pueden
  // venir en inglés de los imports, así que el que se muestra se normaliza a
  // es-ES con TMDb. Best-effort: si falla, se envían los títulos almacenados.
  const titleMetadata = await getMediaMetadataMap(titleEvents).catch(() => new Map());
  applySpanishTitles(page.items, titleMetadata);
  const englishPosters = await resolveEnglishPosterPaths(db, titleEvents, { artLanguage: opts.artLanguage });
  // La portada inglesa definitiva solo aplica a los eventos con título: los me
  // gusta en listas y colecciones traen su propio póster.
  const titleEventSet = new Set(titleEvents);
  page.items = page.items.map((item) => (
    titleEventSet.has(item)
      ? applyResolvedEnglishPosterPaths([item], englishPosters, { strict: true })[0]
      : item
  ));
  return page;
}

// Máximo de cuentas seguidas que aporta eventos al feed. Cota defensiva: el
// feed reutiliza `getUserActivity` por cada cuenta, así que sin tope una cuenta
// que siga a miles convertiría una sola petición en miles de consultas.
export const FEED_FOLLOWING_MAX = 50;

/**
 * Feed social: la actividad de las cuentas que sigue `viewerId`, fusionada por
 * fecha y con el autor de cada evento.
 *
 * Reutiliza `getUserActivity` por cada cuenta en vez de reimplementar la
 * consulta: así el feed hereda gratis el tipado de eventos, la agrupación de
 * episodios vistos, las puntuaciones de las reseñas y la resolución de carteles.
 * Cada cuenta aporta hasta `limit + offset` eventos, que es lo máximo que puede
 * necesitar la página pedida.
 */
export async function getFollowingActivity(db, viewerId, opts = {}) {
  const { limit, offset } = pageParams(opts);
  if (!viewerId) return { items: [], hasMore: false, offset };

  const siguiendo = await db
    .select({ id: users.id, username: users.username, displayName: users.displayName, avatarUrl: users.avatarUrl })
    .from(follows)
    .innerJoin(users, eq(users.id, follows.followingId))
    .where(and(eq(follows.followerId, viewerId), eq(users.isActive, true)))
    .orderBy(desc(follows.createdAt))
    .limit(FEED_FOLLOWING_MAX);

  if (!siguiendo.length) return { items: [], hasMore: false, offset };

  const seguidos = new Set(siguiendo.map((autor) => autor.id));
  const porCuenta = await Promise.all(
    siguiendo.map(async (autor) => {
      const page = await getUserActivity(db, autor.id, {
        limit: limit + offset,
        offset: 0,
        artLanguage: opts.artLanguage,
      });
      return page.items.filter((item) => !duplicatedFollowerEvent(item, viewerId, seguidos)).map((item) => ({
        ...item,
        // El id del evento solo era único DENTRO de una cuenta; al fusionar hay
        // que prefijarlo o dos usuarios con el mismo tipo e id colisionarían.
        id: `${autor.id}:${item.id}`,
        author: {
          username: autor.username,
          displayName: autor.displayName || autor.username,
          avatarUrl: autor.avatarUrl || null,
        },
      }));
    }),
  );

  const eventos = porCuenta.flat();
  eventos.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return packPage(eventos.slice(offset, offset + limit + 1), limit, offset);
}

// «X tiene un nuevo seguidor: Y» sobra en el feed si Y es quien mira (ya lo
// sabe) o alguien a quien sigue: entonces ya sale como «Y ha empezado a seguir
// a X» desde la actividad de Y.
function duplicatedFollowerEvent(item, viewerId, seguidos) {
  if (item.type !== 'follower') return false;
  const id = item.targetUser?.id;
  return id === viewerId || seguidos.has(id);
}

// Ventana que define "activo" en el resumen de la sección social.
export const SOCIAL_ACTIVE_WINDOW_DAYS = 7;

/**
 * Resumen de la cabecera de /social: seguidores, seguidos, cuántas de las
 * cuentas que sigo han hecho algo en la última semana y las cifras de cada
 * sección de la barra (`sections`), que cambian al pasar de una a otra:
 *  - `following` (Siguiendo): actividades de las cuentas que sigo en la
 *    ventana, cuántas sigo y cuántas se han movido.
 *  - `me` (Yo): mis actividades en la ventana, títulos distintos que he tocado
 *    y días (en mi zona horaria) con algo hecho.
 * Los recuentos están en `socialSummaryCore.js`.
 *
 * Seguidores y seguidos se cuentan EXACTAMENTE igual que en el perfil
 * (`buildUserProfile`), sin filtros añadidos, para que las dos páginas nunca
 * muestren cifras distintas de lo mismo.
 *
 * Nada se deduce del feed ya cargado: el feed está paginado, así que un
 * recuento sacado de él dependería de cuánto hubiera bajado el usuario. Se
 * consulta una vez por tabla de actividad —siete consultas en total, no siete
 * por cuenta— filtrando por fecha, para mis cuentas seguidas y para mí a la vez.
 */
export async function getSocialSummary(db, viewerId) {
  const vacio = {
    followers: 0,
    following: 0,
    activeWeek: 0,
    windowDays: SOCIAL_ACTIVE_WINDOW_DAYS,
    sections: {
      following: { actions: 0, people: 0, active: 0 },
      me: { actions: 0, titles: 0, days: 0 },
    },
  };
  if (!viewerId) return vacio;

  const [followersRows, followingRows, seguidasActivas, viewerRows] = await Promise.all([
    db.select({ n: count() }).from(follows).where(eq(follows.followingId, viewerId)),
    db.select({ n: count() }).from(follows).where(eq(follows.followerId, viewerId)),
    db
      .select({ id: follows.followingId })
      .from(follows)
      .innerJoin(users, eq(users.id, follows.followingId))
      .where(and(eq(follows.followerId, viewerId), eq(users.isActive, true)))
      .limit(FEED_FOLLOWING_MAX),
    db.select({ timezone: users.timezone }).from(users).where(eq(users.id, viewerId)).limit(1),
  ]);

  const resumen = {
    ...vacio,
    followers: followersRows[0]?.n || 0,
    following: followingRows[0]?.n || 0,
  };

  const ids = seguidasActivas.map((row) => row.id);
  const cuentas = [...ids, viewerId];

  const desde = new Date(Date.now() - SOCIAL_ACTIVE_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  // Una fila por evento: quién, qué título (si lo hay), el grupo de episodios
  // vistos juntos y cuándo.
  const recientes = (tabla, userCol, fechaCol, { tmdbId, mediaType, activityGroup, extra } = {}) =>
    db
      .select({
        userId: userCol,
        tmdbId: tmdbId ?? sql`null`,
        mediaType: mediaType ?? sql`null`,
        activityGroup: activityGroup ?? sql`null`,
        at: fechaCol,
      })
      .from(tabla)
      .where(and(inArray(userCol, cuentas), gte(fechaCol, desde), extra));

  const porTabla = await Promise.all([
    recientes(titleComments, titleComments.userId, titleComments.createdAt, {
      tmdbId: titleComments.tmdbId,
      mediaType: titleComments.mediaType,
      extra: eq(titleComments.source, 'native'),
    }),
    recientes(watchHistory, watchHistory.userId, watchHistory.watchedAt, {
      tmdbId: watchHistory.tmdbId,
      mediaType: watchHistory.mediaType,
      activityGroup: watchHistory.activityGroup,
    }),
    recientes(watchlist, watchlist.userId, watchlist.addedAt, { tmdbId: watchlist.tmdbId, mediaType: watchlist.mediaType }),
    recientes(favorites, favorites.userId, favorites.addedAt, { tmdbId: favorites.tmdbId, mediaType: favorites.mediaType }),
    recientes(userRatings, userRatings.userId, userRatings.ratedAt, {
      tmdbId: userRatings.tmdbId,
      mediaType: userRatings.mediaType,
    }),
    recientes(userLists, userLists.userId, userLists.createdAt, { extra: eq(userLists.isPublic, true) }),
    // El autor es quien añadió el título; el join solo descarta listas privadas.
    db
      .select({
        userId: userListItems.addedBy,
        tmdbId: userListItems.tmdbId,
        mediaType: userListItems.mediaType,
        activityGroup: sql`null`,
        at: userListItems.addedAt,
      })
      .from(userListItems)
      .innerJoin(userLists, eq(userLists.id, userListItems.listId))
      .where(and(
        inArray(userListItems.addedBy, cuentas),
        eq(userLists.isPublic, true),
        gte(userListItems.addedAt, desde),
      )),
  ]);

  const filas = porTabla.flat().filter((fila) => fila.userId);
  const seguidas = filas.filter((fila) => fila.userId !== viewerId);
  const mias = filas.filter((fila) => fila.userId === viewerId);
  const siguiendo = summarizeFollowingWindow(seguidas, resumen.following);
  resumen.activeWeek = siguiendo.active;
  resumen.sections = {
    following: siguiendo,
    me: summarizeOwnWindow(mias, viewerRows[0]?.timezone),
  };
  return resumen;
}

// Busca usuarios por username/displayName para el descubrimiento de miembros.
export async function searchUsers(db, { query, viewerId, limit = 20 }) {
  const q = String(query || '').trim();
  if (q.length < 1) return [];
  const like = `%${q}%`;

  const rows = await db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarUrl: users.avatarUrl,
      bio: users.bio,
      plan: users.plan,
      planExpiresAt: users.planExpiresAt,
    })
    .from(users)
    .where(
      and(
        eq(users.isActive, true),
        or(ilike(users.username, like), ilike(users.displayName, like)),
        viewerId ? ne(users.id, viewerId) : undefined,
      ),
    )
    .orderBy(users.username)
    .limit(Math.min(50, Math.max(1, Number(limit) || 20)));

  if (!rows.length) return [];

  const ids = rows.map((r) => r.id);
  const [followerCounts, viewerFollowing, levels] = await Promise.all([
    db
      .select({ followingId: follows.followingId, n: count() })
      .from(follows)
      .where(inArray(follows.followingId, ids))
      .groupBy(follows.followingId),
    viewerId
      ? db
          .select({ followingId: follows.followingId })
          .from(follows)
          .where(and(eq(follows.followerId, viewerId), inArray(follows.followingId, ids)))
      : Promise.resolve([]),
    // Solo lo ya cacheado: un listado no puede recalcular decenas de perfiles.
    getLevelSummaries(db, ids).catch(() => new Map()),
  ]);

  const countByuser = new Map(followerCounts.map((r) => [r.followingId, r.n]));
  const followingSet = new Set(viewerFollowing.map((r) => r.followingId));

  return rows.map((r) => ({
    id: r.id,
    username: r.username,
    displayName: r.displayName || r.username,
    avatarUrl: r.avatarUrl || null,
    bio: r.bio || null,
    followerCount: countByuser.get(r.id) || 0,
    isFollowing: followingSet.has(r.id),
    level: levels.get(r.id) || null,
    plan: publicPlanBadge(r),
  }));
}
