"use client";

// Estado de Trakt del título en la ficha (visto, reproducciones, historial y,
// si responde nuestro backend, favorito, pendiente y puntuación): la consulta
// de series (`reloadTraktStatus`), la de películas (`loadTraktMovieWatched`) y
// la confirmación de una película tras un cambio, que repite la consulta hasta
// que Trakt refleja lo esperado. El estado `trakt` sigue en la ficha, que lo
// comparte con los botones, los modales y la máquina de episodios.

import { useCallback, useEffect, useRef } from "react";
import { statusRetryDelay } from "@/lib/trakt/statusRetry";
import { traktGetItemStatus } from "@/lib/api/traktClient";
import {
  MOVIE_STATUS_CONFIRM_DELAYS,
  backendAccountStates,
  buildTraktStateFromHistory,
  classifyTraktStatusError,
  keepsPreviousTraktStatus,
  movieStatusConfirmed,
  movieTraktStatusFrom,
  preservedTraktStatus,
  traktStatusAfterError,
  tvTraktStatusFrom,
  withTimeout,
} from "@/lib/details/traktStatus";
import { useLanguage } from "@/lib/language/LanguageProvider";

export function useTraktItemStatus({
  traktType,
  id,
  endpointType,
  setTrakt,
  setFavorite,
  setWatchlist,
  setUserRating,
  setHasBackendSession,
  setActionStateReady,
  hasBackendSessionRef,
  traktResolvedIdRef,
  watchedBySeasonRef,
  watchedBySeasonLoadedRef,
}) {
  const { lang } = useLanguage();
  const traktStatusRequestIdRef = useRef(0);
  const movieWatchedRequestIdRef = useRef(0);
  // Reintento del estado del título. Un fallo transitorio dejaba los botones
  // cargando o desmarcados hasta que el usuario pulsaba uno; con esto el estado
  // acaba llegando siempre, sin intervención: un intento por petición fallida,
  // con espera creciente (ver `statusRetryDelay`), y se cancela si llega otra
  // petición más reciente. La comparten `reloadTraktStatus` (series) y
  // `loadTraktMovieWatched` (películas).
  //
  // Antes eran solo tres intentos en ~8s y SOLO en `reloadTraktStatus`: las
  // películas no reintentaban nunca, y en series una racha de 429/503 (rate
  // limit del backend al pasar por varios títulos seguidos) agotaba los tres
  // dentro de la misma ventana. En ambos casos `actionStateReady` no llegaba a
  // ponerse en true y los botones se quedaban en "cargando" para siempre.
  const traktStatusRetryRef = useRef({ id: 0, intentos: 0, timer: null });
  // Última versión de cada consulta, para reintentar desde dentro de ella sin
  // crear una dependencia circular.
  const reloadTraktStatusRef = useRef(null);
  const loadTraktMovieWatchedRef = useRef(null);

  // Respuesta buena: se cierra la serie de reintentos.
  const closeRetries = () => {
    const retry = traktStatusRetryRef.current;
    if (retry.timer) window.clearTimeout(retry.timer);
    retry.timer = null;
    retry.intentos = 0;
  };

  // Cada petición fallida continúa la serie de intentos del título; no se
  // reinicia el contador, para que una racha de fallos no encadene reintentos
  // sin fin. `isLatest` descarta el reintento si ya hay otra petición.
  const scheduleRetry = (retryKey, isLatest, rerunRef) => {
    const retry = traktStatusRetryRef.current;
    if (retry.id !== retryKey) {
      retry.id = retryKey;
      retry.intentos = (retry.intentos || 0) + 1;
    }
    if (retry.timer) window.clearTimeout(retry.timer);
    retry.timer = window.setTimeout(() => {
      retry.timer = null;
      if (!isLatest()) return;
      rerunRef.current?.({ background: true, force: true });
    }, statusRetryDelay(retry.intentos));
  };

  const applyBackendAccountStates = (json) => {
    const states = backendAccountStates(json);
    if (!states) return;
    setFavorite(states.favorite);
    setWatchlist(states.watchlist);
    if (states.rating !== undefined) setUserRating(states.rating);
    setHasBackendSession(true);
  };

  // Recarga el estado de Trakt (visto, rating, historial, watchlist) del título.
  const reloadTraktStatus = useCallback(
    async ({ background = false, force = false } = {}) => {
      const requestId = traktStatusRequestIdRef.current + 1;
      traktStatusRequestIdRef.current = requestId;
      const isLatest = () => requestId === traktStatusRequestIdRef.current;

      if (!background) {
        setTrakt((p) => ({ ...p, loading: true, error: "" }));
      }

      try {
        const json = await withTimeout(
          traktGetItemStatus({
            type: traktType,
            tmdbId: id,
            traktId: traktResolvedIdRef.current ?? undefined,
            force,
          }),
          endpointType === "movie" ? 9000 : 25000,
        );
        const normalizedJson = buildTraktStateFromHistory(json || {});
        applyBackendAccountStates(json);

        let nextState = null;
        setTrakt((prev) => {
          if (!isLatest()) {
            nextState = prev;
            return prev;
          }

          // Con force=true no se conserva el estado anterior: datos frescos.
          if (keepsPreviousTraktStatus(normalizedJson, prev, endpointType, force)) {
            nextState = preservedTraktStatus(prev, normalizedJson);
            return nextState;
          }

          // Visto se deriva de los episodios YA cargados (ref), no de
          // prev.watched: con la carga en paralelo, item/status puede resolver
          // antes de que el efecto de sync actualice prev.watched, lo que
          // revelaría el botón como "no visto" un instante.
          const watchedFromEpisodes =
            endpointType === "tv" && watchedBySeasonLoadedRef.current
              ? Object.values(watchedBySeasonRef.current || {}).some(
                  (eps) => Array.isArray(eps) && eps.length > 0,
                )
              : undefined;
          nextState = tvTraktStatusFrom(prev, normalizedJson, watchedFromEpisodes);
          return nextState;
        });
        if (isLatest()) {
          setActionStateReady(true);
          closeRetries();
        }
        return nextState;
      } catch (e) {
        // Un 401/403 aquí NO prueba que la cuenta esté desconectada: basta con
        // que el access token del backend acabara de caducar con el refresco en
        // vuelo. Tratarlo como desconexión ponía `connected: false` y los
        // botones de visionado, puntuación, favorito, pendiente y añadir a
        // lista perdían su estado (y el de reseña desaparecía) al entrar en la
        // ficha; volvía al pulsar cualquier botón, porque eso fuerza otra
        // consulta. Ver `classifyTraktStatusError`.
        const { isTransient } = classifyTraktStatusError(e);

        if (isLatest()) {
          // Un error que no se arregla reintentando: botones con el estado que
          // haya en vez de dejarlos cargando para siempre. Uno pasajero se
          // reintenta una vez por petición fallida.
          if (isTransient) scheduleRetry(requestId, isLatest, reloadTraktStatusRef);
          else setActionStateReady(true);
        }

        let nextState = null;
        setTrakt((p) => {
          if (!isLatest()) {
            nextState = p;
            return p;
          }

          // Un rechazo de autorización llega hasta aquí SOLO si la cuenta
          // está conectada de verdad: `traktGetItemStatus` consulta antes
          // /api/trakt/auth/status (la fuente autoritativa) y, si no lo
          // estuviera, devuelve `{connected:false}` sin lanzar. Así que aquí
          // se puede afirmar la conexión en vez de heredar el `false` inicial
          // del montaje, que era lo que hacía desaparecer el botón de reseña
          // (`showComments={trakt.connected}`) al entrar en la ficha.
          nextState = traktStatusAfterError(p, e, {
            background,
            connectedIfTransient: p.connected,
          });
          return nextState;
        });
        return nextState;
      }
    },
    // NOTA: usamos watchedBySeasonLoadedRef.current (no el state) a propósito.
    // Incluir watchedBySeasonLoaded aquí cambiaba la identidad de la función al
    // cargar los episodios, lo que re-ejecutaba el efecto de carga inicial y
    // disparaba un segundo reload no-background → `loading` volvía a true →
    // parpadeo en el primer acceso. Por eso NO va en las dependencias.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [traktType, id, endpointType, lang],
  );

  useEffect(() => {
    reloadTraktStatusRef.current = reloadTraktStatus;
  }, [reloadTraktStatus]);

  // Al cambiar de título (o al salir) se cancela cualquier reintento pendiente:
  // resolvería sobre una ficha que ya no está en pantalla.
  useEffect(() => {
    const retry = traktStatusRetryRef.current;
    return () => {
      if (retry.timer) {
        window.clearTimeout(retry.timer);
        retry.timer = null;
      }
      retry.id = 0;
      retry.intentos = 0;
    };
  }, [traktType, id]);

  // Películas: por aquí cargan SIEMPRE (las series pasan a `reloadTraktStatus`).
  const loadTraktMovieWatched = useCallback(
    async ({ background = false, force = false } = {}) => {
      if (endpointType !== "movie") {
        return reloadTraktStatus({ background, force });
      }

      const requestId = movieWatchedRequestIdRef.current + 1;
      movieWatchedRequestIdRef.current = requestId;
      const isLatest = () => requestId === movieWatchedRequestIdRef.current;

      if (!background) {
        setTrakt((prev) => ({ ...prev, loading: true, error: "" }));
      }

      try {
        const payload = await withTimeout(
          traktGetItemStatus({
            type: traktType,
            tmdbId: Number(id),
            traktId: traktResolvedIdRef.current ?? undefined,
            force,
          }),
          8000,
        );
        const normalizedPayload = buildTraktStateFromHistory(payload || {});
        applyBackendAccountStates(payload);

        let nextState = null;
        setTrakt((prev) => {
          if (!isLatest()) {
            nextState = prev;
            return prev;
          }

          if (keepsPreviousTraktStatus(normalizedPayload, prev, endpointType, force)) {
            nextState = preservedTraktStatus(prev, normalizedPayload);
            return nextState;
          }

          nextState = movieTraktStatusFrom(prev, normalizedPayload);
          return nextState;
        });

        if (isLatest()) {
          setActionStateReady(true);
          closeRetries();
        }
        return nextState;
      } catch (e) {
        // Ver la nota del 401/403 en `reloadTraktStatus`.
        const { isTransient } = classifyTraktStatusError(e);

        // Mismo reintento que `reloadTraktStatus` (ver `traktStatusRetryRef`).
        if (isLatest()) {
          if (isTransient) scheduleRetry(`movie:${requestId}`, isLatest, loadTraktMovieWatchedRef);
          else setActionStateReady(true);
        }

        let nextState = null;
        setTrakt((prev) => {
          if (!isLatest()) {
            nextState = prev;
            return prev;
          }

          // Igual que en `reloadTraktStatus`: un fallo transitorio no prueba
          // desconexión, y en un montaje nuevo `prev.connected` es false.
          nextState = traktStatusAfterError(prev, e, {
            background,
            connectedIfTransient: prev.connected || hasBackendSessionRef.current,
          });
          return nextState;
        });
        return nextState;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [endpointType, id, reloadTraktStatus, traktType, lang],
  );

  useEffect(() => {
    loadTraktMovieWatchedRef.current = loadTraktMovieWatched;
  }, [loadTraktMovieWatched]);

  // Tras un cambio en una película, consulta hasta que Trakt refleja lo
  // esperado (ver `movieStatusConfirmed`) o se acaban los intentos; devuelve
  // el último estado leído.
  const confirmMovieTraktStatus = useCallback(
    async ({
      expectedWatched = null,
      minHistoryEntries = null,
      expectedHistoryEntries = null,
      force = false,
      background = false,
    } = {}) => {
      if (endpointType !== "movie") {
        return reloadTraktStatus({ force });
      }

      let latest = null;
      for (let attempt = 0; attempt < MOVIE_STATUS_CONFIRM_DELAYS.length; attempt++) {
        const delay = MOVIE_STATUS_CONFIRM_DELAYS[attempt];
        if (delay > 0) {
          await new Promise((resolve) => window.setTimeout(resolve, delay));
        }

        latest = await loadTraktMovieWatched({
          background: background || attempt > 0,
          force: force && attempt === 0,
        });
        if (movieStatusConfirmed(latest, { expectedWatched, minHistoryEntries, expectedHistoryEntries })) {
          return latest;
        }
      }

      return latest;
    },
    [endpointType, loadTraktMovieWatched, reloadTraktStatus],
  );

  const confirmMovieTraktStatusInBackground = useCallback(
    (options = {}) => {
      void confirmMovieTraktStatus({ ...options, background: true }).catch((error) => {
        console.warn(
          "[DetailsClient] background Trakt status confirmation failed:",
          error?.message || error,
        );
      });
    },
    [confirmMovieTraktStatus],
  );

  return {
    reloadTraktStatus,
    loadTraktMovieWatched,
    confirmMovieTraktStatus,
    confirmMovieTraktStatusInBackground,
  };
}
