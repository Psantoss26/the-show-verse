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
import { getTitlePoster } from './tmdbPoster.js';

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
 * @param tmdbBySlug  Map slug → id de película en TMDb (sin entrada = no es
 *                    película o no está en TMDb: se ignora).
 *
 * Las películas vistas que no están en el diario no tienen fecha: entran
 * como visionado "sin fecha" (solo si no hay ya otro de esa película) con un
 * mismo instante para todas, el día antes de la primera entrada del diario.
 * Ese bloque de instantes iguales ya se descarta en las estadísticas.
 */
export function buildLetterboxdBackfill(scraped = {}, tmdbBySlug = new Map(), now = new Date()) {
  const idOf = (slug) => tmdbBySlug.get(slug) || null;
  const diary = Array.isArray(scraped.diary) ? scraped.diary : [];
  const days = diary.map((entry) => backfillDay(entry.date)).filter(Boolean).sort();
  const undatedAt = days.length
    ? new Date(new Date(days[0]).getTime() - 24 * 60 * 60 * 1000).toISOString()
    : backfillDay(now.toISOString().slice(0, 10));

  const history = [];
  const ratings = new Map();
  const inDiary = new Set();
  for (const entry of diary) {
    const tmdbId = idOf(entry.slug);
    const watchedAt = backfillDay(entry.date);
    if (!tmdbId || !watchedAt) continue;
    inDiary.add(entry.slug);
    history.push({ tmdbId, title: entry.name || null, watchedAt });
    // El diario va de lo más reciente a lo más antiguo: manda la última nota.
    const rating = Number(entry.rating);
    if (rating >= 1 && rating <= 10 && !ratings.has(tmdbId)) {
      ratings.set(tmdbId, { tmdbId, title: entry.name || null, rating, ratedAt: watchedAt });
    }
  }
  for (const film of Array.isArray(scraped.watched) ? scraped.watched : []) {
    const tmdbId = idOf(film.slug);
    if (!tmdbId) continue;
    if (!inDiary.has(film.slug)) {
      history.push({ tmdbId, title: film.name || null, watchedAt: undatedAt, undated: true });
    }
    const rating = Number(film.rating);
    if (rating >= 1 && rating <= 10 && !ratings.has(tmdbId)) {
      ratings.set(tmdbId, { tmdbId, title: film.name || null, rating, ratedAt: undatedAt });
    }
  }

  const collection = (list) => {
    const items = new Map();
    for (const film of Array.isArray(list) ? list : []) {
      const tmdbId = idOf(film.slug);
      if (tmdbId && !items.has(tmdbId)) items.set(tmdbId, { tmdbId, title: film.name || null });
    }
    return [...items.values()];
  };

  const reviews = [];
  for (const review of Array.isArray(scraped.reviews) ? scraped.reviews : []) {
    const tmdbId = idOf(review.slug);
    const parsed = parseLetterboxdReview(review.html);
    if (!tmdbId || !parsed) continue;
    reviews.push({
      tmdbId,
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

/** Ficha de Letterboxd → id de TMDb si es una película; null si no. */
export function parseLetterboxdFilmTmdb(html) {
  const body = String(html || '').match(/<body\b[^>]*>/i)?.[0] || '';
  const type = body.match(/data-tmdb-type="([^"]+)"/)?.[1];
  const id = Number(body.match(/data-tmdb-id="(\d+)"/)?.[1]);
  return type === 'movie' && Number.isInteger(id) && id > 0 ? id : null;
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

async function withPosters(items) {
  const out = [];
  for (const item of items) {
    out.push({ ...item, posterPath: await getTitlePoster({ tmdbId: item.tmdbId, mediaType: 'movie' }).catch(() => null) });
  }
  return out;
}

async function insertAll(table, values, returning) {
  let count = 0;
  for (let i = 0; i < values.length; i += 500) {
    const rows = await db.insert(table).values(values.slice(i, i + 500)).onConflictDoNothing().returning(returning);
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
export async function importLetterboxdBackfill(letterboxdUsername, data, { dryRun = true } = {}) {
  const [user] = await db.select().from(users).where(eq(users.email, mirrorEmail(letterboxdUsername))).limit(1);
  if (!user) throw new Error(`No hay cuenta espejo para letterboxd.com/${letterboxdUsername}`);
  const userId = user.id;

  const existingHistory = await db.select().from(watchHistory).where(eq(watchHistory.userId, userId));
  const historyValues = selectLetterboxdHistory(data.history, existingHistory, userId);

  const existingRatings = await db.select().from(userRatings).where(eq(userRatings.userId, userId));
  const rated = new Set(
    existingRatings.filter((row) => row.mediaType === 'movie' && row.season == null && row.episode == null).map((row) => Number(row.tmdbId)),
  );
  const ratingValues = data.ratings
    .filter((item) => !rated.has(item.tmdbId))
    .map((item) => mapLetterboxdRatingItem(item, userId))
    .filter(Boolean);

  const newCollection = async (table, items) => {
    const rows = await db.select({ tmdbId: table.tmdbId }).from(table).where(and(eq(table.userId, userId), eq(table.mediaType, 'movie')));
    const have = new Set(rows.map((row) => Number(row.tmdbId)));
    return items.filter((item) => !have.has(item.tmdbId));
  };
  const favoriteItems = await newCollection(favorites, data.favorites);
  const watchlistItems = await newCollection(watchlist, data.watchlist);

  const reviewMovies = [...new Set(data.reviews.map((item) => item.tmdbId))];
  const existingReviews = reviewMovies.length
    ? await db
        .select({ tmdbId: titleComments.tmdbId, body: titleComments.body })
        .from(titleComments)
        .where(
          and(
            eq(titleComments.userId, userId),
            eq(titleComments.mediaType, 'movie'),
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
  };
  if (dryRun) return { ...summary, dryRun: true };

  const inserted = {
    history: await insertAll(watchHistory, historyValues, { id: watchHistory.id }),
    ratings: await insertAll(userRatings, ratingValues, { id: userRatings.id }),
    favorites: await insertAll(
      favorites,
      (await withPosters(favoriteItems)).map((item) => mapLetterboxdCollectionItem(item, userId)).filter(Boolean),
      { id: favorites.id },
    ),
    watchlist: await insertAll(
      watchlist,
      (await withPosters(watchlistItems)).map((item) => mapLetterboxdCollectionItem(item, userId)).filter(Boolean),
      { id: watchlist.id },
    ),
    reviews: await insertAll(titleComments, reviewValues, { id: titleComments.id }),
  };
  return { ...summary, dryRun: false, inserted };
}
