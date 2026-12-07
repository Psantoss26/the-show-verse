// src/lib/details/titleRowCards.js
// Cálculos puros de las filas de tarjetas de la ficha (Recomendaciones,
// Colección y Premios). Los componentes viven en
// src/components/details/sections/.

// Favorito, pendiente y nota propia que marca la tarjeta. El estado del
// visitante (useViewerTitleStates) manda; el de la cuenta completa lo que
// falte. Una nota que no sea un número finito mayor que cero no cuenta.
export function titleCardMarks(viewerState, accountState) {
  const rating = viewerState?.rating ?? accountState?.rating;
  return {
    favorite: Boolean(viewerState?.favorite || accountState?.favorite),
    watchlist: Boolean(viewerState?.watchlist || accountState?.watchlist),
    userRating:
      typeof rating === "number" && Number.isFinite(rating) && rating > 0
        ? rating
        : null,
  };
}

// Tipo con el que se consultan los estados de una recomendación: el suyo si
// es película o serie; si no, el de la ficha («tv» o, por defecto, «movie»).
export function recommendationMediaType(rec, pageType) {
  if (rec?.media_type === "movie" || rec?.media_type === "tv") {
    return rec.media_type;
  }
  return pageType === "tv" ? "tv" : "movie";
}

// En la fila de Premios, la primera nominación tras uno ganado lleva una
// línea que separa los dos grupos.
export function awardStartsNominations(items, index) {
  const award = items[index];
  const previous = items[index - 1] || null;
  return award?.result === "nominee" && previous?.result === "winner";
}
