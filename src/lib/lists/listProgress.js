// Progreso de visionado de una lista o colección: qué parte de sus títulos
// has visto. Lo enseña el botón «Tu progreso» de sus detalles
// (ListProgressAction), igual que el de la ficha de una persona.
//
// - El total son TODOS los títulos de la lista (sin repetidos), en su orden.
// - «Visto» es el estado del visor (/api/backend/items/states): una película
//   con algún visionado y una serie con cualquier episodio visto.
// - Los títulos llegan en formas distintas (TMDb en las listas propias y
//   colecciones, `tmdbId`/`mediaType` en las de la comunidad): se normalizan
//   a la forma de TMDb que pintan las filas del panel (TitleRow).

import { percentOf, progressBucket } from "../progress/titleProgress.js";

export { percentOf };

function mediaTypeOf(item) {
  const type = item?.mediaType ?? item?.media_type;
  if (type === "tv" || type === "movie") return type;
  return item?.first_air_date ? "tv" : "movie";
}

/** El título en la forma de TMDb de las filas del panel, o null sin id. */
export function normalizeProgressItem(item) {
  const id = Number(item?.tmdbId ?? item?.tmdb_id ?? item?.id);
  if (!Number.isInteger(id) || id <= 0) return null;
  const mediaType = mediaTypeOf(item);
  const date = item?.release_date || item?.first_air_date || item?.releaseDate || "";
  return {
    ...item,
    id,
    media_type: mediaType,
    title: item?.title ?? item?.name ?? "",
    poster_path: item?.poster_path ?? item?.posterPath ?? null,
    vote_average: item?.vote_average ?? item?.voteAverage,
    ...(mediaType === "tv" ? { first_air_date: date } : { release_date: date }),
  };
}

export const progressItemKey = (item) => `${item.media_type}:${item.id}`;

/**
 * @param {Array} items   títulos de la lista
 * @param {Object} states estados del visor por `${mediaType}:${tmdbId}`
 */
export function computeListProgress(items = [], states = {}) {
  const byKey = new Map();
  (Array.isArray(items) ? items : []).forEach((raw) => {
    const item = normalizeProgressItem(raw);
    if (item && !byKey.has(progressItemKey(item))) byKey.set(progressItemKey(item), item);
  });
  const all = Array.from(byKey.values());
  const isWatched = (item) => Boolean(states?.[progressItemKey(item)]?.watched);
  return {
    ...progressBucket(all, isWatched),
    movies: progressBucket(all.filter((item) => item.media_type === "movie"), isWatched),
    tv: progressBucket(all.filter((item) => item.media_type === "tv"), isWatched),
    pending: all.filter((item) => !isWatched(item)),
    watchedItems: all.filter(isWatched),
  };
}
