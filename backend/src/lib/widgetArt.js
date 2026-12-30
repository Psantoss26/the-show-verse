// Logotipo, géneros y sinopsis de un título para los widgets de Android, en el
// idioma de quien mira. Todo sale de una sola petición a TMDb que se guarda en
// tmdb_cache. Los logotipos no los guarda ninguna otra ruta del backend.

import { inArray } from 'drizzle-orm';
import { tmdbCache } from '../db/schema.js';

const CACHE_PREFIX = 'widget:art:v1:';
const TTL_MS = 1000 * 60 * 60 * 24 * 30;
const MAX_GENRES = 2;

// Como `heroLogoLanguages` en la web (src/lib/details/heroLogo.js).
const LOGO_LANGUAGES = { es: ['es', 'en', null], en: ['en', null, 'es'] };

// En español, primero el de España, luego sin país y por último otros países.
function countryRank(logo) {
  if (logo.iso_639_1 !== 'es' || logo.iso_3166_1 === 'ES') return 0;
  return logo.iso_3166_1 ? 2 : 1;
}

// Solo PNG: Android no pinta SVG y muchos traen la letra en negro.
function pickLogo(logos, language) {
  const order = LOGO_LANGUAGES[language];
  const rank = (logo) => order.indexOf(logo.iso_639_1 ?? null);
  const [best] = (Array.isArray(logos) ? logos : [])
    .filter((logo) => /\.png$/i.test(logo?.file_path || '') && rank(logo) !== -1)
    .sort((a, b) => rank(a) - rank(b)
      || countryRank(a) - countryRank(b)
      || (b.vote_count || 0) - (a.vote_count || 0));
  return best?.file_path || null;
}

/** Lo que usan los widgets de una ficha de TMDb pedida con `images`. */
export function pickWidgetArt(payload, language) {
  return {
    logoPath: pickLogo(payload?.images?.logos, language),
    genres: (payload?.genres || []).map((genre) => genre?.name).filter(Boolean).slice(0, MAX_GENRES),
    overview: payload?.overview?.trim() || null,
  };
}

async function readCache(db, keys, prefix, resolved) {
  try {
    const rows = await db
      .select({ cacheKey: tmdbCache.cacheKey, data: tmdbCache.data, expiresAt: tmdbCache.expiresAt })
      .from(tmdbCache)
      .where(inArray(tmdbCache.cacheKey, keys.map((key) => prefix + key)));
    for (const row of rows) {
      if (new Date(row.expiresAt) > new Date()) resolved.set(row.cacheKey.slice(prefix.length), row.data);
    }
  } catch {
    // La caché es una optimización: sin ella se pregunta a TMDb.
  }
}

/**
 * Map "movie:603" → { logoPath, genres, overview }. `resolved` se llena sobre
 * la marcha: quien tenga prisa usa lo que haya y el resto queda en la caché.
 */
export async function resolveWidgetArt(db, keys, language, resolved = new Map()) {
  const prefix = `${CACHE_PREFIX}${language}:`;
  const unique = [...new Set(keys)];
  if (!unique.length) return resolved;
  await readCache(db, unique, prefix, resolved);

  const apiKey = process.env.TMDB_API_KEY;
  if (!apiKey) return resolved;
  const locale = language === 'en' ? 'en-US' : 'es-ES';
  await Promise.all(unique.filter((key) => !resolved.has(key)).map(async (key) => {
    const [type, id] = key.split(':');
    try {
      const response = await fetch(
        `https://api.themoviedb.org/3/${type}/${id}?api_key=${apiKey}&language=${locale}`
          + '&append_to_response=images&include_image_language=es,en,null',
        { signal: AbortSignal.timeout(8000) },
      );
      // 404: el título ya no existe en TMDb; se recuerda para no repetir.
      if (!response.ok && response.status !== 404) return;
      const art = pickWidgetArt(response.ok ? await response.json() : null, language);
      resolved.set(key, art);
      const fetchedAt = new Date();
      const entry = { data: art, fetchedAt, expiresAt: new Date(fetchedAt.getTime() + TTL_MS) };
      await db
        .insert(tmdbCache)
        .values({ cacheKey: prefix + key, ...entry })
        .onConflictDoUpdate({ target: tmdbCache.cacheKey, set: entry });
    } catch {
      // Sin logotipo el widget escribe el título.
    }
  }));
  return resolved;
}
