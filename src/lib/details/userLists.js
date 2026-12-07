// Listas propias del usuario en la ficha: cálculos puros que usa
// `useDetailsUserLists` (identificador de lista, contadores, respuesta del
// backend y consulta de pertenencia).

// Identificador consistente de una lista: puede llegar como objeto o como
// valor directo (formatos del backend, TMDb y Trakt).
export const getListId = (listOrId) => {
  if (listOrId == null) return null;
  if (typeof listOrId === "string" || typeof listOrId === "number") {
    return String(listOrId);
  }
  const l = listOrId;
  const id = l?.id ?? l?._id ?? l?.ids?.tmdb ?? l?.slug ?? l?.name;
  return id != null ? String(id) : null;
};

// Listas de la respuesta de /lists (nunca algo que no sea un array).
export const listsFromResponse = (json) =>
  Array.isArray(json?.results) ? json.results : [];

// Suma `delta` al contador de títulos de la lista `listId`, sin bajar de 0.
export const adjustListItemCount = (lists, listId, delta) =>
  (lists || []).map((list) =>
    getListId(list) === listId
      ? { ...list, item_count: Math.max(0, (list.item_count || 0) + delta) }
      : list,
  );

// Parámetros de /api/lists para preguntar en qué listas está el título.
export const membershipQuery = (movieId, mediaType) =>
  new URLSearchParams({ tmdbId: String(movieId), mediaType }).toString();

// Mapa { listId: boolean } de la respuesta; cualquier otra cosa, vacío.
export const membershipFromPayload = (payload) => {
  const membership = payload?.membership;
  return membership && typeof membership === "object" && !Array.isArray(membership)
    ? membership
    : {};
};

// ¿Está el título en alguna lista?
export const isInAnyList = (membershipMap) =>
  Object.values(membershipMap || {}).some(Boolean);

// Id numérico de TMDb de la ruta, o null.
export const movieIdFrom = (id) => {
  const n = Number(id);
  return Number.isFinite(n) ? n : null;
};
