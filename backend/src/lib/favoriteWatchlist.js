// src/lib/favoriteWatchlist.js
// Un título nunca está a la vez en favoritos y en pendientes. La salida de
// pendientes al entrar en favoritos la hace la BD (trigger
// favorites_leave_watchlist, migración 0035), sea cual sea la vía. Aquí queda
// el otro sentido para las altas EN LOTE de pendientes (importaciones,
// backfill, bots): lo que ya es favorito no vuelve a pendientes. Añadir a mano
// a pendientes un favorito sigue siendo decisión del usuario.

import { and, eq, inArray } from 'drizzle-orm';
import { favorites } from '../db/schema.js';

const keyOf = (row) => `${row.userId}:${row.mediaType}:${Number(row.tmdbId)}`;

/** Filas de pendientes que no son favoritas (puro: recibe los favoritos). */
export function dropFavoritedRows(values, favoriteRows) {
  if (!values.length || !favoriteRows.length) return values;
  const favorited = new Set(favoriteRows.map(keyOf));
  return values.filter((value) => !favorited.has(keyOf(value)));
}

/** Quita de un lote de altas de pendientes lo que ya está en favoritos. */
export async function withoutFavorited(handle, values) {
  if (!values.length) return values;
  const userIds = [...new Set(values.map((value) => value.userId))];
  const tmdbIds = [...new Set(values.map((value) => Number(value.tmdbId)))];
  const rows = await handle
    .select({ userId: favorites.userId, tmdbId: favorites.tmdbId, mediaType: favorites.mediaType })
    .from(favorites)
    .where(and(inArray(favorites.userId, userIds), inArray(favorites.tmdbId, tmdbIds)));
  return dropFavoritedRows(values, rows);
}

/** ¿Es favorito este título del usuario? */
export async function isFavorited(handle, userId, tmdbId, mediaType) {
  const [row] = await handle
    .select({ id: favorites.id })
    .from(favorites)
    .where(and(eq(favorites.userId, userId), eq(favorites.tmdbId, Number(tmdbId)), eq(favorites.mediaType, mediaType)))
    .limit(1);
  return !!row;
}
