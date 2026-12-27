// src/lib/letterboxd/resolve.js
// Películas de Letterboxd → TMDb: por el id que lleva su ficha (filmPage.js) y,
// si no se puede leer, por nombre y año. Solo servidor.

import { normalizeText } from "./export.js";
import { readLetterboxdFilm } from "./filmPage.js";

const TMDB_API = "https://api.themoviedb.org/3";
const TMDB_KEY = process.env.TMDB_API_KEY || process.env.NEXT_PUBLIC_TMDB_API_KEY;
const CONCURRENCY = 8;

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function searchMovies(query, params = {}) {
  if (!TMDB_KEY) throw new Error("TMDB_API_KEY is not configured");
  const url = new URL(`${TMDB_API}/search/movie`);
  url.searchParams.set("api_key", TMDB_KEY);
  url.searchParams.set("include_adult", "false");
  url.searchParams.set("query", query);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  }
  // Una búsqueda fallida NO es «sin resultados»: decidir sin ella puede elegir
  // otra película. Se reintenta y, si no, la película queda sin resolver.
  for (let attempt = 0; ; attempt += 1) {
    const res = await fetch(url, { next: { revalidate: 86400 } });
    if (res.ok) {
      const json = await res.json();
      return Array.isArray(json?.results) ? json.results : [];
    }
    if (attempt >= 2 || (res.status !== 429 && res.status < 500)) throw new Error(`TMDb ${res.status}`);
    await wait(500 * (attempt + 1));
  }
}

function releaseYear(movie) {
  const year = Number(String(movie?.release_date || "").slice(0, 4));
  return Number.isInteger(year) && year > 0 ? year : null;
}

/**
 * El mejor candidato para una película de Letterboxd: el título (traducido u
 * original) que coincide y el año de estreno más cercano; a igualdad, el orden
 * de TMDb (relevancia). Sin coincidencia de título, solo vale si el año cuadra
 * (±1: Letterboxd usa a veces el estreno en festival).
 */
export function pickLetterboxdMatch(results, film) {
  const name = normalizeText(film?.name);
  const year = Number(film?.year) || null;
  let best = null;
  let bestScore = -Infinity;
  (Array.isArray(results) ? results : []).forEach((movie, index) => {
    if (!movie?.id) return;
    const titleMatch =
      normalizeText(movie.title) === name || normalizeText(movie.original_title) === name;
    const movieYear = releaseYear(movie);
    const diff = year && movieYear ? Math.abs(movieYear - year) : null;
    if (!titleMatch && year && (diff === null || diff > 1)) return;
    const score =
      (titleMatch ? 4 : 0) + (diff === 0 ? 3 : diff === 1 ? 1 : 0) - index * 0.01;
    if (score > bestScore) {
      best = movie;
      bestScore = score;
    }
  });
  if (!best) return null;
  // Título distinto y sin año que comprobar: demasiado arriesgado.
  if (!year && normalizeText(best.title) !== name && normalizeText(best.original_title) !== name) {
    return null;
  }
  return best;
}

/** ¿El título de TMDb (en el idioma buscado u original) es el de Letterboxd? */
export function isLetterboxdTitleMatch(movie, film) {
  const name = normalizeText(film?.name);
  return Boolean(name) && (normalizeText(movie?.title) === name || normalizeText(movie?.original_title) === name);
}

// Votos mínimos en TMDb para aceptar una película cuyo TÍTULO NO coincide
// (solo por el año). Los emparejados erróneos eran fichas casi vacías: un corto
// sin póster ni duración con 0–2 votos («Gentlemen Of The World» en vez de
// «The Gentlemen», «Home Movies 300-1» en vez de «300»).
const LOOSE_MATCH_MIN_VOTES = 25;

async function movieInSpanish(id) {
  if (!TMDB_KEY) return null;
  const res = await fetch(`${TMDB_API}/movie/${id}?api_key=${TMDB_KEY}&language=es-ES`, { next: { revalidate: 86400 } });
  return res.ok ? res.json().catch(() => null) : null;
}

/** Ficha de TMDb en español; null si TMDb no la tiene. Lanza si no responde. */
async function tmdbTitle({ mediaType, tmdbId }) {
  if (!TMDB_KEY) throw new Error("TMDB_API_KEY is not configured");
  for (let attempt = 0; ; attempt += 1) {
    const res = await fetch(`${TMDB_API}/${mediaType}/${tmdbId}?api_key=${TMDB_KEY}&language=es-ES`, { next: { revalidate: 86400 } });
    if (res.ok) return res.json();
    if (res.status === 404) return null;
    if (attempt >= 2 || (res.status !== 429 && res.status < 500)) throw new Error(`TMDb ${res.status}`);
    await wait(500 * (attempt + 1));
  }
}

// Con el año exacto y estos votos es una ficha real, no un corto homónimo vacío.
const EXACT_YEAR_MIN_VOTES = 5;
// Con el año exacto y estos votos no hace falta seguir buscando.
const CERTAIN_MATCH_MIN_VOTES = 1000;

const votesOf = (movie) => Number(movie?.vote_count) || 0;

function yearDiff(movie, year) {
  const movieYear = releaseYear(movie);
  return movieYear ? Math.abs(movieYear - year) : Infinity;
}

/**
 * La mejor entre las que se titulan igual. El año exacto vale lo que diez veces
 * más votos: deshace empates, pero «Split» (2016 en Letterboxd, 2017 en TMDb)
 * no es la homónima casi desconocida de 2016.
 */
function bestTitleMatch(movies, year) {
  let best = null;
  let bestScore = -Infinity;
  for (const movie of movies) {
    const exact = Boolean(year) && yearDiff(movie, year) === 0;
    const votes = votesOf(movie);
    const score = (exact && votes >= EXACT_YEAR_MIN_VOTES ? 1 : 0) + Math.log10(votes + 1);
    if (score > bestScore) {
      best = movie;
      bestScore = score;
    }
  }
  return best;
}

const searchAttempts = (year) => (year ? [{ primary_release_year: year }, { year }, {}] : [{}]);

async function chooseLetterboxdMovie(film, search) {
  const query = String(film.name).trim();
  const year = Number(film.year) || null;
  // Candidatas por id. Cada una puede llegar en español y en inglés: basta con
  // que coincida uno de sus títulos.
  const candidates = new Map();
  const titled = new Set();
  let best = null;
  for (const params of searchAttempts(year)) {
    for (const language of ["es-ES", "en-US"]) {
      for (const movie of await search(query, { ...params, language })) {
        if (!movie?.id || (year && yearDiff(movie, year) > 1)) continue;
        if (!candidates.has(movie.id)) candidates.set(movie.id, { movie, spanish: null });
        if (language === "es-ES") candidates.get(movie.id).spanish = movie;
        if (isLetterboxdTitleMatch(movie, film)) titled.add(movie.id);
      }
    }
    best = bestTitleMatch([...titled].map((id) => candidates.get(id).movie), year);
    if (best && year && yearDiff(best, year) === 0 && votesOf(best) >= CERTAIN_MATCH_MIN_VOTES) break;
  }
  if (!best && year) {
    const known = [...candidates.values()].map(({ movie }) => movie).filter((movie) => votesOf(movie) >= LOOSE_MATCH_MIN_VOTES);
    best = pickLetterboxdMatch(known, film);
  }
  return best ? candidates.get(best.id) : null;
}

/**
 * Lo que elegían las versiones anteriores para esa película: la primera
 * coincidencia de cualquier época. Solo sirve para reconocer (y mover) las
 * filas que se guardaron con la película equivocada.
 */
async function previousLetterboxdChoices(film, search) {
  const query = String(film.name).trim();
  const attempts = searchAttempts(Number(film.year) || null);
  const choices = new Set();
  // La primera versión se quedaba con cualquier candidata del primer intento.
  for (const params of attempts) {
    const match = pickLetterboxdMatch(await search(query, { ...params, language: "es-ES" }), film);
    if (!match) continue;
    choices.add(Number(match.id));
    break;
  }
  // La segunda exigía el mismo título, pero de cualquier año.
  let loose = null;
  for (const language of ["es-ES", "en-US"]) {
    for (const params of attempts) {
      const match = pickLetterboxdMatch(await search(query, { ...params, language }), film);
      if (!match) continue;
      if (isLetterboxdTitleMatch(match, film)) return choices.add(Number(match.id));
      if (!loose && language === "es-ES" && votesOf(match) >= LOOSE_MATCH_MIN_VOTES) loose = match;
    }
  }
  return loose ? choices.add(Number(loose.id)) : choices;
}

/**
 * Película (o serie) de TMDb para una de Letterboxd. Si trae el enlace a su
 * ficha, es la que diga esa ficha. El nombre y el año solo deciden cuando la
 * ficha no se puede leer o su id ya no existe en TMDb: entonces reúne las
 * candidatas en español y en inglés (como titula Letterboxd) y solo acepta las
 * del mismo año ±1: «The Gentlemen» es de 2019 en Letterboxd y de 2020 en TMDb, pero la
 * «Paprika» de 1959 no es la de 2006 aunque se llame igual. Entre las que se
 * titulan igual gana la más votada, con ventaja para la del año exacto; si
 * ninguna coincide en título, una conocida de ese año (LOOSE_MATCH_MIN_VOTES).
 * Sin ninguna, null: mejor sin resolver que con la ficha de otra.
 *
 * `replaces`: ids de películas equivocadas que versiones anteriores guardaron
 * en su lugar.
 *
 * `search(query, params)`, `details(id)`, `readFilm(uri)` y `title({ mediaType,
 * tmdbId })` se inyectan en las pruebas.
 */
export async function resolveLetterboxdFilm(
  film,
  { search = searchMovies, details = movieInSpanish, readFilm = readLetterboxdFilm, title = tmdbTitle } = {},
) {
  const query = String(film?.name || "").trim();
  if (!query) return null;
  const memo = new Map();
  const searchOnce = (text, params) => {
    const key = JSON.stringify([params.language, params.primary_release_year, params.year]);
    if (!memo.has(key)) memo.set(key, search(text, params));
    return memo.get(key);
  };
  const linked = film.uri ? await readFilm(film.uri).catch(() => null) : null;
  // Si TMDb no responde se lanza: queda sin resolver, no se adivina.
  const exact = linked ? await title(linked) : null;
  if (exact) {
    const guesses = await previousLetterboxdChoices(film, searchOnce).catch(() => new Set());
    const guess = await chooseLetterboxdMovie(film, searchOnce).catch(() => null);
    if (guess) guesses.add(Number(guess.movie.id));
    const wrong = [...guesses].filter((id) => linked.mediaType === "tv" || id !== linked.tmdbId);
    return {
      tmdbId: linked.tmdbId,
      mediaType: linked.mediaType,
      title: exact.title || exact.name || query,
      posterPath: exact.poster_path || null,
      ...(wrong.length ? { replaces: wrong } : {}),
    };
  }
  const chosen = await chooseLetterboxdMovie(film, searchOnce);
  if (!chosen) return null;
  const { movie } = chosen;
  const tmdbId = Number(movie.id);
  // Se guarda con su título y su portada en español.
  const spanish = chosen.spanish?.poster_path ? chosen.spanish : (await details(tmdbId).catch(() => null)) || chosen.spanish;
  const previous = await previousLetterboxdChoices(film, searchOnce).catch(() => new Set());
  const replaces = [...previous].filter((id) => id !== tmdbId);
  return {
    tmdbId,
    mediaType: "movie",
    title: spanish?.title || movie.title || query,
    posterPath: spanish?.poster_path || movie.poster_path || null,
    ...(replaces.length ? { replaces } : {}),
  };
}

/**
 * Map film.key → { tmdbId, mediaType, title, posterPath, replaces? }, y las que
 * no se encontraron. `unconfirmed`: claves de las que no se pudo leer la ficha
 * o consultar TMDb (emparejadas por nombre o sin resolver): hay que repetirlas.
 */
export async function resolveLetterboxdFilms(films = [], options = {}) {
  const list = (Array.isArray(films) ? films : []).filter((film) => film?.key && film?.name);
  const resolved = new Map();
  const missing = [];
  const unconfirmed = [];
  const { readFilm = readLetterboxdFilm } = options;
  let cursor = 0;
  const worker = async () => {
    while (cursor < list.length) {
      const film = list[cursor];
      cursor += 1;
      let sure = true;
      const unsure = (error) => {
        sure = false;
        throw error;
      };
      const match = await resolveLetterboxdFilm(film, {
        ...options,
        readFilm: (uri) => readFilm(uri).catch(unsure),
      })
        .catch(unsure)
        .catch(() => null);
      if (!sure) unconfirmed.push(film.key);
      if (match) resolved.set(film.key, match);
      else missing.push(film);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, list.length) }, worker));
  // Si la tanda trae también la homónima, sus filas son legítimas.
  const wanted = new Set([...resolved.values()].filter((movie) => movie.mediaType !== "tv").map((movie) => movie.tmdbId));
  for (const [key, { replaces, ...movie }] of resolved) {
    const wrong = (replaces || []).filter((id) => !wanted.has(id));
    resolved.set(key, wrong.length ? { ...movie, replaces: wrong } : movie);
  }
  return { resolved, missing, unconfirmed };
}

/** Une la tanda con lo resuelto: lo que se manda al backend. */
export function mapLetterboxdChunk({ history = [], ratings = [], favorites = [], watchlist = [], reviews = [] }, resolved) {
  const withMovie = (item) => {
    const movie = resolved.get(item?.film);
    // `film`: con su título y su año el backend reconoce lo que se guardó en otra ficha.
    return movie ? { ...movie, film: item.film, mediaType: movie.mediaType === "tv" ? "tv" : "movie" } : null;
  };
  // Favoritas (likes) y pendientes (watchlist).
  const collection = (items) =>
    (Array.isArray(items) ? items : [])
      .map((item) => {
        const movie = withMovie(item);
        return movie ? { ...movie, addedAt: item.addedAt || null } : null;
      })
      .filter(Boolean);
  return {
    history: history
      .map((item) => {
        const movie = withMovie(item);
        if (!movie || !item.watchedAt) return null;
        return { ...movie, watchedAt: item.watchedAt, undated: Boolean(item.undated) };
      })
      .filter(Boolean),
    ratings: ratings
      .map((item) => {
        const movie = withMovie(item);
        if (!movie || !item.rating) return null;
        return { ...movie, rating: item.rating, ratedAt: item.ratedAt || null };
      })
      .filter(Boolean),
    favorites: collection(favorites),
    watchlist: collection(watchlist),
    reviews: (Array.isArray(reviews) ? reviews : [])
      .map((item) => {
        const movie = withMovie(item);
        const body = typeof item?.body === "string" ? item.body.trim() : "";
        if (!movie || !body || !item.reviewedAt) return null;
        return { ...movie, body, spoiler: Boolean(item.spoiler), reviewedAt: item.reviewedAt };
      })
      .filter(Boolean),
  };
}
