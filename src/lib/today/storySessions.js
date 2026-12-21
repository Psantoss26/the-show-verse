// src/lib/today/storySessions.js
//
// VOLVER A LA HISTORIA. Las historias abiertas viven por encima de las páginas
// (TodayStoryHost). Al ir desde una al perfil de una persona o a la ficha del
// título no se cierra: queda en pausa y oculta, con su fotograma y su tiempo, y
// la entrada de historial que se deja se marca con su id. Al volver a ESA
// entrada con atrás se descubre tal cual, sin entrada ni salida.
//
// Aquí, lo que no depende de React: la petición de abrir y las transiciones de
// la lista (puras, con pruebas).
//
// Sesión: { id, groups, index, path, away, leaving }. `index: null` = cerrada
// (sigue en la lista mientras dura su salida).

export const STORY_ENTRY_KEY = "svStoryId";
// Las que se pueden tener esperando (historia → perfil → otra historia → …).
export const MAX_STORY_SESSIONS = 3;

let listener = null;
// Pedida antes de montar el anfitrión (enlace directo a una historia, cuyos
// datos ya vienen en la página).
let pending = null;
let nextId = 1;

/** Abre el visor en `groups[index]` sobre la página actual. */
export function openStories(groups, index = 0) {
  if (!groups?.length) return;
  const request = [groups, Math.max(0, index)];
  if (listener) listener(...request);
  else pending = request;
}

export function onOpenStories(fn) {
  listener = fn;
  if (pending) {
    fn(...pending);
    pending = null;
  }
  return () => {
    if (listener === fn) listener = null;
  };
}

const patch = (sessions, id, changes) =>
  sessions.map((session) => (session.id === id ? { ...session, ...changes } : session));

export function addSession(sessions, { groups, index, path }) {
  const kept = sessions.filter((session) => session.index != null).slice(1 - MAX_STORY_SESSIONS);
  // Los ids no se repiten tras recargar: el historial conserva las marcas.
  const id = `${Date.now().toString(36)}-${nextId++}`;
  return [...kept, { id, groups, index, path, away: false, leaving: false }];
}

export const closeSession = (sessions, id) => patch(sessions, id, { index: null, leaving: false });

export const setLeaving = (sessions, id, leaving) => patch(sessions, id, { leaving });

/** La página que se ve ha cambiado: se ocultan las historias de otra. */
export function hideOnPath(sessions, path) {
  const hides = (session) => session.index != null && !session.away && session.path !== path;
  return sessions.some(hides)
    ? sessions.map((session) => (hides(session) ? { ...session, away: true, leaving: false } : session))
    : sessions;
}

/** Atrás (o adelante) ha llegado a la entrada marcada con `id`. */
export function resumeSession(sessions, id) {
  return sessions.some((session) => session.id === id && session.away && session.index != null)
    ? patch(sessions, id, { away: false, leaving: false })
    : sessions;
}
