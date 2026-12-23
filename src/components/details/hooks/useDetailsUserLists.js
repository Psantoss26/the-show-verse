"use client";

// Listas propias del usuario en la ficha (persistidas en nuestro backend; valen
// para películas y series). Lleva la pertenencia del título a cada lista, que
// se consulta en silencio al abrir la ficha para pintar el botón de acción, y
// el modal de añadir a lista: abrir, añadir, quitar y crear una lista nueva con
// el título dentro. La pertenencia se conserva en la instantánea de vuelta
// atrás (`membershipMap`).

import { useEffect, useMemo, useState } from "react";
import { restoredValue } from "@/lib/details/detailsBackSnapshot";
import {
  fetchUserLists as backendFetchUserLists,
  createUserList as backendCreateUserList,
  addMovieToList as backendAddMovieToList,
  removeMovieFromList as backendRemoveMovieFromList,
} from "@/lib/api/backendLists";
import {
  adjustListItemCount,
  getListId,
  isInAnyList,
  listsFromResponse,
  lockedFromPayload,
  membershipFromPayload,
  membershipQuery,
  movieIdFrom,
} from "@/lib/details/userLists";
import { useLanguage } from "@/lib/language/LanguageProvider";

export function useDetailsUserLists({
  backSnapshot,
  canUseLists,
  requireLogin,
  id,
  endpointType,
  title,
  posterPath,
  voteAverage,
}) {
  const { t } = useLanguage();
  // -- Estado del modal de listas --
  const [listModalOpen, setListModalOpen] = useState(false);
  const [listsLoading, setListsLoading] = useState(false);
  const [listsError, setListsError] = useState("");
  const [userLists, setUserLists] = useState([]); // Todas las listas del usuario
  const [listQuery, setListQuery] = useState(""); // Filtro de búsqueda en el modal

  // Mapa de pertenencia: { listId: true/false } indica si el título está en cada lista.
  const [membershipMap, setMembershipMap] = useState(() => restoredValue(backSnapshot, "membershipMap", {}));
  // Listas ajenas donde el título lo añadió otra persona (no puede quitarlo).
  const [lockedMap, setLockedMap] = useState({});
  const [listsPresenceLoading, setListsPresenceLoading] = useState(false);
  const [busyListId, setBusyListId] = useState(null); // Lista en proceso de modificación

  // -- Estado para crear nueva lista desde el modal --
  const [createOpen, setCreateOpen] = useState(false);
  const [creatingList, setCreatingList] = useState(false);
  const [newListName, setNewListName] = useState("");
  const [newListDesc, setNewListDesc] = useState("");

  const movieId = useMemo(() => movieIdFrom(id), [id]);

  // Indicador visual: el título está en al menos una lista (y ya se cargó la presencia).
  const inAnyList = useMemo(() => isInAnyList(membershipMap), [membershipMap]);
  const listActive = !listsPresenceLoading && inAnyList;

  // Datos del título que se guardan con cada elemento de la lista.
  const itemPayload = () => ({
    movieId,
    mediaType: endpointType,
    title: title || undefined,
    posterPath: posterPath || undefined,
    voteAverage,
  });

  /**
   * Carga las listas del usuario desde el backend propio si aún no se han cargado.
   * Usa un abortRef para cancelar si el componente se desmonta.
   */
  const loadListsIfNeeded = async ({ abortRef } = {}) => {
    if (!canUseLists) return [];
    if (Array.isArray(userLists) && userLists.length > 0) return userLists;

    const lists = listsFromResponse(await backendFetchUserLists());
    if (abortRef?.current) return [];
    setUserLists(lists);
    return lists;
  };

  /**
   * Comprueba en qué listas está el título con una sola petición autenticada,
   * sin descargar el contenido de cada lista.
   * @param {Object} options
   * @param {Array}  options.lists    - Listas a comprobar (si no se pasa, las carga)
   * @param {boolean} options.silent  - true = no muestra el spinner principal
   * @param {Object} options.abortRef - Referencia para cancelar si se desmonta
   */
  const loadPresenceForLists = async ({ lists, silent = false, abortRef } = {}) => {
    if (!canUseLists || !movieId) return;

    if (!silent) setListsLoading(true);
    else setListsPresenceLoading(true);

    setListsError("");

    try {
      const base =
        Array.isArray(lists) && lists.length
          ? lists
          : await loadListsIfNeeded({ abortRef });
      if (abortRef?.current) return;

      if (base.length === 0) {
        setMembershipMap({});
        setLockedMap({});
        return;
      }

      const controller = new AbortController();
      if (abortRef) abortRef.abortMembership = () => controller.abort();
      const response = await fetch(`/api/lists?${membershipQuery(movieId, endpointType)}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || payload?.message || t("Error cargando listas"));
      }
      if (abortRef?.current) return;
      setMembershipMap(membershipFromPayload(payload));
      setLockedMap(lockedFromPayload(payload));
    } catch (e) {
      if (!abortRef?.current && e?.name !== "AbortError")
        setListsError(e?.message || t("Error cargando listas"));
    } finally {
      if (abortRef) delete abortRef.abortMembership;
      if (!abortRef?.current) {
        if (!silent) setListsLoading(false);
        else setListsPresenceLoading(false);
      }
    }
  };

  // Carga la presencia en listas al montar o al cambiar de contenido/sesión,
  // en modo silencioso (sin spinner principal).
  useEffect(() => {
    const abortRef = { current: false };
    if (!canUseLists || !movieId) {
      setMembershipMap({});
      setLockedMap({});
      setListsPresenceLoading(false);
      return;
    }

    loadPresenceForLists({ silent: true, abortRef });
    return () => {
      abortRef.current = true;
      abortRef.abortMembership?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canUseLists, movieId, endpointType]);

  // Abre el modal de listas: carga listas y presencia.
  const openListsModal = async () => {
    if (requireLogin()) return;
    if (!canUseLists || !movieId) return;

    setListModalOpen(true);
    setListsError("");
    setListQuery("");

    const abortRef = { current: false };
    await loadPresenceForLists({ silent: false, abortRef });
  };

  // Cierra el modal y resetea los estados temporales.
  const closeListsModal = () => {
    setListModalOpen(false);
    setListQuery("");
    setListsError("");
    setCreateOpen(false);
    setNewListName("");
    setNewListDesc("");
  };

  // Añade el título a una lista concreta.
  const handleAddToSpecificList = async (listId) => {
    if (!canUseLists || !movieId) return;

    const lid = getListId(listId);
    if (!lid) return;
    if (membershipMap?.[lid]) return;

    setBusyListId(lid);
    setListsError("");

    try {
      await backendAddMovieToList({ listId: lid, ...itemPayload() });

      // Solo se llega aquí cuando NO estaba presente (guard arriba), así que +1.
      setMembershipMap((prev) => ({ ...(prev || {}), [lid]: true }));
      setUserLists((prev) => adjustListItemCount(prev, lid, 1));
    } catch (e) {
      setListsError(e?.message || t("Error añadiendo a la lista"));
    } finally {
      setBusyListId(null);
    }
  };

  // Quita el título de una lista desde el mismo selector. El estado local y el
  // contador se actualizan tras confirmar la eliminación en la BBDD para que el
  // botón de acción y el modal permanezcan sincronizados.
  const handleRemoveFromSpecificList = async (listId) => {
    if (!canUseLists || !movieId) return;

    const lid = getListId(listId);
    if (!lid || !membershipMap?.[lid]) return;

    setBusyListId(lid);
    setListsError("");

    try {
      await backendRemoveMovieFromList({ listId: lid, movieId, mediaType: endpointType });

      setMembershipMap((prev) => ({ ...(prev || {}), [lid]: false }));
      setUserLists((prev) => adjustListItemCount(prev, lid, -1));
    } catch (e) {
      setListsError(e?.message || t("Error quitando de la lista"));
    } finally {
      setBusyListId(null);
    }
  };

  // Crea una lista nueva en el backend y añade el título.
  const handleCreateListAndAdd = async () => {
    if (!canUseLists || !movieId) return;

    const n = newListName.trim();
    if (!n) return;

    setCreatingList(true);
    setListsError("");

    try {
      const created = await backendCreateUserList({
        name: n,
        description: newListDesc.trim(),
      });

      const newListId = getListId(created?.list_id);
      if (!newListId) throw new Error(t("No se pudo crear la lista"));

      await backendAddMovieToList({ listId: newListId, ...itemPayload() });

      // Refresca todas las listas del usuario para reflejar la nueva.
      setUserLists(listsFromResponse(await backendFetchUserLists()));
      setMembershipMap((prev) => ({ ...(prev || {}), [newListId]: true }));

      setCreateOpen(false);
      setNewListName("");
      setNewListDesc("");
    } catch (e) {
      setListsError(e?.message || t("Error creando lista"));
    } finally {
      setCreatingList(false);
    }
  };

  // Props de <AddToListModal>.
  const listModalProps = {
    open: listModalOpen,
    onClose: closeListsModal,
    lists: userLists,
    loading: listsLoading,
    error: listsError,
    query: listQuery,
    setQuery: setListQuery,
    membershipMap,
    lockedMap,
    busyListId,
    onAddToList: handleAddToSpecificList,
    onRemoveFromList: handleRemoveFromSpecificList,
    creating: creatingList,
    createOpen,
    setCreateOpen,
    newName: newListName,
    setNewName: setNewListName,
    newDesc: newListDesc,
    setNewDesc: setNewListDesc,
    onCreateList: handleCreateListAndAdd,
  };

  return {
    membershipMap,
    listActive,
    listsPresenceLoading,
    openListsModal,
    listModalProps,
  };
}
