// src/lib/details/runtime.js
// Duración de películas y episodios en el formato de la ficha («1h 45m»,
// «42 min»; con episodios de distinta duración, rango «40m-55m»).

export function formatRuntimeMinutes(minutes) {
  const total = Number(minutes);
  if (!Number.isFinite(total) || total <= 0) return null;
  const rounded = Math.round(total);
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hours <= 0) return `${mins}m`;
  if (mins <= 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

export function getEpisodeRuntimeValues(data) {
  const episodeRuntimes = Array.isArray(data?.episode_run_time)
    ? data.episode_run_time
        .map((value) => Number(value))
        .filter((value) => Number.isFinite(value) && value > 0)
    : [];

  return [...new Set(episodeRuntimes)].sort((a, b) => a - b);
}

export function formatEpisodeRuntime(data) {
  const uniqueRuntimes = getEpisodeRuntimeValues(data);

  if (uniqueRuntimes.length === 1) {
    const value = formatRuntimeMinutes(uniqueRuntimes[0]);
    return value;
  }

  if (uniqueRuntimes.length > 1) {
    const min = formatRuntimeMinutes(uniqueRuntimes[0]);
    const max = formatRuntimeMinutes(uniqueRuntimes[uniqueRuntimes.length - 1]);
    return min && max ? `${min}-${max}` : null;
  }

  const lastEpisodeRuntime = formatRuntimeMinutes(
    data?.last_episode_to_air?.runtime,
  );
  return lastEpisodeRuntime;
}

export function formatEpisodeRuntimePerEpisode(data) {
  const uniqueRuntimes = getEpisodeRuntimeValues(data);
  const formatMinutes = (value) => {
    const total = Number(value);
    return Number.isFinite(total) && total > 0
      ? `${Math.round(total)} min`
      : null;
  };

  if (uniqueRuntimes.length === 1) {
    const value = formatMinutes(uniqueRuntimes[0]);
    return value;
  }

  if (uniqueRuntimes.length > 1) {
    const min = formatMinutes(uniqueRuntimes[0]);
    const max = formatMinutes(uniqueRuntimes[uniqueRuntimes.length - 1]);
    return min && max ? `${min}-${max}` : null;
  }

  const lastEpisodeRuntime = formatMinutes(
    data?.last_episode_to_air?.runtime,
  );
  return lastEpisodeRuntime;
}
