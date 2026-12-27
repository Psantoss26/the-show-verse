// src/lib/letterboxdRepair.js
// Corrección de lo que importaciones anteriores de Letterboxd guardaron en una
// película homónima: el front manda en cada elemento `replaces`, los ids que el
// emparejador antiguo habría elegido en su lugar (src/lib/letterboxd/resolve.js).
//
// Esa ficha equivocada también puede estar ahí porque el usuario la añadió. Se
// distingue por la fecha: la importación guarda la de Letterboxd (el día a las
// 12:00 UTC exactas), así que solo se mueve la fila cuya fecha es la misma.

import { and, eq, inArray, isNull } from 'drizzle-orm';
import { favorites, titleComments, userRatings, watchHistory, watchlist } from '../db/schema.js';

const MAX_REPLACES = 10;

/** Elementos que corrigen algo: { item, wrongIds, date } (puro). */
export function letterboxdRepairs(items, dateField) {
  const repairs = [];
  for (const item of Array.isArray(items) ? items : []) {
    const tmdbId = Number(item?.tmdbId);
    const date = item?.[dateField] ? new Date(item[dateField]) : null;
    if (!Number.isInteger(tmdbId) || tmdbId <= 0 || item.mediaType === 'tv') continue;
    if (!date || Number.isNaN(date.getTime()) || !Array.isArray(item.replaces)) continue;
    const wrongIds = [...new Set(item.replaces.map(Number))]
      .filter((id) => Number.isInteger(id) && id > 0 && id !== tmdbId)
      .slice(0, MAX_REPLACES);
    if (wrongIds.length) repairs.push({ item: { ...item, tmdbId }, wrongIds, date });
  }
  return repairs;
}

async function repairTable(tx, { table, dateColumn, items, dateField, userId, extra = [], withArtwork = true, single = true }) {
  const repairs = letterboxdRepairs(items, dateField);
  if (!repairs.length) return 0;
  const mine = [eq(table.userId, userId), eq(table.mediaType, 'movie'), ...extra];
  // Las que ya están bien guardadas: la equivocada sobra, no se duplica.
  const targets = [...new Set(repairs.map(({ item }) => item.tmdbId))];
  const present = new Set(
    (await tx.select({ tmdbId: table.tmdbId }).from(table).where(and(...mine, inArray(table.tmdbId, targets))))
      .map((row) => row.tmdbId),
  );
  let repaired = 0;
  for (const { item, wrongIds, date } of repairs) {
    const rows = await tx
      .select({ id: table.id })
      .from(table)
      .where(and(...mine, inArray(table.tmdbId, wrongIds), eq(dateColumn, date)));
    for (const { id } of rows) {
      if (single && present.has(item.tmdbId)) {
        await tx.delete(table).where(eq(table.id, id));
      } else {
        await tx
          .update(table)
          .set({
            tmdbId: item.tmdbId,
            ...(withArtwork ? { title: item.title || null, posterPath: item.posterPath || null } : {}),
          })
          .where(eq(table.id, id));
        // Del historial se mueven todos los visionados de la misma película.
        if (table !== watchHistory) present.add(item.tmdbId);
      }
      repaired += 1;
    }
  }
  return repaired;
}

/**
 * Mueve a su película lo que la importación guardó en una homónima. Va antes de
 * importar la tanda, para que lo movido cuente ya como existente.
 * @returns {Promise<number>} filas corregidas.
 */
export function repairLetterboxdMatches(db, userId, { history, ratings, likes, queue, reviews }) {
  if (![history, ratings, likes, queue, reviews].some((list) => list.some((item) => Array.isArray(item?.replaces)))) {
    return Promise.resolve(0);
  }
  return db.transaction(async (tx) => {
    let repaired = 0;
    repaired += await repairTable(tx, {
      table: watchHistory, dateColumn: watchHistory.watchedAt, items: history, dateField: 'watchedAt', userId,
      // Lo que guardó una plataforma de streaming no vino de Letterboxd.
      extra: [isNull(watchHistory.source), isNull(watchHistory.detectionId)],
    });
    repaired += await repairTable(tx, {
      table: userRatings, dateColumn: userRatings.ratedAt, items: ratings, dateField: 'ratedAt', userId,
    });
    repaired += await repairTable(tx, {
      table: favorites, dateColumn: favorites.addedAt, items: likes, dateField: 'addedAt', userId,
    });
    repaired += await repairTable(tx, {
      table: watchlist, dateColumn: watchlist.addedAt, items: queue, dateField: 'addedAt', userId,
    });
    repaired += await repairTable(tx, {
      table: titleComments, dateColumn: titleComments.createdAt, items: reviews, dateField: 'reviewedAt', userId,
      extra: [eq(titleComments.source, 'native')], withArtwork: false, single: false,
    });
    // Un favorito no sigue en pendientes: el trigger de la BD solo salta al
    // añadirlo, no al cambiarlo de película.
    const moved = [...letterboxdRepairs(likes, 'addedAt'), ...letterboxdRepairs(queue, 'addedAt')]
      .map(({ item }) => item.tmdbId);
    if (moved.length) {
      await tx.delete(watchlist).where(and(
        eq(watchlist.userId, userId),
        eq(watchlist.mediaType, 'movie'),
        inArray(watchlist.tmdbId, tx
          .select({ tmdbId: favorites.tmdbId })
          .from(favorites)
          .where(and(eq(favorites.userId, userId), eq(favorites.mediaType, 'movie'), inArray(favorites.tmdbId, moved)))),
      ));
    }
    return repaired;
  });
}
