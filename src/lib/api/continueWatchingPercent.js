// % de «Continuar viendo» de UN título (película o episodio) a partir de las
// filas de /api/progress. Devuelve 1-99 o null (sin fila, sin empezar o ya
// terminado): lo que espera `continueWatchingPercent` de TraktWatchedControl.
export function continueWatchingPercentFor(rows, { tmdbId, mediaType, season, episode } = {}) {
  if (tmdbId == null || !mediaType) return null;
  const isEpisode = mediaType === "tv";
  if (isEpisode && (season == null || episode == null)) return null;
  const match = (Array.isArray(rows) ? rows : []).find(
    (r) =>
      Number(r?.tmdbId) === Number(tmdbId) &&
      r?.mediaType === mediaType &&
      (!isEpisode ||
        (Number(r?.season) === Number(season) && Number(r?.episode) === Number(episode))),
  );
  if (!match || typeof match.percent !== "number") return null;
  const pct = Math.round(Math.min(1, Math.max(0, match.percent)) * 100);
  return pct >= 1 && pct < 100 ? pct : null;
}
