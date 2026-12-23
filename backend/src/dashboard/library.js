// backend/src/dashboard/library.js
import { db } from '../db/client.js';
import { favorites, watchlist, watchHistory, userRatings, recommendationDismissals } from '../db/schema.js';
import { eq, desc, and, inArray, max } from 'drizzle-orm';

// ─────────────────────────────────────────────
// FNV-1a 32-bit hash (hex string output)
// ─────────────────────────────────────────────
function fnv1a(str) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    // Multiply by FNV prime 0x01000193, keeping 32-bit unsigned
    hash = (Math.imul(hash, 0x01000193) >>> 0);
  }
  return hash.toString(16).padStart(8, '0');
}

// ─────────────────────────────────────────────
// libraryBasisHash — pure, stable
// ─────────────────────────────────────────────
/**
 * Compute a stable hash of the user's library state.
 * Tokens are sorted before hashing so order of input arrays doesn't matter.
 *
 * Token formats:
 *   favorites → `fav:${mediaType}:${tmdbId}`
 *   ratings   → `rating:${mediaType}:${tmdbId}:${rating}` (exact numeric value)
 *   history   → `hist:${mediaType}:${tmdbId}`
 *   watchlist → `wl:${mediaType}:${tmdbId}`
 *   dismissals → `dis:${mediaType}:${tmdbId}`
 *
 * @returns {string} hex hash
 */
// Versión del ALGORITMO de semillas/recomendación. Se incluye en el hash para
// que un cambio de pesos (que no altera el contenido de la biblioteca) invalide
// la caché de 24h de `user_recommendations` y se recalcule con el nuevo criterio.
// SUBIR esta versión cada vez que se cambie el perfil o la puntuación. (v2: watchlist
// pasó a señal principal; v3: disfrute explícito, señales negativas y ranking.)
const RECS_ALGO_VERSION = 'v5';

export function libraryBasisHash({ favorites: favs = [], ratings = [], history = [], watchlist: wl = [], dismissals = [] }) {
  const tokens = [`algo:${RECS_ALGO_VERSION}`];

  for (const f of favs) {
    tokens.push(`fav:${f.mediaType}:${f.tmdbId}`);
  }

  for (const r of ratings) {
    const bucket = Number(r.rating);
    tokens.push(`rating:${r.mediaType}:${r.tmdbId}:${bucket}`);
  }

  for (const h of history) {
    tokens.push(`hist:${h.mediaType}:${h.tmdbId}`);
  }

  for (const w of wl) {
    tokens.push(`wl:${w.mediaType}:${w.tmdbId}`);
  }

  for (const d of dismissals) {
    tokens.push(`dis:${d.mediaType}:${d.tmdbId}`);
  }

  return fnv1a([...new Set(tokens)].sort().join('|'));
}

// ─────────────────────────────────────────────
// loadLibrary — async, Drizzle
// ─────────────────────────────────────────────
/**
 * Load the user's library from the database.
 *
 * @param {string} userId
 * @returns {Promise<{ favorites: object[], ratings: object[], history: object[], watchlist: object[], dismissals: object[] }>}
 *   Todas las filas llevan `tmdbId` y `mediaType`; `history` trae una por título.
 */
export async function loadLibrary(userId) {
  const lastWatchedAt = max(watchHistory.watchedAt);
  const [favRows, ratingRows, histRows, wlRows, dismissalRows] = await Promise.all([
    db
      .select({ tmdbId: favorites.tmdbId, mediaType: favorites.mediaType, title: favorites.title, addedAt: favorites.addedAt })
      .from(favorites)
      .where(eq(favorites.userId, userId)),

    // Solo cine y series: las notas de episodio no sirven para descubrir en TMDb.
    db
      .select({
        tmdbId: userRatings.tmdbId, mediaType: userRatings.mediaType, rating: userRatings.rating,
        title: userRatings.title, ratedAt: userRatings.ratedAt,
      })
      .from(userRatings)
      .where(and(eq(userRatings.userId, userId), inArray(userRatings.mediaType, ['movie', 'tv']))),

    // Todo el historial agrupado por título: con un tope de filas, una serie
    // larga lo ocupaba casi entero.
    db
      .select({
        tmdbId: watchHistory.tmdbId, mediaType: watchHistory.mediaType,
        title: max(watchHistory.title), watchedAt: lastWatchedAt,
      })
      .from(watchHistory)
      .where(eq(watchHistory.userId, userId))
      .groupBy(watchHistory.tmdbId, watchHistory.mediaType)
      .orderBy(desc(lastWatchedAt)),

    db
      .select({ tmdbId: watchlist.tmdbId, mediaType: watchlist.mediaType, title: watchlist.title, addedAt: watchlist.addedAt })
      .from(watchlist)
      .where(eq(watchlist.userId, userId)),

    db
      .select({
        tmdbId: recommendationDismissals.tmdbId, mediaType: recommendationDismissals.mediaType,
        dismissedAt: recommendationDismissals.dismissedAt,
      })
      .from(recommendationDismissals)
      .where(eq(recommendationDismissals.userId, userId)),
  ]);

  return { favorites: favRows, ratings: ratingRows, history: histRows, watchlist: wlRows, dismissals: dismissalRows };
}
