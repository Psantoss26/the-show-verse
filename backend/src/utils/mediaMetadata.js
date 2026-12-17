import { inArray, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { tmdbCache } from '../db/schema.js';

function normalizedType(mediaType) {
  if (mediaType === 'movie') return 'movie';
  if (mediaType === 'tv' || mediaType === 'show') return 'tv';
  return null;
}

function canonicalKey(mediaType, tmdbId) {
  const type = normalizedType(mediaType);
  if (!type || !tmdbId) return null;
  return `${type}:${tmdbId}`;
}

function cacheKeys(mediaType, tmdbId) {
  const key = canonicalKey(mediaType, tmdbId);
  if (!key) return [];
  return [`bare:${key}`, `tmdb:${key}`, key];
}

function cacheKeyToCanonical(cacheKey) {
  return String(cacheKey || '').replace(/^(tmdb|bare):/, '');
}

/**
 * Antigüedad máxima de los metadatos que alimentan Pendientes y Favoritos.
 * Su `vote_average` decide la agrupación por puntuación TMDb: una copia de
 * `tmdb_cache` de meses atrás dejaba títulos en un tramo falso (Rafa, guardada
 * al estrenarse con 9,1 y 18 votos, seguía en 9–9,5 con 8,4 reales).
 */
export const USER_LIST_METADATA_MAX_AGE_MS = 24 * 60 * 60 * 1000;
// Hasta esta edad, una copia caducada se sirve ya y se renueva en segundo plano:
// en un mes la nota apenas se mueve, y esperar a TMDb dejaba la primera carga de
// cada día parada 4 s (casi todas las copias pasan de 24 h a la vez). Las más
// antiguas, como la de Rafa, se siguen esperando.
export const USER_LIST_METADATA_BLOCKING_AGE_MS = 30 * 24 * 60 * 60 * 1000;
// Espera máxima de ese refresco dentro de la petición; lo que no llegue a tiempo
// termina en segundo plano y la siguiente carga ya lo trae al día.
export const USER_LIST_METADATA_REFRESH_BUDGET_MS = 4000;
const DEFAULT_REFRESH_CONCURRENCY = 12;

/**
 * Campos del metadato que usa `hydrateMediaRow`. Las claves `tmdb:` guardan la
 * ficha entera (créditos, vídeos…): para 350 títulos son decenas de MB que el
 * servidor leía y parseaba para quedarse con esto.
 */
export const LIST_ROW_METADATA_FIELDS = [
  'title',
  'original_title',
  'name',
  'original_name',
  'poster_path',
  'backdrop_path',
  'release_date',
  'first_air_date',
  'genres',
  'overview',
  'vote_average',
  'runtime',
  'number_of_seasons',
  'number_of_episodes',
  'seasons',
  'status',
  'networks',
];

// `jsonb_each` descomprime el JSON una sola vez; un `data->campo` por campo lo
// haría una vez por cada uno.
function pickedData(fields) {
  const names = sql.join(fields.map((field) => sql`${field}`), sql`, `);
  return sql`case when jsonb_typeof(${tmdbCache.data}) = 'object' then (
    select jsonb_object_agg(field.key, field.value)
    from jsonb_each(${tmdbCache.data}) as field
    where field.key in (${names})
  ) end`;
}

async function readCacheHits(keys, fields) {
  return db
    .select({
      cacheKey: tmdbCache.cacheKey,
      data: fields?.length ? pickedData(fields) : tmdbCache.data,
      fetchedAt: tmdbCache.fetchedAt,
    })
    .from(tmdbCache)
    .where(inArray(tmdbCache.cacheKey, keys));
}

async function fetchTmdbMetadata(type, id) {
  if (!process.env.TMDB_API_KEY) return null;
  const url = `https://api.themoviedb.org/3/${type}/${id}?api_key=${process.env.TMDB_API_KEY}&language=es-ES`;
  const res = await fetch(url);
  if (!res.ok) return null;
  return (await res.json()) || null;
}

async function writeCacheEntry(type, id, data) {
  const cacheKey = `bare:${type}:${id}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 600 * 1000); // 10 minutes cache TTL
  await db
    .insert(tmdbCache)
    .values({ cacheKey, data, fetchedAt: now, expiresAt })
    .onConflictDoUpdate({
      target: tmdbCache.cacheKey,
      set: { data, fetchedAt: now, expiresAt },
    })
    .catch(() => {});
}

// Limitador de concurrencia: `limit(fn)` devuelve la promesa de `fn` cuando
// le toca turno.
function createLimiter(concurrency) {
  let active = 0;
  const queue = [];
  const pump = () => {
    while (active < concurrency && queue.length) {
      const { fn, resolve } = queue.shift();
      active++;
      Promise.resolve()
        .then(fn)
        .catch(() => {})
        .then((value) => {
          active--;
          resolve(value);
          pump();
        });
    }
  };
  return (fn) => new Promise((resolve) => {
    queue.push({ fn, resolve });
    pump();
  });
}

function waitAtMost(promise, budgetMs) {
  if (!(budgetMs > 0)) return promise;
  let timer;
  const budget = new Promise((resolve) => {
    timer = setTimeout(resolve, budgetMs);
  });
  return Promise.race([promise, budget]).finally(() => clearTimeout(timer));
}

/**
 * Núcleo de `getMediaMetadataMap` con el acceso a caché y TMDb inyectados
 * (para probarlo sin base de datos ni red).
 */
export async function resolveMediaMetadata(rows = [], options = {}, deps = {}) {
  const readCache = deps.readCache || readCacheHits;
  const fetchMetadata = deps.fetchMetadata || fetchTmdbMetadata;
  const writeCache = deps.writeCache || writeCacheEntry;
  const now = deps.now ? deps.now() : Date.now();

  const getMediaType = options.getMediaType || ((row) => row.mediaType);
  const getTmdbId = options.getTmdbId || ((row) => row.tmdbId);
  const fetchMissing = options.fetchMissing !== false;
  const maxAgeMs = Number(options.maxAgeMs) > 0 ? Number(options.maxAgeMs) : null;
  const blockingAgeMs = Number(options.blockingAgeMs) > 0 ? Number(options.blockingAgeMs) : null;
  const budgetMs = Number(options.refreshBudgetMs) > 0 ? Number(options.refreshBudgetMs) : null;
  const concurrency = Number(options.refreshConcurrency) > 0
    ? Number(options.refreshConcurrency)
    : DEFAULT_REFRESH_CONCURRENCY;
  const keys = [
    ...new Set(rows.flatMap((row) => cacheKeys(getMediaType(row), getTmdbId(row)))),
  ];

  if (!keys.length) return new Map();

  const hits = await readCache(keys, options.fields);

  // Una misma ficha puede estar bajo varias claves (`bare:`, `tmdb:`, sin
  // prefijo): gana la copia más reciente.
  const map = new Map();
  const fetchedAtByKey = new Map();
  for (const hit of hits || []) {
    const key = cacheKeyToCanonical(hit.cacheKey);
    const fetchedAt = new Date(hit.fetchedAt).getTime() || 0;
    if (map.has(key) && fetchedAtByKey.get(key) >= fetchedAt) continue;
    map.set(key, hit.data || {});
    fetchedAtByKey.set(key, fetchedAt);
  }

  // Find cache misses (and, with maxAgeMs, stale entries) and fetch them on the fly
  const staleBefore = maxAgeMs ? now - maxAgeMs : null;
  const missing = [];
  const queued = new Set();
  for (const row of rows) {
    const type = normalizedType(getMediaType(row));
    const id = getTmdbId(row);
    const key = `${type}:${id}`;
    if (!type || !id || queued.has(key)) continue;
    const stale = staleBefore != null && map.has(key) && fetchedAtByKey.get(key) < staleBefore;
    if (!map.has(key) || stale) {
      queued.add(key);
      const background =
        stale && blockingAgeMs != null && fetchedAtByKey.get(key) >= now - blockingAgeMs;
      missing.push({ type, id, stale, background });
    }
  }
  // Lo que se espera va delante en la cola.
  missing.sort((a, b) => Number(a.background) - Number(b.background));

  if (fetchMissing && missing.length > 0) {
    // Cada respuesta se apunta en `map` al llegar; si TMDb falla, queda la
    // copia vieja. Lo que no estaba en caché se espera siempre; las copias
    // caducadas, como mucho `refreshBudgetMs` (luego siguen en segundo plano),
    // y las que no pasan de `blockingAgeMs` no se esperan.
    const limit = createLimiter(concurrency);
    const refresh = ({ type, id }) => limit(async () => {
      try {
        const data = await fetchMetadata(type, id);
        if (!data) return;
        map.set(`${type}:${id}`, data);
        await writeCache(type, id, data);
      } catch (e) {
        console.warn(`Failed to prefetch metadata for ${type}:${id} in getMediaMetadataMap:`, e);
      }
    });
    const pending = missing.map((entry) => ({ entry, promise: refresh(entry) }));
    await Promise.all([
      Promise.all(pending.filter(({ entry }) => !entry.stale).map(({ promise }) => promise)),
      waitAtMost(
        Promise.all(pending.filter(({ entry }) => entry.stale && !entry.background).map(({ promise }) => promise)),
        budgetMs,
      ),
    ]);
  }

  // Copia: las tareas que sigan en segundo plano no cambian lo ya devuelto.
  return new Map(map);
}

/**
 * Metadatos de TMDb de cada fila, de la caché `tmdb_cache` y, si faltan, de
 * TMDb (se guardan como `bare:`).
 *
 * `maxAgeMs`: la caché no caduca sola al leerla; con esta opción, las entradas
 * más antiguas se vuelven a pedir a TMDb (si falla, se usa la copia vieja).
 * Hace falta cuando el dato cambia con el tiempo, como las temporadas de una
 * serie en emisión o la nota media. Sin ella, cualquier copia vale, por
 * antigua que sea.
 *
 * `blockingAgeMs`: las copias caducadas más recientes que esto se devuelven
 * tal cual y se renuevan en segundo plano, para la siguiente carga.
 *
 * `refreshBudgetMs`: espera máxima a TMDb; lo que falte sigue en segundo
 * plano. `refreshConcurrency`: peticiones a la vez (12 por defecto).
 *
 * `fields`: campos del metadato que se leen de la caché (todos por defecto).
 */
export async function getMediaMetadataMap(rows = [], options = {}) {
  return resolveMediaMetadata(rows, options);
}

export function metadataFor(metadataByKey, mediaType, tmdbId) {
  const key = canonicalKey(mediaType, tmdbId);
  return key ? metadataByKey.get(key) || null : null;
}

export function mediaYearFromMetadata(metadata, mediaType) {
  const date =
    mediaType === 'movie'
      ? metadata?.release_date
      : metadata?.first_air_date;
  return date ? String(date).slice(0, 4) : null;
}

export function genreIdsFromMetadata(metadata) {
  return Array.isArray(metadata?.genres)
    ? metadata.genres.map((genre) => genre?.id).filter(Boolean)
    : [];
}

export function genreNamesFromMetadata(metadata) {
  return Array.isArray(metadata?.genres)
    ? metadata.genres
        .map((genre) => (typeof genre === 'string' ? genre : genre?.name))
        .filter(Boolean)
    : [];
}

export function hydrateMediaRow(row, metadataByKey) {
  const metadata = metadataFor(metadataByKey, row.mediaType, row.tmdbId);
  const isMovie = row.mediaType === 'movie';
  const title =
    row.title ||
    (isMovie
      ? metadata?.title || metadata?.original_title
      : metadata?.name || metadata?.original_name) ||
    null;

  return {
    ...row,
    title,
    posterPath: row.posterPath || metadata?.poster_path || null,
    backdropPath: metadata?.backdrop_path || null,
    releaseDate: metadata?.release_date || null,
    firstAirDate: metadata?.first_air_date || null,
    year: mediaYearFromMetadata(metadata, row.mediaType),
    genreIds: genreIdsFromMetadata(metadata),
    genres: Array.isArray(metadata?.genres) ? metadata.genres : [],
    genreNames: genreNamesFromMetadata(metadata),
    overview: metadata?.overview || null,
    voteAverage: metadata?.vote_average ?? null,
    runtimeMins: row.runtimeMins || metadata?.runtime || null,
    numberOfSeasons: metadata?.number_of_seasons || null,
    numberOfEpisodes: metadata?.number_of_episodes || null,
    seasons: Array.isArray(metadata?.seasons) ? metadata.seasons : [],
    status: metadata?.status || null,
    networks: Array.isArray(metadata?.networks) ? metadata.networks : [],
  };
}
