// Indicadores de las tarjetas de Recomendaciones y Colección (favorito,
// pendiente, puntuación propia e IMDb): cálculos puros que usa
// `useRecommendationBadges`.

// Tipo de una recomendación; si TMDb no trae `media_type`, el de la ficha.
export const recMediaType = (rec, pageType) =>
  rec?.media_type === "movie" || rec?.media_type === "tv"
    ? rec.media_type
    : pageType === "tv"
      ? "tv"
      : "movie";

// Clave de los mapas de estados y notas: `tipo:id`.
export const recKey = (mediaType, id) => `${mediaType}:${id}`;

// Estado de cuenta de TMDb reducido a lo que pintan las tarjetas.
export const recAccountStateFrom = (states) => ({
  favorite: !!states?.favorite,
  watchlist: !!states?.watchlist,
  rating: states?.rated && typeof states.rated.value === "number" ? states.rated.value : null,
});

export const EMPTY_REC_ACCOUNT_STATE = Object.freeze({ favorite: false, watchlist: false, rating: null });

// Nota de IMDb de la respuesta de /api/imdb: solo un número positivo.
export const imdbRatingFrom = (payload) => {
  const rating = Number(payload?.rating);
  return Number.isFinite(rating) && rating > 0 ? rating : null;
};

// Recomendaciones (de las 15 primeras) cuya nota de IMDb conviene adelantar:
// las que están en Pendientes y no en Favoritos, según el estado del usuario
// en la app o en TMDb. Devuelve `[{ rec, mediaType }]`.
export const recsToPrefetchImdb = (recommendations, pageType, viewerStates, accountStates, viewerKey) => {
  const out = [];
  for (const rec of (Array.isArray(recommendations) ? recommendations : []).slice(0, 15)) {
    if (!rec?.id) continue;
    const mediaType = recMediaType(rec, pageType);
    const viewerState = viewerStates?.[viewerKey({ tmdbId: rec.id, mediaType })];
    const accountState = accountStates?.[recKey(mediaType, rec.id)];
    const isFavorite = Boolean(viewerState?.favorite || accountState?.favorite);
    const isWatchlist = Boolean(viewerState?.watchlist || accountState?.watchlist);
    if (isWatchlist && !isFavorite) out.push({ rec, mediaType });
  }
  return out;
};
