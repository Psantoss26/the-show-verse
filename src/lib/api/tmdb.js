// /lib/api/tmdb.js
import { offlineMutationFetch } from "@/lib/offline/syncQueue";
import {
  cacheAddFavorite,
  cacheRemoveFavorite,
  cacheAddWatchlist,
  cacheRemoveWatchlist,
} from "@/lib/userLists/optimisticListCache";
import {
  getTmdbErrorCode,
  getTmdbRetryDelayMs,
  isHeavyTmdbPayload,
  isTmdbNotFound,
  isTmdbTransientError,
  isTmdbTransientStatus,
} from "@/lib/api/tmdbRetry";
import { normalizeImageLanguage, tmdbImageLanguages } from "@/lib/tmdb/imageLanguageLadder";
import { readClientLanguage } from "@/lib/language/languageCookiesClient";
import { rankRecommendations } from "@/lib/details/recommendationRanking";
import { contentLocale, tr } from "@/lib/language/activeLanguage";

const API_KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY;
const BASE_URL = "https://api.themoviedb.org/3";
const IS_SERVER = typeof window === "undefined";

// En el navegador, el idioma elegido por el usuario. El servidor no lo sabe
// aquí: quien pinta la página lo pasa (readRequestLanguage).
const defaultLanguage = () => readClientLanguage().tmdb;

// Sin idioma no se añade nada: buildUrl pone el de siempre.
const languageParam = (language) => (language ? { language } : {});

function buildUrl(path, params = {}) {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;

  const url = new URL(`${BASE_URL}${normalizedPath}`);
  url.searchParams.set("api_key", API_KEY || "");

  if (!("language" in params)) {
    url.searchParams.set("language", defaultLanguage());
  }

  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  });

  return url.toString();
}

export function hasTmdbClientRuntime() {
  return Boolean(API_KEY);
}

function hasTmdbAccountSession(accountId, sessionId) {
  return (
    Boolean(accountId) &&
    Boolean(sessionId) &&
    sessionId !== "showverse" &&
    /^\d+$/.test(String(accountId))
  );
}

// Fallo TEMPORAL de TMDb/red (5xx, 429, timeout, desconexión…), a diferencia de
// un 404 real (recurso inexistente). Solo se lanza cuando el llamador pide
// distinguirlos (`distinguishErrors`), para que una ficha no muestre "página no
// encontrada" cuando en realidad el servidor no estaba disponible.
export class TmdbUnavailableError extends Error {
  constructor(message, { status = null, cause = null } = {}) {
    super(message || "TMDb temporarily unavailable");
    this.name = "TmdbUnavailableError";
    this.status = status;
    if (cause) this.cause = cause;
  }
}

/**
 * Cliente TMDb con:
 * - Timeout
 * - Caching en servidor (ISR) para endpoints de catálogo
 * - Menos ruido en consola con aborts
 *
 * `options.distinguishErrors`: por defecto `tmdb()` devuelve `null` ante
 * CUALQUIER fallo (404 real o caída temporal), lo que en la ruta de la ficha se
 * traduce en un `notFound()` permanente. Con esta opción activada, solo el 404
 * real devuelve `null`; los fallos temporales (5xx/429/timeout/red) lanzan
 * `TmdbUnavailableError` tras agotar los reintentos, para poder mostrar un
 * estado de "reintentar" en vez de un "no encontrado" engañoso.
 */
async function tmdb(path, params = {}, options = {}) {
  if (!API_KEY) {
    console.error("TMDb API key missing (NEXT_PUBLIC_TMDB_API_KEY)");
    return null;
  }

  // En servidor: timeout más corto, caching por defecto
  // En cliente: dejamos más margen al usuario
  const defaultTimeoutMs = isHeavyTmdbPayload(path, params)
    ? IS_SERVER
      ? 15000
      : 12000
    : IS_SERVER
      ? 8000
      : 12000;
  const {
    timeoutMs = defaultTimeoutMs,
    retries = 2,
    distinguishErrors = false,
    ...fetchOptions
  } = options;
  const attempts = Math.max(1, Number(retries || 0) + 1);
  // Ante un fallo temporal (tras agotar reintentos): con `distinguishErrors`
  // lanzamos para no confundirlo con un 404; si no, mantenemos el `null` de
  // siempre (el resto del código lo trata con degradación elegante).
  const failUnavailable = (message, { status = null, cause = null } = {}) => {
    if (distinguishErrors) {
      throw new TmdbUnavailableError(message, { status, cause });
    }
    return null;
  };
  let lastError = null;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      // En servidor: cacheamos y revalidamos cada 10 min por defecto.
      // En cliente: no-store (el browser ya gestiona su propio cache HTTP).
      const baseInit = IS_SERVER
        ? {
            cache: "force-cache",
            next: { revalidate: 60 * 10 }, // 10 minutos
          }
        : {
            cache: "no-store",
          };

      const res = await fetch(buildUrl(path, params), {
        ...baseInit,
        ...fetchOptions, // permite override: cache, next, headers...
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      const text = await res.text().catch(() => "");
      let json = {};
      if (text) {
        try {
          json = JSON.parse(text);
        } catch {
          json = {};
        }
      }

      if (!res.ok) {
        // 404 / status_code 34 => recurso inexistente
        if (isTmdbNotFound(res.status, json)) {
          return null;
        }

        if (isTmdbTransientStatus(res.status) && attempt < attempts - 1) {
          await new Promise((resolve) =>
            setTimeout(
              resolve,
              getTmdbRetryDelayMs({
                attempt,
                retryAfter: res.headers?.get?.("retry-after"),
              }),
            ),
          );
          continue;
        }

        console.warn("TMDb error:", res.status, path, json);
        return failUnavailable(tr("TMDb HTTP {status} en {path}", { status: res.status, path }), {
          status: res.status,
        });
      }

      return json;
    } catch (e) {
      clearTimeout(timeoutId);
      lastError = e;
      const code = getTmdbErrorCode(e);

      if (attempt < attempts - 1 && isTmdbTransientError(e)) {
        await new Promise((resolve) =>
          setTimeout(resolve, getTmdbRetryDelayMs({ attempt })),
        );
        continue;
      }

      // Abort típico por cambio de ruta / navegación / timeout
      if (e?.name === "AbortError" || code === "UND_ERR_ABORTED") {
        return failUnavailable(tr("TMDb abort/timeout en {path}", { path }), { cause: e });
      }

      // Timeout de conexión real hasta TMDb
      if (code === "UND_ERR_CONNECT_TIMEOUT") {
        console.warn("[TMDb] Timeout de conexión con TMDb en", path);
        return failUnavailable(tr("TMDb connect timeout en {path}", { path }), { cause: e });
      }

      console.error("TMDb fetch error:", path, e);
      return failUnavailable(tr("TMDb fetch error en {path}", { path }), { cause: e });
    }
  }

  if (lastError) console.error("TMDb fetch error:", path, lastError);
  return failUnavailable(tr("TMDb sin respuesta en {path}", { path }), { cause: lastError });
}

/* -------------------- Películas (Movies) -------------------- */
export async function fetchTopRatedMovies(minVotes = 1000, { language } = {}) {
  // Usar /discover en lugar de /top_rated para poder filtrar por votos mínimos
  const data = await tmdb("/discover/movie", {
    sort_by: "vote_average.desc",
    "vote_count.gte": minVotes,
    page: 1,
    ...languageParam(language),
  });
  return data?.results || [];
}

export async function fetchTrendingMovies({ language } = {}) {
  const data = await tmdb("/trending/movie/week", languageParam(language));
  return data?.results || [];
}

export async function fetchPopularMovies({ language } = {}) {
  const data = await tmdb("/movie/popular", { page: 1, ...languageParam(language) });
  return data?.results || [];
}

/**
 * Recomendadas para el usuario (si tu flujo usa esto).
 * Ojo: este endpoint puede no estar habilitado para todos los setups.
 * Fallback: [] si no existe o falla.
 */
export async function fetchRecommendedMovies(sessionId) {
  if (!sessionId) return [];
  const data = await tmdb("/account/0/recommendations", {
    session_id: sessionId,
  });
  return data?.results || [];
}

export async function fetchDramaMovies() {
  const data = await tmdb("/discover/movie", {
    with_genres: 18,
    sort_by: "vote_average.desc",
    "vote_count.gte": 100,
    page: 1,
  });
  return data?.results || [];
}

export async function fetchCultClassics() {
  // lista pública de ejemplo (id 8146) — puede variar
  const data = await tmdb("/list/8146", { language: contentLocale() });
  return data?.items || [];
}

export async function fetchPopularInCountry(countryCode = "US") {
  const data = await tmdb("/discover/movie", {
    region: countryCode,
    sort_by: "popularity.desc",
    page: 1,
  });
  return data?.results || [];
}

export async function fetchTopActionMovies() {
  const data = await tmdb("/discover/movie", {
    with_genres: 28,
    sort_by: "vote_average.desc",
    "vote_count.gte": 200,
    page: 1,
  });
  return data?.results || [];
}

export async function fetchMindBendingMovies({ language } = {}) {
  // keyword 2343 ~ "twist"; puedes ajustar a otra(s) keyword(s)
  const data = await tmdb("/discover/movie", {
    ...languageParam(language),
    with_keywords: 2343,
    sort_by: "vote_average.desc",
    "vote_count.gte": 100,
    page: 1,
  });
  return data?.results || [];
}

export async function fetchPopularInUS() {
  const data = await tmdb("/discover/movie", {
    region: "US",
    sort_by: "popularity.desc",
    page: 1,
  });
  return data?.results || [];
}

export async function fetchUnderratedMovies() {
  const data = await tmdb("/discover/movie", {
    sort_by: "vote_average.desc",
    "vote_count.lte": 200,
    "vote_average.gte": 7.0,
    page: 1,
  });
  return data?.results || [];
}

export async function fetchRisingMovies() {
  const currentYear = new Date().getFullYear();
  const data = await tmdb("/discover/movie", {
    primary_release_year: currentYear,
    sort_by: "vote_average.asc",
    "vote_count.gte": 50,
    page: 1,
  });
  return data?.results || [];
}

export async function fetchFeaturedMovies() {
  const data = await tmdb("/movie/popular", { page: 1 });
  return data?.results || [];
}

export async function fetchGenres() {
  const data = await tmdb("/genre/movie/list");
  return data?.genres || [];
}

export async function fetchMoviesByGenre(genreId) {
  const data = await tmdb("/discover/movie", { with_genres: genreId, page: 1 });
  return data?.results || [];
}

/* -------------------- Series (TV) -------------------- */
export async function fetchPopularTV({ language } = {}) {
  const data = await tmdb("/tv/popular", { page: 1, ...languageParam(language) });
  return data?.results || [];
}

export async function fetchTopRatedTV(minVotes = 500, { language } = {}) {
  // Usar /discover en lugar de /top_rated para poder filtrar por votos mínimos
  const data = await tmdb("/discover/tv", {
    sort_by: "vote_average.desc",
    "vote_count.gte": minVotes,
    page: 1,
    ...languageParam(language),
  });
  return data?.results || [];
}

export async function fetchTrendingTV({ language } = {}) {
  const data = await tmdb("/trending/tv/week", languageParam(language));
  return data?.results || [];
}

export async function fetchTrendingTVDay({ language } = {}) {
  const data = await tmdb("/trending/tv/day", { ...languageParam(language), page: 1 });
  return data?.results || [];
}

export async function fetchAiringTodayTV() {
  const data = await tmdb("/tv/airing_today", { page: 1 });
  return data?.results || [];
}

export async function fetchOnTheAirTV() {
  const data = await tmdb("/tv/on_the_air", { page: 1 });
  return data?.results || [];
}

export async function fetchDramaTV() {
  const data = await tmdb("/discover/tv", {
    with_genres: 18,
    sort_by: "popularity.desc",
    page: 1,
  });
  return data?.results || [];
}

export function normalizeWatchProvidersData(data, region = "ES") {
  const results = data?.results || {};
  // Elegimos el país: primero region (ES), luego US, luego el primero que haya
  const country =
    results?.[region] ??
    results?.US ??
    Object.values(results)[0];

  if (!country) return { providers: [], link: null };

  const baseLink = country.link || null;

  // Juntamos todas las listas (streaming, alquiler, compra…)
  const allLists = [
    ...(country.flatrate || []),
    ...(country.rent || []),
    ...(country.buy || []),
    ...(country.ads || []),
    ...(country.free || []),
  ];

  // Evitar duplicados por provider_id
  const byId = new Map();
  for (const p of allLists) {
    if (!byId.has(p.provider_id)) {
      byId.set(p.provider_id, {
        ...p,
        link: baseLink, // añadimos el enlace de TMDb a cada provider
      });
    }
  }

  const providers = Array.from(byId.values()).sort(
    (a, b) => (a.display_priority ?? 9999) - (b.display_priority ?? 9999),
  );

  return { providers, link: baseLink };
}

export async function getWatchProviders(type, id, region = "ES") {
  if (!API_KEY || !type || !id) {
    return { providers: [], link: null };
  }

  const data = await tmdb(
    `/${type}/${id}/watch/providers`,
    { language: undefined },
    { next: { revalidate: 60 * 60 }, retries: 2 },
  );

  return normalizeWatchProvidersData(data || {}, region);
}

/* -------------------- Detalles / Imágenes / IDs externos -------------------- */
export async function getDetails(type, id, params = {}) {
  const {
    appendToResponse,
    append_to_response,
    includeImageLanguage,
    include_image_language,
    // Cuando la ruta de la ficha lo pide, distinguimos un 404 real (→ `null`,
    // que la página traduce en `notFound()`) de una caída temporal de TMDb/red
    // (→ lanza `TmdbUnavailableError`, para mostrar "reintentar" en vez de
    // "página no encontrada"). No es un parámetro de TMDb: se extrae aquí.
    throwOnUnavailable = false,
    // Idioma del que tomar la sinopsis si no la hay en el pedido.
    overviewFallback = null,
    ...restParams
  } = params || {};

  const resolvedAppend =
    appendToResponse ?? append_to_response ?? "external_ids";
  const resolvedIncludeImageLanguage =
    includeImageLanguage ??
    include_image_language ??
    (typeof resolvedAppend === "string" && resolvedAppend.includes("images")
      ? "es,en,null"
      : undefined);

  const requestParams = {
    ...restParams,
  };

  if (resolvedAppend) {
    requestParams.append_to_response = resolvedAppend;
  }

  if (resolvedIncludeImageLanguage) {
    requestParams.include_image_language = resolvedIncludeImageLanguage;
  }

  const data = await tmdb(`/${type}/${id}`, requestParams, {
    distinguishErrors: throwOnUnavailable,
    // Un reintento extra en la ruta crítica de la ficha absorbe más blips.
    retries: throwOnUnavailable ? 3 : 2,
  });
  if (type === "tv" && data) {
    data.imdb_id = data?.external_ids?.imdb_id || null;
  }
  const [fallback] = await Promise.all([
    overviewFallback && data && !data.overview
      ? tmdb(`/${type}/${id}`, { language: overviewFallback }, { retries: 1 })
      : null,
    addOriginalLanguageImages(type, id, data, resolvedIncludeImageLanguage),
  ]);
  if (fallback?.overview) data.overview = fallback.overview;
  return data;
}

// Escalón «idioma original» de la escalera de idioma (inglés → español →
// original → sin idioma, ver lib/tmdb/imageLanguageLadder). Las imágenes
// adjuntas se piden filtradas por idioma y el original no se conoce hasta
// tener la ficha: si no es inglés ni español, su arte se pide aparte y se
// añade. Solo esos títulos hacen la petición extra.
async function addOriginalLanguageImages(type, id, data, includeImageLanguage) {
  const original = normalizeImageLanguage(data?.original_language);
  if (!data?.images || !includeImageLanguage || !original || ["en", "es"].includes(original)) return;
  if (String(includeImageLanguage).split(",").includes(original)) return;
  const extra = await tmdb(
    `/${type}/${id}/images`,
    { language: undefined, include_image_language: original },
    { retries: 1 },
  ).catch(() => null);
  for (const kind of ["posters", "backdrops", "logos"]) {
    if (Array.isArray(extra?.[kind]) && extra[kind].length) {
      data.images[kind] = [...(data.images[kind] || []), ...extra[kind]];
    }
  }
}

export async function getLogos(type, id) {
  const data = await tmdb(`/${type}/${id}/images`, {
    // recibimos todos y filtramos
    include_image_language: "es,en,null",
  });
  const logos = data?.logos || [];
  if (!logos.length) return null;

  const filtered = logos.filter((l) =>
    ["es", "en", null].includes(l.iso_639_1),
  );
  const pool = filtered.length ? filtered : logos;
  const best = pool.reduce(
    (max, l) => ((l.vote_count || 0) > (max.vote_count || 0) ? l : max),
    pool[0],
  );
  return best?.file_path || null;
}

export async function getImages(
  type,
  id,
  includeImageLanguage = tmdbImageLanguages(),
) {
  if (!type || !id) return { posters: [], backdrops: [] };
  const data = await tmdb(
    `/${type}/${id}/images`,
    {
      language: undefined,
      include_image_language: includeImageLanguage,
    },
    { retries: 2 },
  );
  return {
    posters: Array.isArray(data?.posters) ? data.posters : [],
    backdrops: Array.isArray(data?.backdrops) ? data.backdrops : [],
  };
}

export async function getVideos(
  type,
  id,
  language = defaultLanguage(),
  // Con `distinguishErrors`, un fallo de TMDb lanza en vez de contar como vacío.
  { includeVideoLanguage, distinguishErrors = false } = {},
) {
  if (!type || !id) return { results: [] };
  const data = await tmdb(
    `/${type}/${id}/videos`,
    {
      language,
      include_video_language: includeVideoLanguage,
    },
    { retries: 2, distinguishErrors },
  );
  return {
    results: Array.isArray(data?.results) ? data.results : [],
  };
}

// Recomendaciones de la ficha (Trakt «relacionados» + dos páginas de TMDb,
// ordenadas con criterio propio): las calcula el servidor en
// /api/tmdb/recommendations. Si la ruta falla, la página 1 de TMDb pasada por
// el mismo filtro y orden.
//
// En el navegador, una petición por título y sesión: la ficha rápida y la
// precarga de la ficha completa piden las mismas a la vez (y el modo estricto
// de React lo repite), y cada una tardaba ~1-2 s en el servidor. Se comparte
// la promesa en vuelo y el resultado bueno se recuerda 10 minutos.
const RECOMMENDATIONS_TTL_MS = 10 * 60 * 1000;
const recommendationsCache = new Map(); // "movie:603" -> { promise, expiresAt }

async function fetchRecommendationsRoute(type, id) {
  // En español la URL no cambia: sigue valiendo lo ya cacheado.
  const { lang } = readClientLanguage();
  try {
    const res = await fetch(
      `/api/tmdb/recommendations?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}&lang=${lang}`,
    );
    const data = res.ok ? await res.json() : null;
    if (Array.isArray(data?.results)) return data;
  } catch {
    // Respaldo del llamador.
  }
  return null;
}

export async function getRecommendations(type, id) {
  if (!type || !id) return null;
  if (!IS_SERVER) {
    const key = `${type}:${id}`;
    let entry = recommendationsCache.get(key);
    if (!entry || entry.expiresAt <= Date.now()) {
      const promise = fetchRecommendationsRoute(type, id);
      entry = { promise, expiresAt: Date.now() + RECOMMENDATIONS_TTL_MS };
      recommendationsCache.set(key, entry);
      // Un fallo no se recuerda: la próxima vez se vuelve a intentar.
      promise.then((data) => {
        if (!data && recommendationsCache.get(key) === entry) recommendationsCache.delete(key);
      });
    }
    const data = await entry.promise;
    if (data) return data;
  }
  const data = await tmdb(`/${type}/${id}/recommendations`);
  return {
    results: rankRecommendations({
      recommendationPages: [Array.isArray(data?.results) ? data.results : []],
      type,
      selfId: id,
    }),
  };
}

export async function getCredits(type, id) {
  if (!type || !id) return null;
  return await tmdb(`/${type}/${id}/credits`);
}

export async function getProviders(type, id) {
  if (!type || !id) return null;
  return await tmdb(`/${type}/${id}/watch/providers`);
}

export async function getReviews(type, id) {
  if (!type || !id) return null;
  return await tmdb(`/${type}/${id}/reviews`);
}

// Detalles de película (para runtime)
export async function getMovieDetails(id) {
  const data = await tmdb(`/movie/${id}`);
  return data || null; // { runtime, imdb_id, ... }
}

// IDs externos (para imdb_id). Nota: sin language.
export async function getExternalIds(type, id) {
  const data = await tmdb(`/${type}/${id}/external_ids`, {
    language: undefined,
  });
  return data || null; // { imdb_id, ... }
}

// imdb_id de un item lo más rápido posible: usa item.imdb_id si ya viene; si no,
// lo pide a external_ids (endpoint ligero). Pensado para las previews del
// dashboard, donde la nota IMDb debe resolverse SIN esperar a la ficha completa.
export async function resolveImdbId(item, type) {
  if (item?.imdb_id) return item.imdb_id;
  if (!item?.id) return null;
  const ext = await getExternalIds(type, item.id).catch(() => null);
  return ext?.imdb_id || null;
}

// tconst IMDb de un EPISODIO concreto (endpoint ligero de TMDB). Permite luego
// consultar su nota directamente en el dataset IMDb (rápido), en vez de calcularla
// con fuentes más lentas. Devuelve el imdb_id (tt…) del episodio o null.
export async function resolveEpisodeImdbId(showId, season, episode) {
  const s = Number(season);
  const e = Number(episode);
  if (!showId || !Number.isFinite(s) || !Number.isFinite(e)) return null;
  const data = await tmdb(
    `/tv/${showId}/season/${s}/episode/${e}/external_ids`,
    { language: undefined },
  ).catch(() => null);
  return data?.imdb_id || null;
}

/* -------------------- Actor -------------------- */
export async function getActorDetails(id) {
  const data = await tmdb(`/person/${id}`, { language: contentLocale() });
  return data || null;
}

export async function getActorDetailsFull(id, { language = contentLocale() } = {}) {
  const data = await tmdb(`/person/${id}`, {
    language,
    append_to_response:
      "combined_credits,external_ids,images,translations",
  });
  return data || null;
}

export async function getActorMovies(id) {
  const data = await tmdb(`/person/${id}/movie_credits`, { language: contentLocale() });
  return data || { cast: [] };
}

export async function getActorKnownFor(id, name, { language = contentLocale() } = {}) {
  if (!id) return [];
  try {
    const data = await tmdb(`/person/${id}/known_for`, { language });
    if (Array.isArray(data?.results) && data.results.length > 0) {
      return data.results;
    }
  } catch {
    // Si falla el endpoint directo de persona, recurrir a búsqueda por nombre
  }

  if (!name) return [];
  const searchData = await tmdb("/search/person", {
    language,
    query: name,
    include_adult: false,
    page: 1,
  }).catch(() => null);
  const match = (searchData?.results || []).find(
    (result) => String(result?.id) === String(id),
  );
  return match?.known_for || [];
}

/* -------------------- Ratings por episodio (API local) -------------------- */
export async function getTvEpisodeRatings(
  tmdbId,
  { excludeSpecials = true } = {},
) {
  const res = await fetch(
    `/api/tv/${tmdbId}/ratings?excludeSpecials=${excludeSpecials ? "true" : "false"}`,
    { cache: "no-store" },
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error || tr("No se pudo obtener ratings"));
  return json;
}

/* -------------------- Cuenta: favoritos / watchlist -------------------- */
export async function getMediaAccountStates(type, id, sessionOrOpts) {
  const empty = { favorite: false, watchlist: false, rated: null };

  if (!id) return empty;

  // account_states NO existe para "person"
  if (type !== "movie" && type !== "tv") return empty;

  const isShowverse =
    sessionOrOpts === "showverse" || sessionOrOpts?.sessionId === "showverse";
  if (isShowverse) {
    return empty;
  }

  if (!IS_SERVER) {
    try {
      const res = await fetch(
        `/api/tmdb/account/status/${encodeURIComponent(type)}/${encodeURIComponent(id)}`,
        { cache: "no-store", credentials: "include" },
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        return {
          favorite: !!data.favorite,
          watchlist: !!(data.watchlist ?? data.inWatchlist),
          rated:
            (data.rating ?? data.rated?.value) == null
              ? null
              : { value: Number(data.rating ?? data.rated.value) },
        };
      }
    } catch {}
  }

  if (!API_KEY) return empty;

  // Compat: acepta string (sessionId) o { sessionId, guestSessionId }
  const params = {};
  if (typeof sessionOrOpts === "string" && sessionOrOpts) {
    params.session_id = sessionOrOpts;
  } else if (sessionOrOpts?.sessionId) {
    params.session_id = sessionOrOpts.sessionId;
  } else if (sessionOrOpts?.guestSessionId) {
    params.guest_session_id = sessionOrOpts.guestSessionId;
  } else {
    return empty;
  }

  const data = await tmdb(`/${type}/${id}/account_states`, params, {
    cache: "no-store",
  });
  if (!data) return empty;

  return {
    favorite: !!data.favorite,
    watchlist: !!data.watchlist,
    rated: data.rated ?? null,
  };
}

export async function markAsFavorite({
  accountId,
  sessionId,
  type,
  mediaId,
  favorite,
  title,
  posterPath,
}) {
  // Route through our Next.js API so Trakt sync happens server-side
  const res = await offlineMutationFetch('/api/tmdb/account/favorite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      accountId,
      sessionId,
      mediaType: type,
      mediaId,
      favorite,
      title,
      posterPath,
    }),
  }, {
    label: favorite ? tr("Añadir favorito") : tr("Quitar favorito"),
    dedupeKey: `tmdb:favorite:${type}:${mediaId}`,
  });
  const data = await res.json();
  if (!res.ok) {
    console.error('markAsFavorite error:', data);
    throw new Error(data?.error || tr("No se pudo actualizar favorito"));
  }
  // Actualización OPTIMISTA de la caché de la página Favoritos: el título recién
  // añadido aparece al instante al entrar en /favorites, junto al resto (el
  // refresco en segundo plano reescribe la lista con los datos completos).
  if (favorite) {
    const resolvedPosterPath =
      data?.source === "backend" && data?.item
        ? data.item.posterPath || null
        : posterPath;
    cacheAddFavorite({
      type,
      mediaId,
      title,
      posterPath: resolvedPosterPath,
    });
    // Un título nunca está en las dos listas: al entrar en Favoritos sale de
    // Pendientes (el backend lo quita en la misma escritura).
    cacheRemoveWatchlist({ type, mediaId });
  }
  else cacheRemoveFavorite({ type, mediaId });
  return data;
}

export async function markInWatchlist({
  accountId,
  sessionId,
  type,
  mediaId,
  watchlist,
  title,
  posterPath,
}) {
  // Route through our Next.js API so Trakt sync happens server-side
  const res = await offlineMutationFetch('/api/tmdb/account/watchlist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      accountId,
      sessionId,
      mediaType: type,
      mediaId,
      watchlist,
      title,
      posterPath,
    }),
  }, {
    label: watchlist ? tr("Añadir pendiente") : tr("Quitar pendiente"),
    dedupeKey: `tmdb:watchlist:${type}:${mediaId}`,
  });
  const data = await res.json();
  if (!res.ok) {
    console.error('markInWatchlist error:', data);
    throw new Error(data?.error || tr("No se pudo actualizar la lista de pendientes"));
  }
  // Actualización OPTIMISTA de la caché de la página Pendientes.
  if (watchlist) {
    const resolvedPosterPath =
      data?.source === "backend" && data?.item
        ? data.item.posterPath || null
        : posterPath;
    cacheAddWatchlist({
      type,
      mediaId,
      title,
      posterPath: resolvedPosterPath,
    });
  }
  else cacheRemoveWatchlist({ type, mediaId });
  return data;
}

export async function fetchFavoritesForUser(accountId, sessionId) {
  if (!hasTmdbAccountSession(accountId, sessionId)) return [];

  const fetchAllPages = async (path, mediaType) => {
    // First request to get total pages
    const firstRes = await fetch(
      buildUrl(path, {
        session_id: sessionId,
        sort_by: "created_at.desc",
        page: 1,
      }),
      { cache: "no-store" },
    );
    const firstData = await firstRes.json();
    if (!firstRes.ok)
      throw new Error(firstData?.status_message || "TMDb error");

    const totalPages = firstData.total_pages || 1;
    const allResults = [...(firstData.results || [])];

    // If there are more pages, fetch them in parallel (max 5 concurrent)
    if (totalPages > 1) {
      const pagePromises = [];
      for (let page = 2; page <= totalPages; page++) {
        pagePromises.push(
          fetch(
            buildUrl(path, {
              session_id: sessionId,
              sort_by: "created_at.desc",
              page,
            }),
            { cache: "no-store" },
          )
            .then((res) => res.json())
            .then((data) => data.results || [])
            .catch(() => []),
        );
      }

      // Process in batches of 5 to avoid overwhelming the API
      const batchSize = 5;
      for (let i = 0; i < pagePromises.length; i += batchSize) {
        const batch = pagePromises.slice(i, i + batchSize);
        const batchResults = await Promise.all(batch);
        batchResults.forEach((results) => allResults.push(...results));
      }
    }

    return allResults.map((item) => ({
      ...item,
      media_type: mediaType,
    }));
  };

  try {
    const [movies, tv] = await Promise.all([
      fetchAllPages(`/account/${accountId}/favorite/movies`, "movie"),
      fetchAllPages(`/account/${accountId}/favorite/tv`, "tv"),
    ]);
    return [...movies, ...tv];
  } catch (e) {
    console.error("fetchFavoritesForUser error:", e);
    return [];
  }
}

export async function fetchWatchlistForUser(accountId, sessionId) {
  if (!hasTmdbAccountSession(accountId, sessionId)) return [];

  const fetchAllPages = async (path, mediaType) => {
    // First request to get total pages
    const firstRes = await fetch(
      buildUrl(path, {
        session_id: sessionId,
        sort_by: "created_at.desc",
        page: 1,
      }),
      { cache: "no-store" },
    );
    const firstData = await firstRes.json();
    if (!firstRes.ok)
      throw new Error(firstData?.status_message || "TMDb error");

    const totalPages = firstData.total_pages || 1;
    const allResults = [...(firstData.results || [])];

    // If there are more pages, fetch them in parallel (max 5 concurrent)
    if (totalPages > 1) {
      const pagePromises = [];
      for (let page = 2; page <= totalPages; page++) {
        pagePromises.push(
          fetch(
            buildUrl(path, {
              session_id: sessionId,
              sort_by: "created_at.desc",
              page,
            }),
            { cache: "no-store" },
          )
            .then((res) => res.json())
            .then((data) => data.results || [])
            .catch(() => []),
        );
      }

      // Process in batches of 5 to avoid overwhelming the API
      const batchSize = 5;
      for (let i = 0; i < pagePromises.length; i += batchSize) {
        const batch = pagePromises.slice(i, i + batchSize);
        const batchResults = await Promise.all(batch);
        batchResults.forEach((results) => allResults.push(...results));
      }
    }

    return allResults.map((item) => ({
      ...item,
      media_type: mediaType,
    }));
  };

  try {
    const [movies, tv] = await Promise.all([
      fetchAllPages(`/account/${accountId}/watchlist/movies`, "movie"),
      fetchAllPages(`/account/${accountId}/watchlist/tv`, "tv"),
    ]);
    return [...movies, ...tv];
  } catch (e) {
    console.error("fetchWatchlistForUser error:", e);
    return [];
  }
}

export async function fetchRatedForUser(accountId, sessionId) {
  if (!hasTmdbAccountSession(accountId, sessionId)) return [];

  const fetchAllPages = async (path, mediaType) => {
    // First request to get total pages
    const firstRes = await fetch(
      buildUrl(path, {
        session_id: sessionId,
        sort_by: "created_at.desc",
        page: 1,
      }),
      { cache: "no-store" },
    );
    const firstData = await firstRes.json();
    if (!firstRes.ok)
      throw new Error(firstData?.status_message || "TMDb error");

    const totalPages = firstData.total_pages || 1;
    const allResults = [...(firstData.results || [])];

    // If there are more pages, fetch them in parallel (max 5 concurrent)
    if (totalPages > 1) {
      const pagePromises = [];
      for (let page = 2; page <= totalPages; page++) {
        pagePromises.push(
          fetch(
            buildUrl(path, {
              session_id: sessionId,
              sort_by: "created_at.desc",
              page,
            }),
            { cache: "no-store" },
          )
            .then((res) => res.json())
            .then((data) => data.results || [])
            .catch(() => []),
        );
      }

      // Process in batches of 5 to avoid overwhelming the API
      const batchSize = 5;
      for (let i = 0; i < pagePromises.length; i += batchSize) {
        const batch = pagePromises.slice(i, i + batchSize);
        const batchResults = await Promise.all(batch);
        batchResults.forEach((results) => allResults.push(...results));
      }
    }

    return allResults.map((item) => ({
      ...item,
      media_type: mediaType,
      user_rating: item.rating || null,
    }));
  };

  try {
    const [movies, tv] = await Promise.all([
      fetchAllPages(`/account/${accountId}/rated/movies`, "movie"),
      fetchAllPages(`/account/${accountId}/rated/tv`, "tv"),
    ]);
    return [...movies, ...tv];
  } catch (e) {
    console.error("fetchRatedForUser error:", e);
    return [];
  }
}

export async function fetchTopRatedTMDb({
  type = "movie",
  page = 1,
  minVotes = 500,
} = {}) {
  const url = buildUrl(`/discover/${type}`, {
    sort_by: "vote_average.desc",
    "vote_count.gte": String(minVotes),
    page: String(page),
  });
  const res = await fetch(url, { cache: "no-store" });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return [];
  return json.results || [];
}

// helper para consumir nuestra API local de IMDb top
export async function fetchTopRatedIMDb({
  type = "movie",
  pages = 3,
  limit = 20,
  minVotes = 10000,
} = {}) {
  const params = new URLSearchParams({
    type,
    pages: String(pages),
    limit: String(limit),
    minVotes: String(minVotes),
    language: contentLocale(),
  });
  const res = await fetch(`/api/imdb/top-rated?${params.toString()}`, {
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return [];
  return json.items || [];
}

/**
 * Obtiene las películas o series más populares del momento.
 */
export const fetchPopularMedia = async ({
  type = "movie",
  language = contentLocale(),
}) => {
  try {
    const data = await tmdb(`/${type}/popular`, { language, page: 1 });
    return data?.results || [];
  } catch (error) {
    console.error(`Error fetching popular ${type}:`, error);
    return [];
  }
};

/**
 * Obtiene medios por ID de género, ordenados por popularidad y con un mínimo de votos.
 * ¡ESTA ES LA FUNCIÓN QUE TE FALTA!
 */
export const fetchMediaByGenre = async ({
  type = "movie",
  language = contentLocale(),
  genreId,
  minVotes = 1000,
}) => {
  try {
    const data = await tmdb(`/discover/${type}`, {
      language,
      sort_by: "popularity.desc",
      "vote_count.gte": minVotes,
      with_genres: genreId,
      page: 1,
    });
    return data?.results || [];
  } catch (error) {
    console.error(`Error fetching media by genre ${genreId}:`, error);
    return [];
  }
};

export const fetchMediaByKeyword = async ({
  type = "movie",
  language = contentLocale(),
  keywordId,
  minVotes = 500,
}) => {
  try {
    const data = await tmdb(`/discover/${type}`, {
      language,
      sort_by: "popularity.desc",
      "vote_count.gte": minVotes,
      with_keywords: keywordId,
      page: 1,
    });
    return data?.results || [];
  } catch (error) {
    console.error(`Error fetching media by keyword ${keywordId}:`, error);
    return [];
  }
};

export const fetchRomanceSeriesWithGoodReviews = async ({
  language = contentLocale(),
  pages = 3,
}) => {
  try {
    // Estrategia multi-fuente: muchas series populares de romance no tienen
    // el género 10749 como primario, así que combinamos varias búsquedas.
    const queries = [];

    for (let page = 1; page <= pages; page++) {
      // 1) Género Romance directo
      queries.push(
        tmdb(`/discover/tv`, {
          language,
          sort_by: "popularity.desc",
          "vote_count.gte": 50,
          with_genres: 10749,
          page,
        }),
      );
      // 2) Dramas con keyword "romance" (9840) — captura Bridgerton, Outlander, etc.
      queries.push(
        tmdb(`/discover/tv`, {
          language,
          sort_by: "popularity.desc",
          "vote_count.gte": 100,
          with_genres: 18,
          with_keywords: "9840|818",
          page,
        }),
      );
    }

    // 3) Keywords "love triangle" (11123) y "romantic drama" (2041)
    queries.push(
      tmdb(`/discover/tv`, {
        language,
        sort_by: "popularity.desc",
        "vote_count.gte": 50,
        with_keywords: "11123|2041|9840",
        page: 1,
      }),
    );

    const results = await Promise.all(queries);

    // Deduplicar por ID y unir
    const seen = new Set();
    const allResults = [];
    for (const data of results) {
      for (const item of data?.results || []) {
        if (item?.id && !seen.has(item.id)) {
          seen.add(item.id);
          allResults.push(item);
        }
      }
    }

    return allResults;
  } catch (error) {
    console.error("Error fetching romance series with good reviews:", error);
    return [];
  }
};

/* -------------------- Descubrimiento genérico -------------------- */
export async function discoverMovies(params = {}) {
  const data = await tmdb("/discover/movie", params);
  return data?.results || [];
}

export async function discoverTV(params = {}) {
  const data = await tmdb("/discover/tv", params);
  return data?.results || [];
}

/* -------------------- Secciones para páginas /movies y /series -------------------- */
// Películas — secciones principales que pediste
export async function fetchMovieSections({
  pageRand = 1,
  language,
  genreIds = [35, 16, 12, 10751, 36, 27],
} = {}) {
  const makeDecade = (from, to) =>
    discoverMovies({
      ...languageParam(language),
      "primary_release_date.gte": `${from}-01-01`,
      "primary_release_date.lte": `${to}-12-31`,
      sort_by: "popularity.desc",
      page: pageRand,
    });

  const queries = [
    // Más votadas — los títulos con más valoraciones (blockbusters mainstream)
    discoverMovies({
      ...languageParam(language),
      sort_by: "vote_count.desc",
      "vote_average.gte": 6.5,
      page: pageRand,
    }),

    // Décadas
    makeDecade(1990, 1999),
    makeDecade(2000, 2009),
    makeDecade(2010, 2019),
    makeDecade(2020, new Date().getFullYear()),

    // Premiadas (proxy: muy bien valoradas y con muchos votos)
    discoverMovies({
      ...languageParam(language),
      "vote_average.gte": 7.5,
      "vote_count.gte": 2000,
      sort_by: "vote_average.desc",
      page: pageRand,
    }),

    // Top 10 hoy en España (popularidad en región ES)
    discoverMovies({ ...languageParam(language), region: "ES", sort_by: "popularity.desc", page: 1 }),

    // Superéxito (blockbusters)
    discoverMovies({
      ...languageParam(language),
      "vote_count.gte": 5000,
      sort_by: "popularity.desc",
      page: pageRand,
    }),
  ];

  // Por género (varios grupos)
  const genrePromises = genreIds.map((gid) =>
    discoverMovies({
      ...languageParam(language),
      with_genres: gid,
      sort_by: "popularity.desc",
      page: pageRand,
    }),
  );

  const [
    mostVoted,
    dec90,
    dec00,
    dec10,
    dec20,
    awardedProxy,
    topES,
    blockbusters,
    ...genresResults
  ] = await Promise.all([...queries, ...genrePromises]);

  const GENRE_NAMES = {
    35: tr("Comedia"),
    16: tr("Animación"),
    12: tr("Aventura"),
    10751: tr("Familia"),
    36: tr("Historia"),
    27: tr("Terror"),
  };

  const byGenre = {};
  genresResults.forEach((list, idx) => {
    const gid = genreIds[idx];
    const name = GENRE_NAMES[gid] || tr("Género {gid}", { gid });
    byGenre[name] = list;
  });

  return {
    "Más votadas": mostVoted,
    "Década de 1990": dec90,
    "Década de 2000": dec00,
    "Década de 2010": dec10,
    "Década de 2020": dec20,
    Premiadas: awardedProxy,
    "Top 10 hoy en España": (topES || []).slice(0, 10),
    Superéxito: blockbusters,
    "Por género": byGenre,
  };
}

// Series — secciones principales que pediste
export async function fetchTVSections({
  pageRand = 1,
  language,
  genreIds = [35, 9648, 10764, 10759, 99],
} = {}) {
  const makeDecade = (from, to) =>
    discoverTV({
      ...languageParam(language),
      "first_air_date.gte": `${from}-01-01`,
      "first_air_date.lte": `${to}-12-31`,
      sort_by: "popularity.desc",
      page: pageRand,
    });

  const queries = [
    // Más votadas (tv)
    discoverTV({
      ...languageParam(language),
      sort_by: "vote_average.desc",
      "vote_count.gte": 500,
      page: pageRand,
    }),

    // Décadas
    makeDecade(1990, 1999),
    makeDecade(2000, 2009),
    makeDecade(2010, 2019),
    makeDecade(2020, new Date().getFullYear()),

    // Premiadas (proxy TV)
    discoverTV({
      ...languageParam(language),
      "vote_average.gte": 7.8,
      "vote_count.gte": 1000,
      sort_by: "vote_average.desc",
      page: pageRand,
    }),

    // Top 10 hoy en España — aproximación usando trending (TV no admite region en trending)
    tmdb("/trending/tv/day", { ...languageParam(language), page: 1 }),

    // Superéxito (muchos votos)
    discoverTV({
      ...languageParam(language),
      "vote_count.gte": 2000,
      sort_by: "popularity.desc",
      page: pageRand,
    }),
  ];

  // Por género
  const genrePromises = genreIds.map((gid) =>
    discoverTV({
      ...languageParam(language),
      with_genres: gid,
      sort_by: "popularity.desc",
      page: pageRand,
    }),
  );

  const [
    mostVoted,
    dec90,
    dec00,
    dec10,
    dec20,
    awardedProxy,
    trendingDay,
    blockbusters,
    ...genresResults
  ] = await Promise.all([...queries, ...genrePromises]);

  const GENRE_NAMES_TV = {
    35: tr("Comedia"),
    9648: tr("Misterio"),
    10764: "Reality",
    10759: tr("Acción y Aventura"),
    99: tr("Documental"),
  };

  const byGenre = {};
  genresResults.forEach((list, idx) => {
    const gid = genreIds[idx];
    const name = GENRE_NAMES_TV[gid] || tr("Género {gid}", { gid });
    byGenre[name] = list;
  });

  return {
    "Más votadas": mostVoted,
    "Década de 1990": dec90,
    "Década de 2000": dec00,
    "Década de 2010": dec10,
    "Década de 2020": dec20,
    Premiadas: awardedProxy,
    "Top 10 hoy en España": (trendingDay?.results || []).slice(0, 10),
    Superéxito: blockbusters,
    "Por género": byGenre,
  };
}

/* -------------------- Buckets alternativos (diversidad extra) -------------------- */
export async function fetchMovieBuckets({ pageRand = 1 } = {}) {
  const year = new Date().getFullYear();

  const queries = [
    // Clásicos bien valorados (antes de 2000)
    discoverMovies({
      "primary_release_date.lte": "2000-12-31",
      sort_by: "vote_average.desc",
      "vote_count.gte": 300,
      page: pageRand,
    }),
    // 2000s, 2010s, 2020s
    discoverMovies({
      "primary_release_date.gte": "2000-01-01",
      "primary_release_date.lte": "2009-12-31",
      sort_by: "popularity.desc",
      page: pageRand,
    }),
    discoverMovies({
      "primary_release_date.gte": "2010-01-01",
      "primary_release_date.lte": "2019-12-31",
      sort_by: "vote_count.desc",
      page: pageRand,
    }),
    discoverMovies({
      "primary_release_date.gte": "2020-01-01",
      "primary_release_date.lte": `${year}-12-31`,
      sort_by: "popularity.desc",
      page: pageRand,
    }),

    // Hidden gems
    discoverMovies({
      sort_by: "vote_average.desc",
      "vote_count.gte": 50,
      "vote_count.lte": 300,
      "vote_average.gte": 7.0,
      page: pageRand,
    }),

    // Idiomas
    discoverMovies({
      with_original_language: "es",
      sort_by: "popularity.desc",
      page: pageRand,
    }),
    discoverMovies({
      with_original_language: "fr",
      sort_by: "popularity.desc",
      page: pageRand,
    }),
    discoverMovies({
      with_original_language: "ja",
      sort_by: "popularity.desc",
      page: pageRand,
    }),

    // Géneros
    discoverMovies({
      with_genres: 28,
      sort_by: "popularity.desc",
      page: pageRand,
    }), // Acción
    discoverMovies({
      with_genres: 35,
      sort_by: "popularity.desc",
      page: pageRand,
    }), // Comedia
    discoverMovies({
      with_genres: 18,
      sort_by: "popularity.desc",
      page: pageRand,
    }), // Drama
    discoverMovies({
      with_genres: 878,
      sort_by: "popularity.desc",
      page: pageRand,
    }), // Sci-Fi
  ];

  const [
    classics,
    y2000s,
    y2010s,
    y2020s,
    hiddenGems,
    intlEs,
    intlFr,
    intlJa,
    action,
    comedy,
    drama,
    scifi,
  ] = await Promise.all(queries);

  return {
    "Clásicos bien valorados": classics,
    "Años 2000": y2000s,
    "Años 2010": y2010s,
    "Años 2020": y2020s,
    "Hidden gems": hiddenGems,
    "Cine en Español": intlEs,
    "Cine Francés": intlFr,
    "Cine Japonés": intlJa,
    Acción: action,
    Comedia: comedy,
    Drama: drama,
    "Ciencia Ficción": scifi,
  };
}

export async function fetchTVBuckets({ pageRand = 1 } = {}) {
  const queries = [
    discoverTV({ sort_by: "popularity.desc", with_genres: 18, page: pageRand }), // Drama
    discoverTV({
      sort_by: "vote_average.desc",
      "vote_count.gte": 200,
      page: pageRand,
    }), // Top nota
    discoverTV({ with_genres: 35, sort_by: "popularity.desc", page: pageRand }), // Comedia
    discoverTV({
      with_genres: 10759,
      sort_by: "popularity.desc",
      page: pageRand,
    }), // Acción/Aventura
    discoverTV({
      with_original_language: "ko",
      sort_by: "popularity.desc",
      page: pageRand,
    }), // K-Drama
    discoverTV({
      with_original_language: "en",
      sort_by: "vote_count.desc",
      page: pageRand,
    }), // Mainstream
    discoverTV({
      with_original_language: "es",
      sort_by: "popularity.desc",
      page: pageRand,
    }), // ES
  ];

  const [drama, topRated, comedy, actionAdv, kDrama, mainstream, spanish] =
    await Promise.all(queries);

  return {
    Drama: drama,
    "Top puntuadas": topRated,
    Comedia: comedy,
    "Acción y Aventura": actionAdv,
    "K-Drama": kDrama,
    Mainstream: mainstream,
    "Series en Español": spanish,
  };
}
