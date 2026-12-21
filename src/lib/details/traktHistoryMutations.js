// Cambios optimistas del estado de Trakt de la ficha al tocar el historial:
// marcar o quitar visto, añadir, cambiar de fecha o borrar un visionado. La
// ficha pinta el resultado al instante y después confirma con Trakt (ver
// `useTraktHistoryActions`). Todo pasa por `buildTraktStateFromHistory`, que
// ordena el historial y recalcula visto, reproducciones y último visionado.

import { buildTraktStateFromHistory, normalizeTraktHistoryEntries } from "./traktStatus.js";

const historyOf = (state) => (Array.isArray(state?.history) ? state.history : []);

// Un visionado añadido a mano se guarda a mediodía UTC del día elegido.
export const optimisticPlayIso = (yyyyMmDd) => `${yyyyMmDd}T12:00:00.000Z`;

// Id del visionado que devuelve Trakt al crearlo o cambiarlo.
export const pickMutationHistoryId = (payload, fallback = null) => {
  if (payload?.historyId != null) return payload.historyId;
  if (payload?.id != null) return payload.id;
  if (Array.isArray(payload?.ids) && payload.ids[0] != null) return payload.ids[0];
  if (Array.isArray(payload?.result?.ids) && payload.result.ids[0] != null) {
    return payload.result.ids[0];
  }
  return fallback;
};

// Marcar visto añade un visionado provisional; quitarlo vacía el historial.
export const traktStateAfterToggle = (prev, watched, { nowIso, tempId }) => {
  const history = watched
    ? normalizeTraktHistoryEntries([{ id: tempId, watched_at: nowIso }, ...historyOf(prev)])
    : [];
  return buildTraktStateFromHistory({
    ...prev,
    watched,
    lastWatchedAt: watched ? nowIso : null,
    plays: watched ? history.length : 0,
    history,
  });
};

// Un visionado nuevo (a mano o al terminar «Continuar viendo»).
export const traktStateWithPlay = (prev, { id, watchedAt, plays }) =>
  buildTraktStateFromHistory({
    ...prev,
    watched: true,
    plays,
    lastWatchedAt: watchedAt,
    history: [{ id, watched_at: watchedAt }, ...historyOf(prev)],
  });

// Una entrada de «Continuar viendo» dada por vista: `historyItem` es el
// visionado que ha creado el servidor.
export const traktStateWithCompletedProgress = (prev, historyItem) =>
  traktStateWithPlay(prev, {
    id: historyItem?.id ?? `temp-${Date.now()}`,
    watchedAt: historyItem?.watchedAt || new Date().toISOString(),
    plays: Math.max(Number(prev?.plays || 0), historyOf(prev).length) + 1,
  });

// Un visionado que cambia de fecha (Trakt puede darle otro id).
export const traktStateWithUpdatedPlay = (prev, { historyId, nextHistoryId, watchedAt, plays }) =>
  buildTraktStateFromHistory({
    ...prev,
    plays,
    history: normalizeTraktHistoryEntries(prev?.history).map((entry) =>
      String(entry.id) === String(historyId)
        ? { ...entry, id: nextHistoryId, watched_at: watchedAt, watchedAt }
        : entry,
    ),
  });

// Un visionado borrado.
export const traktStateWithoutPlay = (prev, { historyId, plays }) =>
  buildTraktStateFromHistory({
    ...prev,
    plays,
    history: normalizeTraktHistoryEntries(prev?.history).filter(
      (entry) => String(entry.id) !== String(historyId),
    ),
  });
