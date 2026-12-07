// src/lib/details/seasonNumbers.js
// Número de temporada (Trakt usa `number`, TMDb `season_number`) y nota válida
// (> 0) o null.

export function toRatingNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function getSeasonNumber(season) {
  const parsed = Number(
    season?.number ?? season?.season_number ?? season?.seasonNumber,
  );
  return Number.isFinite(parsed) ? parsed : null;
}
