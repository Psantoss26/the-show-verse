// Vídeos de un título (película o serie) o de una temporada: TMDb localiza la
// respuesta y muchos títulos solo tienen tráileres en inglés, así que se piden
// ambos idiomas, se unen sin duplicados, se quedan los reproducibles y se
// ordenan con el criterio compartido (`rankVideo`). Si no hay ninguno, se
// buscan en los demás idiomas, empezando por el original del título: un tráiler
// en japonés es mejor que una sección vacía.

import { getVideos } from "@/lib/api/tmdb";
import { playableRankedVideos } from "@/lib/details/videos";
import { contentLocale } from "@/lib/language/activeLanguage";

// TMDb no tiene comodín para «todos los idiomas» e ignora los que pasan del
// quinto en `include_video_language`: se piden en lotes de cinco.
const LANGUAGES_PER_REQUEST = 5;
const VIDEO_LANGUAGES = [
  "ja", "ko", "fr", "de", "it", "pt", "zh", "cn", "ru", "hi", "tr", "pl",
  "nl", "sv", "da", "no", "fi", "cs", "hu", "ro", "el", "uk", "th", "id",
  "vi", "ar", "he", "fa", "ta", "te", "ml", "kn", "bn", "ca", "gl", "eu",
  "bg", "sr", "hr", "sk", "ms", "tl", "es", "en", "null",
];

/** Vídeos de una petición; lanza si TMDb falla. */
async function requestVideos(type, id, language, includeVideoLanguage) {
  const { results } = await getVideos(type, id, language, {
    includeVideoLanguage,
    distinguishErrors: true,
  });
  return results;
}

/**
 * Vídeos reproducibles en cualquier idioma, para cuando no los hay en los del
 * usuario: primero los del idioma original (valor o promesa) y, si tampoco hay,
 * los de los demás. Lanza si no encuentra ninguno y alguna petición ha fallado:
 * no se puede saber si el título no tiene vídeos.
 */
async function fetchOtherLanguageVideos(type, id, originalLanguage) {
  const request = (languages) => requestVideos(type, id, contentLocale(), languages);

  const original = await originalLanguage;
  if (original) {
    const videos = playableRankedVideos(await request(original));
    if (videos.length > 0) return videos;
  }

  const rest = VIDEO_LANGUAGES.filter((lang) => lang !== original);
  const batches = [];
  for (let i = 0; i < rest.length; i += LANGUAGES_PER_REQUEST) {
    batches.push(request(rest.slice(i, i + LANGUAGES_PER_REQUEST).join(",")));
  }
  const settled = await Promise.allSettled(batches);
  const videos = playableRankedVideos(settled.flatMap(({ value }) => value || []));
  const failed = settled.find(({ status }) => status === "rejected");
  if (videos.length === 0 && failed) throw failed.reason;
  return videos;
}

/**
 * Vídeos reproducibles de un título, ordenados por relevancia: los que ya trae
 * la ficha (`initialVideos`), los del idioma del usuario y los ingleses. Solo
 * si no hay ninguno, los de otros idiomas. Un fallo de TMDb cuenta como vacío.
 */
export async function fetchTitleVideos(
  type,
  id,
  { originalLanguage, initialVideos = [] } = {},
) {
  const settled = await Promise.allSettled([
    requestVideos(type, id, contentLocale()),
    requestVideos(type, id, "en-US"),
  ]);
  const videos = playableRankedVideos([
    ...initialVideos,
    ...settled.flatMap(({ value }) => value || []),
  ]);
  // Con las dos peticiones fallidas no hay red: no se insiste con más idiomas.
  if (videos.length > 0 || settled.every(({ status }) => status === "rejected")) return videos;
  return fetchOtherLanguageVideos(type, id, originalLanguage).catch(() => []);
}

const cache = new Map(); // "tv:1396" -> Promise<Array>

/** `fetchTitleVideos` con caché. */
export function loadTitleVideos(mediaType, id, originalLanguage) {
  const type = mediaType === "tv" ? "tv" : "movie";
  if (!id) return Promise.resolve([]);
  const key = `${type}:${id}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const request = fetchTitleVideos(type, id, { originalLanguage }).then((videos) => {
    // Una lista vacía (o un fallo) no se memoriza: se reintenta la próxima vez.
    if (videos.length === 0) cache.delete(key);
    return videos;
  });
  cache.set(key, request);
  return request;
}

const seasonCache = new Map(); // "1396:5" -> Promise<Array>

/**
 * Vídeos de UNA temporada (/tv/{id}/season/{n}/videos). Sus vídeos casi
 * siempre están solo en inglés, así que se piden todos los idiomas útiles en
 * una petición (`include_video_language`), en vez de una por idioma. Si no hay
 * ninguno, se buscan en los demás idiomas; `originalLanguage` puede ser una
 * promesa, que solo se espera en ese caso.
 */
export function loadSeasonVideos(showId, seasonNumber, originalLanguage) {
  const season = Number(seasonNumber);
  if (!showId || !Number.isInteger(season) || season < 0) return Promise.resolve([]);
  const key = `${showId}:${season}`;
  const cached = seasonCache.get(key);
  if (cached) return cached;

  const path = `${showId}/season/${season}`;
  const request = requestVideos("tv", path, contentLocale(), "es,en,null")
    .then((results) => {
      const videos = playableRankedVideos(results);
      return videos.length > 0
        ? videos
        : fetchOtherLanguageVideos("tv", path, originalLanguage);
    })
    .catch(() => {
      // Fallo de red: no se memoriza, se reintenta al volver.
      seasonCache.delete(key);
      return [];
    });
  seasonCache.set(key, request);
  return request;
}

/**
 * Vídeos de una temporada que ya trajo el servidor (page.jsx de la temporada):
 * quedan en la caché y el cliente no los vuelve a pedir. Una lista vacía no se
 * guarda: el servidor solo pide español e inglés y `loadSeasonVideos` busca en
 * los demás idiomas.
 */
export function primeSeasonVideos(showId, seasonNumber, videos) {
  const season = Number(seasonNumber);
  if (!showId || !Number.isInteger(season) || !videos?.length) return;
  seasonCache.set(`${showId}:${season}`, Promise.resolve(videos));
}
