// src/lib/details/episodeRatings.js
// Cálculos puros de las notas por temporada y episodio de la ficha de una
// serie (SeriesGraph + IMDb por temporada). El hook que los usa vive en
// src/components/details/hooks/useEpisodeRatings.js.

import { getSeasonNumber, toRatingNumber } from "./seasonNumbers.js";
import { getSeriesGraphSeasonAverages } from "./seriesGraphRatings.js";
import { seasonStructuresAlign } from "./episodeRatingsStructure.js";

function regularSeasons(items) {
  return (Array.isArray(items) ? items : []).filter((season) => {
    const seasonNumber = getSeasonNumber(season);
    return seasonNumber != null && seasonNumber > 0;
  });
}

// Temporadas que se pintan: las de TMDb (llegan con la ficha) y, si no hay,
// las de Trakt. Sin especiales (temporada 0).
export function selectVisibleSeasons(tmdbSeasons, traktSeasons) {
  const tmdb = regularSeasons(tmdbSeasons);
  return tmdb.length ? tmdb : regularSeasons(traktSeasons);
}

export function seasonNumbersOf(seasons) {
  return (Array.isArray(seasons) ? seasons : [])
    .map((season) => getSeasonNumber(season))
    .filter((seasonNumber) => seasonNumber != null && seasonNumber > 0);
}

// Media de SeriesGraph por temporada de TMDb: Map número → nota.
export function seriesGraphSeasonRatingMap(ratings, tmdbSeasons) {
  const averages = getSeriesGraphSeasonAverages({
    ratings,
    tmdbSeasons: Array.isArray(tmdbSeasons) ? tmdbSeasons : [],
  });
  const map = new Map();
  averages.forEach((aggregate, seasonNumber) => {
    if (aggregate?.rating != null) map.set(seasonNumber, aggregate.rating);
  });
  return map;
}

// SeriesGraph e IMDb pueden agrupar un anime de forma distinta a TMDb
// (Gintama: 8 temporadas frente a 11). Entonces un mismo número de temporada
// no representa el mismo conjunto de episodios.
export function seasonStructuresMismatch(ratings, tmdbSeasons) {
  const sgSeasons = Array.isArray(ratings?.seasons) ? ratings.seasons : [];
  const aired = (Array.isArray(tmdbSeasons) ? tmdbSeasons : []).filter(
    (s) => Number(s?.season_number) > 0 && Number(s?.episode_count) > 0,
  );
  if (!sgSeasons.length || !aired.length) return false;
  return !seasonStructuresAlign(sgSeasons, aired);
}

export function seasonImdbCacheKey(id, imdbId) {
  return `showverse:tv:${id}:season-imdb-ratings:${imdbId}`;
}

export function readSeasonImdbCache(storage, key) {
  if (!storage) return {};
  try {
    const raw = storage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function writeSeasonImdbCache(storage, key, value) {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(value || {}));
  } catch {}
}

// Solo las temporadas pedidas (las claves del objeto son texto).
export function pickSeasons(byNumber, requested) {
  return Object.fromEntries(
    Object.entries(byNumber || {}).filter(([seasonNumber]) =>
      requested.has(Number(seasonNumber)),
    ),
  );
}

// Temporadas sin entrada en caché (una entrada null también cuenta como
// consultada: IMDb no tiene nota para ella).
export function missingSeasons(seasonNumbers, cached) {
  return seasonNumbers.filter(
    (seasonNumber) =>
      !Object.prototype.hasOwnProperty.call(cached || {}, String(seasonNumber)),
  );
}

// Pide las notas IMDb de varias temporadas con como mucho `concurrency`
// peticiones a la vez. `fetchRating(season)` devuelve la nota o null; un
// AbortError corta el trabajador sin anotar la temporada.
export async function fetchSeasonRatings(
  seasonNumbers,
  fetchRating,
  { concurrency = 4, isCancelled = () => false } = {},
) {
  const result = {};
  let cursor = 0;
  const workers = Math.min(concurrency, seasonNumbers.length);
  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (!isCancelled() && cursor < seasonNumbers.length) {
        const seasonNumber = seasonNumbers[cursor++];
        try {
          result[seasonNumber] = toRatingNumber(await fetchRating(seasonNumber));
        } catch (error) {
          if (error?.name === "AbortError") return;
          result[seasonNumber] = null;
        }
      }
    }),
  );
  return result;
}
