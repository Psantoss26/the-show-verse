// Unión de eventos contiguos del mismo título en los muros de actividad
// (Actividad del perfil y Social).
//
// Ver una película, puntuarla, marcarla como favorita y reseñarla eran cuatro
// filas seguidas con el mismo título. Aquí se juntan en una sola, que se pinta
// como las filas del Diario: el título y debajo la nota y los iconos de lo que
// se hizo. En el perfil solo se unen eventos CONTIGUOS: si entre dos registros
// del mismo título hay otro, cada uno sigue en su sitio. En Social, donde los
// registros de varias personas se intercalan, se unen también con otros en
// medio si caen dentro de una ventana de tiempo (`windowMs`) o el mismo día
// (`sameDay`).
//
// «Mismo título» es el mismo objetivo: la película, la serie, una temporada o
// un episodio concreto. Ver el S01E03 y puntuar la serie son cosas distintas y
// no se mezclan (la nota no diría de qué es). En Social, además, el mismo autor.

import { ratingTarget } from "../profile/activityRatingTarget.js";
import { tr } from "../language/activeLanguage.js";

export const TITLE_ACTIVITY_TYPES = new Set(["watched", "rating", "favorite", "watchlist", "review"]);

const TV_TYPES = new Set(["tv", "show", "season", "episode"]);

function authorKey(event) {
  const author = event?.author;
  return String(author?.id ?? author?.username ?? "");
}

/**
 * Clave del objetivo de un evento de título, o `null` si el evento no es de
 * título (listas, me gusta, seguimientos) o no trae ficha.
 */
export function activityTitleKey(event, { byAuthor = false } = {}) {
  if (!event || !TITLE_ACTIVITY_TYPES.has(event.type)) return null;
  const tmdbId = Number(event.tmdbId);
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) return null;
  const media = TV_TYPES.has(event.mediaType) ? "tv" : "movie";
  const target = ratingTarget(event);
  const where =
    target.kind === "episode"
      ? `e${target.season ?? "?"}x${target.episode ?? "?"}`
      : target.kind === "season"
        ? `s${target.season ?? "?"}`
        : media === "tv"
          ? "show"
          : "movie";
  return `${byAuthor ? `${authorKey(event)}|` : ""}${media}:${tmdbId}:${where}`;
}

function time(event) {
  const value = new Date(event?.createdAt).getTime();
  return Number.isFinite(value) ? value : -Infinity;
}

function newest(events) {
  return events.reduce((best, event) => (best == null || time(event) > time(best) ? event : best), null);
}

/**
 * Resumen de un bloque de eventos del mismo título: lo último de cada clase.
 * La nota es la del último evento «rating»; si no hay, la de la reseña.
 */
export function summarizeTitleEvents(events) {
  const ofType = (type) => events.filter((event) => event.type === type);
  const ratingEvent = newest(ofType("rating"));
  const review = newest(ofType("review"));
  const watched = ofType("watched");
  const reviewRating = typeof review?.rating === "number" ? review.rating : null;
  return {
    rating: ratingEvent && ratingEvent.rating != null ? Number(ratingEvent.rating) : reviewRating,
    watchedCount: watched.length,
    completed: watched.some((event) => event.completedShow),
    favorite: ofType("favorite").length > 0,
    watchlist: ofType("watchlist").length > 0,
    review,
  };
}

/** Día local del evento («2026-10-31»), o `null` si la fecha no vale. */
function dayKey(event) {
  const value = time(event);
  if (!Number.isFinite(value)) return null;
  const date = new Date(value);
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

/** Ventana de Social para unir registros del mismo título con otros en medio. */
export const TITLE_MERGE_WINDOW_MS = 6 * 60 * 60 * 1000;

/**
 * Devuelve [events] con los eventos de título contiguos del mismo objetivo
 * juntos. Cada evento de título sale como una entrada con `titleActivity`
 * (aunque esté solo, para que se pinte igual); el resto sale tal cual.
 *
 * Con `windowMs`, además, un evento se une a un bloque anterior del mismo
 * objetivo aunque haya otros registros en medio, si está a menos de esa
 * ventana del último evento del bloque. Es para Social: dos personas que ven y
 * puntúan el mismo título a la vez intercalan sus registros, y sin ventana
 * ninguno se unía. La entrada se queda en el sitio del más reciente.
 *
 * Con `sameDay`, también si el evento es del mismo día (local) que alguno del
 * bloque. Las vistas importadas llevan una hora inventada (00:00 o 12:00 UTC):
 * ver a las «12:00» y puntuar a las 22:59 se quedaba fuera de la ventana de
 * 6 h y salían dos filas del mismo título y persona.
 *
 * La entrada lleva los campos del evento más reciente del bloque (título,
 * cartel, autor, fecha) y su `id` es el del primero, estable mientras el
 * bloque no cambie de cabeza.
 */
export function mergeContiguousTitleEvents(events, { byAuthor = false, windowMs = 0, sameDay = false } = {}) {
  if (!Array.isArray(events)) return [];
  const out = [];
  const blocks = [];
  const open = new Map(); // clave → último bloque de esa clave
  let current = null; // bloque del evento anterior (unión por contigüidad)

  const entry = (block) => {
    const base = newest(block.events) || block.events[0];
    return {
      ...base,
      id: block.events.length > 1 ? `title:${block.events[0].id}` : block.events[0].id,
      titleActivity: { key: block.key, events: block.events, ...summarizeTitleEvents(block.events) },
    };
  };

  for (const event of events) {
    const key = activityTitleKey(event, { byAuthor });
    if (key == null) {
      current = null;
      out.push(event);
      continue;
    }
    let block = current && current.key === key ? current : null;
    if (!block && (windowMs > 0 || sameDay)) {
      const candidate = open.get(key);
      const near = candidate?.events.some(
        (other) =>
          (windowMs > 0 && Math.abs(time(other) - time(event)) <= windowMs) ||
          (sameDay && dayKey(other) != null && dayKey(other) === dayKey(event)),
      );
      if (near) block = candidate;
    }
    if (block) {
      block.events.push(event);
    } else {
      block = { key, events: [event], index: out.length };
      out.push(null);
      blocks.push(block);
      open.set(key, block);
    }
    current = block;
  }
  for (const block of blocks) out[block.index] = entry(block);
  return out;
}

/** Objetivo de una entrada que solo dice «visto este episodio», o `null`. */
function watchedEpisodeTarget(entry) {
  const summary = entry?.titleActivity;
  if (!summary || !summary.watchedCount) return null;
  // Con nota, reseña, favorito o pendiente conserva su fila: en el grupo no se verían.
  if (summary.rating != null || summary.review || summary.favorite || summary.watchlist) return null;
  const target = ratingTarget(entry);
  return target.kind === "episode" && target.season != null && target.episode != null ? target : null;
}

/**
 * Segunda pasada sobre `mergeContiguousTitleEvents`: junta en una entrada los
 * episodios vistos seguidos de la misma serie, como en Historial y en el
 * Diario. La entrada lleva los datos del más reciente y `episodeGroup` con
 * las entradas de cada episodio, en el orden del muro.
 *
 * Seguidos quiere decir sin otro registro en medio; con `byAuthor`, sin otro
 * de esa misma persona. Si los hay de otras personas, solo se une dentro de
 * `windowMs` o el mismo día (`sameDay`), con las mismas reglas de arriba.
 */
export function groupEpisodeEntries(entries, { byAuthor = false, windowMs = 0, sameDay = false } = {}) {
  if (!Array.isArray(entries)) return [];
  const out = [];
  const open = new Map(); // autor → su último bloque, si aún admite episodios

  entries.forEach((entry, position) => {
    const author = byAuthor ? authorKey(entry) : "";
    const show = watchedEpisodeTarget(entry) ? Number(entry.tmdbId) : null;
    const block = open.get(author);
    const last = block?.entries.at(-1);
    const joins =
      show != null &&
      block?.show === show &&
      (block.position === position - 1 ||
        (windowMs > 0 && Math.abs(time(last) - time(entry)) <= windowMs) ||
        (sameDay && dayKey(last) != null && dayKey(last) === dayKey(entry)));
    if (joins) {
      block.entries.push(entry);
      block.position = position;
      return;
    }
    const next = { show, entries: [entry], position };
    out.push(next);
    open.set(author, next);
  });

  return out.map(({ entries: group }) => {
    if (group.length === 1) return group[0];
    const base = newest(group) || group[0];
    return {
      ...base,
      id: `episodes:${group[0].id}`,
      episodeGroup: group,
      titleActivity: {
        ...base.titleActivity,
        watchedCount: 1,
        completed: group.some((entry) => entry.titleActivity.completed),
      },
    };
  });
}

/**
 * Marcas para `ActivityMarksLine` (mismo orden que el modal Actividad de la
 * ficha): nota, visto/terminada, pendiente, favorito y reseña.
 */
export function titleActivityMarks(summary, formatScore = String) {
  const marks = [];
  if (summary.rating != null) {
    const value = formatScore(summary.rating);
    marks.push({ id: "rating", value, label: tr("Nota: {value}", { value }) });
  }
  if (summary.completed) marks.push({ id: "completed", label: tr("Serie terminada") });
  else if (summary.watchedCount > 0) {
    marks.push({ id: "watched", label: summary.watchedCount > 1 ? tr("Vista {watchedCount} veces", { watchedCount: summary.watchedCount }) : tr("Vista") });
  }
  if (summary.watchlist) marks.push({ id: "watchlist", label: tr("Añadida a Pendientes") });
  if (summary.favorite) marks.push({ id: "favorite", label: tr("Añadida a Favoritos") });
  if (summary.review) marks.push({ id: "review", label: tr("Ha escrito una reseña") });
  return marks;
}

/** «S01E03», «Temporada 2» o vacío (película o serie entera). */
export function titleActivityTargetLabel(event) {
  const target = ratingTarget(event);
  const pad = (n) => String(n).padStart(2, "0");
  if (target.kind === "episode" && target.season != null && target.episode != null) {
    return `S${pad(target.season)}E${pad(target.episode)}`;
  }
  if (target.kind === "season" && target.season != null) return tr("Temporada {season}", { season: target.season });
  return "";
}
