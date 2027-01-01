"use client";

// Ciclo de vida del estado de Trakt en la ficha: al cambiar de título se
// reinicia y se hidrata con la copia de localStorage (ver `traktStatusCache`),
// cada cambio se vuelve a guardar, la primera carga va en segundo plano si ya
// había algo que pintar, y al volver a la pestaña o a la ventana se
// resincroniza (en series, con uno o dos reintentos si la sesión de Trakt aún
// no estaba lista). También abre el historial (películas) o los episodios
// vistos (series), mandando a /login si no hay sesión. El estado `trakt`, los
// episodios vistos y los avisos de copia local siguen en la ficha, que los
// comparte con los botones, los modales y la foto de «volver atrás».
//
// Los setters y refs que llegan son estables: no entran en las dependencias.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { isScreenReveal } from "@/lib/navigation/screenReveal";
import { hasMeaningfulTraktSnapshot } from "@/lib/details/traktStatus";
import {
  hasUsableInitialTraktState,
  shouldRetryShowSync,
  showWatchedCacheEntry,
  showWatchedFromCache,
  traktStateFromCache,
  traktStatusCacheEntry,
} from "@/lib/details/traktStatusCache";

const readCache = (key) => {
  const raw = window.localStorage.getItem(key);
  return raw ? JSON.parse(raw) : null;
};

const writeCache = (key, entry) => {
  if (entry.action === "set") window.localStorage.setItem(key, JSON.stringify(entry.value));
  else if (entry.action === "remove") window.localStorage.removeItem(key);
};

export function useTraktStatusSync({
  id,
  type,
  endpointType,
  trakt,
  setTrakt,
  traktBusy,
  setTraktBusy,
  buildInitialTraktState,
  hasInitialActionState,
  hasInitialTraktStatus,
  hasInitialShowWatched,
  initialWatchedBySeason,
  traktStatusStorageKey,
  traktShowWatchedStorageKey,
  hasCachedTraktStatus,
  setHasCachedTraktStatus,
  hasCachedShowWatched,
  setHasCachedShowWatched,
  watchedBySeason,
  setWatchedBySeason,
  watchedBySeasonLoaded,
  setWatchedBySeasonLoaded,
  watchedBySeasonRef,
  watchedBySeasonLoadedRef,
  traktWatchedOpen,
  setTraktWatchedOpen,
  setTraktEpisodesOpen,
  setEpisodeBusyKey,
  setActionStateReady,
  setFavorite,
  setWatchlist,
  setUserRating,
  loadTraktMovieWatched,
  reloadTraktStatus,
  loadTraktShowWatched,
  confirmMovieTraktStatus,
}) {
  const traktBackgroundSyncAtRef = useRef(0);

  // Resetear estados de Trakt al cambiar de contenido e hidratar caché local
  useLayoutEffect(() => {
    let nextTrakt = buildInitialTraktState();
    let nextWatchedBySeason = initialWatchedBySeason;
    let nextWatchedBySeasonLoaded = hasInitialShowWatched;
    let hydratedStatus = false;
    let hydratedShowWatched = false;

    if (typeof window !== "undefined") {
      if (!hasInitialTraktStatus) {
        try {
          const fromCache = traktStateFromCache(nextTrakt, readCache(traktStatusStorageKey));
          if (fromCache) {
            nextTrakt = fromCache;
            hydratedStatus = true;
          }
        } catch {}
      }

      if (endpointType === "tv" && !hasInitialShowWatched) {
        try {
          const cached = showWatchedFromCache(readCache(traktShowWatchedStorageKey));
          if (cached) {
            nextWatchedBySeason = cached.watchedBySeason;
            nextWatchedBySeasonLoaded = true;
            hydratedShowWatched = true;
            nextTrakt = {
              ...nextTrakt,
              loading: false,
              connected: cached.connected,
              found: cached.found,
              traktId: cached.traktId ?? nextTrakt.traktId,
              watched: cached.watched,
            };
          }
        } catch {}
      }
    }

    setTrakt(nextTrakt);
    setFavorite(!!nextTrakt.favorite);
    setWatchlist(!!nextTrakt.inWatchlist);
    setUserRating(typeof nextTrakt.rating === "number" ? nextTrakt.rating : null);
    // Al VOLVER ATRÁS a la ficha (pantalla revelada, ver screenReveal) este
    // efecto se repite con el mismo título: los modales que se dejaron
    // abiertos al navegar (p. ej. del de episodios vistos a un episodio)
    // siguen abiertos.
    if (!isScreenReveal()) {
      setTraktWatchedOpen(false);
      setTraktEpisodesOpen(false);
    }
    setEpisodeBusyKey("");
    setTraktBusy("");
    setActionStateReady(hasInitialActionState || hydratedStatus || hydratedShowWatched);

    setWatchedBySeason(nextWatchedBySeason);
    // Mantenemos loaded=true al hidratar desde caché (antes se forzaba a false).
    // Forzarlo a false desactivaba `preserveTvWatched`, así que el
    // reloadTraktStatus({ force:true }) inicial sobrescribía `trakt.watched` con
    // el valor "crudo" del item/status (false en series) y, justo después, la
    // carga de episodios lo volvía a marcar → el parpadeo
    // "marcado → desmarcado → marcado". Con loaded=true el % se muestra al
    // instante y el estado visto se PRESERVA durante la recarga; la
    // revalidación de episodios sigue corriendo en 2º plano (efecto aparte).
    setWatchedBySeasonLoaded(nextWatchedBySeasonLoaded);
    // Sincronizamos los refs YA (no esperamos al efecto de sync) para que el
    // reloadTraktStatus inicial vea watchedBySeasonLoadedRef=true y preserve el
    // estado visto aunque su respuesta llegue muy rápido.
    watchedBySeasonRef.current = nextWatchedBySeason;
    watchedBySeasonLoadedRef.current = nextWatchedBySeasonLoaded;
    setHasCachedTraktStatus(hydratedStatus);
    setHasCachedShowWatched(hydratedShowWatched);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    id,
    endpointType,
    buildInitialTraktState,
    hasInitialActionState,
    initialWatchedBySeason,
    hasInitialShowWatched,
    hasInitialTraktStatus,
    traktStatusStorageKey,
    traktShowWatchedStorageKey,
  ]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      writeCache(traktStatusStorageKey, traktStatusCacheEntry(trakt, Date.now()));
    } catch {}
  }, [trakt, traktStatusStorageKey]);

  useEffect(() => {
    if (typeof window === "undefined" || endpointType !== "tv") return;
    try {
      writeCache(
        traktShowWatchedStorageKey,
        showWatchedCacheEntry(trakt, watchedBySeason, watchedBySeasonLoaded, Date.now()),
      );
    } catch {}
    // Solo `connected` de `trakt`: el resto no cambia lo que se guarda aquí.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endpointType, watchedBySeason, watchedBySeasonLoaded, trakt?.connected, traktShowWatchedStorageKey]);

  // Recargar estado de Trakt al abrir el modal de historial con datos frescos.
  // En segundo plano: el botón ya enseña su estado y no debe pasar a «cargando».
  useEffect(() => {
    if (!traktWatchedOpen) return;
    if (endpointType === "movie") {
      void loadTraktMovieWatched({ background: true, force: true });
      return;
    }
    void reloadTraktStatus({ background: true, force: true });
  }, [traktWatchedOpen, endpointType, loadTraktMovieWatched, reloadTraktStatus]);

  const hasUsableInitialState = hasUsableInitialTraktState({
    endpointType,
    hasInitialTraktStatus,
    hasCachedTraktStatus,
    hasInitialShowWatched,
    hasCachedShowWatched,
  });

  // Carga inicial del estado de Trakt para el contenido actual
  // (visto, rating, historial, watchlist, progreso)
  useEffect(() => {
    traktBackgroundSyncAtRef.current = Date.now();
    if (endpointType === "movie") {
      void loadTraktMovieWatched({ background: hasUsableInitialState, force: true });
      return;
    }
    // force:true para obtener siempre datos frescos de Trakt en la carga inicial
    void reloadTraktStatus({ background: hasUsableInitialState, force: true });
    // Dependen de las cuatro señales (no solo de su resultado), como antes de
    // extraerlo: cada una que cambia vuelve a lanzar la carga.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    loadTraktMovieWatched,
    reloadTraktStatus,
    endpointType,
    hasInitialTraktStatus,
    hasCachedTraktStatus,
    hasInitialShowWatched,
    hasCachedShowWatched,
  ]);

  const retryShowSync = shouldRetryShowSync(endpointType, trakt, watchedBySeasonLoaded);

  useEffect(() => {
    let cancelled = false;
    const timers = [];
    let ignoreFirstPageShow = true;
    const syncNotBefore = Date.now() + (hasUsableInitialState ? 2500 : 0);

    const syncTraktState = async ({ force = false } = {}) => {
      const now = Date.now();
      if (!force && now < syncNotBefore) return;
      if (!force && now - traktBackgroundSyncAtRef.current < 2500) return;
      traktBackgroundSyncAtRef.current = now;

      if (endpointType === "movie") {
        return loadTraktMovieWatched({ background: true, force });
      }

      const latest = await reloadTraktStatus({ background: true, force });
      if (cancelled || !latest?.connected || type !== "tv") return;
      await loadTraktShowWatched();
    };

    const handleVisibility = () => {
      // Forzar recarga cuando el usuario vuelve a la pestaña
      if (document.visibilityState === "visible") void syncTraktState({ force: true });
    };
    const handlePageShow = () => {
      if (ignoreFirstPageShow) {
        ignoreFirstPageShow = false;
        return;
      }
      // Forzar recarga cuando el usuario navega de vuelta
      void syncTraktState({ force: true });
    };
    // Forzar recarga cuando el usuario enfoca la ventana
    const handleFocus = () => void syncTraktState({ force: true });

    window.addEventListener("focus", handleFocus);
    window.addEventListener("pageshow", handlePageShow);
    document.addEventListener("visibilitychange", handleVisibility);

    // Si el primer intento llegó antes de que Trakt refrescara la sesión,
    // reintentamos una o dos veces sin exigir recarga manual.
    if (retryShowSync) {
      [900, 2200].forEach((delay) => {
        timers.push(window.setTimeout(() => void syncTraktState({ force: true }), delay));
      });
    }

    return () => {
      cancelled = true;
      timers.forEach((timer) => window.clearTimeout(timer));
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("pageshow", handlePageShow);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
    // Se rehace con los mismos valores que antes de extraerlo: el estado de
    // carga, sesión y error de `trakt` y si los episodios ya están cargados.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    loadTraktMovieWatched,
    reloadTraktStatus,
    loadTraktShowWatched,
    type,
    endpointType,
    trakt.loading,
    trakt.connected,
    trakt.error,
    watchedBySeasonLoaded,
    hasInitialTraktStatus,
    hasCachedTraktStatus,
    hasInitialShowWatched,
    hasCachedShowWatched,
  ]);

  const canOpenMovieTraktModalInstantly = useMemo(() => {
    if (endpointType !== "movie") return false;
    if (!trakt?.connected) return false;
    return hasInitialTraktStatus || hasCachedTraktStatus || hasMeaningfulTraktSnapshot(trakt);
  }, [endpointType, trakt, hasInitialTraktStatus, hasCachedTraktStatus]);

  const handleOpenTraktWatched = useCallback(async () => {
    if (traktBusy) return;
    const canOpenWhileLoading = endpointType === "movie" && canOpenMovieTraktModalInstantly;
    if (trakt.loading && !canOpenWhileLoading) return;

    let connected = !!trakt.connected;
    if (!connected) {
      const latest =
        endpointType === "movie"
          ? await loadTraktMovieWatched({ force: true })
          : await reloadTraktStatus({ force: true });
      connected = !!latest?.connected;
    }

    if (!connected) {
      window.location.assign(`/login?next=/details/${type}/${id}`);
      return;
    }

    if (endpointType === "movie") {
      setTraktWatchedOpen(true);
      // Forzar recarga completa para obtener datos frescos, evitando preservación de estado antiguo
      void confirmMovieTraktStatus({ force: true });
      return;
    }

    if (endpointType === "tv") {
      if (!watchedBySeasonLoadedRef.current) {
        await loadTraktShowWatched();
      }
      setTraktEpisodesOpen(true);
    } else {
      setTraktWatchedOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    trakt.loading,
    traktBusy,
    trakt.connected,
    loadTraktMovieWatched,
    reloadTraktStatus,
    confirmMovieTraktStatus,
    canOpenMovieTraktModalInstantly,
    loadTraktShowWatched,
    type,
    id,
    endpointType,
  ]);

  return { canOpenMovieTraktModalInstantly, handleOpenTraktWatched };
}
