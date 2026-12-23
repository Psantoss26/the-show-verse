"use client";

// Estado de cuenta de TMDb en la ficha: favorito, pendiente y puntuación del
// usuario. Los carga al abrir la ficha con una sesión de TMDb (con sesión
// propia los sirve el backend y la ficha los rellena desde su estado de Trakt)
// y lleva las acciones con cambio optimista. Lo que toca a Trakt se queda en
// la ficha: llega aquí como `onSaved` (favorito y pendiente) o `afterSave`
// (puntuación), que corren dentro de la misma acción. Favorito, pendiente y
// puntuación se conservan en la instantánea de vuelta atrás.

import { useEffect, useState } from "react";
import { restoredValue } from "@/lib/details/detailsBackSnapshot";
import { getMediaAccountStates, markAsFavorite, markInWatchlist } from "@/lib/api/tmdb";
import { cacheAddRating, cacheRemoveRating } from "@/lib/userLists/optimisticListCache";
import { ratedValueFrom, tmdbRatingUrl } from "@/lib/details/tmdbAccountStates";
import { useLanguage } from "@/lib/language/LanguageProvider";

const TMDB_API_KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY;

export function useTmdbAccountStates({
  backSnapshot,
  type,
  id,
  endpointType,
  session,
  account,
  authHydrated,
  authenticated,
  requireLogin,
  title,
  posterPath,
}) {
  const { t } = useLanguage();
  const [favLoading, setFavLoading] = useState(false);
  const [wlLoading, setWlLoading] = useState(false);
  const [favorite, setFavorite] = useState(() => restoredValue(backSnapshot, "favorite", false));
  const [watchlist, setWatchlist] = useState(() => restoredValue(backSnapshot, "watchlist", false));

  const [userRating, setUserRating] = useState(() => restoredValue(backSnapshot, "userRating", null)); // 1-10
  const [ratingLoading, setRatingLoading] = useState(false);
  const [ratingError, setRatingError] = useState("");

  // Mientras se cargan favorito, pendiente y puntuación.
  const [accountStatesLoading, setAccountStatesLoading] = useState(
    !authHydrated || (!!session && session !== "showverse"),
  );

  useEffect(() => {
    let cancel = false;

    const load = async () => {
      if (!authHydrated) {
        setAccountStatesLoading(true);
        return;
      }

      if (authenticated) {
        setAccountStatesLoading(false);
        return;
      }

      // Sin sesión activa no hay datos de cuenta que cargar.
      if (!session || !account?.id) {
        setAccountStatesLoading(false);
        return;
      }

      setAccountStatesLoading(true);

      try {
        const st = await getMediaAccountStates(type, id, session);
        if (cancel) return;

        setFavorite(!!st.favorite);
        setWatchlist(!!st.watchlist);
        setUserRating(ratedValueFrom(st));
      } catch {
        // Si falla, al menos dejamos de "cargar" para no bloquear la UI.
      } finally {
        if (!cancel) setAccountStatesLoading(false);
      }
    };

    load();
    return () => {
      cancel = true;
    };
  }, [type, id, session, account?.id, authHydrated, authenticated]);

  // Alterna favorito con cambio optimista (inmediato, y se deshace si falla).
  const toggleFavorite = async ({ onSaved } = {}) => {
    if (requireLogin() || favLoading) return;
    const wasInWatchlist = watchlist;
    try {
      setFavLoading(true);
      const next = !favorite;
      setFavorite(next);
      // Un favorito sale de Pendientes (el backend lo quita a la vez).
      if (next) setWatchlist(false);
      const result = await markAsFavorite({
        accountId: account.id,
        sessionId: session,
        type,
        mediaId: id,
        favorite: next,
        title,
        posterPath,
      });
      onSaved?.(result, next);
    } catch {
      setFavorite((v) => !v);
      setWatchlist(wasInWatchlist);
    } finally {
      setFavLoading(false);
    }
  };

  // Alterna pendiente con cambio optimista.
  const toggleWatchlist = async ({ onSaved } = {}) => {
    if (requireLogin() || wlLoading) return;
    try {
      setWlLoading(true);
      const next = !watchlist;
      setWatchlist(next);
      const result = await markInWatchlist({
        accountId: account.id,
        sessionId: session,
        type,
        mediaId: id,
        watchlist: next,
        title,
        posterPath,
      });
      onSaved?.(result, next);
    } catch {
      setWatchlist((v) => !v);
    } finally {
      setWlLoading(false);
    }
  };

  /**
   * Guarda una puntuación en TMDb.
   * @param {number} value - Puntuación (1-10)
   * @param {Object} options
   * @param {Function} options.afterSave - Paso extra tras guardar (sincronía con Trakt)
   */
  const sendTmdbRating = async (value, { afterSave } = {}) => {
    if (requireLogin() || ratingLoading || !TMDB_API_KEY) return;
    try {
      setRatingLoading(true);
      setRatingError("");
      setUserRating(value);

      const res = await fetch(tmdbRatingUrl(endpointType, id, TMDB_API_KEY, session), {
        method: "POST",
        headers: { "Content-Type": "application/json;charset=utf-8" },
        body: JSON.stringify({ value }),
      });
      if (!res.ok) throw new Error(t("Error al guardar puntuación en TMDb"));

      // Alta optimista en Puntuaciones del Perfil: la nota recién puesta aparece
      // al instante junto al resto (el refresco reescribe con los datos reales).
      cacheAddRating({ type, mediaId: id, title, posterPath, rating: value });

      if (afterSave) await afterSave();
    } catch (err) {
      setRatingError(err?.message || t("Error"));
    } finally {
      setRatingLoading(false);
    }
  };

  // Borra la puntuación del usuario en TMDb.
  const clearTmdbRating = async ({ afterSave } = {}) => {
    if (requireLogin() || ratingLoading || userRating == null || !TMDB_API_KEY) return;
    try {
      setRatingLoading(true);
      setRatingError("");
      setUserRating(null);

      const res = await fetch(tmdbRatingUrl(endpointType, id, TMDB_API_KEY, session), {
        method: "DELETE",
        headers: { "Content-Type": "application/json;charset=utf-8" },
      });
      if (!res.ok) throw new Error(t("Error al borrar puntuación en TMDb"));

      // Baja optimista: la nota desaparece al instante de Puntuaciones del Perfil.
      cacheRemoveRating({ type, mediaId: id });

      if (afterSave) await afterSave();
    } catch (err) {
      setRatingError(err?.message || t("Error"));
    } finally {
      setRatingLoading(false);
    }
  };

  return {
    favorite,
    setFavorite,
    watchlist,
    setWatchlist,
    favLoading,
    wlLoading,
    userRating,
    setUserRating,
    ratingLoading,
    setRatingLoading,
    ratingError,
    setRatingError,
    accountStatesLoading,
    toggleFavorite,
    toggleWatchlist,
    sendTmdbRating,
    clearTmdbRating,
  };
}
