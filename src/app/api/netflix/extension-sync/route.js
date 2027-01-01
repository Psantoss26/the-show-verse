import { NextResponse } from "next/server";
import {
  backendFetchJson,
  getBackendBaseUrl,
  getCookieSecure,
  setBackendAuthCookies,
} from "@/lib/backend/server";
import {
  resolveStreamingEntity,
  searchTmdbCandidatesWithFallback,
  matchEpisodeByName,
  matchEpisodeCandidates,
  isGenericEpisodeName,
  reconcileEpisodeNumbers,
  anchorEpisodeByName,
  episodeElsewhereByName,
  matchesOriginalTitle,
  isExactTitle,
  subtitleConflicts,
  matchedOtherName,
  withOtherNames,
  withReliableAliases,
} from "@/lib/netflix/streamingResolve";
import { normalizeText } from "@/lib/netflix/resolve";
import { createRequestCache } from "@/lib/netflix/requestCache";
import {
  canonicalPlatformId,
  detectionFingerprint,
  detectionTriggerText,
} from "@/lib/netflix/detectionFingerprint";
import { episodeRuntimeContradicts, pickContentMatch, startedAfterYear, yearContradicts } from "@/lib/netflix/contentIdMatch";
import { pickLadderBackdrop, pickLadderPoster } from "@/lib/details/tmdbImages";
import { tmdbImageLanguages } from "@/lib/tmdb/imageLanguageLadder";
import {
  buildRankedQueryVariants,
  cleanSearchTitle,
  isBarePlatformName,
  isEpisodeMarkerOnly,
} from "@/lib/netflix/queryVariants";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Temporada y episodio en los formatos e idiomas que usan las plataformas:
// "T4:E1", "S4 E1", "Temporada 4: Episodio 1", "Season 4 · Episode 1", "Cap. 1".
// Ambos exigen que delante haya un límite (principio o carácter no alfabético):
// sin esa guarda, "PARTE3" o "SUITE3" casaban su "E3" interior como episodio 3.
const SEASON_TEXT_RE =
  /(?:^|[^a-z])(?:T|S|Temporada|Season|Saison|Staffel)\s*\.?\s*(\d{1,3})/i;
const EPISODE_TEXT_RE =
  /(?:^|[^a-z])(?:E|Ep|Episodio|Episode|Cap[ií]tulo|Chapter|Folge)\s*\.?\s*(\d{1,3})/i;

const TMDB_API_KEY = process.env.TMDB_API_KEY || process.env.NEXT_PUBLIC_TMDB_API_KEY;
const TMDB_API = "https://api.themoviedb.org/3";
const metadataCache = createRequestCache();

async function searchTmdbDirectLang(query, mediaType, language) {
  const url = new URL(`${TMDB_API}/search/${mediaType}`);
  url.searchParams.set("api_key", TMDB_API_KEY);
  url.searchParams.set("language", language);
  url.searchParams.set("include_adult", "false");
  url.searchParams.set("query", query);
  url.searchParams.set("page", "1");

  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!response?.ok) return [];

  const json = await response.json().catch(() => null);
  return Array.isArray(json?.results) ? json.results : [];
}

// Busca en TMDb en español E inglés y fusiona (sin duplicados por id). Los
// servicios de streaming suelen exponer el título ORIGINAL (a menudo en inglés)
// en la Media Session, y la búsqueda es-ES de una cadena inglesa suele no
// devolver nada: la causa nº1 del 404. Buscar también en en-US lo resuelve.
async function searchTmdbDirect(query, mediaType) {
  if (!TMDB_API_KEY) return [];
  const [es, en] = await Promise.all([
    searchTmdbDirectLang(query, mediaType, "es-ES"),
    searchTmdbDirectLang(query, mediaType, "en-US"),
  ]);
  const byId = new Map();
  for (const item of [...es, ...en]) {
    if (item?.id && !byId.has(item.id)) byId.set(item.id, item);
  }
  return [...byId.values()];
}

async function searchTmdbCandidates(backendRequest, query, mediaType) {
  return searchTmdbCandidatesWithFallback({
    mediaType,
    backendSearch: async (type) => {
      const result = await backendRequest(
        `/v1/tmdb/search?q=${encodeURIComponent(query)}&type=${type}`,
      );
      if (!result.ok) {
        console.warn("[Extension Sync] Backend TMDb search unavailable:", {
          query,
          mediaType: type,
          status: result.status,
          error: result.error,
        });
        return [];
      }
      return Array.isArray(result.json?.results) ? result.json.results : [];
    },
    directSearch: (type) => searchTmdbDirect(query, type),
  });
}

// Año de estreno de una película en TMDb (null si no se sabe). Solo para validar
// lo aprendido (mapa de ids, reglas) contra el año que da la ficha.
function fetchMovieYear(tmdbId) {
  if (!TMDB_API_KEY || !Number.isInteger(tmdbId)) return Promise.resolve(null);
  return metadataCache(`movie-year:${tmdbId}`, async () => {
    const url = new URL(`${TMDB_API}/movie/${tmdbId}`);
    url.searchParams.set("api_key", TMDB_API_KEY);
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(5000) }).catch(() => null);
    if (!response?.ok) return null;
    const json = await response.json().catch(() => null);
    const year = Number(String(json?.release_date || "").slice(0, 4));
    return Number.isInteger(year) && year > 0 ? year : null;
  }).catch(() => null);
}

// Años de emisión de una serie en TMDb: {first, last, ongoing}, o null si no se
// saben. Validan contra el año de la ficha lo aprendido y los homónimos de la
// búsqueda (la miniserie de 1995 no es la de 2026).
function fetchTvYears(tmdbId) {
  if (!TMDB_API_KEY || !Number.isInteger(tmdbId)) return Promise.resolve(null);
  return metadataCache(`tv-years:${tmdbId}`, async () => {
    const url = new URL(`${TMDB_API}/tv/${tmdbId}`);
    url.searchParams.set("api_key", TMDB_API_KEY);
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(5000) }).catch(() => null);
    if (!response?.ok) return null;
    const json = await response.json().catch(() => null);
    const yearOf = (date) => {
      const year = Number(String(date || "").slice(0, 4));
      return Number.isInteger(year) && year > 0 ? year : null;
    };
    const first = yearOf(json?.first_air_date);
    const last = yearOf(json?.last_air_date);
    if (first == null && last == null) return null;
    return { first, last, ongoing: Boolean(json?.in_production) };
  }).catch(() => null);
}

// Año (película) o años de emisión (serie) de un título de TMDb.
const fetchTitleYears = (mediaType, tmdbId) =>
  mediaType === "tv" ? fetchTvYears(tmdbId) : fetchMovieYear(tmdbId);

// Título que casi nadie conoce en TMDb: pocos votos Y poca popularidad. Una
// novedad recién estrenada tiene pocos votos pero mucha popularidad, así que no
// cuenta como desconocida.
const OBSCURE_MAX_VOTES = 5;
const OBSCURE_MAX_POPULARITY = 5;
function isObscureEntity(entity) {
  return (Number(entity?.vote_count) || 0) < OBSCURE_MAX_VOTES
    && (Number(entity?.popularity) || 0) < OBSCURE_MAX_POPULARITY;
}

// La película con ese título EXACTO que dura lo que el vídeo. Hay títulos con varias
// películas («Mujercitas»: 1933, 1949, 1994, 2019) y el orden de TMDb no dice cuál
// suena; la duración, sí. Si ninguna encaja, no se elige ninguna.
async function findFilmByRuntime(movies, query, { durationSec, year = null, yearSoft = false }) {
  const list = Array.isArray(movies) ? movies : [];
  const exactFor = (y) => list.filter((item) => item?.id && isExactTitle(item, query, "movie", { year: y }));
  let exact = exactFor(year);
  if (!exact.length && yearSoft) exact = exactFor(null);
  const minutes = durationSec / 60;
  const runtimes = await Promise.all(exact.slice(0, 8).map((film) =>
    tmdbJson(`${TMDB_API}/movie/${film.id}?api_key=${TMDB_API_KEY}&language=es-ES`)
      .then((data) => ({ film, gap: data?.runtime > 0 ? Math.abs(data.runtime - minutes) : Infinity }))));
  const best = runtimes.sort((a, b) => a.gap - b.gap)[0];
  return best && best.gap <= 12 ? best.film : null;
}

// Limpia el nombre del episodio quitando marcadores del principio ("E5", "T4:E5",
// "Episodio 5:", "Capítulo 5 -") y el paréntesis final que algunas plataformas
// añaden ("Iván (N.° 88)" en «The Blacklist» de Netflix; en TMDb es "Ivan") para
// poder casarlo con el título en TMDb.
function cleanEpisodeName(name) {
  return String(name || "")
    .replace(
      /^\s*(?:T\s*\d+\s*[:x]?\s*)?(?:E|Ep|Episodio|Episode|Cap[ií]tulo|Chapter|Folge)\.?\s*\d+\s*[:.\-–·]?\s*/i,
      "",
    )
    .replace(/\s*\([^()]*\)\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function tmdbJson(url) {
  return metadataCache(url, async () => {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  });
}

// Los demás nombres de un título en TMDb: sus traducciones y sus títulos
// alternativos. Ver `withOtherNames`.
async function fetchOtherNames(tmdbId, mediaType) {
  if (!TMDB_API_KEY) return [];
  const json = await tmdbJson(
    `${TMDB_API}/${mediaType}/${tmdbId}?api_key=${TMDB_API_KEY}&append_to_response=alternative_titles,translations`,
  );
  const alternative = json?.alternative_titles?.results || json?.alternative_titles?.titles || [];
  const translated = json?.translations?.translations || [];
  return [
    ...translated.map((t) => t?.data?.name || t?.data?.title),
    ...alternative.map((a) => a?.title),
  ].filter(Boolean);
}

// Arte de la tarjeta de la extensión y del aviso de la app Android con el
// MISMO criterio que la ficha (DetailsClient): escalera de idioma inglés →
// español → original → sin idioma. Póster: el primero de TMDb en cada idioma
// (pickLadderPoster); backdrop: el de mejor resolución (pickLadderBackdrop), que
// el aviso de Android muestra al expandirse porque el póster vertical se
// recortaba en su franja apaisada. Una sola consulta a /images para los dos.
// `posterPath` sigue siendo el de TMDb en español (el que se guarda en el
// historial); estos son solo para mostrar. Sin galería o sin respuesta, el
// póster de siempre y ningún backdrop (el aviso vuelve al póster).
// Un título ya conocido (id de contenido o regla del usuario) llega sin idioma
// original: sin él faltaba ese escalón y, sin arte en inglés ni en español,
// salía el backdrop sin idioma. Se lee de la ficha en inglés, la misma consulta
// (y caché) que loadAlternativeTitles.
async function loadCardArtwork(tmdbId, mediaType, entity, fallbackPoster) {
  const fallback = { cardPosterPath: fallbackPoster || null, cardBackdropPath: null };
  if (!TMDB_API_KEY || !tmdbId || (mediaType !== "tv" && mediaType !== "movie")) return fallback;
  const originalLanguage =
    entity?.original_language ||
    (await tmdbJson(`${TMDB_API}/${mediaType}/${tmdbId}?api_key=${TMDB_API_KEY}&language=en-US`))
      ?.original_language ||
    null;
  const images = await tmdbJson(
    `${TMDB_API}/${mediaType}/${tmdbId}/images?api_key=${TMDB_API_KEY}` +
      `&include_image_language=${tmdbImageLanguages(originalLanguage)}`,
  );
  return {
    cardPosterPath:
      pickLadderPoster(images?.posters, { originalLanguage })?.file_path || fallback.cardPosterPath,
    cardBackdropPath:
      pickLadderBackdrop(images?.backdrops, { originalLanguage })?.file_path ||
      entity?.backdrop_path ||
      null,
  };
}

// Otros nombres del título resuelto (original, inglés y `matchedName`, aquel por
// el que se encontró) distintos de `title`. La
// app de Android comprueba que lo resuelto se parece a lo que ve en pantalla, y
// las plataformas pintan a menudo el título original o el inglés («The
// Mentalist» para «El mentalista»): sin estos nombres esa ficha se descartaba.
async function loadAlternativeTitles(tmdbId, mediaType, entity, title, matchedName = null) {
  const names = [entity?.original_name, entity?.original_title];
  if (TMDB_API_KEY && tmdbId && (mediaType === "tv" || mediaType === "movie")) {
    const en = await tmdbJson(
      `${TMDB_API}/${mediaType}/${tmdbId}?api_key=${TMDB_API_KEY}&language=en-US`,
    );
    names.push(en?.name, en?.title, en?.original_name, en?.original_title);
  }
  names.push(matchedName);
  const seen = new Set([String(title || "").trim().toLowerCase()]);
  const out = [];
  for (const name of names) {
    const clean = String(name || "").trim();
    const key = clean.toLowerCase();
    if (!clean || seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

// Localiza la temporada buscando el episodio en TODAS las temporadas de la serie.
// Necesario para Netflix web (muestra el episodio pero NO la temporada) y para
// HBO Max/Prime (serie + nombre de episodio sin números). Escalera, de más a
// menos fiable — y ante AMBIGÜEDAD (varias temporadas casan) devuelve null en
// vez de fijar una temporada al azar (antes: "la primera ascendente", que en
// series largas solía ser la equivocada):
//   1) `episodeNumber` conocido: temporadas cuyo episodio Nº N casa por nombre.
//   2) Nombre EXACTO único entre todas las temporadas.
//   3) Nombre por inclusión fiable (endurecida) único.
//   4) `episodeNumber` conocido y UNA SOLA temporada tiene ≥N episodios.
// Devuelve {season, episode} o null.
// Temporadas reales de la serie (sin «Especiales»), con su número de episodios.
async function loadShowSeasons(tmdbId) {
  const showData = await tmdbJson(
    `${TMDB_API}/tv/${tmdbId}?api_key=${TMDB_API_KEY}&language=es-ES`,
  );
  const realSeasons = (Array.isArray(showData?.seasons) ? showData.seasons : [])
    .filter((s) => s && Number(s.season_number) > 0)
    .sort((a, b) => Number(a.season_number) - Number(b.season_number))
    .slice(0, 30); // cota de seguridad para series con muchas temporadas
  return { realSeasons };
}

// Temporadas reales de la serie y TODOS sus episodios (es-ES + en-US, cacheados).
async function loadShowEpisodes(tmdbId) {
  const { realSeasons } = await loadShowSeasons(tmdbId);
  const seasonNums = realSeasons.map((s) => Number(s.season_number));
  if (!seasonNums.length) return { realSeasons, allEpisodes: [] };

  const allEpisodes = (
    await Promise.all(
      seasonNums.map(async (n) => {
        const [es, en] = await Promise.all([
          tmdbJson(`${TMDB_API}/tv/${tmdbId}/season/${n}?api_key=${TMDB_API_KEY}&language=es-ES`),
          tmdbJson(`${TMDB_API}/tv/${tmdbId}/season/${n}?api_key=${TMDB_API_KEY}&language=en-US`),
        ]);
        return [
          ...(Array.isArray(es?.episodes) ? es.episodes : []),
          ...(Array.isArray(en?.episodes) ? en.episodes : []),
        ];
      }),
    )
  ).flat();
  return { realSeasons, allEpisodes };
}

// ¿El episodio que se está reproduciendo pertenece a ESTA serie? Solo se usa
// cuando la serie no la ha dicho la reproducción sino la PISTA de una ficha vista
// antes (app Android). Esa pista puede estar desfasada —otra ficha abierta hace
// un rato, un banner de la portada— y como nombra un título real de TMDb, la
// búsqueda lo da por EXACTO: así es como un episodio acababa registrado con una
// serie que no tenía nada que ver. El nombre del episodio es lo que permite
// comprobarlo. Devuelve true/false, o null si no hay forma de saberlo (sin
// nombre utilizable o sin datos de TMDb).
//
// El NOMBRE no basta para decir que no: la traducción que muestra la plataforma
// (Netflix España) muchas veces no es la de TMDb, o TMDb no la tiene y devuelve
// "Episodio 3". Cuando el reproductor da temporada Y episodio (`season`,
// `episode`: los suyos, no los deducidos aquí), ese par decide: si la serie no lo
// tiene, la pista es ajena (false); si lo tiene, un nombre distinto no prueba nada
// (null). Solo sin esos números un nombre que no casa descarta la serie.
async function episodeBelongsToShow(tmdbId, episodeName, { season = null, episode = null } = {}) {
  if (!tmdbId || !TMDB_API_KEY) return null;
  const { allEpisodes } = await loadShowEpisodes(tmdbId);
  if (!allEpisodes.length) return null;
  const numbered = Number.isInteger(season) && season > 0 && Number.isInteger(episode) && episode > 0;
  const numbersExist = numbered
    ? allEpisodes.some(
        (e) => Number(e?.season_number) === season && Number(e?.episode_number) === episode,
      )
    : null;
  const clean = cleanEpisodeName(episodeName);
  if (!clean || clean.length < 4 || isGenericEpisodeName(clean)) {
    return numbersExist === false ? false : null;
  }
  const { exact, partial } = matchEpisodeCandidates({ episodeName: clean, seasonEpisodes: allEpisodes });
  if (exact.length > 0 || partial.length > 0) return true;
  return numbersExist === true ? null : false;
}

async function findSeasonByEpisodeName(tmdbId, episodeName, episodeNumber = null) {
  if (!tmdbId || !TMDB_API_KEY) return null;
  const clean = cleanEpisodeName(episodeName);
  const epNum = Number.isInteger(episodeNumber) && episodeNumber > 0 ? episodeNumber : null;
  if ((!clean || clean.length < 2) && !epNum) return null;

  const { realSeasons, allEpisodes } = await loadShowEpisodes(tmdbId);
  if (!realSeasons.length) return null;

  // 1) Número de episodio conocido: ¿en qué temporadas casa el NOMBRE del
  //    episodio Nº epNum? Único → fijado con máxima fiabilidad.
  if (epNum && clean) {
    const q = normalizeText(clean);
    const seasonsMatching = new Set();
    for (const e of allEpisodes) {
      if (Number(e?.episode_number) !== epNum) continue;
      const n = normalizeText(e?.name);
      if (n && q && (n === q || (n.length >= 6 && q.length >= 6 && (n.includes(q) || q.includes(n))))) {
        seasonsMatching.add(Number(e.season_number));
      }
    }
    if (seasonsMatching.size === 1) {
      return { season: [...seasonsMatching][0], episode: epNum };
    }
  }

  // 2-3) Por nombre en todas las temporadas: exactos primero, inclusión después;
  //      solo si el resultado es ÚNICO (sin ambigüedad).
  if (clean) {
    const { exact, partial } = matchEpisodeCandidates({
      episodeName: clean,
      seasonEpisodes: allEpisodes,
    });
    if (exact.length === 1) return exact[0];
    if (exact.length === 0 && partial.length === 1) return partial[0];
    if (exact.length > 1 || partial.length > 1) {
      console.warn(
        `[Extension Sync] Episodio "${clean}" ambiguo entre temporadas (${exact.length} exactos, ${partial.length} parciales); no se fija temporada.`,
      );
    }
  }

  // 4) Último recurso con número: una sola temporada tiene ≥ epNum episodios.
  if (epNum) {
    const seasonsWithEnough = realSeasons.filter(
      (s) => Number(s.episode_count) >= epNum,
    );
    if (seasonsWithEnough.length === 1) {
      return { season: Number(seasonsWithEnough[0].season_number), episode: epNum };
    }
  }

  return null;
}

// ── Detecciones y su aprendizaje (backend: routes/streamingDetections.js) ──
// Las dos llamadas son de MEJOR ESFUERZO: si el backend no responde, se resuelve
// y se sincroniza igual que antes, solo que sin reglas ni posibilidad de
// corregir esa detección.
async function detectionBackend(path, syncToken, payload, timeoutMs) {
  const baseUrl = getBackendBaseUrl();
  if (!baseUrl || !syncToken) return null;
  try {
    const res = await fetch(`${baseUrl}/v1/streaming${path}`, {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${syncToken}` },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch {
    return null;
  }
}

// Señal original que se guarda con la detección (auditoría y prerrelleno de la
// corrección). Solo campos del reproductor, nunca credenciales.
const DETECTION_SIGNAL_FIELDS = [
  "platformName", "mainTitle", "subTitle", "showName", "episodeName", "movieTitle", "seasonEpisodeText",
  "tabTitle", "queueTitle", "albumArtist", "notifTitle", "notifText", "notifSubText",
  "season", "episode", "durationSec", "seriesFromHint", "screenTitles",
  // De dónde salió la identidad (p. ej. "netflix_metadata") y el año que la acompaña.
  "identitySource", "releaseYear", "absoluteEpisode", "seasonEpisodeIndex", "mediaTypeHint",
  // Título original según la plataforma (metadatos de Netflix en inglés).
  "originalTitle",
];
function detectionSignal(body) {
  const signal = {};
  for (const key of DETECTION_SIGNAL_FIELDS) {
    const value = body?.[key];
    if (value == null || value === "") continue;
    signal[key] = typeof value === "string" ? value.slice(0, 300) : value;
  }
  return signal;
}

export async function POST(request) {
  let backendResult = null;
  const backendRequest = async (path, init) => {
    const result = await backendFetchJson(request, path, { signal: AbortSignal.timeout(8000), ...init });
    if (result?.refreshedTokens) backendResult = result;
    return result;
  };
  const respond = (body, init) => {
    const response = NextResponse.json(body, init);
    setBackendAuthCookies(response, backendResult, {
      secure: getCookieSecure(request),
    });
    return response;
  };

  try {
    const payload = await request.json().catch(() => ({}));
    const {
      mainTitle,
      subTitle,
      videoId,
      contentId,
      platform = "netflix",
      season: seasonIn,
      episode: episodeIn,
      // Señales enriquecidas (PlaybackSignal) — opcionales, con retrocompat.
      showName: showNameIn,
      episodeName,
      // Título de una PELÍCULA según el cliente. Su presencia (sin ningún campo de
      // serie) es la clasificación que ya hizo el reproductor y el servidor debe
      // respetar: los números de su título no son temporadas ni episodios.
      movieTitle,
      seasonEpisodeText,
      // Título de la pestaña/app (p. ej. "Stranger Things - Netflix"): fuente más
      // fiable del nombre de la SERIE cuando la plataforma no expone artist/album.
      tabTitle,
      // Fuentes adicionales del nombre de la SERIE en Android: el título de la cola
      // de reproducción, el "album artist" y los EXTRAS de la notificación (algunas
      // apps —Netflix— no exponen la serie en la MediaSession pero sí en su
      // notificación) cuando `title` es el episodio.
      queueTitle,
      albumArtist,
      notifTitle,
      notifText,
      notifSubText,
      // Duración real (segundos) de la reproducción en curso, si se conoce
      // (viene de la MediaSession en Android/extensión). Se usa para desempatar
      // película/serie cuando el título coincide exacto en ambas (ver
      // `resolveStreamingEntity`/`decideByDuration`) -- p. ej. "X-Men" existe
      // como película Y como serie animada con el mismo título exacto.
      durationSec,
      // El nombre de la SERIE no lo ha dicho la reproducción: viene de la ficha que
      // el usuario tenía abierta antes (app Android, apps que no exponen la serie en
      // la MediaSession). Es un dato prestado, así que rebaja la confianza.
      seriesFromHint,
      // Textos que la accesibilidad leyó en la pantalla de la app DURANTE la
      // reproducción (la barra del reproductor suele mostrar la serie). Solo los
      // manda la app Android cuando la sesión no dice de qué serie es el
      // episodio. Son ruidosos: se usan como último recurso y con doble prueba.
      screenTitles,
      // Modo "solo resolver": para el indicador en la FICHA del título (navegando,
      // sin reproducir). Resuelve el título pero NO lo inserta en el historial.
      resolveOnly,
      recordProgress,
      positionSec,
      estimated,
      eventId,
      observedAt,
      // 'detail' (ficha navegando) | 'playback'. Los clientes antiguos no lo
      // mandan: entonces se deduce de si hay posición/duración de reproducción.
      detectionKind,
    } = payload;
    // Apps ya instaladas mandan a veces "T4" como nombre de la serie: se ignora.
    const showName = isEpisodeMarkerOnly(showNameIn) ? undefined : showNameIn;
    const durationSecNum = Number(durationSec);
    const safeDurationSec = Number.isFinite(durationSecNum) && durationSecNum > 0
      ? durationSecNum
      : null;
    const resolvedVideoId = videoId || contentId || null;
    const authHeader = request.headers.get("authorization") || "";
    const syncToken = authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : "";
    const detectionPlatform = canonicalPlatformId(platform) || "netflix";
    const triggerText = detectionTriggerText({ showName, movieTitle, mainTitle });
    const fingerprint = detectionFingerprint(detectionPlatform, triggerText);
    const platformContentId = typeof resolvedVideoId === "string" || typeof resolvedVideoId === "number"
      ? String(resolvedVideoId).slice(0, 200)
      : null;
    // 'detail' (ficha navegando) | 'playback'. Sin el campo (clientes antiguos),
    // se deduce de si hay posición/duración de reproducción.
    const kind = detectionKind === "detail" || detectionKind === "playback"
      ? detectionKind
      : (Number(positionSec) > 0 || safeDurationSec != null || recordProgress ? "playback" : "detail");
    // Lo que no se pudo convertir en un título queda medido en el backend, con su
    // motivo, para saber qué falla en cada plataforma (GET /streaming/stats).
    const reportDiscard = (reason) => detectionBackend("/discards", syncToken, {
      platform: detectionPlatform,
      kind,
      reason,
      triggerText: (triggerText || subTitle || episodeName || tabTitle || "").slice(0, 300),
      fingerprint,
      contentId: platformContentId,
      signal: detectionSignal(payload),
    }, 2000);

    if (recordProgress && (!syncToken || !eventId || !observedAt)) {
      return respond({ error: "Authenticated eventId and observedAt are required" }, { status: syncToken ? 400 : 401 });
    }
    if (!mainTitle && !showName && !movieTitle) {
      await reportDiscard("empty_title");
      return respond({ error: "mainTitle is required" }, { status: 400 });
    }

    console.log(`[Extension Sync] ${platform} watch detected: "${mainTitle}" - "${subTitle}" (Content ID: ${resolvedVideoId})`);

    // 1. Clasificar película/serie y detectar temporada/episodio.
    //
    // REGLA: solo cuentan como evidencia de EPISODIO los campos que el reproductor
    // dedica a ello — el nombre de la serie (`showName`), el del episodio
    // (`episodeName`/`subTitle`) y el badge de temporada/episodio
    // (`seasonEpisodeText`). El TÍTULO PRINCIPAL no vale nunca para clasificar,
    // porque hay películas que llevan un número de "capítulo" en su propio nombre:
    // "John Wick: Capítulo 2" hacía saltar el patrón de episodio, la película se
    // buscaba SOLO como serie y acababa registrada como el episodio 2 de una serie
    // sin ninguna relación. Es la misma regla que ya aplica el cliente en
    // `detection-core.js` (buildPlaybackSignal) y que el servidor deshacía.
    const episodeEvidence = [subTitle, episodeName, seasonEpisodeText]
      .filter(Boolean)
      .join(" ");
    const numberFrom = (text, re) => {
      const match = String(text || "").match(re);
      const value = match ? parseInt(match[1], 10) : NaN;
      return Number.isInteger(value) && value > 0 ? value : null;
    };
    const seasonFromEvidence = numberFrom(episodeEvidence, SEASON_TEXT_RE);
    const episodeFromEvidence = numberFrom(episodeEvidence, EPISODE_TEXT_RE);

    // El cliente ya clasificó: mandó `movieTitle` y ningún campo de serie. Los
    // números que aparezcan en ese título no son temporadas ni episodios.
    const clientSaysMovie =
      Boolean(movieTitle) && !showName && !episodeName && !seasonEpisodeText;
    // El reproductor NOMBRA la serie o el episodio (evidencia textual, no numérica).
    const namedSeriesEvidence = Boolean(showName) || Boolean(episodeName) || Boolean(subTitle);
    // Duración de largometraje: ningún episodio con nombre llega aquí sin que además
    // se conozca su serie, así que una pieza tan larga sin serie ni nombre de
    // episodio es una película, por muchos números que traiga el título.
    const runsLikeAFilm = safeDurationSec != null && safeDurationSec >= 70 * 60;

    let isTv =
      Boolean(showName) ||
      Boolean(episodeName) ||
      episodeFromEvidence != null ||
      seasonFromEvidence != null;
    if (!isTv && !clientSaysMovie) {
      // Números ya parseados por el cliente (extensión / app Android).
      isTv =
        (Number.isInteger(episodeIn) && episodeIn > 0) ||
        (Number.isInteger(seasonIn) && seasonIn > 0);
    }
    // La duración solo desempata cuando la clasificación de serie se apoya SOLO en
    // un número suelto que mandó el cliente, sin ningún campo dedicado detrás: ese
    // es el caso de "John Wick: Capítulo 2", donde el número vive en el nombre de
    // la película. Un badge "T4:E5" sí es evidencia dedicada, y hay episodios que
    // pasan de 70 minutos: ahí la duración no puede mandar.
    if (
      isTv &&
      !namedSeriesEvidence &&
      episodeFromEvidence == null &&
      seasonFromEvidence == null &&
      runsLikeAFilm
    ) {
      isTv = false;
    }

    let season = null;
    let episode = null;
    if (isTv) {
      episode =
        Number.isInteger(episodeIn) && episodeIn > 0 ? episodeIn : episodeFromEvidence;
      // La temporada NUNCA se asume 1 (antes se registraba T1 al ver la T4): usa
      // la enviada por el cliente o la del texto; si no hay, queda null y más
      // abajo se decide (T1 solo si la serie tiene 1 temporada, o nivel serie).
      season =
        Number.isInteger(seasonIn) && seasonIn > 0 ? seasonIn : seasonFromEvidence;
      // Con la clasificación de serie ya establecida por un campo dedicado, el
      // título principal SÍ puede aportar los números ("Stranger Things T4:E5").
      if (episode == null && namedSeriesEvidence) {
        episode = numberFrom(mainTitle, EPISODE_TEXT_RE);
        if (season == null) season = numberFrom(mainTitle, SEASON_TEXT_RE);
      }
    }

    // Números que da el PROPIO reproductor, antes de cualquier deducción de más
    // abajo: son los únicos que valen para comprobar la pista de serie.
    const playerNumbers = { season, episode };

    // 2. Construir variantes de consulta (nombre de serie/principal, nombre de la
    // serie extraído del título de la pestaña, parte antes de ":" para "Serie:
    // Episodio", y sin sufijos de edición) para maximizar la resolución. En series
    // se prioriza el nombre de la SERIE (no el del episodio) — clave para que los
    // episodios no fallen cuando la plataforma no expone artist/album.
    const rankedVariants = buildRankedQueryVariants({
      showName,
      mainTitle,
      movieTitle,
      tabTitle,
      queueTitle,
      albumArtist,
      // El título de la notificación de Android suele ser el nombre de la SERIE
      // cuando la MediaSession no lo expone (Netflix): fuente fiable.
      showCandidates: [notifTitle],
      // Campos de RELLENO: traen el episodio, su descripción o el badge "T1:E1".
      // Algunas apps (HBO Max) sí esconden ahí el nombre de la serie, así que se
      // prueban — pero solo se aceptan si dan una coincidencia EXACTA en TMDb.
      weakCandidates: [notifText, notifSubText, subTitle, seasonEpisodeText],
      isSeries: isTv,
    });
    // 2b. Lo aprendido de las correcciones del usuario (y las globales con
    // consenso) para lo que identifica este contenido, y el título que ya se
    // conoce para su id en la plataforma (ver contentIdMatch.js). El id vale
    // aunque el texto no sirva para aprender (un «Capítulo 3» genérico).
    const rules = fingerprint || platformContentId
      ? await detectionBackend(
          "/detections/lookup",
          syncToken,
          { platform: detectionPlatform, fingerprint, contentId: platformContentId },
          3000,
        )
      : null;
    const rejected = new Set(
      (Array.isArray(rules?.rejects) ? rules.rejects : []).map((r) => `${r.mediaType}:${r.tmdbId}`),
    );
    // Año de estreno que da la plataforma (JSON-LD o ruta de la ficha, metadatos
    // de Netflix): desempata títulos iguales («Incontrolable» de 2025, no la de
    // 2006) y desmiente lo aprendido que apunta a una película de otro año.
    const releaseYearNum = Number(payload.releaseYear);
    const releaseYear = Number.isInteger(releaseYearNum) && releaseYearNum >= 1880 && releaseYearNum <= 2100
      ? releaseYearNum
      : null;
    // Prime Video a veces da un año POSTERIOR al de estreno («Estreno 2016» en una
    // película de 2001), nunca uno anterior: su año desempata homónimos al resolver
    // y desmiente lo aprendido (una regla vieja «Orgullo y prejuicio → serie de
    // 2026» no vale para la ficha de 2006: se busca de nuevo), y descarta solo los
    // títulos que empezaron después de él (ver `yearSoft` en streamingResolve).
    const yearSoft = detectionPlatform === "primevideo";
    let override = rules?.decision?.rule === "override" ? rules.decision : null;
    // Una regla aprendida del TEXTO (el usuario corrigió «Vacaciones» una vez)
    // no vale para una ficha con el mismo texto y otro año: es otro título
    // (película de otro año, serie que no se emitía ese año).
    if (override && releaseYear
      && yearContradicts(override.mediaType, releaseYear, await fetchTitleYears(override.mediaType, override.tmdbId))) {
      console.log(`[Extension Sync] Regla ${override.mediaType}:${override.tmdbId} descartada: la ficha es de ${releaseYear}.`);
      override = null;
    }
    const storedContent = rules?.content;
    const contentYear = releaseYear && storedContent?.mediaType && storedContent.source !== "correction"
      ? await fetchTitleYears(storedContent.mediaType, storedContent.tmdbId)
      : null;
    const contentMatch = pickContentMatch(storedContent, {
      year: releaseYear,
      contentYear,
      override,
      rejected,
      clientSaysMovie,
      seriesEvidence: Boolean(showName) || Boolean(episodeName) || seasonFromEvidence != null,
      season: playerNumbers.season,
      episode: playerNumbers.episode,
      trustedId: payload.identitySource === "netflix_metadata",
    });
    const correctedContent = contentMatch?.scope === "user" && contentMatch.source === "correction";
    if (rules?.decision?.rule === "not_a_title" && !correctedContent) {
      console.log(`[Extension Sync] "${triggerText}" no es un título (${rules.decision.scope}).`);
      await reportDiscard("not_a_title");
      return respond({ error: "Not a title", reason: "not_a_title" }, { status: 422 });
    }
    // Sin nada que buscar (todo eran marcadores, como "Capítulo 3") aún pueden
    // identificarlo el id ya conocido, una corrección o los textos de pantalla.
    if (!rankedVariants.length && !contentMatch && !override && !screenTitles?.length) {
      await reportDiscard("empty_title");
      return respond({ error: "Empty title after cleanup" }, { status: 422 });
    }
    // Búsqueda sin los títulos que el usuario ya dijo que NO son este.
    const searchCandidates = async (searchQuery, type) => {
      const results = await searchTmdbCandidates(backendRequest, searchQuery, type);
      if (!rejected.size) return results;
      return results.filter((item) => !rejected.has(`${item?.media_type || type}:${item?.id}`));
    };
    const detectionSource = contentMatch
      ? "content_id"
      : override
        ? (override.scope === "global" ? "global_rule" : "user_rule")
        : "search";

    let tmdbId = null;
    let mediaType = isTv ? "tv" : "movie";
    let resolvedTitle = "";
    let posterPath = "";
    let confidence = null;
    let query = rankedVariants[0]?.query || triggerText || "";

    // 3. Resolver contra el proxy backend y, si falla o no devuelve resultados,
    // contra TMDb directamente (es-ES + en-US). Cuando no hay números de episodio
    // comparamos coincidencias exactas de película y serie para no confundir una
    // serie con una película derivada.
    //
    // Se prueban las variantes en orden de fiabilidad y gana la primera con título
    // EXACTO. Una coincidencia APROXIMADA solo se acepta de una fuente fiable y
    // solo si ninguna otra variante da una exacta: antes valía la primera variante
    // que resolviese cualquier cosa, así que el texto de una notificación o un
    // badge podía "resolver" por relevancia de búsqueda libre un título sin
    // relación y era ese el que se guardaba.
    // ES UN EPISODIO Y NO SABEMOS DE QUÉ SERIE. Entonces ninguna consulta vale
    // como aproximación: todas salen del nombre del EPISODIO, del subtítulo o del
    // badge, que es texto ruidoso. Buscar eso en el catálogo de series devuelve
    // casi siempre algo, y el filtro de parecido lo da por bueno en cuanto el
    // título del candidato aparece DENTRO de la consulta — así es como un
    // "Capítulo cinco: La Nina" acababa registrado como la serie "La Niña", que no
    // tiene nada que ver. Es justo lo que manda Netflix en Android, que nunca
    // publica la serie.
    //
    // Sin el nombre de la serie solo se acepta una coincidencia EXACTA (que sí
    // puede llegar, p. ej. si el título de la notificación es la serie). Si no la
    // hay, mejor no registrar nada: un episodio ajeno en el historial cuesta más
    // de deshacer que una sincronización perdida.
    //
    // Se mira la EVIDENCIA de episodio, no la clasificación final: da igual que la
    // duración haya acabado tratándolo como película, porque el resolutor sigue
    // pudiendo devolver una serie por parecido. Y no afecta a las películas, que
    // no traen ningún número de episodio.
    const hasEpisodeNumber =
      episodeFromEvidence != null || (Number.isInteger(episodeIn) && episodeIn > 0);
    // Tipo SEGURO que da la plataforma (JSON-LD o ruta de la ficha, metadatos de
    // Netflix). Con «película» no se busca entre series.
    const movieHint = payload.mediaTypeHint === "movie" && clientSaysMovie;
    // Y con «serie» segura (ficha con temporadas o episodios, app Android) no se
    // busca entre películas: «La clave del éxito» es la serie «Suits: la clave del
    // éxito», no la película de ese nombre.
    const tvHint = payload.mediaTypeHint === "tv" && isTv;
    const requireExactMatch = !showName && (isTv || hasEpisodeNumber);
    let resolution = null;
    let fallback = null;
    if (contentMatch) {
      // El id ya se resolvió antes (o lo corrigió el usuario): mismo título y
      // mismo episodio, sin buscar.
      const contentIsTv = contentMatch.mediaType === "tv";
      const fallbackName = contentMatch.title || query;
      resolution = {
        kind: "resolved",
        entity: contentIsTv
          ? { id: contentMatch.tmdbId, name: fallbackName, poster_path: contentMatch.posterPath || null }
          : { id: contentMatch.tmdbId, title: fallbackName, poster_path: contentMatch.posterPath || null },
        mediaType: contentMatch.mediaType,
        confidence: "high",
        exact: true,
      };
      season = contentIsTv ? contentMatch.season : null;
      episode = contentIsTv ? contentMatch.episode : null;
      console.log(
        `[Extension Sync] Id ${detectionPlatform}:${platformContentId} ya conocido (${contentMatch.scope}) → ${contentMatch.mediaType}:${contentMatch.tmdbId}`,
      );
    } else if (override) {
      // El usuario ya dijo qué título es: no se busca. Un episodio con número va
      // como resuelto; sin él, como serie (la temporada/episodio se intentan
      // fijar por nombre más abajo, igual que en una búsqueda normal).
      const overrideIsTv = override.mediaType === "tv";
      const entity = overrideIsTv
        ? { id: override.tmdbId, name: override.title || query, poster_path: override.posterPath || null }
        : { id: override.tmdbId, title: override.title || query, poster_path: override.posterPath || null };
      resolution = {
        kind: overrideIsTv && episode == null ? "show_level" : "resolved",
        entity,
        mediaType: override.mediaType,
        confidence: "high",
        exact: true,
      };
    }
    // El tipo «serie» de una ficha de Android lo demuestra la pantalla, pero solo
    // para su título principal (`showName`). Los demás textos que acompañan a la
    // señal pueden ser de un carrusel: en la ficha de Prime Video «Otros clientes
    // también vieron» iba como título y la película «Interstellar» del carrusel,
    // buscada solo entre series, resolvía «Interstellar Ella» (2 votos).
    const hintedShow = tvHint && showName ? normalizeText(showName) : "";
    // Ficha con VARIOS textos candidatos (la app Android manda los cuatro primeros
    // que lee en la pantalla, y el título no siempre es el primero): casi cualquier
    // palabra de la interfaz coincide EXACTA con algún título de TMDb que nadie ha
    // visto («Todos», «Brillo», «Búsqueda», con 0 votos). Ese título se salta y se
    // prueba el texto siguiente («Your name» → «Your Name.», 13 000 votos). Con un
    // solo texto (el encabezado de la ficha en el navegador) no se toca: una
    // película poco conocida de Filmin sigue resolviéndose.
    const screenTextCount = new Set(
      [showName, movieTitle, tabTitle, notifTitle, notifText, notifSubText]
        .filter((t) => typeof t === "string" && t.trim())
        .map((t) => normalizeText(t)),
    ).size;
    const skipObscure = kind === "detail" && episode == null && screenTextCount > 1;
    // El resto de textos de la página desempata títulos EXACTOS homónimos sin
    // año: la ficha dice «Vacaciones» y la pestaña «The Holiday (Vacaciones)».
    const pageContext = [mainTitle, showName, movieTitle, tabTitle, notifTitle, notifText, notifSubText,
      ...(Array.isArray(screenTitles) ? screenTitles : [])]
      .filter((t) => typeof t === "string" && t.trim() && t.length <= 300);
    // Título original que da la plataforma («The Holiday» para la ficha
    // «Vacaciones»): confirma cuál de los homónimos es. Solo da preferencia.
    const originalTitle = typeof payload.originalTitle === "string" && payload.originalTitle.trim()
      ? payload.originalTitle.trim().slice(0, 300)
      : null;
    if (originalTitle) pageContext.push(originalTitle);
    for (const variant of resolution ? [] : rankedVariants) {
      const variantIsHinted = Boolean(hintedShow) && hintedShow.includes(normalizeText(variant.query));
      const searches = new Map();
      const searchOnce = (type) => {
        if (!searches.has(type)) searches.set(type, searchCandidates(variant.query, type));
        return searches.get(type);
      };
      const resolveWith = (expectedMediaType, search) => resolveStreamingEntity({
        query: variant.query,
        expectedMediaType,
        preferTv: isTv,
        durationSec: safeDurationSec,
        year: releaseYear,
        yearSoft,
        tvSpan: fetchTvYears,
        context: pageContext,
        originalTitle,
        search,
      });
      // Sin título exacto se miran los demás nombres de TMDb de esos mismos
      // resultados («HAIKYU!!» es «Haikyuu!! Los ases del vóley»), y solo vale uno
      // entero. Va antes que la búsqueda sin tipo y que las consultas recortadas,
      // que daban otro título: «Guardianes de la Noche: Kimetsu no Yaiba» acababa
      // en la película «Guardianes de la noche». Los textos de relleno no lo
      // prueban, y las consultas recortadas solo en series y con un alias que no
      // pueda coincidir por azar (ver `withReliableAliases`).
      const resolveAs = async (expectedMediaType) => {
        const byTitle = await resolveWith(expectedMediaType, searchOnce);
        if (byTitle?.exact || !variant.strong) return byTitle;
        const byOtherName = await resolveWith(expectedMediaType, async (type) => {
          const found = await searchOnce(type);
          if (variant.source && type !== "tv") return found;
          const named = await withOtherNames(found, (id) => fetchOtherNames(id, type));
          return variant.source ? withReliableAliases(named, variant.query, type) : named;
        });
        return byOtherName?.exact ? byOtherName : byTitle;
      };
      let candidate = await resolveAs(episode != null || variantIsHinted ? "tv" : movieHint ? "movie" : null);
      // La pista «serie» de la ficha falla a veces (los carruseles de Prime Video
      // traen «Temporada 1» de otros títulos): si el título principal no existe
      // como serie, se prueba sin tipo ANTES que el resto de textos. Si no, en la
      // ficha de «Shutter Island» ganaba «Volver a empezar», el botón de la ficha.
      // Una serie cuyo título contiene el texto sí vale («La clave del éxito» →
      // «Suits: la clave del éxito», no la película de ese nombre).
      const seriesCoversQuery = Boolean(candidate) && normalizeText(candidate.entity?.name || candidate.entity?.title || "")
        .includes(normalizeText(variant.query));
      // Tampoco vale una serie exacta solo de NOMBRE (año blando relajado, ver
      // `yearRelaxed`): la ficha de 2006 de «Orgullo y prejuicio» llegaba como
      // serie por el carrusel («Season 1. Prime Video») y caía en una serie
      // homónima; sin tipo, la película de ese año es exacta de nombre y de año.
      if (((!candidate?.exact && !seriesCoversQuery) || candidate?.yearRelaxed)
        && variantIsHinted && episode == null) {
        const anyType = await resolveAs(null);
        if (anyType?.exact && (!anyType.yearRelaxed || !candidate?.exact)) candidate = anyType;
      }
      if (!candidate) continue;
      // Consulta recortada («Animales fantásticos», de «Animales fantásticos: Los
      // secretos de Dumbledore»): un resultado con OTRO subtítulo es otro título
      // de la saga («… : Una historia natural»), aunque sea exacto del trozo.
      if (variant.source && subtitleConflicts(candidate.entity, candidate.mediaType, variant.source)) {
        console.warn(`[Extension Sync] "${variant.query}" (de "${variant.source}") resolvió ${candidate.mediaType}:${candidate.entity?.id} con otro subtítulo: se descarta.`);
        continue;
      }
      // Sin serie, el nombre del EPISODIO también entra como consulta (Netflix en
      // Android: la sesión solo da «Marco», el T1:E10 de «Better Call Saul»). Que
      // coincida exacto con una serie («Marco») no prueba nada: solo vale si ese
      // episodio existe en ella con ese nombre.
      if (
        !showName && episodeName && candidate.mediaType === "tv" &&
        normalizeText(variant.query) === normalizeText(cleanEpisodeName(episodeName))
      ) {
        const belongs = await episodeBelongsToShow(candidate.entity.id, episodeName).catch(() => null);
        if (belongs !== true) {
          console.warn(`[Extension Sync] "${variant.query}" es el nombre del episodio, no de la serie ${candidate.entity.id}.`);
          continue;
        }
      }
      if (skipObscure && isObscureEntity(candidate.entity)) {
        console.warn(`[Extension Sync] "${variant.query}" solo coincide con un título desconocido (${candidate.mediaType}:${candidate.entity?.id}): se prueba el siguiente texto.`);
        continue;
      }
      if (candidate.exact) {
        resolution = candidate;
        query = variant.query;
        break;
      }
      if (!requireExactMatch && variant.strong && !fallback) {
        fallback = { candidate, query: variant.query };
      }
    }
    if (!resolution && fallback) {
      resolution = fallback.candidate;
      query = fallback.query;
    }

    // Comprobación con el título original: si lo resuelto no casa con él, se
    // busca por el original, y un resultado EXACTO de ese título (del año de la
    // ficha, si es película) manda. «Vacaciones» resolvía Vacation (2015) y la
    // ficha era «The Holiday». Que no case sin alternativa exacta no cambia nada:
    // en las películas no inglesas el original de TMDb es otro idioma.
    // Lo aprendido (id conocido o corrección del usuario) no se toca: ya mira el año.
    if (originalTitle && !contentMatch && !override && resolution?.entity
      && !matchesOriginalTitle(resolution.entity, originalTitle, resolution.mediaType)) {
      const byOriginal = await resolveStreamingEntity({
        query: originalTitle,
        expectedMediaType: resolution.mediaType === "movie" && movieHint ? "movie"
          : resolution.mediaType === "tv" && (episode != null || tvHint) ? "tv" : null,
        preferTv: isTv,
        durationSec: safeDurationSec,
        year: releaseYear,
        yearSoft,
        tvSpan: fetchTvYears,
        context: pageContext,
        originalTitle,
        search: (type) => searchCandidates(originalTitle, type),
      }).catch(() => null);
      if (byOriginal?.exact && byOriginal.entity?.id !== resolution.entity.id
        && matchesOriginalTitle(byOriginal.entity, originalTitle, byOriginal.mediaType)
        && !(episode != null && byOriginal.mediaType !== "tv")) {
        console.log(`[Extension Sync] "${query}" → ${byOriginal.mediaType}:${byOriginal.entity.id} por el título original "${originalTitle}".`);
        resolution = byOriginal;
        query = originalTitle;
      }
    }

    // ÚLTIMO RECURSO para un episodio sin serie: los textos de la pantalla del
    // reproductor. Se acepta una serie solo con DOBLE PRUEBA: su nombre coincide
    // EXACTO con uno de esos textos y el nombre del episodio que suena existe en
    // esa serie. Cualquiera de las dos por separado se da con demasiada facilidad
    // (una fila de recomendaciones, un botón), las dos a la vez no.
    let seriesFromScreen = false;
    const screenQueries = (Array.isArray(screenTitles) ? screenTitles : [])
      .filter((t) => typeof t === "string" && t.trim().length >= 2 && t.length <= 120)
      .map((t) => cleanSearchTitle(t))
      .filter((t) => t && t.length >= 2 && !isBarePlatformName(t) && !isEpisodeMarkerOnly(t))
      .filter((t, i, all) => all.indexOf(t) === i)
      .slice(0, 5);
    if (!resolution && isTv && !showName && screenQueries.length && (episodeName || subTitle)) {
      for (const screenQuery of screenQueries) {
        const candidate = await resolveStreamingEntity({
          query: screenQuery,
          // Igual que en las variantes normales: con número de episodio se busca
          // solo serie; sin él, `show_level` permite fijar T/E por el nombre.
          expectedMediaType: episode != null ? "tv" : null,
          preferTv: true,
          durationSec: safeDurationSec,
          year: releaseYear,
          yearSoft,
          tvSpan: fetchTvYears,
          search: (type) => searchCandidates(screenQuery, type),
        });
        if (!candidate?.exact || candidate.mediaType !== "tv") continue;
        // (show_level también es "tv": su mediaType ya viene fijado a "tv".)
        const belongs = await episodeBelongsToShow(candidate.entity.id, episodeName || subTitle).catch(() => null);
        if (belongs !== true) continue;
        resolution = candidate;
        query = screenQuery;
        seriesFromScreen = true;
        console.log(`[Extension Sync] Serie tomada de la pantalla del reproductor: "${screenQuery}"`);
        break;
      }
    }

    if (resolution?.kind === "resolved") {
      const entity = resolution.entity;
      tmdbId = entity.id;
      mediaType = resolution.mediaType;
      isTv = resolution.mediaType === "tv";
      if (!isTv) {
        season = null;
        episode = null;
      }
      resolvedTitle =
        resolution.mediaType === "tv" ? entity.name : entity.title;
      posterPath = entity.poster_path;
      confidence = resolution.confidence || "high";
    } else if (resolution?.kind === "show_level") {
      // Serie reconocida sin episodio fijado: en vez de descartar, registramos
      // a nivel serie (confianza baja). Antes intentamos fijar el episodio por
      // NOMBRE contra los episodios de TMDb de la temporada detectada.
      const entity = resolution.entity;
      tmdbId = entity.id;
      mediaType = "tv";
      isTv = true;
      resolvedTitle = entity.name || entity.original_name || query;
      posterPath = entity.poster_path;
      episode = null;
      confidence = "low";

      if (episodeName && season && TMDB_API_KEY) {
        try {
          const seUrl = `https://api.themoviedb.org/3/tv/${tmdbId}/season/${season}?api_key=${TMDB_API_KEY}&language=es-ES`;
          const seRes = await fetch(seUrl, { signal: AbortSignal.timeout(8000) });
          if (seRes.ok) {
            const seData = await seRes.json();
            const hit = matchEpisodeByName({
              episodeName,
              seasonEpisodes: seData?.episodes,
            });
            if (hit) {
              season = hit.season;
              episode = hit.episode;
              confidence = "medium";
              console.log(
                `[Extension Sync] Episodio fijado por nombre: "${episodeName}" → T${season}E${episode}`,
              );
            }
          }
        } catch (e) {
          console.warn("[Extension Sync] episode-by-name lookup failed:", e?.message);
        }
      }

      // Serie reconocida por el subtítulo (HBO Max: serie en dSub, episodio en
      // title, SIN número de temporada). Con el nombre del episodio pero sin
      // temporada, lo localizamos por NOMBRE en TODAS las temporadas para fijar T/E.
      if (episode == null && episodeName && TMDB_API_KEY) {
        const hit = await findSeasonByEpisodeName(tmdbId, episodeName);
        if (hit) {
          season = hit.season;
          episode = hit.episode;
          confidence = "medium";
          console.log(
            `[Extension Sync] T/E fijado por nombre de episodio (show_level): "${episodeName}" → T${season}E${episode}`,
          );
        }
      }

      if (episode == null) {
        // Nivel serie puro: sin temporada/episodio concretos.
        season = null;
      }
    }

    // Temporada y episodio en la numeración de la PLATAFORMA, que no siempre es la
    // de TMDb: las plataformas agrupan y parten temporadas y cuentan episodios que
    // TMDb no tiene. reconcileEpisodeNumbers los pasa a TMDb (alineando por inicios
    // de temporada con la posición que da la extensión, o repartiendo la posición
    // absoluta); el nombre del episodio, si casa sin ambigüedad cerca del
    // resultado, lo confirma o corrige. Sin ningún par posible, se busca por nombre
    // en toda la serie y, si tampoco, se queda a nivel serie antes que guardar un
    // episodio que no es.
    if (isTv && tmdbId && season != null && episode != null && TMDB_API_KEY) {
      const { realSeasons } = await loadShowSeasons(tmdbId);
      if (realSeasons.length) {
        const positive = (value) => {
          const n = Number(value);
          return Number.isInteger(n) && n > 0 ? n : null;
        };
        const from = `T${season}:E${episode}`;
        const fixed = reconcileEpisodeNumbers({
          season,
          episode,
          absoluteEpisode: positive(payload.absoluteEpisode),
          seasonEpisodeIndex: positive(payload.seasonEpisodeIndex),
        }, realSeasons);
        if (fixed && fixed.via !== "as_is") {
          const doubtful = fixed.via === "absolute_guess" || fixed.via === "absolute_same_season";
          // Cerca del resultado; si era una suposición, también en toda la serie.
          const named = episodeName
            ? anchorEpisodeByName(episodeName, (await loadShowEpisodes(tmdbId)).allEpisodes, realSeasons, fixed)
              || (doubtful ? await findSeasonByEpisodeName(tmdbId, episodeName) : null)
            : null;
          const target = named || fixed;
          console.log(
            `[Extension Sync] ${from} en TMDb → T${target.season}:E${target.episode} (${named ? "por nombre" : fixed.via})`,
          );
          season = target.season;
          episode = target.episode;
          if (named) {
            if (confidence === "high") confidence = "medium";
          } else if (doubtful) {
            confidence = "low";
          } else if (confidence === "high") {
            confidence = "medium";
          }
        } else if (fixed && !positive(payload.absoluteEpisode) && episodeName) {
          // El par existe en TMDb, pero sin posiciones de la plataforma no se sabe
          // si es el mismo episodio: el nombre, si casa exacto con otro único, manda.
          const elsewhere = episodeElsewhereByName(episodeName, (await loadShowEpisodes(tmdbId)).allEpisodes, fixed);
          if (elsewhere) {
            console.log(`[Extension Sync] ${from} existe en TMDb, pero por el nombre del episodio es T${elsewhere.season}:E${elsewhere.episode}`);
            season = elsewhere.season;
            episode = elsewhere.episode;
            if (confidence === "high") confidence = "medium";
          }
        } else if (!fixed) {
          const hit = episodeName ? await findSeasonByEpisodeName(tmdbId, episodeName) : null;
          console.warn(
            `[Extension Sync] ${from} no existe en TMDb; ${hit ? `por nombre → T${hit.season}:E${hit.episode}` : "se registra a nivel serie"}.`,
          );
          season = hit ? hit.season : null;
          episode = hit ? hit.episode : null;
          confidence = hit ? "medium" : "low";
        }
      }
    }

    // Serie con episodio pero SIN temporada conocida (típico de Netflix web, que
    // muestra el episodio pero no la temporada). NO inventamos T1:
    if (isTv && tmdbId && episode != null && season == null && TMDB_API_KEY) {
      // 1. Serie de una sola temporada → esa.
      const showData = await tmdbJson(
        `${TMDB_API}/tv/${tmdbId}?api_key=${TMDB_API_KEY}&language=es-ES`,
      );
      const realSeasons = (Array.isArray(showData?.seasons) ? showData.seasons : [])
        .filter((s) => s && Number(s.season_number) > 0);
      if (realSeasons.length === 1) {
        season = Number(realSeasons[0].season_number) || 1;
      }

      // 2. Varias temporadas: localizar la temporada por el NOMBRE del episodio,
      //    apoyándose también en el NÚMERO conocido (episodio Nº N cuyo nombre
      //    casa, o única temporada con ≥N episodios).
      //
      //    Se intenta también SIN nombre de episodio: con solo el número, la última
      //    escalera de `findSeasonByEpisodeName` aún puede acertar cuando una sola
      //    temporada tiene suficientes episodios. Antes hacía falta el nombre, así
      //    que un reproductor que solo muestra "E7" se quedaba a nivel serie y el
      //    episodio no llegaba nunca a "Continuar viendo".
      if (season == null) {
        const hit = await findSeasonByEpisodeName(tmdbId, episodeName, episode);
        if (hit) {
          season = hit.season;
          episode = hit.episode;
          confidence = "medium";
          console.log(
            `[Extension Sync] Temporada fijada para el episodio "${episodeName || `E${episode}`}" → T${season}E${episode}`,
          );
        }
      }

      // 3. Sin suerte: nivel serie (no inventamos temporada).
      if (season == null) {
        console.warn(
          `[Extension Sync] Temporada desconocida para "${resolvedTitle || query}"; se registra a nivel serie.`,
        );
        episode = null;
        confidence = "low";
      }
    }

    // Nombre canónico del episodio en TMDb (solo con episodio concreto). Se expone
    // APARTE (synced.episodeName) por si algún cliente quiere mostrarlo, pero NO se
    // concatena al título que se guarda en el historial: un episodio debe guardarse
    // como la SERIE ("La casa del dragón" + T1·E1), igual que al marcarlo a mano
    // desde el modal. Antes se guardaba "Serie: Nombre del episodio". (El nombre va
    // en una variable propia para no colisionar con `episodeName` del body.)
    let tmdbEpisodeName = null;
    let tmdbEpisodeRuntime = null;
    if (isTv && tmdbId && episode != null && season != null && TMDB_API_KEY) {
      try {
        const epUrl = `https://api.themoviedb.org/3/tv/${tmdbId}/season/${season}/episode/${episode}?api_key=${TMDB_API_KEY}&language=es-ES`;
        const epRes = await fetch(epUrl, { signal: AbortSignal.timeout(8000) });
        if (epRes.ok) {
          const epData = await epRes.json();
          if (epData.name) tmdbEpisodeName = epData.name;
          tmdbEpisodeRuntime = epData.runtime ?? null;
        }
      } catch (e) {
        console.error("[Extension Sync] Failed to fetch episode name:", e);
      }
    }

    // El vídeo dura como una película y el episodio, menos de la mitad: el número de
    // episodio era de otra cosa (el aviso de lo siguiente al acabar la película). Se
    // busca la película de ese título y esa duración; si no la hay, solo se mantiene la serie
    // cuando su nombre y el del episodio casan. Lo corregido por el usuario y lo ya
    // conocido por el id no se tocan.
    if (isTv && tmdbId && !contentMatch && !override
      && episodeRuntimeContradicts(safeDurationSec, tmdbEpisodeRuntime)) {
      const movies = await searchCandidates(query, "movie").catch(() => []);
      const film = await findFilmByRuntime(movies, query, { durationSec: safeDurationSec, year: releaseYear, yearSoft });
      const contradicted = `${resolvedTitle} T${season}:E${episode} (${tmdbEpisodeRuntime} min) frente a un vídeo de ${Math.round(safeDurationSec / 60)} min`;
      const episodeConfirmed = Boolean(resolution?.exact && episodeName && tmdbEpisodeName)
        && normalizeText(cleanEpisodeName(episodeName)) === normalizeText(tmdbEpisodeName);
      if (film) {
        console.warn(`[Extension Sync] ${contradicted}: es la película ${film.id}.`);
        resolution = { kind: "resolved", mediaType: "movie", entity: film, exact: true, confidence: "medium" };
        tmdbId = film.id;
        mediaType = "movie";
        isTv = false;
        season = null;
        episode = null;
        tmdbEpisodeName = null;
        resolvedTitle = film.title;
        posterPath = film.poster_path;
        confidence = "medium";
      } else if (!episodeConfirmed) {
        console.warn(`[Extension Sync] ${contradicted}: se descarta.`);
        await reportDiscard("unresolved");
        return respond({ error: `Runtime mismatch for: ${query}`, reason: "unresolved" }, { status: 404 });
      }
    }

    // Serie tomada de una ficha ajena a la reproducción: por buena que fuera la
    // coincidencia en TMDb, el dato de partida no lo dio el reproductor. Nunca
    // "high", para que el historial distinga lo seguro de lo deducido.
    if ((seriesFromHint || seriesFromScreen) && confidence === "high" && !contentMatch) confidence = "medium";

    if (!tmdbId) {
      console.error("[Extension Sync] Could not resolve TMDb entity for:", query);
      await reportDiscard("unresolved");
      return respond({ error: `Could not resolve TMDb entity for: ${query}` }, { status: 404 });
    }

    // Última comprobación con el año de la ficha, por el camino que haya traído la
    // resolución (aproximada, de reserva, por pista…): un título de otro año no es
    // el que se está viendo («Mientras dormías» de 1995 no es la serie de 2017).
    // Lo corregido por el usuario y lo aprendido ya se contrastaron arriba.
    // En Prime Video (año blando) solo lo desmiente un título que empezó DESPUÉS
    // del año de la ficha: su año puede ser posterior al estreno, nunca anterior.
    const resolvedYears = releaseYear && !contentMatch && !override
      ? await fetchTitleYears(mediaType, tmdbId).catch(() => null)
      : null;
    if (resolvedYears != null && (yearSoft
      ? startedAfterYear(mediaType, releaseYear, resolvedYears)
      : yearContradicts(mediaType, releaseYear, resolvedYears))) {
      console.warn(`[Extension Sync] ${mediaType}:${tmdbId} "${resolvedTitle}" descartado: la ficha es de ${releaseYear}.`);
      await reportDiscard("unresolved");
      return respond({ error: `Year mismatch for: ${query}`, reason: "unresolved" }, { status: 404 });
    }

    // La serie salió de la PISTA de una ficha (no de la reproducción): se exige
    // que el episodio que suena sea de esa serie. Si no lo es (ver
    // episodeBelongsToShow), la pista era de otro título y no se registra nada: un
    // episodio ajeno en Continuar viendo o en el historial es peor que una
    // sincronización perdida.
    if (seriesFromHint && isTv && !contentMatch) {
      const belongs = await episodeBelongsToShow(tmdbId, episodeName || subTitle, playerNumbers)
        .catch(() => null);
      if (belongs === false) {
        console.warn(
          `[Extension Sync] Pista descartada: "${episodeName || subTitle}" no es un episodio de "${resolvedTitle}".`,
        );
        await reportDiscard("hint_mismatch");
        return respond(
          { error: "Series hint does not match the episode being played", reason: "hint_mismatch" },
          { status: 422 },
        );
      }
      if (belongs === true && confidence === "low") confidence = "medium";
    }

    // Registro de la detección: es lo que el usuario puede corregir desde la
    // notificación. Su id viaja al cliente y vuelve en los pings de progreso, para
    // que el backend sepa qué guardó cada detección.
    const recorded = await detectionBackend("/detections", syncToken, {
      platform: detectionPlatform,
      kind,
      fingerprint,
      triggerText: triggerText || resolvedTitle || query,
      signal: detectionSignal(payload),
      tmdbId,
      mediaType,
      season: isTv && season != null ? season : null,
      episode: isTv && episode != null ? episode : null,
      title: resolvedTitle || null,
      posterPath: posterPath || null,
      confidence,
      source: detectionSource,
      contentId: platformContentId,
    }, 3000);
    // Solo si existe: los clientes antiguos y las pruebas comparan `synced` tal cual.
    const detectionFields = recorded?.detectionId ? { detectionId: recorded.detectionId } : {};

    // Observación guardada sin conexión: resolver y aplicar el punto original,
    // usando la misma identidad de evento en cada reintento.
    if (recordProgress) {
      if (!syncToken) return respond({ error: "Sync token is required" }, { status: 401 });
      const baseUrl = getBackendBaseUrl();
      if (!baseUrl) return respond({ error: "Backend unavailable" }, { status: 503 });
      const response = await fetch(`${baseUrl}/v1/auth/netflix/progress`, {
        method: "POST", cache: "no-store", signal: AbortSignal.timeout(15_000),
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${syncToken}` },
        body: JSON.stringify({
          tmdbId, mediaType, season: season ?? 0, episode: episode ?? 0,
          title: resolvedTitle, posterPath: posterPath || null, platform: detectionPlatform, confidence,
          positionSeconds: Math.max(0, Math.round(Number(positionSec) || 0)),
          runtimeSeconds: Math.max(0, Math.round(safeDurationSec || 0)),
          estimated: estimated === true, eventId, observedAt,
          ...detectionFields,
        }),
      });
      const progress = await response.json().catch(() => ({}));
      return respond(progress, { status: response.status });
    }

    // Modo "solo resolver" (indicador en la ficha, sin reproducir): devolvemos la
    // entidad resuelta SIN insertar nada en el historial.
    if (resolveOnly) {
      const [alternativeTitles, cardArtwork] = await Promise.all([
        loadAlternativeTitles(tmdbId, mediaType, resolution?.entity, resolvedTitle, matchedOtherName(resolution?.entity, query)),
        loadCardArtwork(tmdbId, mediaType, resolution?.entity, posterPath),
      ]);
      return respond({
        success: true,
        resolveOnly: true,
        synced: {
          tmdbId,
          mediaType,
          season: isTv ? season : null,
          episode: isTv ? episode : null,
          title: resolvedTitle,
          alternativeTitles,
          episodeName: isTv ? (tmdbEpisodeName || episodeName || null) : null,
          posterPath,
          ...cardArtwork,
          // La confianza viaja también en modo "solo resolver": el cliente la
          // devuelve en los pings de progreso y es la que se guarda si el
          // contenido llega a completarse.
          confidence,
          ...detectionFields,
        },
      });
    }

    // 3. Insert into history
    const body = {
      tmdbId,
      mediaType,
      watchedAt: new Date().toISOString(),
    };

    if (resolvedTitle) body.title = resolvedTitle;
    if (posterPath) body.posterPath = posterPath;
    if (isTv && season != null) body.season = season;
    if (isTv && episode != null) body.episode = episode;
    if (confidence) body.confidence = confidence;

    console.log("[Extension Sync] Submitting Netflix sync body to backend:", JSON.stringify({
      ...body,
      netflixVideoId: resolvedVideoId || null,
    }));

    let historyRes;
    if (syncToken) {
      const baseUrl = getBackendBaseUrl();
      if (!baseUrl) {
        return respond({ error: "Backend base URL is not configured" }, { status: 503 });
      }

      const syncUrl = `${baseUrl}/v1/auth/netflix/sync`;
      console.log(`[Extension Sync] POST -> ${syncUrl}`);
      const res = await fetch(syncUrl, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${syncToken}`,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({
          ...body,
          platform: detectionPlatform,
          netflixVideoId: resolvedVideoId || undefined,
          netflixTitle: mainTitle || showName || resolvedTitle,
          ...detectionFields,
        }),
      });
      const json = await res.json().catch(() => ({}));
      historyRes = {
        ok: res.ok,
        status: res.status,
        json,
        error: json?.error || json?.message || `Backend HTTP ${res.status}`,
      };
    } else {
      historyRes = await backendRequest("/v1/history", {
        method: "POST",
        body: JSON.stringify(body),
      });
    }

    if (!historyRes.ok) {
      console.error("[Extension Sync] Backend history insert failed:", {
        status: historyRes.status,
        error: historyRes.error,
        json: historyRes.json
      });
      return respond({
        error: historyRes.error || "Failed to add history entry",
        issues: historyRes.json?.issues 
      }, { status: historyRes.status || 500 });
    }

    return respond({
      success: true,
      synced: {
        tmdbId,
        mediaType,
        season,
        episode,
        title: resolvedTitle,
        episodeName: isTv ? (tmdbEpisodeName || episodeName || null) : null,
        posterPath,
        ...(await loadCardArtwork(tmdbId, mediaType, resolution?.entity, posterPath)),
        confidence,
        duplicate: Boolean(historyRes.json?.duplicate),
        ...detectionFields,
      },
    });
  } catch (error) {
    return respond({ error: error?.message || "Internal server error" }, { status: 500 });
  }
}
