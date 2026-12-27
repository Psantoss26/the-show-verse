// src/lib/historyPlays.js
// Alta de visionados sueltos. Volver a ver algo es legítimo y se guarda otra
// vez; lo que no se guarda dos veces es el mismo visionado enviado dos veces
// (doble toque, dos pestañas, reintento sin conexión).

import { and, eq, gt, inArray, isNull, lt } from 'drizzle-orm';
import { watchHistory } from '../db/schema.js';

/** Dos altas del mismo título con menos de esto entre sus fechas son la misma. */
export const SAME_PLAY_MS = 2 * 60 * 1000;

function samePlayWindow(watchedAt) {
  const at = new Date(watchedAt).getTime();
  return and(
    gt(watchHistory.watchedAt, new Date(at - SAME_PLAY_MS)),
    lt(watchHistory.watchedAt, new Date(at + SAME_PLAY_MS)),
  );
}

/**
 * Guarda un visionado, o devuelve el que ya estaba si es el mismo. Con el
 * turno del usuario cogido (lib/userLock).
 * @returns {Promise<{ item: object, created: boolean }>}
 */
export async function insertPlay(tx, values) {
  const [existing] = await tx
    .select()
    .from(watchHistory)
    .where(and(
      eq(watchHistory.userId, values.userId),
      eq(watchHistory.tmdbId, values.tmdbId),
      eq(watchHistory.mediaType, values.mediaType),
      values.season == null ? isNull(watchHistory.season) : eq(watchHistory.season, values.season),
      values.episode == null ? isNull(watchHistory.episode) : eq(watchHistory.episode, values.episode),
      samePlayWindow(values.watchedAt),
    ))
    .limit(1);
  if (existing) return { item: existing, created: false };
  const [item] = await tx.insert(watchHistory).values(values).returning();
  return { item, created: true };
}

/** Igual que `insertPlay` para varios episodios de una serie con la misma fecha. */
export async function insertEpisodePlays(tx, { userId, tmdbId, watchedAt }, rows) {
  const existing = await tx
    .select({ season: watchHistory.season, episode: watchHistory.episode })
    .from(watchHistory)
    .where(and(
      eq(watchHistory.userId, userId),
      eq(watchHistory.tmdbId, tmdbId),
      eq(watchHistory.mediaType, 'tv'),
      inArray(watchHistory.season, [...new Set(rows.map((row) => row.season))]),
      samePlayWindow(watchedAt),
    ));
  const seen = new Set(existing.map((row) => `${row.season}:${row.episode}`));
  const values = rows.filter((row) => {
    const key = `${row.season}:${row.episode}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (!values.length) return [];
  return tx.insert(watchHistory).values(values).returning({ id: watchHistory.id });
}
