// Filas que no son la de recomendaciones: tienen su propio sitio en Inicio.
const PLACED_ROW_KEYS = new Set(["top_rated", "anticipated", "trending"]);

// Lo que cabe en un lote de /api/tmdb/artwork (MAX_PER_REQUEST de artworkBatch).
const MAX_PRIORITY_POSTERS = 16;

// Tarjetas a la vista al llegar a «Recomendaciones de hoy para ti» y «Más
// esperadas», en orden: primero las de la primera fila. Sus portadas se piden
// por delante del resto de Inicio (ver MainDashboardClient).
export function pickPriorityPosterItems(rows, perRow) {
  const list = Array.isArray(rows) ? rows : [];
  const recommended = list.find((row) => !PLACED_ROW_KEYS.has(row.key));
  const anticipated = list.find((row) => row.key === "anticipated");
  return [recommended, anticipated]
    .flatMap((row) => (row?.items || []).slice(0, perRow))
    .slice(0, MAX_PRIORITY_POSTERS);
}
