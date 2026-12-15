// Listas largas de las vistas laterales (reparto, vídeos, premios…). Montarlas
// enteras al pulsar retrasaba la entrada del panel (~200 ms en un móvil con un
// reparto de 3.000 nodos). Se monta lo que cabe en la primera pantalla y el
// resto por tramos, ya con el panel quieto.

// Más de lo que cabe en la primera pantalla del panel.
export const STAGED_FIRST = 16;
export const STAGED_STEP = 24;

export const initialStagedCount = (total) => (total > STAGED_FIRST ? STAGED_FIRST : Infinity);

// `Infinity` al llegar al final: los que se añadan después salen sin esperar.
export const nextStagedCount = (count, total) =>
  count + STAGED_STEP >= total ? Infinity : count + STAGED_STEP;

/** Primeras `count` filas de una lista repartida en grupos (`group[key]`). */
export function takeFromGroups(groups, count, key = "items") {
  if (count === Infinity) return groups;
  const shown = [];
  let left = count;
  for (const group of groups) {
    if (left <= 0) break;
    const rows = group[key];
    shown.push(rows.length <= left ? group : { ...group, [key]: rows.slice(0, left) });
    left -= rows.length;
  }
  return shown;
}
