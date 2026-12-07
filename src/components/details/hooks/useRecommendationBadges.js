"use client";

// Indicadores de las tarjetas de Recomendaciones y Colección. El estado del
// usuario en la app lo dan sus estados de espectador (`viewerStates`); con una
// sesión de TMDb, el favorito, el pendiente y la puntuación de cada tarjeta se
// piden al pasar por ella. La nota de IMDb no viene en el payload ligero de
// recomendaciones: se resuelve al interesarse por una tarjeta y se adelanta
// para las que están en Pendientes. Ambos mapas se conservan en la instantánea
// de vuelta atrás y se vacían al cambiar de ficha.

import { useCallback, useEffect, useRef, useState } from "react";
import { restoredValue, useRestorableEffect } from "@/lib/details/detailsBackSnapshot";
import { getExternalIds, getMediaAccountStates } from "@/lib/api/tmdb";
import { fetchImdbRatingByImdb } from "@/lib/api/imdbRatings";
import { titleStateKey } from "@/components/social/useViewerTitleStates";
import {
  EMPTY_REC_ACCOUNT_STATE,
  imdbRatingFrom,
  recAccountStateFrom,
  recKey,
  recMediaType,
  recsToPrefetchImdb,
} from "@/lib/details/recommendationBadges";

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

export function useRecommendationBadges({
  backSnapshot,
  type,
  id,
  session,
  account,
  recommendations,
  recommendationViewerStates,
}) {
  // Estados de cuenta: respaldo para sesiones TMDb.
  const [recAccountStates, setRecAccountStates] = useState(() => restoredValue(backSnapshot, "recAccountStates", {}));
  const recAccountStatesRef = useRef({});
  const recAccountStateInFlightRef = useRef(new Set());
  const [recImdbRatings, setRecImdbRatings] = useState(() => restoredValue(backSnapshot, "recImdbRatings", {}));
  const recImdbRatingsRef = useRef({});
  const recImdbRatingInFlightRef = useRef(new Set());
  const recImdbRequestScopeRef = useRef(0);

  useEffect(() => {
    recAccountStatesRef.current = recAccountStates;
  }, [recAccountStates]);

  useEffect(() => {
    recImdbRatingsRef.current = recImdbRatings;
  }, [recImdbRatings]);

  useRestorableEffect(backSnapshot, "recStatesReset", () => {
    // reset al cambiar de item
    setRecAccountStates({});
    recAccountStatesRef.current = {};
    recAccountStateInFlightRef.current = new Set();
    setRecImdbRatings({});
    recImdbRatingsRef.current = {};
    recImdbRatingInFlightRef.current = new Set();
    recImdbRequestScopeRef.current += 1;
  }, [id, type]);

  const prefetchRecAccountState = useCallback(
    async (rec) => {
      if (!rec?.id) return;
      if (!session || !account?.id) return;
      if (session === "showverse") return;

      const mediaType = recMediaType(rec, type);
      const key = recKey(mediaType, rec.id);
      if (recAccountStatesRef.current[key]) return;
      if (recAccountStateInFlightRef.current.has(key)) return;

      recAccountStateInFlightRef.current.add(key);
      try {
        const st = await getMediaAccountStates(mediaType, rec.id, session);
        setRecAccountStates((prev) => ({ ...prev, [key]: recAccountStateFrom(st) }));
      } catch {
        setRecAccountStates((prev) => ({ ...prev, [key]: { ...EMPTY_REC_ACCOUNT_STATE } }));
      } finally {
        recAccountStateInFlightRef.current.delete(key);
      }
    },
    [account?.id, session, type],
  );

  // Se memoriza por ficha durante la visita para no repetir ni el lookup
  // externo ni la consulta de puntuación al volver a pasar por la tarjeta.
  const prefetchRecImdbRating = useCallback(async (rec, mediaType) => {
    if (!rec?.id || (mediaType !== "movie" && mediaType !== "tv")) return;

    const key = recKey(mediaType, rec.id);
    if (hasOwn(recImdbRatingsRef.current, key)) return;
    const inFlight = recImdbRatingInFlightRef.current;
    if (inFlight.has(key)) return;

    const requestScope = recImdbRequestScopeRef.current;
    const store = (rating) => {
      if (requestScope !== recImdbRequestScopeRef.current) return;
      recImdbRatingsRef.current = { ...recImdbRatingsRef.current, [key]: rating };
      setRecImdbRatings((current) => ({ ...current, [key]: rating }));
    };
    inFlight.add(key);
    try {
      const externalIds = rec?.imdb_id || rec?.imdbId
        ? null
        : await getExternalIds(mediaType, rec.id);
      const imdbId = rec?.imdb_id || rec?.imdbId || externalIds?.imdb_id || null;
      const payload = await fetchImdbRatingByImdb(imdbId, { timeoutMs: 5_000 });
      store(imdbRatingFrom(payload));
    } catch {
      store(null);
    } finally {
      inFlight.delete(key);
    }
  }, []);

  // En cuanto se sabe que una recomendación está en Pendientes se adelanta su
  // IMDb en segundo plano: así el indicador aparece completo en el primer
  // hover. Cubre también los estados TMDb que llegan tras el primer paso.
  useEffect(() => {
    for (const { rec, mediaType } of recsToPrefetchImdb(
      recommendations,
      type,
      recommendationViewerStates,
      recAccountStates,
      titleStateKey,
    )) {
      void prefetchRecImdbRating(rec, mediaType);
    }
  }, [recommendations, recAccountStates, recommendationViewerStates, prefetchRecImdbRating, type]);

  return { recAccountStates, recImdbRatings, prefetchRecAccountState, prefetchRecImdbRating };
}
