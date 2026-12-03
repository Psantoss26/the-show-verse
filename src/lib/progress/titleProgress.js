// Piezas comunes del progreso de visionado de un conjunto de títulos (la
// filmografía de una persona, una lista, una colección): el porcentaje que
// lleva el botón «Tu progreso» y el desglose del panel (TitleProgressSheet).

// Redondeo honesto: con algo visto nunca 0 %, con algo pendiente nunca 100 %.
export function percentOf(watched, total) {
  if (!total) return null;
  if (watched >= total) return 100;
  if (watched <= 0) return 0;
  return Math.min(99, Math.max(1, Math.round((watched / total) * 100)));
}

export function progressBucket(items, isWatched) {
  const watched = items.filter(isWatched).length;
  return { total: items.length, watched, percent: percentOf(watched, items.length) };
}

/** "47%" para el botón (mismo formato que el badge de series), o null. */
export function formatProgressPercent(progress) {
  return typeof progress?.percent === "number" ? `${progress.percent}%` : null;
}
