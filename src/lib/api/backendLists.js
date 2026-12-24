import { tr } from "../language/activeLanguage.js";

// src/lib/api/backendLists.js
// Reemplazo de src/lib/api/tmdbLists.js para las listas PERSONALES del usuario,
// respaldadas por nuestro backend (/v1/lists en Postgres) vía los proxies
// /api/lists*. Mantiene las MISMAS firmas/formas de retorno que tmdbLists.js para
// no tocar los consumidores (useTmdbLists.js, /lists/[listId]/page.jsx). El
// parámetro `sessionId` (compat TMDb) se ignora: la auth va por cookies JWT.
//
// El picker para añadir (searchMovies / fetchMovieCatalogList) sigue siendo TMDb
// público (no requiere migración) y se reexporta aquí para un único punto de import.
export { searchMovies, searchTitles, fetchMovieCatalogList } from './tmdbLists.js';

// Fallos de las listas colaborativas que la interfaz enseña tal cual.
const COLLABORATION_ERRORS = {
  get not_collaborative() { return tr("La lista ya no es colaborativa."); },
  get not_follower() { return tr("Solo puedes invitar a alguien que te sigue."); },
  get collaborators_limit() { return tr("La lista ya tiene el máximo de 10 colaboradores."); },
  get not_item_author() { return tr("Solo puede quitar este título quien lo añadió o el dueño de la lista."); },
};

async function api(path, init = {}) {
  const res = await fetch(`/api/lists${path}`, {
    cache: 'no-store',
    ...init,
    headers: init.body ? { 'Content-Type': 'application/json', ...(init.headers || {}) } : init.headers,
  });
  let json = null;
  try { json = await res.json(); } catch { json = null; }
  if (!res.ok) {
    // Límite de listas del plan (402 plan_limit): mensaje que lleva a /planes.
    if (json?.code === 'plan_limit') {
      const error = new Error(tr("Tu plan permite hasta {limit} listas. Con Pro son ilimitadas.", { limit: json.limit }));
      error.code = 'plan_limit';
      throw error;
    }
    if (Object.hasOwn(COLLABORATION_ERRORS, json?.code ?? '')) {
      const error = new Error(COLLABORATION_ERRORS[json.code]);
      error.code = json.code;
      throw error;
    }
    throw new Error(json?.error || json?.message || tr("Error en la operación de listas"));
  }
  return json || {};
}

// Mapea un item de user_list_items (backend) a la forma TMDb que consumen las
// tarjetas/detalle: { id: tmdbId, media_type, poster_path, title, name }.
function itemToTmdbShape(it) {
  return {
    id: it.tmdbId,
    media_type: it.mediaType === 'tv' ? 'tv' : 'movie',
    poster_path: it.posterPath || null,
    backdrop_path: null,
    title: it.title || null,
    name: it.title || null,
    vote_average: Number.isFinite(Number(it.voteAverage)) ? Number(it.voteAverage) : null,
    _listItemId: it.id || null,
    canRemove: it.canRemove === true,
    addedByUser: it.addedByUser || null,
  };
}

function listCard(l) {
  return {
    id: l.id,
    name: l.name,
    description: l.description || '',
    item_count: Number(l.itemCount ?? l.item_count ?? 0),
    public: !!l.isPublic,
    isCollaborative: l.isCollaborative === true,
    // Solo en las ajenas: de quién es la lista.
    owner: l.owner || null,
    updatedAt: l.updatedAt || null,
  };
}

/** Las propias (`results`), las ajenas en las que colabora y sus invitaciones. */
export async function fetchUserLists() {
  const json = await api('');
  const cards = (rows) => (Array.isArray(rows) ? rows.map(listCard) : []);
  return {
    results: cards(json.results),
    shared: cards(json.shared),
    invitations: cards(json.invitations),
    page: 1,
    total_pages: 1,
  };
}

export async function createUserList({ name, description, isPublic = true } = {}) {
  const json = await api('', {
    method: 'POST',
    body: JSON.stringify({ name, description: description || undefined, isPublic }),
  });
  return { success: true, list_id: json?.list?.id || null };
}

export async function deleteUserList({ listId } = {}) {
  await api(`/${encodeURIComponent(listId)}`, { method: 'DELETE' });
  return { ok: true };
}

export async function updateUserList({ listId, name, description, isPublic, inCommunity, isCollaborative } = {}) {
  const json = await api(`/${encodeURIComponent(listId)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      name,
      description: description ?? undefined,
      // Solo si se pasa: editar el nombre no toca la visibilidad.
      ...(typeof isPublic === 'boolean' ? { isPublic } : {}),
      // Publicarla en «Listas de la comunidad» (o retirarla). Una lista privada
      // no puede estar publicada: el backend la retira.
      ...(typeof inCommunity === 'boolean' ? { inCommunity } : {}),
      // Desactivarla retira a los colaboradores y cancela las invitaciones.
      ...(typeof isCollaborative === 'boolean' ? { isCollaborative } : {}),
    }),
  });
  // El backend no recrea la lista (id estable), a diferencia de TMDb v3.
  return { recreated: false, listId, inCommunity: json?.inCommunity === true };
}

export async function getListDetails({ listId, signal } = {}) {
  const json = await api(`/${encodeURIComponent(listId)}`, { signal });
  const list = json?.list || {};
  const rawItems = Array.isArray(json?.items) ? json.items : [];
  const items = rawItems.map(itemToTmdbShape);
  return {
    id: list.id || listId,
    name: list.name || '',
    description: list.description || '',
    public: !!list.isPublic,
    canEdit: json?.canEdit !== false,
    // owner | collaborator | invited | viewer
    role: json?.role || null,
    canAddItems: json?.canAddItems === true,
    isCollaborative: list.isCollaborative === true,
    owner: json?.owner || null,
    collaborators: Array.isArray(json?.collaborators) ? json.collaborators : [],
    // Publicada en «Listas de la comunidad» (solo lo sabe su dueño).
    inCommunity: json?.inCommunity === true,
    item_count: items.length,
    page: 1,
    total_pages: 1,
    items,
    ratingSummary: json?.ratingSummary || null,
  };
}

export async function addMovieToList({ listId, movieId, mediaType = 'movie', title, posterPath, voteAverage } = {}) {
  await api(`/${encodeURIComponent(listId)}/items`, {
    method: 'POST',
    body: JSON.stringify({
      tmdbId: Number(movieId),
      mediaType: mediaType === 'tv' ? 'tv' : 'movie',
      ...(title ? { title } : {}),
      ...(posterPath ? { posterPath } : {}),
      ...(Number.isFinite(Number(voteAverage)) ? { voteAverage: Number(voteAverage) } : {}),
    }),
  });
  return { ok: true };
}

export async function removeMovieFromList({ listId, movieId, mediaType = 'movie' } = {}) {
  const type = mediaType === 'tv' ? 'tv' : 'movie';
  await api(`/${encodeURIComponent(listId)}/items/${encodeURIComponent(Number(movieId))}/${type}`, {
    method: 'DELETE',
  });
  return { ok: true };
}

export async function clearList({ listId } = {}) {
  await api(`/${encodeURIComponent(listId)}/items`, { method: 'DELETE' });
  return { ok: true };
}

/** Seguidores a los que se puede invitar a la lista. */
export async function fetchListCandidates({ listId, query = '', signal } = {}) {
  const json = await api(
    `/${encodeURIComponent(listId)}/collaborators/candidates?q=${encodeURIComponent(query)}`,
    { signal },
  );
  return Array.isArray(json.users) ? json.users : [];
}

export async function inviteListCollaborator({ listId, userId } = {}) {
  const json = await api(`/${encodeURIComponent(listId)}/collaborators`, {
    method: 'POST',
    body: JSON.stringify({ userId }),
  });
  return json.collaborator || null;
}

export async function acceptListInvitation({ listId } = {}) {
  await api(`/${encodeURIComponent(listId)}/collaborators/accept`, { method: 'POST' });
  return { ok: true };
}

/** Retirar a alguien, rechazar la invitación propia o salir de la lista. */
export async function removeListCollaborator({ listId, userId } = {}) {
  await api(`/${encodeURIComponent(listId)}/collaborators/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  });
  return { ok: true };
}
