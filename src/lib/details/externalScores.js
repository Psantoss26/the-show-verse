// src/lib/details/externalScores.js
// Notas externas de la ficha (IMDb, Rotten Tomatoes, Metacritic) y resumen de
// premios de OMDb: cálculos puros sobre la caché de OMDb y el dataset de IMDb.
// El hook que los carga vive en src/components/details/hooks/useExternalScores.js.

import { normalizeOmdbAwards } from "./awardsText.js";

export const EMPTY_EXTRAS = Object.freeze({
  imdbRating: null,
  imdbVotes: null,
  awards: null,
  awardsDetails: null,
  rtScore: null,
  mcScore: null,
});

// Lo que se vacía al cambiar de título o si la carga falla (los premios
// detallados de TMDb van por su cuenta).
export const RESET_SCORES = Object.freeze({
  imdbRating: null,
  imdbVotes: null,
  awards: null,
  rtScore: null,
  mcScore: null,
});

export function directImdbId(data) {
  return data?.imdb_id || data?.external_ids?.imdb_id || null;
}

export function hasCachedScores(cached) {
  return (
    cached?.imdbRating != null ||
    cached?.imdbVotes != null ||
    cached?.rtScore != null ||
    cached?.mcScore != null
  );
}

// Lo que se pinta desde la caché antes de pedir nada a la red.
export function extrasFromCache(cached) {
  return {
    imdbRating: cached?.imdbRating ?? null,
    imdbVotes: cached?.imdbVotes ?? null,
    awards: normalizeOmdbAwards(cached?.awards),
    rtScore: cached?.rtScore ?? null,
    mcScore: cached?.mcScore ?? null,
  };
}

// Caché fresca y completa: no hace falta red.
export function isOmdbCacheComplete(cached) {
  return Boolean(
    cached?.fresh &&
      cached?.imdbRating != null &&
      cached?.imdbVotes != null &&
      cached?.awardsFetched,
  );
}

// Nota y votos del dataset de IMDb; null si la nota no es un número válido.
export function imdbScoreFromDataset(dataset) {
  const imdbRating = typeof dataset?.rating === "number" ? dataset.rating : null;
  if (!Number.isFinite(imdbRating)) return null;
  const votes = typeof dataset?.votes === "number" ? dataset.votes : null;
  return { imdbRating, imdbVotes: Number.isFinite(votes) ? votes : null };
}
