// backend/src/dashboard/titleTraits.js
// Rasgos de un título (géneros, temas, personas, idioma y década) para el
// perfil de gustos. Una petición a TMDb por título, guardada en tmdb_cache.

import { inArray } from 'drizzle-orm';
import { tmdbCache } from '../db/schema.js';
import { tmdbGet } from './tmdb.js';

const CACHE_PREFIX = 'title:traits:v1:';
const TTL_MS = 1000 * 60 * 60 * 24 * 90;
const CONCURRENCY = 6; // deja hueco al resto del catálogo en el cupo de tmdbGet
const DB_CHUNK = 200;
const MEMORY_MAX = 5000;
const CAST_MAX = 5;
const WRITER_JOBS = new Set(['Writer', 'Screenplay']);
const memory = new Map();

const idsOf = (list) => (list ?? []).map((entry) => Number(entry.id)).filter(Boolean);

export function traitsFromTmdb(mediaType, payload) {
  const crew = payload?.credits?.crew ?? [];
  const people = new Map();
  const add = (list, role) => {
    for (const { id, name } of list) if (id && !people.has(id)) people.set(id, { id, name, role });
  };
  if (mediaType === 'tv') add(payload?.created_by ?? [], 'creator');
  else {
    add(crew.filter((c) => c.job === 'Director'), 'director');
    add(crew.filter((c) => WRITER_JOBS.has(c.job)), 'writer');
  }
  add((payload?.credits?.cast ?? []).slice(0, CAST_MAX), 'cast');
  const year = Number(String(payload?.release_date || payload?.first_air_date || '').slice(0, 4));
  return {
    genres: idsOf(payload?.genres),
    keywords: idsOf(payload?.keywords?.keywords ?? payload?.keywords?.results),
    people: [...people.values()],
    language: payload?.original_language || null,
    decade: year ? Math.floor(year / 10) * 10 : null,
  };
}

function remember(key, traits) {
  if (memory.size >= MEMORY_MAX) memory.delete(memory.keys().next().value);
  memory.set(key, traits);
}

async function readCached(db, keys, resolved) {
  for (let i = 0; i < keys.length; i += DB_CHUNK) {
    const rows = await db
      .select({ cacheKey: tmdbCache.cacheKey, data: tmdbCache.data, expiresAt: tmdbCache.expiresAt })
      .from(tmdbCache)
      .where(inArray(tmdbCache.cacheKey, keys.slice(i, i + DB_CHUNK).map((key) => CACHE_PREFIX + key)));
    for (const row of rows) {
      if (!row.data?.traits || new Date(row.expiresAt) <= new Date()) continue;
      const key = row.cacheKey.slice(CACHE_PREFIX.length);
      resolved.set(key, row.data.traits);
      remember(key, row.data.traits);
    }
  }
}

/**
 * Map "movie:603" → rasgos. Lo que TMDb no devuelva falta en el mapa.
 * Sin `db` solo usa memoria y red; con `cachedOnly` no sale a la red.
 */
export async function resolveTitleTraits(keys, { db = null, cachedOnly = false } = {}) {
  const resolved = new Map();
  const unique = [...new Set(keys)];
  for (const key of unique) if (memory.has(key)) resolved.set(key, memory.get(key));
  const pending = unique.filter((key) => !resolved.has(key));
  // La caché es una optimización: si falla, se pregunta a TMDb.
  if (db && pending.length) await readCached(db, pending, resolved).catch(() => {});
  if (cachedOnly) return resolved;

  const missing = pending.filter((key) => !resolved.has(key));
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, missing.length) }, async () => {
    while (next < missing.length) {
      const key = missing[next++];
      const [mediaType, id] = key.split(':');
      const payload = await tmdbGet(`/${mediaType}/${id}`, { append_to_response: 'keywords,credits' }).catch(() => null);
      if (!payload) continue;
      const traits = traitsFromTmdb(mediaType, payload);
      resolved.set(key, traits);
      remember(key, traits);
      if (!db) continue;
      const row = { data: { traits }, fetchedAt: new Date(), expiresAt: new Date(Date.now() + TTL_MS) };
      await db.insert(tmdbCache).values({ cacheKey: CACHE_PREFIX + key, ...row })
        .onConflictDoUpdate({ target: tmdbCache.cacheKey, set: row }).catch(() => {});
    }
  }));
  return resolved;
}
