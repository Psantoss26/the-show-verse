// Carga de los estrenos del Calendario. Lo que sale a la red entra por
// parámetro: `fetchJson(ruta)` da el JSON de TMDb (o null si no responde) y
// `fetchAnticipated()` los ids de TMDb de las más esperadas en Trakt.

import {
  MIN_POPULARITY,
  isWorthyRelease,
  mergeReleases,
  needsReleaseLookup,
  releaseInWindow,
} from "./releaseRules.js";

// `discover` viene de más a menos popular, así que se corta al llegar a lo que
// no interesa a nadie. El tope solo acota ventanas de dos años.
const MAX_PAGES = 15;
const PAGE_BATCH = 5;
// Pendientes y favoritas que se miran una a una en cada visita, como mucho.
const MAX_OWN_LOOKUPS = 100;

// TMDb manda mucho más y todo viajaría al cliente.
function slimRelease(movie, { date, international }) {
  return {
    id: movie.id,
    media_type: "movie",
    title: movie.title,
    release_date: date,
    poster_path: movie.poster_path || null,
    backdrop_path: movie.backdrop_path || null,
    popularity: movie.popularity || 0,
    international,
  };
}

async function discoverReleases({ start, end, language, fetchJson }) {
  const fetchPage = (page) => {
    const params = new URLSearchParams({
      language,
      region: "ES",
      with_release_type: "2|3",
      sort_by: "popularity.desc",
      "release_date.gte": start,
      "release_date.lte": end,
      page: String(page),
    });
    return fetchJson(`/discover/movie?${params}`);
  };

  const first = await fetchPage(1);
  if (!Array.isArray(first?.results)) throw new Error("TMDb no ha dado los estrenos");
  const movies = [...first.results];
  const lastPage = Math.min(first.total_pages || 1, MAX_PAGES);
  for (let page = 2; page <= lastPage; page += PAGE_BATCH) {
    if (Number(movies.at(-1)?.popularity) < MIN_POPULARITY) break;
    const size = Math.min(PAGE_BATCH, lastPage - page + 1);
    const batch = await Promise.all(Array.from({ length: size }, (_, index) => fetchPage(page + index)));
    movies.push(...batch.flatMap((data) => data?.results || []));
  }
  return movies.filter(isWorthyRelease);
}

// Ficha de una película con sus fechas por país, ya situada en la ventana.
async function lookUpRelease(id, { start, end, language, fetchJson, accepts = () => true }) {
  const params = new URLSearchParams({ language, append_to_response: "release_dates" });
  const movie = await fetchJson(`/movie/${id}?${params}`);
  if (!movie || !accepts(movie)) return null;
  const release = releaseInWindow(movie.release_dates?.results, movie.release_date, { start, end });
  return release && slimRelease(movie, release);
}

/** Estrenos de la ventana para cualquiera: los de cines y los más esperados. */
export async function loadGeneralReleases(options) {
  const { start, end, fetchJson, fetchAnticipated } = options;
  const [discovered, anticipated] = await Promise.all([
    discoverReleases(options),
    fetchAnticipated().catch(() => []),
  ]);
  const known = new Set(discovered.map(({ id }) => id));

  const found = await Promise.all([
    ...discovered.map(async (movie) => {
      const dates = await fetchJson(`/movie/${movie.id}/release_dates`);
      const release = releaseInWindow(dates?.results, movie.release_date, { start, end });
      // Sin fechas no se sabe si la que trae es la española: no se etiqueta.
      return release && slimRelease(movie, dates ? release : { ...release, international: false });
    }),
    ...anticipated
      .filter((id) => !known.has(id))
      .map((id) => lookUpRelease(id, { ...options, accepts: isWorthyRelease })),
  ]);
  return mergeReleases(found.filter(Boolean));
}

/** Junta a `releases` las pendientes y favoritas (`items`) que caen en la ventana. */
export async function addOwnReleases({ releases, items, ...options }) {
  const known = new Map(releases.map((movie) => [movie.id, movie]));
  const ids = [...new Set(items.filter(({ media_type }) => media_type === "movie").map(({ id }) => id))];
  const pending = new Set(items.filter((item) => needsReleaseLookup(item, options)).map(({ id }) => id));

  const found = await Promise.all(
    ids
      .filter((id) => !known.has(id) && pending.has(id))
      .slice(0, MAX_OWN_LOOKUPS)
      .map((id) => lookUpRelease(id, options)),
  );
  const own = [...ids.map((id) => known.get(id)), ...found].filter(Boolean);
  return mergeReleases(releases, own);
}
