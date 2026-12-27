// El feed combina fuentes y se pagina por offset. Entre dos peticiones puede
// entrar un evento nuevo, por lo que dos ventanas consecutivas pueden solaparse.
// La identidad pública `type:uuid` es estable y permite conservar solo el primer
// evento sin alterar el orden cronológico que devuelve el backend.
export function dedupeActivityItems(items) {
  const seenIds = new Set();

  return (Array.isArray(items) ? items : []).filter((item) => {
    const id = typeof item?.id === "string" ? item.id.trim() : "";
    if (!id) return true;
    if (seenIds.has(id)) return false;
    seenIds.add(id);
    return true;
  });
}

// Secciones con una fila por título. En las demás (Diario, Reseñas, Listas) el
// mismo título puede salir varias veces a propósito y lo que identifica es el id.
const TITLE_SECTIONS = new Set(["favorites", "watchlist", "ratings"]);

/** Lo mismo que `dedupeActivityItems` para cualquier sección del perfil. */
export function dedupeProfileItems(section, items) {
  if (!TITLE_SECTIONS.has(section)) return dedupeActivityItems(items);
  const seen = new Set();
  return (Array.isArray(items) ? items : []).filter((item) => {
    if (!item?.tmdbId || !item?.mediaType) return true;
    const key = `${item.mediaType}:${item.tmdbId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
