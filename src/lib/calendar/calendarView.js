// Qué enseña el Calendario mientras llega lo que se acaba de pedir.
//
// Cambiar de vista o de periodo pide otra ventana de fechas, y sus dos fuentes
// (estrenos y episodios) llegan por separado. Pintar la vista nueva con lo que
// hubiera la mostraba a medias y la rehacía varias veces: aquí la anterior se
// queda en pantalla hasta que la nueva está completa.

/**
 * La vista que toca pintar.
 *
 * @param previous lo pintado hasta ahora (o null al abrir)
 * @param request  lo pedido: { windowKey, ...ajustes que dependen de la ventana }
 * @param data     { movies, episodes }: { items, error } por fuente, o null si
 *                 aún no ha contestado
 */
export function resolveCalendarView(previous, request, data) {
  const movies = data?.movies || null;
  const episodes = data?.episodes || null;
  const complete = Boolean(movies && episodes);

  // Al abrir no hay nada que conservar: cada fuente entra en cuanto llega.
  if (!complete && previous?.complete) return previous;

  const same =
    previous &&
    previous.movies === movies &&
    previous.episodes === episodes &&
    Object.keys(request).every((key) => previous[key] === request[key]);
  return same ? previous : { ...request, movies, episodes, complete };
}

/**
 * Cómo entran las tarjetas al pasar de una vista a otra: "css" es la cascada con
 * la que se abre la página, "motion" anima solo las que se montan (filtros y
 * orden) y "none" las pinta enteras (otra vista o periodo).
 */
export function calendarEntryMode(previous, next) {
  if (previous.groupBy !== next.groupBy) return "css";
  const same = ["windowKey", "cardView", "dayFilter"].every(
    (key) => previous[key] === next[key],
  );
  return same ? "motion" : "none";
}

/** El modo cuya ventana conviene tener ya cargada: semanas ↔ listado. */
export function siblingCalendarMode(mode, groupBy) {
  return mode === "week" ? groupBy || "agenda" : "week";
}
