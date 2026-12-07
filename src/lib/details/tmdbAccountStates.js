// Estado de cuenta de TMDb en la ficha (favorito, pendiente y puntuación):
// cálculos puros que usa `useTmdbAccountStates`.

// Puntuación guardada en la respuesta de account_states (`rated` es `false` o
// `{ value }`); cualquier otra cosa, null.
export const ratedValueFrom = (states) =>
  states?.rated && typeof states.rated.value === "number" ? states.rated.value : null;

// Endpoint de TMDb para poner o borrar la puntuación del título.
export const tmdbRatingUrl = (endpointType, id, apiKey, session) =>
  `https://api.themoviedb.org/3/${endpointType}/${id}/rating?api_key=${apiKey}&session_id=${session}`;

// Estado de Trakt tras marcar favorito o pendiente: solo cambia si hay Trakt
// conectado, y toma el valor nuevo solo si el backend confirma la sincronía.
export const traktFlagAfterToggle = (prev, key, result, next) => {
  if (!prev?.connected) return prev;
  return { ...prev, [key]: result?.trakt?.synced ? next : !!prev[key] };
};
