"use client";

// Acciones del historial de Trakt en la ficha: marcar o quitar visto, añadir,
// cambiar de fecha o borrar un visionado, apuntar el que llega al terminar
// «Continuar viendo» y poner la puntuación. Cada una pinta el cambio al
// instante (ver `traktHistoryMutations`), vacía la caché de la consulta del
// título y deja que `confirmMovieTraktStatusInBackground` lo confirme con
// Trakt. El estado `trakt` y la acción en curso (`traktBusy`) siguen en la
// ficha, que los comparte con los botones, los modales y la máquina de
// episodios.

import {
  invalidateTraktGetCache,
  traktAddWatchPlay,
  traktRemoveWatchPlay,
  traktSetRating,
  traktSetWatched,
  traktUpdateWatchPlay,
} from "@/lib/api/traktClient";
import { normalizeTraktHistoryEntries } from "@/lib/details/traktStatus";
import {
  optimisticPlayIso,
  pickMutationHistoryId,
  traktStateAfterToggle,
  traktStateWithPlay,
  traktStateWithUpdatedPlay,
  traktStateWithoutPlay,
} from "@/lib/details/traktHistoryMutations";

export function useTraktHistoryActions({
  trakt,
  setTrakt,
  traktBusy,
  setTraktBusy,
  traktType,
  id,
  title,
  posterPath,
  traktResolvedIdRef,
  confirmMovieTraktStatusInBackground,
  setInProgressPct,
}) {
  const invalidateCache = () =>
    invalidateTraktGetCache({
      tmdbId: id,
      traktId: traktResolvedIdRef.current ?? undefined,
    });

  const historyLength = () => normalizeTraktHistoryEntries(trakt.history).length;

  // Ejecuta una acción del historial con `traktBusy` puesto. La confirmación
  // se lanza ya sin él, para que los botones respondan mientras Trakt contesta.
  const runHistoryAction = async (busy, action) => {
    if (!trakt.connected || traktBusy) return;
    setTraktBusy(busy);
    try {
      const expected = await action();
      setTraktBusy("");
      confirmMovieTraktStatusInBackground(expected);
    } finally {
      setTraktBusy("");
    }
  };

  // Alterna el estado de "visto" del contenido completo en Trakt
  const toggleTraktWatched = () =>
    runHistoryAction("watched", async () => {
      const next = !trakt.watched;
      await traktSetWatched({ type: traktType, tmdbId: id, watched: next, title, posterPath });
      invalidateCache();
      setTrakt((prev) =>
        traktStateAfterToggle(prev, next, {
          nowIso: new Date().toISOString(),
          tempId: `temp-${Date.now()}`,
        }),
      );
      return { expectedWatched: next, expectedHistoryEntries: next ? 1 : 0 };
    });

  // Agrega un nuevo visionado (play) con fecha especifica al historial de Trakt
  const handleTraktAddPlay = (yyyyMmDd) =>
    runHistoryAction("history", async () => {
      const watchedAt = optimisticPlayIso(yyyyMmDd);
      const plays = historyLength() + 1;
      const result = await traktAddWatchPlay({
        type: traktType,
        tmdbId: id,
        watchedAt: yyyyMmDd,
        title,
        posterPath,
      });
      const playId = pickMutationHistoryId(result, `temp-${Date.now()}`);
      invalidateCache();
      setTrakt((prev) => traktStateWithPlay(prev, { id: playId, watchedAt, plays }));
      return { expectedWatched: true, expectedHistoryEntries: plays };
    });

  // La entrada de "Continuar viendo" se gestionó desde el modal de historial:
  // fuera el indicador de progreso y, si se dio por vista, el visionado nuevo
  // entra en el historial igual que al añadirlo a mano.
  const handleMovieProgressChange = (event) => {
    setInProgressPct(null);
    if (event?.type !== "completed") return;
    const watchedAt = event.historyItem?.watchedAt || new Date().toISOString();
    const plays = historyLength() + 1;
    invalidateCache();
    setTrakt((prev) =>
      traktStateWithPlay(prev, {
        id: event.historyItem?.id ?? `temp-${Date.now()}`,
        watchedAt,
        plays,
      }),
    );
    confirmMovieTraktStatusInBackground({ expectedWatched: true, expectedHistoryEntries: plays });
  };

  // Actualiza la fecha de un visionado existente en el historial de Trakt
  const handleTraktUpdatePlay = (historyId, yyyyMmDd) =>
    runHistoryAction("history", async () => {
      const watchedAt = optimisticPlayIso(yyyyMmDd);
      const plays = historyLength();
      const result = await traktUpdateWatchPlay({
        type: traktType,
        tmdbId: id,
        historyId,
        watchedAt: yyyyMmDd,
        title,
        posterPath,
      });
      const nextHistoryId = pickMutationHistoryId(result, historyId);
      invalidateCache();
      setTrakt((prev) => traktStateWithUpdatedPlay(prev, { historyId, nextHistoryId, watchedAt, plays }));
      return { expectedWatched: true, expectedHistoryEntries: Math.max(1, plays) };
    });

  // Elimina un visionado del historial de Trakt por su historyId
  const handleTraktRemovePlay = (historyId) =>
    runHistoryAction("history", async () => {
      const plays = Math.max(0, historyLength() - 1);
      await traktRemoveWatchPlay({ historyId });
      invalidateCache();
      setTrakt((prev) => traktStateWithoutPlay(prev, { historyId, plays }));
      return { expectedWatched: plays > 0, expectedHistoryEntries: plays };
    });

  // Establece o elimina la puntuacion del usuario en Trakt de forma segura
  const setTraktRatingSafe = async (valueOrNull) => {
    if (!trakt.connected || traktBusy) return;
    setTraktBusy("rating");
    try {
      await traktSetRating({
        type: traktType, // 'movie' | 'show'
        ids: {
          tmdb: Number(id),
          ...(trakt.traktId != null ? { trakt: Number(trakt.traktId) } : {}),
        },
        tmdbId: Number(id),
        traktId: trakt.traktId != null ? Number(trakt.traktId) : undefined,
        rating: valueOrNull, // puede ser number o null
      });
      setTrakt((p) => ({
        ...p,
        rating: valueOrNull == null ? null : Number(valueOrNull),
      }));
    } finally {
      setTraktBusy("");
    }
  };

  return {
    toggleTraktWatched,
    handleTraktAddPlay,
    handleMovieProgressChange,
    handleTraktUpdatePlay,
    handleTraktRemovePlay,
    setTraktRatingSafe,
  };
}
