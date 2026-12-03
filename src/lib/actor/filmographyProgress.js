// Progreso de visionado de la filmografía de una persona: qué parte de lo que
// ha hecho ha visto el usuario. Lo enseña el botón «Tu progreso» de la ficha
// de la persona (ActorDetails) igual que el % de episodios vistos de una serie.
//
// Qué cuenta como su filmografía (el denominador):
// - Interpretación y dirección: los mismos créditos que mira la ruta de
//   «Vistos» (/api/trakt/person/[personId]/watched). Producción, guion, etc.
//   inflaban el total con títulos que nadie asocia a la persona.
// - Sin apariciones como sí mismo/a (galas, programas): `isSelfLikeCredit`,
//   ni programas de entrevistas, noticias o reality (géneros de TMDb), que a
//   menudo llegan sin personaje y se colaban como «te falta».
// - Solo lo ya estrenado: lo que aún no ha salido no se puede haber visto.
// Un título VISTO cuenta siempre, aunque el filtro lo hubiera dejado fuera,
// para que el porcentaje nunca supere el 100 %.
// Una serie cuenta como vista con cualquier episodio visto (como «Vistos»).

import { creditPopularityScore, isSelfLikeCredit } from "./collageTitles.js";
import { formatProgressPercent, progressBucket } from "../progress/titleProgress.js";

export { formatProgressPercent };

function mediaTypeOf(item) {
  if (item?.media_type === "tv" || item?.kind === "tv") return "tv";
  if (item?.media_type === "movie") return "movie";
  return item?.first_air_date ? "tv" : "movie";
}

const keyOf = (item) => `${mediaTypeOf(item)}:${item?.id}`;

function isDirectingCredit(item) {
  const department = String(item?.department || "").toLowerCase();
  const job = String(item?.job || "").toLowerCase();
  return department === "directing" || /\bdirector\b/.test(job);
}

// Talk (10767), News (10763) y Reality (10764) de TMDb.
const NON_FICTION_TV_GENRES = new Set([10763, 10764, 10767]);

function isNonFictionShow(item) {
  return (
    mediaTypeOf(item) === "tv" &&
    Array.isArray(item?.genre_ids) &&
    item.genre_ids.some((id) => NON_FICTION_TV_GENRES.has(Number(id)))
  );
}

function isReleased(item, now) {
  const raw = mediaTypeOf(item) === "tv"
    ? item?.first_air_date || item?.date
    : item?.release_date || item?.date;
  if (!raw) return false;
  const time = Date.parse(raw);
  return Number.isFinite(time) && time <= now;
}

function isEligibleCredit(item, now) {
  if (!item?.id) return false;
  const isActing = item.kind === "acting" || item.department === "Acting";
  if (!isActing && !isDirectingCredit(item)) return false;
  if (isActing && isSelfLikeCredit(item.character)) return false;
  if (isNonFictionShow(item)) return false;
  return isReleased(item, now);
}

/**
 * @param {Array} credits   créditos de la persona (cast + crew normalizados)
 * @param {Array} watched   títulos vistos de la persona (orden: más reciente)
 * @param {{ now?: number }} [options]
 */
export function computeFilmographyProgress(credits = [], watched = [], { now = Date.now() } = {}) {
  const byKey = new Map();
  (Array.isArray(credits) ? credits : []).forEach((item) => {
    if (!isEligibleCredit(item, now)) return;
    const key = keyOf(item);
    const current = byKey.get(key);
    if (!current || (!current.poster_path && item.poster_path)) byKey.set(key, item);
  });

  const watchedItems = [];
  const watchedKeys = new Set();
  (Array.isArray(watched) ? watched : []).forEach((item) => {
    if (!item?.id) return;
    const key = keyOf(item);
    if (watchedKeys.has(key)) return;
    watchedKeys.add(key);
    watchedItems.push(item);
    if (!byKey.has(key)) byKey.set(key, item);
  });

  const all = Array.from(byKey.values());
  const pending = all
    .filter((item) => !watchedKeys.has(keyOf(item)))
    .sort((a, b) => creditPopularityScore(b) - creditPopularityScore(a));

  const bucket = (items) => progressBucket(items, (item) => watchedKeys.has(keyOf(item)));
  const overall = bucket(all);
  return {
    ...overall,
    movies: bucket(all.filter((item) => mediaTypeOf(item) === "movie")),
    tv: bucket(all.filter((item) => mediaTypeOf(item) === "tv")),
    pending,
    watchedItems,
  };
}
