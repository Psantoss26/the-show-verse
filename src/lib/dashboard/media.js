import { fetchTmdbImages } from "@/lib/tmdb/imageRequests";
// /src/lib/dashboard/media.js
// Helpers compartidos del dashboard de Inicio (MainDashboardClient + FeaturedHero).
// Funciones puras y cachés a nivel de módulo: al importarse en varios componentes
// comparten la misma instancia de caché.

import { TMDB_IMAGE_LANGS_PARAM } from "@/lib/tmdb/imageLanguages";
import { pickBestBackdropNoLang, pickLadderPoster } from "@/lib/details/tmdbImages";
import { pickBestBackdropByLangResVotes } from "@/lib/tmdb/artworkPicks";
import { requestListArtwork } from "@/lib/tmdb/artworkBatch";
import { getMediaTypeForItem } from "./mediaType.mjs";
import {
  readArtworkPreference,
  readPersistedArtworkOverride,
} from "@/lib/artworkApi";
import { tr } from "@/lib/language/activeLanguage";
import { readClientLanguage } from "@/lib/language/languageCookiesClient";

/* ---------- helpers de formato ---------- */
export const yearOf = (m) =>
  m?.release_date?.slice(0, 4) || m?.first_air_date?.slice(0, 4) || "";

export const ratingOf = (m) =>
  typeof m?.vote_average === "number" && m.vote_average > 0
    ? m.vote_average.toFixed(1)
    : "–";

// Etiqueta contextual de la casilla destacada (antes fija "MEJOR VALORADO"),
// compartida por el FeaturedHero y por las tarjetas spotlight de los 3 dashboards
// (Inicio, Películas y Series) para que TODAS muestren lo mismo. Elige el dato
// MÁS relevante de cada título usando solo campos disponibles al instante (nota
// TMDb + fecha), así varía por título y no depende de datos que cargan tarde
// (premios/IMDb) que provocarían parpadeo:
//   1. "Estreno"        → recién estrenado o inminente (±45 días).
//   2. "Mejor valorado" → nota TMDb ≥ 8,0 (excelente de verdad).
//   3. "Destacado"      → nota TMDb ≥ 7,0.
//   4. null             → sin etiqueta (no ocupa sitio).
export const getSpotlightBadge = (item, now = Date.now()) => {
  const dateStr = item?.release_date || item?.first_air_date || "";
  if (dateStr) {
    const released = new Date(dateStr);
    if (!Number.isNaN(released.getTime())) {
      // days > 0 → ya estrenado hace `days` días; days < 0 → se estrena dentro de
      // `-days` días. La fila "Estrenos y novedades" del backend son en su mayoría
      // PRÓXIMOS estrenos (hoy … +275 días para pelis; −30 … +275 para series),
      // así que la ventana cubre los próximos estrenos hasta ~9 meses vista y los
      // recién estrenados (últimos ~60 días). Antes era ±45 días y los próximos
      // estrenos a más de 45 días se quedaban sin la etiqueta "Estreno".
      const days = (now - released.getTime()) / 86400000;
      if (days >= -285 && days <= 60) return tr("Estreno");
    }
  }
  const rating = typeof item?.vote_average === "number" ? item.vote_average : NaN;
  if (Number.isFinite(rating)) {
    if (rating >= 8.0) return tr("Mejor valorado");
    if (rating >= 7.0) return tr("Destacado");
  }
  return null;
};

export const formatRuntime = (mins) => {
  if (!mins || typeof mins !== "number") return null;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h <= 0) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
};

export const buildImg = (path, size = "original") =>
  `https://image.tmdb.org/t/p/${size}${path}`;

export const PREVIEW_BACKDROP_SIZE = "w780";

// Tamaño de la vista previa al pasar el ratón en las filas de backdrops
// (DashboardBackdropRow, Continuar viendo, Calendario): el mismo que la de las
// filas de pósters (MainDashboardClient → `normalPreviewWidthClass`), cuya
// imagen 16:9 mide el alto de una tarjeta póster (220/260/300/340 px). El
// margen superior negativo es medio alto de imagen: con la carcasa en
// `top-1/2`, la IMAGEN queda centrada sobre la tarjeta y la info cuelga
// debajo, bien desde el primer render (ahí mide `usePreviewMorph`).
export const BACKDROP_PREVIEW_SIZE_CLASS =
  "w-[391px] -mt-[110px] sm:w-[462px] sm:-mt-[130px] md:w-[533px] md:-mt-[150px] xl:w-[604px] xl:-mt-[170px]";
export const BACKDROP_PREVIEW_IMAGE_SIZES =
  "(min-width:1280px) 604px, (min-width:768px) 533px, (min-width:640px) 462px, 391px";

// Vive en su propio módulo, sin dependencias, para poder probarlo con node --test
// (este fichero importa por alias `@/`, que el runner no resuelve). Se reexporta
// para no tocar a los ~15 consumidores que ya lo importan desde aquí.
export { getMediaTypeForItem };

export const getBackdropCacheKey = (item, mediaType = getMediaTypeForItem(item)) =>
  `${mediaType}:${item?.id}`;

export const getPreviewBackdropFallback = (item) =>
  item?.backdrop_path || item?.poster_path || null;

// En español, que es la clave del diccionario: se traduce al pintar con t().
export const GENRES = {
  28: "Acción",
  12: "Aventura",
  16: "Animación",
  35: "Comedia",
  80: "Crimen",
  99: "Documental",
  18: "Drama",
  10751: "Familia",
  14: "Fantasía",
  36: "Historia",
  27: "Terror",
  10402: "Música",
  9648: "Misterio",
  10749: "Romance",
  878: "Ciencia ficción",
  10770: "TV Movie",
  53: "Thriller",
  10752: "Bélica",
  37: "Western",
  10759: "Acción y aventura",
  10765: "Ciencia ficción y fantasía",
  10762: "Infantil",
  10763: "Noticias",
  10764: "Reality",
  10766: "Telenovela",
  10767: "Talk show",
  10768: "Guerra y política",
};

// TMDb NO traduce algunos géneros combinados de TV ("Action & Adventure",
// "Sci-Fi & Fantasy", "War & Politics"): aunque se pidan los detalles con
// `language=es-ES`, esos tres vuelven en inglés. Donde tenemos el `id` del
// género se resuelve con `GENRES`, pero hay sitios —las estadísticas del
// perfil— donde lo único que llega es el NOMBRE ya agregado, así que hace falta
// esta tabla nombre→nombre. Los valores salen de `GENRES` para que la redacción
// en español no se duplique.
const GENRE_NAME_ES = {
  Action: GENRES[28],
  Adventure: GENRES[12],
  Animation: GENRES[16],
  Comedy: GENRES[35],
  Crime: GENRES[80],
  Documentary: GENRES[99],
  Drama: GENRES[18],
  Family: GENRES[10751],
  Fantasy: GENRES[14],
  History: GENRES[36],
  Horror: GENRES[27],
  Music: GENRES[10402],
  Mystery: GENRES[9648],
  Romance: GENRES[10749],
  "Science Fiction": GENRES[878],
  "TV Movie": GENRES[10770],
  Thriller: GENRES[53],
  War: GENRES[10752],
  Western: GENRES[37],
  // Los tres que TMDb deja sin traducir, más las variantes con las que también
  // se los ve escritos.
  "Action & Adventure": GENRES[10759],
  "Sci-Fi & Fantasy": GENRES[10765],
  "Science Fiction & Fantasy": GENRES[10765],
  "War & Politics": GENRES[10768],
  Kids: GENRES[10762],
  News: GENRES[10763],
  Reality: GENRES[10764],
  Soap: GENRES[10766],
  Talk: GENRES[10767],
};

const GENRE_NAME_ES_LOOKUP = new Map(
  Object.entries(GENRE_NAME_ES).map(([english, spanish]) => [
    english.toLowerCase(),
    spanish,
  ]),
);

/** Nombre de género en el idioma activo. Si ya venía traducido al español, se parte de él. */
export function translateGenreName(name) {
  if (!name) return "";
  return tr(GENRE_NAME_ES_LOOKUP.get(String(name).trim().toLowerCase()) || name);
}

/* --------- precargar una imagen --------- */
export const imagePreloadCache = new Map();

export function preloadImage(src, options = {}) {
  if (!src) return Promise.resolve(false);
  if (imagePreloadCache.has(src)) return imagePreloadCache.get(src);

  const promise = new Promise((resolve) => {
    const img = new Image();
    img.decoding = "async";
    if (options.fetchPriority) {
      img.fetchPriority = options.fetchPriority;
    }
    img.onload = async () => {
      try {
        if (typeof img.decode === "function") {
          await img.decode();
        }
      } catch {}
      resolve(true);
    };
    img.onerror = () => resolve(false);
    img.src = src;
  });
  imagePreloadCache.set(src, promise);
  return promise;
}

/* =================== CACHÉS COMPARTIDOS (cliente) =================== */
export const movieExtrasCache = new Map();
export const movieBackdropCache = new Map();
export const movieImagesCache = new Map();

/* ============ Selecciones de artwork del usuario ("Portadas y fondos") ============ */
// Mismo contrato que DetailsClient (`initialFor`): la instantánea de
// preferencias de la CUENTA (la que AuthContext cachea en localStorage y
// revalida contra el servidor) manda sobre la copia local por título. Antes
// solo se leía la copia local, así que una portada, fondo o logo elegidos en
// otro dispositivo —o tras borrar los datos del navegador— no aparecían en el
// dashboard, Películas, Continuar viendo ni en la ficha rápida, aunque
// estuvieran guardados en la cuenta. Sin instantánea (sin sesión o primera
// visita del dispositivo) se usa la copia local, como hasta ahora.
const ARTWORK_KINDS = ["poster", "mobilePoster", "backdrop", "background", "logo"];

export function getArtworkPreference(movieId, mediaType = "movie") {
  const empty = Object.fromEntries(ARTWORK_KINDS.map((kind) => [kind, null]));
  if (typeof window === "undefined") return empty;

  const type = mediaType === "tv" ? "tv" : "movie";
  const snapshot = readPersistedArtworkOverride({ type, id: movieId });
  if (snapshot) {
    return Object.fromEntries(
      ARTWORK_KINDS.map((kind) => [kind, snapshot[kind] || null]),
    );
  }

  // La portada de la vista MÓVIL se elige aparte de la de escritorio (pestaña
  // "Portadas" de DetailsClient en móvil, kind `mobilePoster`). Es la que pinta
  // el hero de la ficha móvil y, por tanto, la ficha de teléfono del drawer.
  return Object.fromEntries(
    ARTWORK_KINDS.map((kind) => [
      kind,
      readArtworkPreference(`showverse:${type}:${movieId}:${kind}`) || null,
    ]),
  );
}

// El selector de backdrop del dashboard vive en `@/lib/tmdb/artworkPicks`
// (módulo puro) porque también lo usa el servidor al elegir el arte de las
// tarjetas en lote. Se reexporta para no tocar a quien ya lo importaba de aquí.
export { pickBestBackdropByLangResVotes };

export async function getMovieImages(itemId, mediaType = "movie", opts = {}) {
  const cacheKey = `${mediaType}:${itemId}`;
  if (movieImagesCache.has(cacheKey)) return movieImagesCache.get(cacheKey);

  const apiKey = process.env.NEXT_PUBLIC_TMDB_API_KEY;
  if (!apiKey) {
    const fallback = { posters: [], backdrops: [], logos: [] };
    movieImagesCache.set(cacheKey, fallback);
    return fallback;
  }

  try {
    const type = mediaType === "tv" ? "tv" : "movie";
    // No restringimos `include_image_language`: para las previews necesitamos
    // poder caer en cualquier backdrop con idioma si no existe versión inglesa.
    // El selector prioriza inglés y deja las imágenes sin idioma para el final.
    const j = await fetchTmdbImages(type, itemId, {
      allLanguages: true,
      priority: opts.priority,
    });
    if (!j) return { posters: [], backdrops: [], logos: [] };
    const posters = Array.isArray(j?.posters) ? j.posters : [];
    const backdrops = Array.isArray(j?.backdrops) ? j.backdrops : [];
    const logos = Array.isArray(j?.logos) ? j.logos : [];

    const data = { posters, backdrops, logos };
    movieImagesCache.set(cacheKey, data);
    return data;
  } catch {
    return { posters: [], backdrops: [], logos: [] };
  }
}

// ARTE DE LAS TARJETAS, EN LOTE.
//
// Cada tarjeta de los dashboards pedía su /images a TMDb desde el navegador
// (todos los idiomas, decenas de KB por título): Inicio sin hacer scroll eran
// ~435 peticiones y ~1 MB de JSON, y las tarjetas visibles esperaban en la
// misma cola que las de filas y slides fuera de pantalla. El servidor
// (/api/tmdb/artwork) aplica los MISMOS selectores (lib/tmdb/artworkPicks),
// agrupa los títulos que se piden a la vez en una sola petición y guarda la
// elección para todos los usuarios: lo que llega al navegador son rutas.
// `undefined` = el lote no respondió; entonces se cae a /images como antes.
const BATCHED_BACKDROP_OPTIONS = new Set(["originalLanguage", "offset", "minWidth"]);

function batchedBackdropField(opts) {
  for (const [name, value] of Object.entries(opts || {})) {
    if (value === undefined) continue;
    if (!BATCHED_BACKDROP_OPTIONS.has(name)) return null;
    if (name === "minWidth" && value !== 1200) return null;
  }
  const offset = Number(opts?.offset) || 0;
  if (offset === 0) return "dashboardBackdrop";
  if (offset === 1) return "dashboardBackdropAlt";
  return null;
}

async function requestBatchedPick(itemId, mediaType, field) {
  const picks = await requestListArtwork(mediaType, itemId);
  if (!picks || !Object.hasOwn(picks, field)) return undefined;
  return picks[field] || null;
}

export async function fetchBestBackdrop(itemId, mediaType = "movie", opts = {}) {
  const field = batchedBackdropField(opts);
  if (field) {
    const batched = await requestBatchedPick(itemId, mediaType, field);
    if (batched !== undefined) return batched;
  }

  const { backdrops } = await getMovieImages(itemId, mediaType);
  if (!Array.isArray(backdrops) || backdrops.length === 0) return null;

  const best = pickBestBackdropByLangResVotes(backdrops, {
    minWidth: 1200,
    artLanguage: readClientLanguage().art,
    ...opts,
  });

  return best?.file_path || null;
}

// El selector de backdrop textless vive en `@/lib/details/tmdbImages` —un módulo
// sin dependencias— porque lo comparten el héroe de este modal y el fondo de
// DetailsClient, y tenerlo dos veces fue justo lo que los hizo elegir imágenes
// distintas para el mismo título. Se reexporta para no tocar a quien ya lo
// importaba desde aquí.
export { pickBestBackdropNoLang };

export async function fetchBestBackdropNoLang(itemId, mediaType = "movie", opts = {}) {
  const { backdrops } = await getMovieImages(itemId, mediaType, {
    priority: opts.priority,
  });
  const best = pickBestBackdropNoLang(backdrops, opts);
  return best?.file_path || null;
}

export async function preparePreviewBackdrop(item, backdropOverride) {
  if (!item?.id) return null;

  const mediaType = getMediaTypeForItem(item);
  const backdropCacheKey = getBackdropCacheKey(item, mediaType);
  let backdropPath =
    backdropOverride || movieBackdropCache.get(backdropCacheKey);

  if (backdropPath === undefined) {
    try {
      backdropPath =
        (await fetchBestBackdrop(item.id, mediaType, {
          originalLanguage: item.original_language,
        })) ||
        getPreviewBackdropFallback(item);
    } catch {
      backdropPath = getPreviewBackdropFallback(item);
    }

    movieBackdropCache.set(backdropCacheKey, backdropPath);
  }

  if (backdropPath) {
    await preloadImage(buildImg(backdropPath, PREVIEW_BACKDROP_SIZE));
  }

  return backdropPath || null;
}

export async function fetchBestPoster(itemId, mediaType = "movie", opts = {}) {
  const batched = await requestBatchedPick(itemId, mediaType, "poster");
  if (batched !== undefined) return batched;

  const { posters } = await getMovieImages(itemId, mediaType);
  if (!Array.isArray(posters) || posters.length === 0) return null;

  const best = pickLadderPoster(posters, {
    originalLanguage: opts.originalLanguage,
    artLanguage: readClientLanguage().art,
  });

  return best?.file_path || null;
}

/* ========== Artwork para secciones de visionado (En progreso/Completadas) ========== */
const watchingPosterChoiceCache = new Map();
const watchingPosterInFlight = new Map();
const watchingBackdropChoiceCache = new Map();
const watchingBackdropInFlight = new Map();

// Escalera de idioma de toda la app (lib/tmdb/imageLanguageLadder).
const pickBestWatchingPoster = (posters, originalLanguage) =>
  pickLadderPoster(posters, { originalLanguage, artLanguage: readClientLanguage().art });
const pickBestWatchingBackdrop = (backdrops, originalLanguage) =>
  pickBestBackdropByLangResVotes(backdrops, {
    minWidth: 1200,
    originalLanguage,
    artLanguage: readClientLanguage().art,
  });

async function fetchWatchingImages(itemId, mediaType = "movie", originalLanguage) {
  const apiKey = process.env.NEXT_PUBLIC_TMDB_API_KEY;
  if (!apiKey || !itemId) return { posters: [], backdrops: [] };

  try {
    const type = mediaType === "tv" ? "tv" : "movie";
    const j = await fetchTmdbImages(type, itemId, { originalLanguage });
    if (!j) return { posters: [], backdrops: [] };
    return {
      posters: Array.isArray(j?.posters) ? j.posters : [],
      backdrops: Array.isArray(j?.backdrops) ? j.backdrops : [],
    };
  } catch {
    return { posters: [], backdrops: [] };
  }
}

export async function fetchBestWatchingPoster(itemId, mediaType = "movie", originalLanguage) {
  const type = mediaType === "tv" ? "tv" : "movie";
  const key = `${type}:${itemId}`;
  if (watchingPosterChoiceCache.has(key)) {
    return watchingPosterChoiceCache.get(key);
  }
  if (watchingPosterInFlight.has(key)) return watchingPosterInFlight.get(key);

  const promise = (async () => {
    const { posters } = await fetchWatchingImages(itemId, type, originalLanguage);
    const chosen = pickBestWatchingPoster(posters, originalLanguage)?.file_path || null;
    watchingPosterChoiceCache.set(key, chosen);
    watchingPosterInFlight.delete(key);
    return chosen;
  })();

  watchingPosterInFlight.set(key, promise);
  return promise;
}

export async function fetchBestWatchingBackdrop(itemId, mediaType = "movie", originalLanguage) {
  const type = mediaType === "tv" ? "tv" : "movie";
  const key = `${type}:${itemId}`;
  if (watchingBackdropChoiceCache.has(key)) {
    return watchingBackdropChoiceCache.get(key);
  }
  if (watchingBackdropInFlight.has(key)) return watchingBackdropInFlight.get(key);

  const promise = (async () => {
    const { backdrops } = await fetchWatchingImages(itemId, type, originalLanguage);
    const chosen = pickBestWatchingBackdrop(backdrops, originalLanguage)?.file_path || null;
    watchingBackdropChoiceCache.set(key, chosen);
    watchingBackdropInFlight.delete(key);
    return chosen;
  })();

  watchingBackdropInFlight.set(key, promise);
  return promise;
}

// Selecciona el mejor cartel SIN idioma (textless). Si no hay textless, cae al
// de mayor resolución disponible.
export function pickBestPosterNoLang(
  list,
  { minWidth = 500, fallbackToAny = true } = {},
) {
  if (!Array.isArray(list) || list.length === 0) return null;

  const norm = (v) => (v ? String(v).toLowerCase().split("-")[0] : null);
  const noLang = list.filter((p) => !norm(p?.iso_639_1));
  if (!noLang.length && !fallbackToAny) return null;
  const pool = noLang.length ? noLang : list;

  const sized = pool.filter((p) => (p?.width || 0) >= minWidth);
  const candidates = sized.length ? sized : pool;

  return (
    [...candidates].sort(
      (a, b) =>
        (b?.width || 0) - (a?.width || 0) ||
        (b?.vote_average || 0) - (a?.vote_average || 0),
    )[0] || null
  );
}

export async function fetchBestPosterNoLang(
  itemId,
  mediaType = "movie",
  opts = {},
) {
  const { posters } = await getMovieImages(itemId, mediaType, {
    priority: opts.priority,
  });
  const best = pickBestPosterNoLang(posters, opts);
  return best?.file_path || null;
}

/* =================== LOGOS (arte del título) =================== */
const isPngLogo = (logo) => /\.png$/i.test(logo?.file_path || "");

// Prioridad: PNG > idioma > votos.
//
// POR QUÉ EL PNG MANDA SOBRE TODO LO DEMÁS
// Los logos SVG de TMDb suelen ser versiones vectoriales monocromas pensadas
// para recolorear, y muchas traen la letra en NEGRO: sobre los fondos oscuros de
// la app quedan invisibles. Los PNG llevan el arte tal cual (blanco/color) con
// transparencia, así que siempre se ven. Por eso el peso del formato (1e6)
// domina sobre el de idioma (miles): un PNG gana SIEMPRE, aunque el SVG esté en
// mejor idioma o tenga más votos. Si un título solo tiene SVG, todos puntúan 0
// en formato y la elección recae en idioma+votos como antes: nunca nos quedamos
// sin logo.
//
// El comentario que había aquí afirmaba que se prefería el formato, pero el
// scoring NO miraba la extensión: solo idioma y votos. Un SVG con más votos que
// los PNG de su mismo idioma se llevaba la elección. Verificado contra la API:
// ocurre en ~4% de los títulos (2 de 49 barridos; p. ej. los IDs 510 y 769,
// donde el SVG en inglés ganaba por tener 6 y 4 votos).
function pickBestLogoByLang(logos, order = ["es", "en", null]) {
  if (!Array.isArray(logos) || logos.length === 0) return null;
  const score = (l) => {
    const langIdx = order.indexOf(l?.iso_639_1 ?? null);
    const langScore = langIdx === -1 ? 0 : (order.length - langIdx) * 1000;
    const formatScore = isPngLogo(l) ? 1_000_000 : 0;
    return formatScore + langScore + (l?.vote_count || 0);
  };
  return [...logos].sort((a, b) => score(b) - score(a))[0] || null;
}

// Caché dedicada de logos. Igual que con backdrops/pósters, pedimos los logos
// SIN `include_image_language` para que TMDb devuelva los de TODOS los idiomas.
// Así nunca nos quedamos sin logo cuando un título solo lo tiene en otro idioma
// (p. ej. solo el original); el selector ya prioriza es/en/null y, si no, el más
// votado de cualquier idioma.
export const movieLogosCache = new Map(); // `${mediaType}:${id}` -> logos[]

export async function getTitleLogos(itemId, mediaType = "movie", opts = {}) {
  const cacheKey = `${mediaType}:${itemId}`;
  if (movieLogosCache.has(cacheKey)) return movieLogosCache.get(cacheKey);

  const apiKey = process.env.NEXT_PUBLIC_TMDB_API_KEY;
  if (!apiKey || !itemId) {
    movieLogosCache.set(cacheKey, []);
    return [];
  }

  try {
    const type = mediaType === "tv" ? "tv" : "movie";
    const j = await fetchTmdbImages(type, itemId, {
      allLanguages: true,
      priority: opts.priority,
    });
    if (!j) return [];
    const logos = Array.isArray(j?.logos) ? j.logos : [];
    movieLogosCache.set(cacheKey, logos);
    return logos;
  } catch {
    return [];
  }
}

// Orden de idiomas del logo de CABECERA, el mismo en la ficha (DetailsClient),
// la ficha rápida (DetailModal) y el destacado del dashboard (FeaturedHero):
// inglés -> sin idioma -> español y, si no, el más votado de cualquier idioma.
// Sin elección propia ni más votada, los tres enseñan así el mismo logo.
export const HERO_LOGO_LANGS = Object.freeze(["en", null, "es"]);

export async function fetchBestLogo(
  itemId,
  mediaType = "movie",
  preferLangs = ["es", "en", null],
  opts = {},
) {
  const logos = await getTitleLogos(itemId, mediaType, opts);
  const best = pickBestLogoByLang(logos, preferLangs);
  return best?.file_path || null;
}

/**
 * ¿Llegó de verdad el /images del título? `getMovieImages` y `getTitleLogos`
 * solo guardan en caché las respuestas buenas: si la red falla devuelven listas
 * vacías SIN cachear, indistinguibles de «el título no tiene arte». Esto separa
 * ambos casos para no tomar un fallo de red por la elección definitiva.
 */
export function hasCachedTitleImages(itemId, mediaType = "movie") {
  const cacheKey = `${mediaType}:${itemId}`;
  return movieImagesCache.has(cacheKey) && movieLogosCache.has(cacheKey);
}

/**
 * El mejor logo YA en caché, sin pedir nada: `undefined` si aún no se sabe
 * (hay que llamar a `fetchBestLogo`), `null` si el título no tiene logo y la
 * ruta si lo tiene. Permite pintar el estado final desde el primer render.
 */
export function peekBestLogo(itemId, mediaType = "movie", preferLangs = ["es", "en", null]) {
  const cacheKey = `${mediaType}:${itemId}`;
  if (!movieLogosCache.has(cacheKey)) return undefined;
  return pickBestLogoByLang(movieLogosCache.get(cacheKey), preferLangs)?.file_path || null;
}

/* =================== TRAILERS (TMDb videos) =================== */
export const movieTrailerCache = new Map();
export const movieTrailerInFlight = new Map();

export function pickBestTrailer(videos) {
  if (!Array.isArray(videos) || videos.length === 0) return null;

  const yt = videos.filter((v) => v?.site === "YouTube" && v?.key);
  if (!yt.length) return null;

  const preferredLang = yt.filter(
    (v) =>
      v?.iso_639_1 === "en" || v?.iso_3166_1 === "US" || v?.iso_3166_1 === "GB",
  );

  const pool = preferredLang.length ? preferredLang : yt;
  const trailers = pool.filter((v) => v?.type === "Trailer");
  const teasers = pool.filter((v) => v?.type === "Teaser");
  const candidates = trailers.length
    ? trailers
    : teasers.length
      ? teasers
      : pool;

  const score = (v) => {
    const official = v?.official ? 100 : 0;
    const typeScore =
      v?.type === "Trailer" ? 50 : v?.type === "Teaser" ? 20 : 0;
    const size = typeof v?.size === "number" ? v.size : 0;
    return official + typeScore + size;
  };

  return [...candidates].sort((a, b) => score(b) - score(a))[0] || null;
}

export async function fetchBestTrailer(itemId, mediaType = "movie") {
  try {
    const apiKey = process.env.NEXT_PUBLIC_TMDB_API_KEY;
    if (!apiKey || !itemId) return null;

    const type = mediaType === "tv" ? "tv" : "movie";
    const url =
      `https://api.themoviedb.org/3/${type}/${itemId}/videos` +
      `?api_key=${apiKey}&language=en-US`;

    const r = await fetch(url, { cache: "force-cache" });
    if (!r.ok) return null;

    const j = await r.json();
    const results = Array.isArray(j?.results) ? j.results : [];
    const best = pickBestTrailer(results);

    if (!best?.key) return null;
    // `name` y `published_at` los muestra el modal de vídeo.
    const { key, site, type: videoType, name, published_at } = best;
    return { key, site, type: videoType, name, published_at };
  } catch {
    return null;
  }
}

export async function getBestTrailerCached(itemId, mediaType = "movie") {
  const cacheKey = `${mediaType}:${itemId}`;
  if (movieTrailerCache.has(cacheKey)) return movieTrailerCache.get(cacheKey);
  if (movieTrailerInFlight.has(cacheKey))
    return movieTrailerInFlight.get(cacheKey);

  const p = (async () => {
    const t = await fetchBestTrailer(itemId, mediaType);
    movieTrailerCache.set(cacheKey, t || null);
    movieTrailerInFlight.delete(cacheKey);
    return t || null;
  })();

  movieTrailerInFlight.set(cacheKey, p);
  return p;
}
