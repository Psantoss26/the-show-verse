// src/lib/letterboxdBackfill.js
// Historial COMPLETO de una cuenta espejo de Letterboxd (lib/letterboxdMirrors).
// El RSS solo da las ~50 últimas entradas; el resto se lee de las páginas
// públicas del perfil (diario, películas vistas, "me gusta", watchlist y
// reseñas). Letterboxd pone Cloudflare delante del diario a peticiones de
// servidor, así que esas páginas se leen desde un navegador y llegan aquí
// como JSON; este módulo las pasa a TMDb y las importa con las mismas reglas
// que la importación de la exportación (lib/letterboxdImport): nada se
// duplica y lo que ya existe se respeta.
//
// Se usa con scripts/letterboxd-mirrors-backfill.js.

import { and, eq, inArray } from 'drizzle-orm';
import { withoutFavorited } from './favoriteWatchlist.js';

import { db } from '../db/client.js';
import { favorites, titleComments, userRatings, users, watchHistory, watchlist } from '../db/schema.js';
import {
  mapLetterboxdCollectionItem,
  mapLetterboxdRatingItem,
  selectLetterboxdHistory,
  selectLetterboxdReviews,
} from './letterboxdImport.js';
import { parseLetterboxdReview } from './letterboxdRss.js';
import { mirrorEmail } from './letterboxdMirrors.js';
import { withUserLock } from './userLock.js';
import { cleanLetterboxdTitle, resolveLetterboxdItems, resolveLetterboxdTitle } from './letterboxdTmdb.js';

/** "2024-01-01" → mediodía UTC de ese día (igual que el RSS y el ZIP). */
export function backfillDay(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Lo leído de un perfil → filas para importar.
 *
 * @param scraped     { diary, watched, likes, watchlist, reviews } del navegador:
 *                    diary = [{ slug, name, date, rating (0-10), rewatch, review }],
 *                    más recientes primero; watched = [{ slug, name, rating }];
 *                    likes/watchlist = [{ slug, name }];
 *                    reviews = [{ slug, date, html, spoiler }].
 * @param tmdbBySlug  Map slug → id de TMDb (número = película) o
 *                    { tmdbId, mediaType } (sin entrada = no está en TMDb: se
 *                    ignora). El id es el que da Letterboxd y puede estar
 *                    muerto: importLetterboxdBackfill lo comprueba.
 *
 * Las películas vistas que no están en el diario no tienen fecha: entran
 * como visionado "sin fecha" (solo si no hay ya otro de esa película) con un
 * mismo instante para todas, el día antes de la primera entrada del diario.
 * Ese bloque de instantes iguales ya se descarta en las estadísticas.
 */
export function buildLetterboxdBackfill(scraped = {}, tmdbBySlug = new Map(), now = new Date()) {
  // Las reseñas no traen el nombre: se toma de las otras listas (hace falta
  // para buscar el título si el id de Letterboxd está muerto).
  const names = new Map();
  for (const key of ['diary', 'watched', 'likes', 'watchlist']) {
    for (const item of Array.isArray(scraped[key]) ? scraped[key] : []) if (item?.slug && item.name) names.set(item.slug, item.name);
  }
  const refOf = (slug, name) => {
    const value = tmdbBySlug.get(slug);
    const ref = typeof value === 'number' ? { tmdbId: value, mediaType: 'movie' } : value;
    if (!ref?.tmdbId) return null;
    return { tmdbId: ref.tmdbId, mediaType: ref.mediaType === 'tv' ? 'tv' : 'movie', ...cleanLetterboxdTitle(name || names.get(slug)) };
  };
  const keyOf = (ref) => `${ref.mediaType}:${ref.tmdbId}`;
  const diary = Array.isArray(scraped.diary) ? scraped.diary : [];
  const days = diary.map((entry) => backfillDay(entry.date)).filter(Boolean).sort();
  const undatedAt = days.length
    ? new Date(new Date(days[0]).getTime() - 24 * 60 * 60 * 1000).toISOString()
    : backfillDay(now.toISOString().slice(0, 10));

  const history = [];
  const ratings = new Map();
  const inDiary = new Set();
  for (const entry of diary) {
    const ref = refOf(entry.slug, entry.name);
    const watchedAt = backfillDay(entry.date);
    if (!ref || !watchedAt) continue;
    inDiary.add(entry.slug);
    history.push({ ...ref, watchedAt });
    // El diario va de lo más reciente a lo más antiguo: manda la última nota.
    const rating = Number(entry.rating);
    if (rating >= 1 && rating <= 10 && !ratings.has(keyOf(ref))) {
      ratings.set(keyOf(ref), { ...ref, rating, ratedAt: watchedAt });
    }
  }
  for (const film of Array.isArray(scraped.watched) ? scraped.watched : []) {
    const ref = refOf(film.slug, film.name);
    if (!ref) continue;
    if (!inDiary.has(film.slug)) {
      history.push({ ...ref, watchedAt: undatedAt, undated: true });
    }
    const rating = Number(film.rating);
    if (rating >= 1 && rating <= 10 && !ratings.has(keyOf(ref))) {
      ratings.set(keyOf(ref), { ...ref, rating, ratedAt: undatedAt });
    }
  }

  const collection = (list) => {
    const items = new Map();
    for (const film of Array.isArray(list) ? list : []) {
      const ref = refOf(film.slug, film.name);
      if (ref && !items.has(keyOf(ref))) items.set(keyOf(ref), ref);
    }
    return [...items.values()];
  };

  const reviews = [];
  for (const review of Array.isArray(scraped.reviews) ? scraped.reviews : []) {
    const ref = refOf(review.slug, review.name);
    const parsed = parseLetterboxdReview(review.html);
    if (!ref || !parsed) continue;
    reviews.push({
      ...ref,
      body: parsed.body,
      spoiler: Boolean(review.spoiler || parsed.spoiler),
      reviewedAt: backfillDay(review.date) || undatedAt,
    });
  }

  return { undatedAt, history, ratings: [...ratings.values()], favorites: collection(scraped.likes), watchlist: collection(scraped.watchlist), reviews };
}

/** Slugs de película que hay que pasar a TMDb. */
export function backfillSlugs(scraped = {}) {
  const slugs = new Set();
  for (const key of ['diary', 'watched', 'likes', 'watchlist', 'reviews']) {
    for (const item of Array.isArray(scraped[key]) ? scraped[key] : []) if (item?.slug) slugs.add(item.slug);
  }
  return [...slugs];
}

/**
 * Ficha de Letterboxd → id de TMDb: un número si es película, { tmdbId,
 * mediaType: 'tv' } si es serie; null si no trae id.
 */
export function parseLetterboxdFilmTmdb(html) {
  const body = String(html || '').match(/<body\b[^>]*>/i)?.[0] || '';
  const type = body.match(/data-tmdb-type="([^"]+)"/)?.[1];
  const id = Number(body.match(/data-tmdb-id="(\d+)"/)?.[1]);
  if (!Number.isInteger(id) || id <= 0) return null;
  if (type === 'movie') return id;
  return type === 'tv' ? { tmdbId: id, mediaType: 'tv' } : null;
}

/**
 * En la lista de reseñas del perfil, las que llevan spoilers solo traen el
 * aviso («This review may contain spoilers. I can handle the truth.»): el
 * texto está en la página de la reseña (scripts/letterboxd-mirrors-backfill
 * la lee, sin Cloudflare delante).
 */
export function isSpoilerPlaceholder(html) {
  const text = String(html || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  return /^this review may contain spoilers\.?( i can handle the truth\.?)?$/i.test(text);
}

/**
 * Página de una reseña → { html, spoiler } con el HTML del texto completo;
 * null si no la trae (Cloudflare, error). El cuerpo es el último bloque del
 * `div.js-review-body`, que no lleva divs dentro (solo párrafos).
 */
export function parseLetterboxdReviewPage(html) {
  const page = String(html || '');
  const match = page.match(/<div class="js-review-body"[^>]*>([\s\S]*?)<\/div>/i);
  if (!match) return null;
  return { html: match[1].trim(), spoiler: /data-js-reveal-on-trigger="spoiler\.reveal"/.test(page) };
}

/**
 * Direcciones posibles de una reseña: la primera de la película y, si la
 * persona tiene varias, /1/, /2/… (`count` = reseñas suyas de esa película).
 */
export function reviewPageCandidates(username, slug, count = 1) {
  const base = `https://letterboxd.com/${encodeURIComponent(username)}/film/${encodeURIComponent(slug)}/`;
  return [base, ...Array.from({ length: Math.max(1, count) }, (_, index) => `${base}${index + 1}/`)];
}

const titleKey = (item) => `${item.mediaType === 'tv' ? 'tv' : 'movie'}:${Number(item.tmdbId)}`;

/** Sin repetir título (dos fichas de Letterboxd pueden acabar en el mismo de TMDb). */
function uniqueTitles(items) {
  const seen = new Set();
  return items.filter((item) => !seen.has(titleKey(item)) && seen.add(titleKey(item)));
}

/**
 * Comprueba en TMDb todo lo que va a entrar (lib/letterboxdTmdb): ids muertos
 * se buscan por título y lo que no está en TMDb se queda fuera. Devuelve los
 * datos corregidos, con portada, y los títulos descartados o sin comprobar.
 */
export async function resolveLetterboxdBackfill(data, resolve = resolveLetterboxdTitle) {
  const dropped = new Map();
  let unresolved = 0;
  const pass = async (items) => {
    const result = await resolveLetterboxdItems(items, resolve);
    for (const item of result.dropped) dropped.set(titleKey(item), item.title);
    unresolved += result.unresolved.length;
    return result.items;
  };
  const resolved = {
    ...data,
    history: await pass(data.history || []),
    ratings: uniqueTitles(await pass(data.ratings || [])),
    favorites: uniqueTitles(await pass(data.favorites || [])),
    watchlist: uniqueTitles(await pass(data.watchlist || [])),
    reviews: await pass(data.reviews || []),
  };
  return { data: resolved, dropped: [...new Set(dropped.values())], unresolved };
}

async function insertAll(conn, table, values, returning) {
  let count = 0;
  for (let i = 0; i < values.length; i += 500) {
    const rows = await conn.insert(table).values(values.slice(i, i + 500)).onConflictDoNothing().returning(returning);
    count += rows.length;
  }
  return count;
}

/**
 * Importa el historial de una cuenta espejo. Mismas reglas que la pasada del
 * RSS: los visionados no se duplican (por día), las notas y favoritas que ya
 * existen se respetan y las reseñas con el mismo texto no se repiten.
 * Con dryRun no escribe nada y cuenta lo que entraría.
 */
export async function importLetterboxdBackfill(letterboxdUsername, scraped, { dryRun = true, resolve } = {}) {
  const [user] = await db.select().from(users).where(eq(users.email, mirrorEmail(letterboxdUsername))).limit(1);
  if (!user) throw new Error(`No hay cuenta espejo para letterboxd.com/${letterboxdUsername}`);
  const userId = user.id;
  const checked = await resolveLetterboxdBackfill(scraped, resolve);
  return withUserLock(userId, (tx) => writeLetterboxdBackfill(tx, user, checked, dryRun));
}

async function writeLetterboxdBackfill(tx, user, checked, dryRun) {
  const userId = user.id;
  const { data } = checked;

  const existingHistory = await tx.select().from(watchHistory).where(eq(watchHistory.userId, userId));
  const historyValues = selectLetterboxdHistory(data.history, existingHistory, userId);

  const existingRatings = await tx.select().from(userRatings).where(eq(userRatings.userId, userId));
  const rated = new Set(existingRatings.filter((row) => row.season == null && row.episode == null).map(titleKey));
  const ratingValues = data.ratings
    .filter((item) => !rated.has(titleKey(item)))
    .map((item) => mapLetterboxdRatingItem(item, userId))
    .filter(Boolean);

  const newCollection = async (table, items) => {
    const rows = await tx.select({ tmdbId: table.tmdbId, mediaType: table.mediaType }).from(table).where(eq(table.userId, userId));
    const have = new Set(rows.map(titleKey));
    return items.filter((item) => !have.has(titleKey(item)));
  };
  const favoriteItems = await newCollection(favorites, data.favorites);
  const watchlistItems = await newCollection(watchlist, data.watchlist);

  const reviewMovies = [...new Set(data.reviews.map((item) => item.tmdbId))];
  const existingReviews = reviewMovies.length
    ? await tx
        .select({ tmdbId: titleComments.tmdbId, body: titleComments.body })
        .from(titleComments)
        .where(
          and(
            eq(titleComments.userId, userId),
            eq(titleComments.source, 'native'),
            inArray(titleComments.tmdbId, reviewMovies),
          ),
        )
    : [];
  const reviewValues = selectLetterboxdReviews(data.reviews, existingReviews, userId, user);

  const summary = {
    user: user.username,
    before: { history: existingHistory.length, ratings: existingRatings.length },
    history: historyValues.length,
    historyUndated: historyValues.filter((row) => row.watchedAt.toISOString() === data.undatedAt).length,
    ratings: ratingValues.length,
    favorites: favoriteItems.length,
    watchlist: watchlistItems.length,
    reviews: reviewValues.length,
    notInTmdb: checked.dropped,
    unchecked: checked.unresolved,
  };
  if (dryRun) return { ...summary, dryRun: true };

  const inserted = {
    history: await insertAll(tx, watchHistory, historyValues, { id: watchHistory.id }),
    ratings: await insertAll(tx, userRatings, ratingValues, { id: userRatings.id }),
    favorites: await insertAll(
      tx,
      favorites,
      favoriteItems.map((item) => mapLetterboxdCollectionItem(item, userId)).filter(Boolean),
      { id: favorites.id },
    ),
    watchlist: await insertAll(
      tx,
      watchlist,
      // Después de favoritos: lo que ya es favorito no entra en pendientes.
      await withoutFavorited(tx, watchlistItems.map((item) => mapLetterboxdCollectionItem(item, userId)).filter(Boolean)),
      { id: watchlist.id },
    ),
    reviews: await insertAll(tx, titleComments, reviewValues, { id: titleComments.id }),
  };
  return { ...summary, dryRun: false, inserted };
}
