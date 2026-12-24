// src/lib/details/soundtrack.js
// Soundtrack de la ficha: cálculos puros (consulta, clave y parámetros de
// /api/soundtrack, mensaje cuando no hay pistas y la valoración 👍/👎). El
// hook que los usa vive en src/components/details/hooks/useSoundtrack.js.

import {
  SOUNDTRACK_EXCLUDE_PARAM,
  trackCollectionKeys,
} from "../soundtrack/soundtrackFeedback.js";
import { tr } from "../language/activeLanguage.js";

// Debe coincidir con CACHE_VERSION de src/app/api/soundtrack/route.js.
export const SOUNDTRACK_ALGORITHM_VERSION = "soundtrack-ranking-v47";
export const EMPTY_SOUNDTRACK_TRACKS = [];

// Oculto o sin título: sin consulta no hay botón, ni sección, ni carga.
export function soundtrackSearchQuery({ title, yearIso, endpointType, hidden }) {
  if (!title || hidden) return "";
  return [title, yearIso, endpointType === "tv" ? "series soundtrack" : "movie soundtrack"]
    .filter(Boolean)
    .join(" ");
}

export function spotifySearchUrl(query) {
  return query ? `https://open.spotify.com/search/${encodeURIComponent(query)}` : "";
}

export function soundtrackRequestKey({ endpointType, id, title, originalTitle, yearIso, excludeKey }) {
  return [
    SOUNDTRACK_ALGORITHM_VERSION,
    endpointType,
    id,
    title,
    originalTitle,
    yearIso,
    excludeKey && `x:${excludeKey}`,
  ]
    .filter(Boolean)
    .join("|");
}

export function soundtrackRequestParams({ title, endpointType, originalTitle, yearIso, id, excludeKey }) {
  const params = new URLSearchParams({
    title,
    type: endpointType,
    country: "ES",
    algorithm: SOUNDTRACK_ALGORITHM_VERSION,
  });
  if (originalTitle && originalTitle !== title) params.set("originalTitle", originalTitle);
  if (yearIso) params.set("year", yearIso);
  if (id) params.set("tmdbId", String(id));
  if (excludeKey) params.set(SOUNDTRACK_EXCLUDE_PARAM, excludeKey);
  return params.toString();
}

// Pistas de la respuesta y, si no hay, por qué.
export function soundtrackResult(payload, { excludeKey } = {}) {
  const tracks = Array.isArray(payload?.tracks) ? payload.tracks : [];
  if (tracks.length) return { tracks, error: "" };
  const spotifyConfigured = Boolean(payload?.spotifyConfigured);
  const spotifyActive = payload?.spotifyActive !== false;
  const spotifyRateLimited = Boolean(payload?.spotifyRateLimited);
  const retryAfterSecs = Number(payload?.spotifyRetryAfter || 0);
  let error;
  if (excludeKey) error = tr("No quedan más alternativas para este soundtrack.");
  else if (!spotifyConfigured) error = tr("Spotify no está configurado en el servidor.");
  else if (spotifyRateLimited) {
    error =
      retryAfterSecs > 3600
        ? tr("Límite de Spotify alcanzado. Disponible en aprox. {value}h.", { value: Math.ceil(retryAfterSecs / 3600) })
        : retryAfterSecs > 60
          ? tr("Límite de Spotify alcanzado. Disponible en aprox. {value} min.", { value: Math.ceil(retryAfterSecs / 60) })
          : tr("Spotify ha limitado temporalmente las búsquedas. Reinténtalo en breve.");
  } else if (spotifyActive) error = tr("No se encontraron canciones de Spotify para este título.");
  else error = tr("Spotify está configurado, pero no se pudo autenticar con la API.");
  return { tracks, error };
}

// Acciones del reproductor que piden otro soundtrack (cambian los descartes).
export const SOUNDTRACK_REFETCH_ACTIONS = new Set(["dislike", "undo", "reset"]);

// Valoración siguiente tras una acción del reproductor; null = no cambia.
export function nextSoundtrackFeedback(current, action, tracks) {
  if (action === "confirm") {
    // Pulsar otra vez deja el soundtrack sin valorar.
    return { ...current, status: current.status === "confirmed" ? null : "confirmed" };
  }
  if (action === "dislike") {
    // Apila un rechazo con las colecciones de las que sale el resultado
    // actual; al cambiar los descartes, el hook pide otro.
    const rejected = trackCollectionKeys(tracks).filter((key) => !current.excluded.includes(key));
    if (!rejected.length) return null;
    return { rejections: [...current.rejections, rejected], status: null };
  }
  if (action === "undo") {
    // Revertir: quita el último rechazo y vuelve EXACTAMENTE al soundtrack
    // anterior (es la misma búsqueda de antes y suele estar en caché).
    if (!current.rejections.length) return null;
    return { rejections: current.rejections.slice(0, -1), status: null };
  }
  if (action === "reset") return { rejections: [], status: null };
  if (action === "hide") return { ...current, status: "hidden" };
  return null;
}
