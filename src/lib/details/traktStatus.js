// src/lib/details/traktStatus.js
// Estado de Trakt de una ficha (visto, reproducciones, historial): qué respuesta
// cuenta como resuelta, cuándo conservar la anterior ante una respuesta
// degradada o vacía y cómo derivar el estado a partir del historial.

/**
 * Ejecuta una promesa con timeout. Si se excede el tiempo, rechaza con error de timeout.
 * @param {Promise} promise - Promesa a ejecutar
 * @param {number} timeoutMs - Tiempo máximo en milisegundos
 * @returns {Promise} - Promesa con timeout
 */
export function withTimeout(promise, timeoutMs) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Timeout")), timeoutMs),
    ),
  ]);
}

export function hasResolvedTraktBootstrap(value) {
  if (!value || typeof value.connected !== "boolean") return false;
  if (value.connected === false) return true;
  return !value.error;
}

export function hasMeaningfulTraktSnapshot(value) {
  if (!value || typeof value !== "object") return false;

  return (
    !!value.found ||
    !!value.watched ||
    Number(value.plays || 0) > 0 ||
    !!value.lastWatchedAt ||
    (Array.isArray(value.history) && value.history.length > 0)
  );
}

export function isDegradedTraktPayload(value) {
  if (!value || typeof value !== "object") return false;
  return value.degraded === true || (!!value.error && value.found !== true);
}

export function shouldPreservePreviousTraktStatus(nextValue, prevValue) {
  if (!isDegradedTraktPayload(nextValue)) return false;
  if (nextValue.connected === false) return false;
  return hasMeaningfulTraktSnapshot(prevValue);
}

export function normalizeTraktHistoryEntries(history = []) {
  const arr = Array.isArray(history) ? history : [];
  return arr
    .map((entry) => {
      const id = entry?.id ?? entry?.historyId ?? entry?.history_id ?? null;
      const watchedAt =
        entry?.watched_at ?? entry?.watchedAt ?? entry?.watchedAtIso ?? null;
      if (!id || !watchedAt) return null;
      return {
        ...entry,
        id,
        watched_at: watchedAt,
        watchedAt,
      };
    })
    .filter(Boolean)
    .sort((a, b) => {
      const ta = new Date(a?.watched_at || 0).getTime();
      const tb = new Date(b?.watched_at || 0).getTime();
      return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
    });
}

export function buildTraktStateFromHistory(value) {
  const history = normalizeTraktHistoryEntries(value?.history);
  const historyCount = history.length;
  const hasHistory = historyCount > 0;
  const basePlays = Math.max(0, Number(value?.plays || 0));
  const nextPlays = hasHistory ? Math.max(basePlays, historyCount) : basePlays;
  const nextLastWatchedAt = hasHistory
    ? history[0]?.watched_at || null
    : nextPlays > 0
      ? value?.lastWatchedAt || null
      : null;
  const nextWatched = hasHistory || nextPlays > 0;

  return {
    ...value,
    history,
    watched: nextWatched,
    plays: nextPlays,
    lastWatchedAt: nextLastWatchedAt,
  };
}

export function isPossiblyStaleEmptyMovieTraktStatus(
  nextValue,
  prevValue,
  endpointType,
) {
  if (endpointType !== "movie") return false;
  if (!nextValue || !prevValue) return false;
  if (!nextValue.connected || !nextValue.found) return false;
  if (nextValue.watched || Number(nextValue.plays || 0) > 0) return false;
  if (Array.isArray(nextValue.history) && nextValue.history.length > 0)
    return false;
  if (nextValue.lastWatchedAt) return false;
  return hasMeaningfulTraktSnapshot(prevValue);
}
