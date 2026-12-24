import { tr } from "../language/activeLanguage.js";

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

// --- Respuesta de la consulta de estado del título (item/status) ---
// Lo comparten `reloadTraktStatus` (series) y `loadTraktMovieWatched`
// (películas) en DetailsClient.

// Si la respuesta nueva no debe pisar el estado que ya hay: degradada o vacía
// cuando antes había datos. Con `force` siempre manda la respuesta.
export function keepsPreviousTraktStatus(nextValue, prevValue, endpointType, force) {
  if (force) return false;
  return (
    shouldPreservePreviousTraktStatus(nextValue, prevValue) ||
    isPossiblyStaleEmptyMovieTraktStatus(nextValue, prevValue, endpointType)
  );
}

// Estado conservado: deja de cargar y confirma la conexión, y solo toma de la
// respuesta el id y la URL de Trakt.
export function preservedTraktStatus(prev, next) {
  return {
    ...prev,
    loading: false,
    connected: true,
    traktId: next.traktId ?? prev.traktId ?? null,
    traktUrl: next.traktUrl || prev.traktUrl || null,
    error: "",
  };
}

// Estado de una serie a partir de la respuesta. `watchedFromEpisodes` (si no
// es undefined) sustituye a `watched` cuando los episodios ya están cargados.
export function tvTraktStatusFrom(prev, next, watchedFromEpisodes) {
  return {
    ...prev,
    loading: false,
    connected: !!next.connected,
    found: !!next.found,
    traktId: next.traktId ?? null,
    traktUrl: next.traktUrl || prev.traktUrl || null,
    watched: watchedFromEpisodes === undefined ? !!next.watched : watchedFromEpisodes,
    plays: Number(next.plays || 0),
    lastWatchedAt: next.lastWatchedAt || null,
    rating: typeof next.rating === "number" ? next.rating : null,
    favorite: !!next.favorite,
    inWatchlist: !!next.inWatchlist,
    progress: next.progress || null,
    history: next.history,
    error: "",
  };
}

// Estado de una película a partir de la respuesta: sin `connected: false`
// explícito se da por conectada, y la puntuación y el id anteriores se
// conservan si la respuesta no los trae.
export function movieTraktStatusFrom(prev, next) {
  return {
    ...prev,
    loading: false,
    connected: next?.connected !== false,
    found: !!next?.found,
    traktId: next?.traktId ?? prev.traktId ?? null,
    traktUrl: next?.traktUrl || prev.traktUrl || null,
    watched: !!next?.watched,
    plays: Number(next?.plays || 0),
    lastWatchedAt: next?.lastWatchedAt || null,
    rating: typeof next?.rating === "number" ? next.rating : prev.rating,
    favorite: !!next?.favorite,
    inWatchlist: !!next?.inWatchlist,
    history: Array.isArray(next?.history) ? next.history : [],
    error: "",
  };
}

// Clase de fallo de la consulta. Un 401/403 cuenta como pasajero: puede ser el
// token del backend caducando con el refresco en vuelo, no una desconexión
// (esa la marca /api/trakt/auth/status, que es la fuente autoritativa).
export function classifyTraktStatusError(e) {
  const message = e?.message || "";
  const isTimeout = message === "Timeout";
  const isRateLimit = /rate limit|temporalmente no disponible/i.test(message);
  const isAuthRejection =
    typeof e?.status === "number" && (e.status === 401 || e.status === 403);
  const isTransient =
    e?.code === "TRAKT_TRANSIENT" ||
    isTimeout ||
    isRateLimit ||
    isAuthRejection ||
    // HTTP 5xx (gateway timeout, arranques en frío, etc.)
    (typeof e?.status === "number" && e.status >= 500) ||
    /aborted|fetch|network|server error|HTTP 5/i.test(message);
  return { isRateLimit, isAuthRejection, isTransient };
}

// Estado tras un fallo. Un rechazo de autorización llega hasta aquí solo con
// la cuenta conectada de verdad, así que se afirma la conexión; un fallo
// pasajero deja `connectedIfTransient`; cualquier otro, desconectada. En
// segundo plano no se muestra error.
export function traktStatusAfterError(prev, e, { background, connectedIfTransient }) {
  const { isRateLimit, isAuthRejection, isTransient } = classifyTraktStatusError(e);
  return {
    ...prev,
    loading: false,
    connected: isAuthRejection ? true : isTransient ? connectedIfTransient : false,
    error: background
      ? prev.error
      : isTransient
        ? ""
        : isRateLimit
          ? tr("Trakt: límite de peticiones alcanzado")
          : e?.message || tr("Error recargando Trakt"),
  };
}

// Cuentas propias que trae /api/trakt/item/status cuando responde nuestro
// backend (favorito, pendiente y puntuación). null si respondió Trakt.
// `rating` se queda en undefined cuando no viene: así no se borra la actual.
export function backendAccountStates(json) {
  if (json?.source !== "backend") return null;
  return {
    favorite: !!json.favorite,
    watchlist: !!json.watchlist || !!json.inWatchlist,
    rating: json.rating,
  };
}

// Esperas entre consultas al confirmar el estado de una película tras un
// cambio (Trakt tarda en reflejar un visionado nuevo).
export const MOVIE_STATUS_CONFIRM_DELAYS = [0, 800, 1800, 3200];

// ¿El estado leído ya refleja lo esperado? Sin `expectedWatched` basta con una
// respuesta con algo que enseñar (o que diga que no hay nada); con él, el visto
// tiene que coincidir. En ambos casos el historial debe tener las entradas
// pedidas: exactas (`expectedHistoryEntries`) o como mínimo (`minHistoryEntries`).
export function movieStatusConfirmed(
  latest,
  { expectedWatched = null, minHistoryEntries = null, expectedHistoryEntries = null } = {},
) {
  const history = normalizeTraktHistoryEntries(latest?.history);
  const watched = !!latest?.watched || history.length > 0 || Number(latest?.plays || 0) > 0;
  const hasExpectedHistory =
    expectedHistoryEntries != null
      ? history.length === expectedHistoryEntries
      : minHistoryEntries == null || history.length >= minHistoryEntries;

  if (expectedWatched == null) {
    const meaningful =
      watched || !!latest?.lastWatchedAt || latest?.found === false || latest?.connected === false;
    return hasExpectedHistory && meaningful;
  }
  return expectedWatched === watched && hasExpectedHistory;
}
