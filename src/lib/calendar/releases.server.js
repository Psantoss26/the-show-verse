import "server-only";

import { unstable_cache } from "next/cache";
import { createLimiter, fetchTmdbJson } from "@/lib/tmdb/tmdbFetch.server";
import { fetchTrakt } from "@/lib/trakt/fetchWithCache";
import { addOwnReleases, loadGeneralReleases } from "./releasesLoader";

const ANTICIPATED = 100;
// Son datos públicos que cambian poco: las fichas y las fechas, una vez al día.
const TMDB_CACHE = { cache: "force-cache", next: { revalidate: 24 * 60 * 60 } };
const limit = createLimiter(12);

function fetchJson(path) {
  const separator = path.includes("?") ? "&" : "?";
  return fetchTmdbJson(
    `https://api.themoviedb.org/3${path}${separator}api_key=${process.env.NEXT_PUBLIC_TMDB_API_KEY}`,
    { limit, ...TMDB_CACHE },
  ).catch(() => null);
}

async function fetchAnticipated() {
  const list = await fetchTrakt(`/movies/anticipated?limit=${ANTICIPATED}`, {
    cacheTTL: 60 * 60 * 1000,
  });
  return (Array.isArray(list) ? list : []).map(({ movie }) => movie?.ids?.tmdb).filter(Boolean);
}

// La lista general no depende del usuario: se guarda ya hecha por ventana, y la
// comparten la página y la ruta de la API.
const getGeneralReleases = unstable_cache(
  (start, end, language) => loadGeneralReleases({ start, end, language, fetchJson, fetchAnticipated }),
  ["calendar-releases-v4"],
  { revalidate: 60 * 60 },
);

/**
 * Estrenos de la ventana (yyyy-MM-dd) con las pendientes y favoritas del
 * usuario. `fetchBackend(ruta)` hace la petición con su sesión; sin ella, o si
 * falla, queda la lista general.
 */
export async function getCalendarReleases({ start, end, language, fetchBackend }) {
  const [releases, ...lists] = await Promise.all([
    getGeneralReleases(start, end, language),
    ...(fetchBackend ? ["/v1/watchlist?limit=500", "/v1/favorites?limit=500"] : []).map((path) =>
      fetchBackend(path).catch(() => null),
    ),
  ]);
  const items = lists
    .flatMap((result) => (result?.ok && Array.isArray(result.json?.results) ? result.json.results : []))
    .map(({ tmdbId, mediaType, releaseDate }) => ({
      id: tmdbId,
      media_type: mediaType === "movie" ? "movie" : "tv",
      release_date: releaseDate,
    }));
  if (items.length === 0) return releases;
  return addOwnReleases({ releases, items, start, end, language, fetchJson });
}
