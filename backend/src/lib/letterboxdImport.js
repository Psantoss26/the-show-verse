// src/lib/letterboxdImport.js
// Importación de Letterboxd: visionados y puntuaciones de películas ya
// resueltas a TMDb (la resolución la hace el front, /api/letterboxd/import).

function validDate(value, fallback = null) {
  if (!value) return fallback;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date;
}

function movieId(item) {
  const tmdbId = Number(item?.tmdbId);
  return Number.isInteger(tmdbId) && tmdbId > 0 ? tmdbId : null;
}

// Casi todo lo de Letterboxd son películas, pero algunas fichas son series en
// TMDb (lib/letterboxdTmdb): esas entran como serie en notas, favoritas,
// pendientes y reseñas. Al historial no, que sin episodio no es un visionado.
const mediaTypeOf = (item) => (item?.mediaType === 'tv' ? 'tv' : 'movie');

/** Visionado → fila de watch_history (o null si no vale). */
export function mapLetterboxdHistoryItem(item, userId) {
  const tmdbId = movieId(item);
  const watchedAt = validDate(item?.watchedAt);
  if (!tmdbId || !watchedAt || mediaTypeOf(item) !== 'movie') return null;
  return {
    userId,
    tmdbId,
    mediaType: 'movie',
    season: null,
    episode: null,
    watchedAt,
    runtimeMins: null,
    title: item?.title || null,
    posterPath: item?.posterPath || null,
  };
}

/** Favorita (like) o pendiente (watchlist) → fila de favorites / watchlist. */
export function mapLetterboxdCollectionItem(item, userId, now = new Date()) {
  const tmdbId = movieId(item);
  if (!tmdbId) return null;
  return {
    userId,
    tmdbId,
    mediaType: mediaTypeOf(item),
    title: item?.title || null,
    posterPath: item?.posterPath || null,
    addedAt: validDate(item?.addedAt, now),
  };
}

/** Puntuación (1–10) → fila de user_ratings (o null si no vale). */
export function mapLetterboxdRatingItem(item, userId, now = new Date()) {
  const tmdbId = movieId(item);
  const rating = Number(item?.rating);
  if (!tmdbId || !Number.isFinite(rating) || rating < 1 || rating > 10) return null;
  return {
    userId,
    tmdbId,
    mediaType: mediaTypeOf(item),
    season: null,
    episode: null,
    rating,
    title: item?.title || null,
    posterPath: item?.posterPath || null,
    ratedAt: validDate(item?.ratedAt, now),
    updatedAt: now,
  };
}

/**
 * Clave de visionado por DÍA: Letterboxd solo guarda la fecha, así que una
 * película ya marcada ese mismo día en The Show Verse (a cualquier hora) es el
 * mismo visionado y no se duplica.
 */
export function letterboxdDayKey(item) {
  const date = new Date(item?.watchedAt);
  if (Number.isNaN(date.getTime())) return '';
  return [Number(item.tmdbId), item.mediaType, item.season ?? '', item.episode ?? '', date.toISOString().slice(0, 10)].join(':');
}

/**
 * Qué visionados entran: SOLO los de películas que aún no tienen ningún
 * visionado aquí. Una película ya marcada en The Show Verse no recibe nada de
 * Letterboxd aunque allí tenga otra fecha (la del diario suele ir uno o
 * varios días desfasada de la que marcaste aquí, y se duplicaba). De una
 * película nueva entran todos sus visionados (rewatches incluidos), cada día
 * una vez (letterboxdDayKey).
 *
 * @param items     visionados de la tanda ({ ..., undated }).
 * @param existing  filas de watch_history del usuario.
 * @param keyOf     clave de visionado (por defecto, por día).
 */
export function selectLetterboxdHistory(items, existing, userId, keyOf = letterboxdDayKey) {
  const existingKeys = new Set(existing.map(keyOf));
  const alreadyWatched = new Set(
    existing.filter((row) => row.mediaType === 'movie').map((row) => Number(row.tmdbId)),
  );
  // Películas que traen algún visionado fechado: un "sin fecha" solo entra si
  // nada más trae la película, vengan en el orden que vengan.
  const all = Array.isArray(items) ? items : [];
  const addedMovies = new Set(
    all
      .filter((item) => !item?.undated)
      .map((item) => mapLetterboxdHistoryItem(item, userId)?.tmdbId)
      .filter(Boolean),
  );
  const values = [];
  for (const item of all) {
    const value = mapLetterboxdHistoryItem(item, userId);
    if (!value) continue;
    if (alreadyWatched.has(value.tmdbId)) continue;
    // Un "sin fecha" (watched.csv) no añade nada si el diario ya trae la película.
    if (item?.undated && addedMovies.has(value.tmdbId)) continue;
    const key = keyOf(value);
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);
    addedMovies.add(value.tmdbId);
    values.push(value);
  }
  return values;
}

// Máximo de una reseña (el mismo que las del RSS, letterboxdRss).
const REVIEW_MAX = 2000;

/**
 * Clave para reconocer una reseña ya guardada aunque llegue por otra vía: la
 * película y el comienzo del texto sin diferencias de espacios ni mayúsculas.
 * El RSS y la exportación dan el mismo texto con párrafos ligeramente
 * distintos, y el RSS puede recortarlo.
 */
export function letterboxdReviewKey(tmdbId, body) {
  const text = String(body || '')
    .replace(/\s+/g, ' ')
    .replace(/…$/, '')
    .trim()
    .toLowerCase()
    .slice(0, 300);
  return text ? `${Number(tmdbId)}|${text}` : '';
}

/**
 * Qué reseñas de la exportación entran como reseñas nativas de la ficha
 * (title_comments), a nombre del usuario y con la fecha de Letterboxd. Se
 * salta la que ya está (llegó por el RSS, se importó antes o la escribiste
 * aquí con el mismo texto) y las repetidas dentro de la tanda.
 *
 * @param items     reseñas de la tanda ({ tmdbId, body, spoiler, reviewedAt }).
 * @param existing  reseñas nativas del usuario ({ tmdbId, body }).
 * @param author    fila del usuario (nombre y avatar de la reseña).
 */
export function selectLetterboxdReviews(items, existing, userId, author = null, now = new Date()) {
  const known = new Set(existing.map((row) => letterboxdReviewKey(row.tmdbId, row.body)));
  const values = [];
  for (const item of Array.isArray(items) ? items : []) {
    const tmdbId = movieId(item);
    let body = typeof item?.body === 'string' ? item.body.trim() : '';
    if (!tmdbId || !body) continue;
    if (body.length > REVIEW_MAX) body = `${body.slice(0, REVIEW_MAX - 1).trimEnd()}…`;
    const key = letterboxdReviewKey(tmdbId, body);
    if (known.has(key)) continue;
    known.add(key);
    values.push({
      tmdbId,
      mediaType: mediaTypeOf(item),
      source: 'native',
      userId,
      authorName: author?.displayName || author?.username || 'Usuario',
      authorUsername: author?.username || null,
      authorAvatarUrl: author?.avatarUrl || null,
      authorIsVip: false,
      body,
      likes: 0,
      spoiler: Boolean(item?.spoiler),
      createdAt: validDate(item?.reviewedAt, now),
    });
  }
  return values;
}

/**
 * Títulos que una sincronización añadiría, para avisar antes de confirmar:
 * únicos por ficha, en el orden de las listas (visionados primero) y como
 * mucho `limit`. Devuelve también cuántos hay en total.
 *
 * @param lists  listas de filas ({ tmdbId, mediaType, title }).
 */
export function letterboxdPreviewTitles(lists, limit = 8) {
  const seen = new Map();
  for (const list of Array.isArray(lists) ? lists : []) {
    for (const row of Array.isArray(list) ? list : []) {
      const tmdbId = movieId(row);
      if (!tmdbId) continue;
      const key = `${tmdbId}:${mediaTypeOf(row)}`;
      if (seen.has(key)) continue;
      seen.set(key, { tmdbId, mediaType: mediaTypeOf(row), title: row?.title || null });
    }
  }
  const titles = [...seen.values()];
  return { count: titles.length, titles: titles.slice(0, limit) };
}
