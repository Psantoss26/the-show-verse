// Textos de "Tus amigos" en la ficha (actividad de las cuentas que sigues con
// un título). Puro, sin React, para poder probarlo con node:test. Los datos
// vienen de backend/src/lib/followingTitleActivity.js.

// Decimales con punto (7.5), como el resto de notas de la app.
const numberFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1, useGrouping: false });

export function formatScore(value) {
  return numberFormatter.format(Number(value) || 0);
}

function nameOf(item) {
  return item?.user?.displayName || item?.user?.username || "Alguien";
}

/** "Ana", "Ana y Luis", "Ana, Luis y Eva", "Ana, Luis y 3 más". */
export function joinNames(items, max = 2) {
  const names = (items || []).map(nameOf);
  if (names.length <= 1) return names[0] || "";
  if (names.length === 2) return `${names[0]} y ${names[1]}`;
  if (names.length === 3 && max >= 2) return `${names[0]}, ${names[1]} y ${names[2]}`;
  return `${names.slice(0, max).join(", ")} y ${names.length - max} más`;
}

/**
 * Frase principal de la franja de la cabecera. Prioriza lo más útil para
 * decidir: quién la ha visto; si nadie, quién la está viendo; si no, quién la
 * tiene pendiente, quién la ha puntuado o a quién le gusta; como último
 * recurso, cualquier interacción.
 */
export function summarySentence(data) {
  const items = data?.items || [];
  if (!items.length) return "";
  const watched = items.filter((item) => item.watched);
  const planned = items.filter((item) => !item.watched && item.watchlist);
  if (watched.length) {
    const watching = watched.filter((item) => item.status === "watching");
    if (watching.length === watched.length) {
      return `${joinNames(watching)} ${watching.length === 1 ? "la está viendo" : "la están viendo"}`;
    }
    return `${joinNames(watched)} ${watched.length === 1 ? "la ha visto" : "la han visto"}`;
  }
  if (planned.length) {
    return `${joinNames(planned)} ${planned.length === 1 ? "la tiene pendiente" : "la tienen pendiente"}`;
  }
  const rated = items.filter((item) => item.rating != null);
  if (rated.length) {
    return `${joinNames(rated)} ${rated.length === 1 ? "la ha puntuado" : "la han puntuado"}`;
  }
  const favorites = items.filter((item) => item.favorite);
  if (favorites.length) {
    return `Le${favorites.length === 1 ? "" : "s"} gusta a ${joinNames(favorites)}`;
  }
  return `${joinNames(items)} ${items.length === 1 ? "se ha fijado en ella" : "se han fijado en ella"}`;
}

/** Datos secundarios de la franja (chips cortos). */
export function summaryChips(data) {
  const s = data?.summary;
  if (!s) return [];
  const chips = [];
  // La nota va como número, sin estrella (mismo lenguaje que la actividad).
  if (s.averageRating != null) chips.push({ id: "rating", label: formatScore(s.averageRating), prefix: s.rated === 1 ? "Puntuación:" : null, hint: s.rated === 1 ? null : `media de ${s.rated}` });
  if (s.watching && s.watching < s.watched) chips.push({ id: "watching", label: `${s.watching} viéndola` });
  if (s.reviews) chips.push({ id: "reviews", label: `${s.reviews} reseña${s.reviews === 1 ? "" : "s"}` });
  return chips;
}

/** Estado principal de una persona, con su tono. */
export function statusLabel(item, mediaType = "movie") {
  const isTv = mediaType === "tv";
  switch (item?.status) {
    case "completed":
      return { text: item.watched?.rewatching ? "La está volviendo a ver" : "Terminada", tone: "emerald" };
    case "watching":
      return { text: "Viéndola", tone: "sky" };
    case "rewatched":
      return { text: `Vista ${item.watched?.plays || 2} veces`, tone: "emerald" };
    case "watched":
      return { text: isTv ? "Vista" : "Vista", tone: "emerald" };
    case "planned":
      return { text: "En pendientes", tone: "amber" };
    case "rated":
      return { text: "Puntuada", tone: "yellow" };
    case "favorite":
      return { text: "En favoritos", tone: "rose" };
    case "reviewed":
      return { text: "Reseñada", tone: "orange" };
    default:
      return { text: "En una lista", tone: "zinc" };
  }
}

/** "T2 · E5" */
export function episodeLabel(episode) {
  if (!episode?.season || !episode?.episode) return null;
  return `T${episode.season} · E${episode.episode}`;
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
export function relativeTime(iso, now = Date.now()) {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return null;
  const seconds = Math.round((then - now) / 1000);
  const formatter = new Intl.RelativeTimeFormat("es", { numeric: "auto" });
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return formatter.format(Math.round(seconds / size), unit);
  }
  return "ahora mismo";
}

/**
 * Marcas de una persona con el título, en orden de lectura, con el mismo
 * lenguaje de iconos que la actividad del perfil. Cada una: { id, label } y,
 * la nota, `value`. Ids: rating · completed · watching · watched · watchlist ·
 * favorite · review · list.
 */
export function activityMarks(item, mediaType = "movie") {
  if (!item) return [];
  const marks = [];
  if (item.rating != null) marks.push({ id: "rating", value: formatScore(item.rating), label: `Su nota: ${formatScore(item.rating)}` });
  if (item.status === "completed") marks.push({ id: "completed", label: item.watched?.rewatching ? "La está volviendo a ver" : "Serie terminada" });
  else if (item.status === "watching") marks.push({ id: "watching", label: "La está viendo" });
  else if (item.watched) {
    const plays = item.watched.plays || 1;
    marks.push({ id: "watched", label: plays > 1 ? `Vista ${plays} veces` : mediaType === "tv" ? "Vista" : "Vista", count: plays > 1 ? plays : null });
  }
  if (item.watchlist && !item.watched) marks.push({ id: "watchlist", label: "En pendientes" });
  if (item.favorite) marks.push({ id: "favorite", label: "En favoritos" });
  if (item.review) marks.push({ id: "review", label: "Ha escrito una reseña" });
  if (item.lists?.length) marks.push({ id: "list", label: `En ${item.lists.length === 1 ? "una lista" : `${item.lists.length} listas`}` });
  return marks;
}

/**
 * La marca del avatar en la fila de estadísticas: la nota; si no hay y es una
 * serie que está viendo, "viéndola"; si no, pendiente; y si no, lo primero que
 * tenga (visto, terminada, favorito, lista).
 */
export function primaryMark(item, mediaType = "movie") {
  const marks = activityMarks(item, mediaType);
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
