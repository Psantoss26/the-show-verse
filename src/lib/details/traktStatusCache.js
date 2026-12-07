// Copia local (localStorage) del estado de Trakt de la ficha. Al entrar en un
// título se pinta lo último que se supo de él mientras Trakt contesta, y cada
// cambio se guarda para la próxima visita. Funciones puras: el hook
// `useTraktStatusSync` lee y escribe el almacenamiento con ellas.

import { buildTraktStateFromHistory } from "./traktStatus.js";

// Estado de Trakt guardado aplicado sobre el inicial. Sin `connected` booleano
// la copia no es de fiar y se ignora (null).
export function traktStateFromCache(base, cached) {
  if (!cached || typeof cached.connected !== "boolean") return null;
  const normalized = buildTraktStateFromHistory({
    watched: !!cached.watched,
    plays: Number(cached.plays || 0),
    lastWatchedAt: cached.lastWatchedAt || null,
    history: Array.isArray(cached.history) ? cached.history : [],
  });
  return {
    ...base,
    loading: false,
    connected: !!cached.connected,
    found: !!cached.found,
    traktId: cached.traktId ?? null,
    traktUrl: cached.traktUrl || null,
    watched: !!normalized.watched,
    plays: Number(normalized.plays || 0),
    lastWatchedAt: normalized.lastWatchedAt || null,
    rating: typeof cached.rating === "number" ? cached.rating : null,
    favorite: !!cached.favorite,
    inWatchlist: !!cached.inWatchlist,
    progress: cached.progress || null,
    history: normalized.history,
    error: "",
  };
}

// Episodios vistos guardados de una serie. Sin `connected`/`found` se da por
// conectado (copias antiguas); visto si hay al menos un episodio.
export function showWatchedFromCache(cached) {
  const watchedBySeason = cached?.watchedBySeason;
  if (!watchedBySeason || typeof watchedBySeason !== "object" || Array.isArray(watchedBySeason)) {
    return null;
  }
  return {
    watchedBySeason,
    connected: typeof cached.connected === "boolean" ? cached.connected : true,
    found: typeof cached.found === "boolean" ? cached.found : true,
    traktId: cached.traktId,
    watched: Object.values(watchedBySeason).some(
      (episodes) => Array.isArray(episodes) && episodes.length > 0,
    ),
  };
}

// Qué hacer con la copia del estado: guardarla si hay sesión, borrarla si ya
// se sabe que no la hay, o dejarla mientras carga.
export function traktStatusCacheEntry(trakt, now) {
  if (trakt?.connected) {
    return {
      action: "set",
      value: {
        connected: !!trakt.connected,
        found: !!trakt.found,
        traktId: trakt.traktId ?? null,
        traktUrl: trakt.traktUrl || null,
        updatedAt: now,
        watched: !!trakt.watched,
        plays: Number(trakt.plays || 0),
        lastWatchedAt: trakt.lastWatchedAt || null,
        rating: typeof trakt.rating === "number" ? trakt.rating : null,
        favorite: !!trakt.favorite,
        inWatchlist: !!trakt.inWatchlist,
        progress: trakt.progress || null,
        history: Array.isArray(trakt.history) ? trakt.history : [],
      },
    };
  }
  if (trakt?.loading === false) return { action: "remove" };
  return { action: "keep" };
}

// Igual para los episodios vistos: solo cuando ya están cargados.
export function showWatchedCacheEntry(trakt, watchedBySeason, loaded, now) {
  if (!loaded) return { action: "keep" };
  if (!trakt?.connected) return { action: "remove" };
  return {
    action: "set",
    value: {
      connected: !!trakt.connected,
      found: !!trakt.found,
      traktId: trakt.traktId ?? null,
      updatedAt: now,
      watchedBySeason: watchedBySeason && typeof watchedBySeason === "object" ? watchedBySeason : {},
    },
  };
}

// Hay algo que pintar ya (del servidor o de la copia), así que la primera
// carga puede ir en segundo plano y el resto de sincronizaciones esperar.
export function hasUsableInitialTraktState({
  endpointType,
  hasInitialTraktStatus,
  hasCachedTraktStatus,
  hasInitialShowWatched,
  hasCachedShowWatched,
}) {
  return (
    !!hasInitialTraktStatus ||
    !!hasCachedTraktStatus ||
    (endpointType === "tv" && (!!hasInitialShowWatched || !!hasCachedShowWatched))
  );
}

// En series se reintenta si el primer intento llegó antes de que Trakt
// refrescara la sesión: sigue cargando, aún sin sesión ni error, o con sesión
// pero sin episodios.
export function shouldRetryShowSync(endpointType, trakt, loaded) {
  if (endpointType !== "tv") return false;
  return !!(trakt?.loading || (!trakt?.connected && !trakt?.error) || (trakt?.connected && !loaded));
}
