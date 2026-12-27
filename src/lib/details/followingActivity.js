// Textos de "Tus amigos" en la ficha (actividad de las cuentas que sigues con
// un título). Puro, sin React, para poder probarlo con node:test. Los datos
// vienen de backend/src/lib/followingTitleActivity.js.

import { activeLanguage, tr } from "../language/activeLanguage.js";

// Decimales con punto (7.5), como el resto de notas de la app.
const numberFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1, useGrouping: false });

export function formatScore(value) {
  return numberFormatter.format(Number(value) || 0);
}

/** Subtítulo del modal: cuántos usuarios tienen actividad, sin sus nombres. */
export function summarySentence(data, { t } = activeLanguage()) {
  const count = data?.items?.length || 0;
  if (!count) return "";
  return count === 1 ? t("{n} usuario con actividad", { n: count }) : t("{n} usuarios con actividad", { n: count });
}

/** Datos secundarios de la franja (chips cortos). */
export function summaryChips(data) {
  const s = data?.summary;
  if (!s) return [];
  const chips = [];
  // La nota va como número, sin estrella (mismo lenguaje que la actividad).
  if (s.averageRating != null) chips.push({ id: "rating", label: formatScore(s.averageRating), prefix: s.rated === 1 ? tr("Puntuación:") : null, hint: s.rated === 1 ? null : tr("media de {rated}", { rated: s.rated }) });
  if (s.watching && s.watching < s.watched) chips.push({ id: "watching", label: tr("{watching} viéndola", { watching: s.watching }) });
  if (s.reviews) chips.push({ id: "reviews", label: tr("{reviews} reseña{value}", { reviews: s.reviews, value: s.reviews === 1 ? "" : "s" }) });
  return chips;
}

/** Estado principal de una persona, con su tono. */
export function statusLabel(item, mediaType = "movie") {
  const isTv = mediaType === "tv";
  switch (item?.status) {
    case "completed":
      return { text: item.watched?.rewatching ? tr("La está volviendo a ver") : tr("Terminada"), tone: "emerald" };
    case "watching":
      return { text: tr("Viéndola"), tone: "sky" };
    case "rewatched":
      return { text: tr("Vista {value} veces", { value: item.watched?.plays || 2 }), tone: "emerald" };
    case "watched":
      return { text: isTv ? tr("Vista") : tr("Vista"), tone: "emerald" };
    case "planned":
      return { text: tr("En pendientes"), tone: "amber" };
    case "rated":
      return { text: tr("Puntuada"), tone: "yellow" };
    case "favorite":
      return { text: tr("En favoritos"), tone: "rose" };
    case "reviewed":
      return { text: tr("Reseñada"), tone: "orange" };
    default:
      return { text: tr("En una lista"), tone: "zinc" };
  }
}

/** "T2 · E5" */
export function episodeLabel(episode, { t } = activeLanguage()) {
  if (!episode?.season || !episode?.episode) return null;
  return t("T{season} · E{episode}", { season: episode.season, episode: episode.episode });
}

const UNITS = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

/** "hace 3 días", "ayer"… o null si no hay fecha fiable. */
export function relativeTime(iso, now = Date.now(), { t, tmdb } = activeLanguage()) {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return null;
  const seconds = Math.round((then - now) / 1000);
  const formatter = new Intl.RelativeTimeFormat(tmdb, { numeric: "auto" });
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return formatter.format(Math.round(seconds / size), unit);
  }
  return t("ahora mismo");
}

/**
 * Marcas de una persona con el título, en orden de lectura, con el mismo
 * lenguaje de iconos que la actividad del perfil. Cada una: { id, label } y,
 * la nota, `value`. Ids: rating · completed · watching · watched · watchlist ·
 * favorite · review · list.
 */
export function activityMarks(item, mediaType = "movie", { t } = activeLanguage()) {
  if (!item) return [];
  const marks = [];
  if (item.rating != null) marks.push({ id: "rating", value: formatScore(item.rating), label: t("Su nota: {n}", { n: formatScore(item.rating) }) });
  if (item.status === "completed") marks.push({ id: "completed", label: item.watched?.rewatching ? t("La está volviendo a ver") : t("Serie terminada") });
  else if (item.status === "watching") marks.push({ id: "watching", label: t("La está viendo") });
  else if (item.watched) {
    const plays = item.watched.plays || 1;
    marks.push({ id: "watched", label: plays > 1 ? t("Vista {n} veces", { n: plays }) : t("Vista"), count: plays > 1 ? plays : null });
  }
  if (item.watchlist && !item.watched) marks.push({ id: "watchlist", label: t("En pendientes") });
  if (item.favorite) marks.push({ id: "favorite", label: t("En favoritos") });
  if (item.review) marks.push({ id: "review", label: t("Ha escrito una reseña") });
  if (item.lists?.length) marks.push({ id: "list", label: item.lists.length === 1 ? t("En una lista") : t("En {n} listas", { n: item.lists.length }) });
  return marks;
}

/**
 * La marca del avatar en la fila de estadísticas: la nota; si no hay y es una
 * serie que está viendo, "viéndola"; si no, pendiente; y si no, lo primero que
 * tenga (visto, terminada, favorito, lista).
 */
export function primaryMark(item, mediaType = "movie", language = activeLanguage()) {
  const marks = activityMarks(item, mediaType, language);
  const find = (id) => marks.find((mark) => mark.id === id);
  return (
    find("rating") ||
    (mediaType === "tv" ? find("watching") : null) ||
    find("watchlist") ||
    marks[0] ||
    null
  );
}

// Copia guardada (localStorage) de la última respuesta por título. Al recargar
// la ficha, el botón Actividad sale con el resto en vez de esperar a la sesión
// y a la petición. Va por cuenta sin hacer nada más: AuthContext vacía
// localStorage al cambiar de cuenta o cerrar sesión.
export const FOLLOWING_STORAGE_KEY = "showverse:followingActivity:v1";
export const FOLLOWING_STORAGE_MAX = 60;

function readAll(storage) {
  try {
    const parsed = JSON.parse(storage?.getItem(FOLLOWING_STORAGE_KEY) || "null");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/** Última actividad guardada de `key` ("movie:155"), o null. */
export function readStoredFollowing(storage, key) {
  if (!storage) return null;
  return readAll(storage)[key]?.data ?? null;
}

/** Guarda la actividad de `key` y deja solo los FOLLOWING_STORAGE_MAX más recientes. */
export function writeStoredFollowing(storage, key, data, now = Date.now()) {
  if (!storage) return;
  const all = readAll(storage);
  all[key] = { at: now, data };
  const keys = Object.keys(all).sort((a, b) => (all[b]?.at || 0) - (all[a]?.at || 0));
  const kept = {};
  for (const k of keys.slice(0, FOLLOWING_STORAGE_MAX)) kept[k] = all[k];
  try {
    storage.setItem(FOLLOWING_STORAGE_KEY, JSON.stringify(kept));
  } catch {
    // Cuota llena o modo privado: sin copia, como antes.
  }
}
