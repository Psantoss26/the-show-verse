// backend/src/dashboard/recommendations.js
// Recomendaciones de cada usuario con caché de 24 h (tabla + memoria).
// El cálculo vive en personalCandidates.js.

import { db } from '../db/client.js';
import { userRecommendations } from '../db/schema.js';
import { and, eq } from 'drizzle-orm';

import { loadLibrary, libraryBasisHash } from './library.js';
import { buildRecommendationItems, refineRecommendationItems, rejectedIds } from './personalCandidates.js';
import { titleKey } from './taste.js';

const DB_TTL_MS = 24 * 60 * 60 * 1000;
// La fila (hasta 320 tarjetas) se leía de Postgres en cada carga de dashboard;
// en memoria, validada contra el hash de la biblioteca, se ahorra ese tráfico.
const REC_MEM_TTL_MS = Number(process.env.RECS_MEM_TTL_MS ?? 5 * 60 * 1000);

async function readRow(userId, mediaType) {
  const [row] = await db
    .select({
      items: userRecommendations.items,
      expiresAt: userRecommendations.expiresAt,
      basisHash: userRecommendations.basisHash,
    })
    .from(userRecommendations)
    .where(and(eq(userRecommendations.userId, userId), eq(userRecommendations.mediaType, mediaType)))
    .limit(1);
  return row ?? null;
}

async function writeRow({ userId, mediaType, items, basisHash, expiresAt }) {
  const values = { items, basisHash, builtAt: new Date(), expiresAt };
  await db
    .insert(userRecommendations)
    .values({ userId, mediaType, ...values })
    .onConflictDoUpdate({
      target: [userRecommendations.userId, userRecommendations.mediaType],
      set: values,
    });
}

/** Las fuentes se inyectan para poder probar la caché sin base de datos ni red. */
export function createRecommendationStore(sources) {
  const memory = new Map(); // `${userId}:${mediaType}` → { items, expiresAt, basisHash, memExpiresAt }
  const builds = new Map();

  const remember = (key, items, expiresAt, basisHash) => {
    memory.set(key, { items, expiresAt, basisHash, memExpiresAt: Date.now() + REC_MEM_TTL_MS });
    return items;
  };

  function recall(key, basisHash) {
    const entry = memory.get(key);
    if (!entry) return null;
    const now = Date.now();
    if (entry.basisHash === basisHash && entry.memExpiresAt > now && entry.expiresAt.getTime() > now) return entry.items;
    memory.delete(key);
    return null;
  }

  function rebuild(userId, mediaType, lib, basisHash) {
    const key = `${userId}:${mediaType}:${basisHash}`;
    if (!builds.has(key)) {
      builds.set(key, (async () => {
        const items = await sources.build(lib, mediaType);
        const expiresAt = new Date(Date.now() + DB_TTL_MS);
        await sources.writeRow({ userId, mediaType, items, basisHash, expiresAt });
        return remember(`${userId}:${mediaType}`, items, expiresAt, basisHash);
      })().catch((err) => {
        console.error('[recommendations] rebuild error:', err);
        return null;
      }).finally(() => builds.delete(key)));
    }
    return builds.get(key);
  }

  /**
   * Recomendaciones de un usuario, de más a menos afines. Si la biblioteca ha
   * cambiado o la lista ha caducado, devuelve la anterior (sin lo rechazado
   * desde entonces) y recalcula detrás: en frío son cientos de peticiones a
   * TMDb. Solo espera al cálculo quien aún no tiene ninguna lista.
   *
   * @param {string} userId
   * @param {'movie'|'tv'} mediaType
   * @param {{ lib: object, basisHash: string } | null} [preloaded=null]
   * @returns {Promise<Array>} recItem[]
   */
  return async function getUserRecommendations(userId, mediaType, preloaded = null) {
    const lib = preloaded?.lib || await sources.loadLibrary(userId);
    const basisHash = preloaded?.basisHash || libraryBasisHash(lib);
    const key = `${userId}:${mediaType}`;
    const remembered = recall(key, basisHash);
    if (remembered) return remembered;

    const row = await sources.readRow(userId, mediaType);
    const stored = refineRecommendationItems(row?.items, mediaType);
    if (row && row.basisHash === basisHash && row.expiresAt > new Date()) {
      return remember(key, stored, row.expiresAt, basisHash);
    }

    const building = rebuild(userId, mediaType, lib, basisHash);
    const rejected = rejectedIds(lib);
    const previous = stored.filter((item) => !rejected.has(titleKey(item)));
    return previous.length ? previous : (await building) ?? [];
  };
}

export const getUserRecommendations = createRecommendationStore({
  loadLibrary,
  readRow,
  writeRow,
  build: (lib, mediaType) => buildRecommendationItems(lib, mediaType, { db }),
});
