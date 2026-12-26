import { tr } from "../language/activeLanguage.js";

// Los eventos de Perfil pueden representar un episodio sin cambiar el tipo
// público de la serie (`tv`). Conservamos la serie como ficha padre, pero la
// preview debe recibir su temporada y episodio concretos.
export function getEpisodePreview(item) {
  const mediaType = item?.mediaType || item?.media_type || item?.type;
  if (mediaType !== "tv" && mediaType !== "show" && mediaType !== "episode") return undefined;

  const rawSeason = item?.seasonNumber ?? item?.season_number ?? item?.season;
  const rawEpisode = item?.episodeNumber ?? item?.episode_number ?? item?.episode;
  if (rawSeason == null || rawSeason === "" || rawEpisode == null || rawEpisode === "") return undefined;

  const seasonNumber = Number(rawSeason);
  const episodeNumber = Number(rawEpisode);
  const showId = item?.showId ?? item?.show_id ?? item?.tmdbId ?? item?.tmdb_id ?? item?.id;

  if (!Number.isInteger(seasonNumber) || seasonNumber < 0 || !Number.isInteger(episodeNumber) || episodeNumber < 0 || showId == null) {
    return undefined;
  }

  return {
    showId,
    seasonNumber,
    episodeNumber,
    name: item?.episodeTitle ?? item?.episode_title ?? item?.episodeName ?? item?.episode_name ?? null,
    still_path: item?.stillPath ?? item?.still_path ?? null,
    showName: item?.showName ?? item?.show_name ?? item?.showTitle ?? item?.show_title ?? item?.seriesName ?? item?.series_name ?? item?.title ?? null,
  };
}

export function getDiaryEpisode(item) {
  const season = Number(item?.season ?? item?.seasonNumber ?? item?.season_number);
  const episode = Number(item?.episode ?? item?.episodeNumber ?? item?.episode_number);
  if (!Number.isInteger(season) || season < 0 || !Number.isInteger(episode) || episode < 0) return null;
  return { season, episode };
}

export function formatDiaryEpisode(episode) {
  return episode ? tr("T{season} · E{episode}", { season: episode.season, episode: episode.episode }) : null;
}

function formatDiaryEpisodeRange(items) {
  const episodes = items.map(getDiaryEpisode).filter(Boolean);
  if (episodes.length < 2) return null;
  const seasons = [...new Set(episodes.map((entry) => entry.season))];
  if (seasons.length === 1) {
    const numbers = episodes.map((entry) => entry.episode).sort((a, b) => a - b);
    return `${tr("T{season}", { season: seasons[0] })} · E${numbers[0]}–E${numbers[numbers.length - 1]}`;
  }
  const first = episodes[0];
  const last = episodes[episodes.length - 1];
  return `${tr("T{season}", { season: first.season })} E${first.episode} – ${tr("T{season}", { season: last.season })} E${last.episode}`;
}

/** «3 episodios · T4 · E3–E5» de un grupo (`episodeGroup`), o `""` si no lo es. */
export function episodeGroupLabel(group) {
  if (!Array.isArray(group) || group.length < 2) return "";
  return [tr("{n} episodios", { n: group.length }), formatDiaryEpisodeRange(group)].filter(Boolean).join(" · ");
}
