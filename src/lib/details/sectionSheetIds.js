// Ids de las vistas laterales de sección de la ficha, sin el módulo pesado que
// las pinta (details/sectionSheet/DetailsSectionSheets, cargado en diferido):
// así los títulos de sección pueden abrirlas sin meterlo en el JS inicial.
// Un test comprueba que coinciden con `SECTIONS` de DetailsSectionSheets.
export const SECTION_SHEET_IDS = Object.freeze([
  "cast",
  "recs",
  "collection",
  "awards",
  "images",
  "videos",
  "soundtrack",
  "sentiment",
  "seasons",
  "comments",
  "lists",
]);

const IDS = new Set(SECTION_SHEET_IDS);

/** ¿Tiene vista lateral la sección `id`? */
export function hasSectionSheet(id) {
  return IDS.has(id);
}

/** Abre (`id`) o cierra (`null`) la vista lateral de una sección. */
export function openSectionSheet(store, id) {
  store?.set(IDS.has(id) ? id : null);
}
