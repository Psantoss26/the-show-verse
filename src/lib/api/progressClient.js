// Cliente del progreso de reproducción local (capturado desde las plataformas de
// streaming por la extensión del navegador y la app Android). Alimenta la fila
// "Continuar viendo" junto con el progreso de Trakt.

import { notifyContinueWatchingRemoved } from "../userLists/optimisticListCache.js";
import { tr } from "../language/activeLanguage.js";

/**
 * Devuelve el contenido en curso del usuario (películas y episodios) tal cual lo
 * expone el backend: filas de watch_progress. Nunca lanza (devuelve [] si falla).
 * @returns {Promise<Array<{id:string,tmdbId:number,mediaType:string,season:number|null,episode:number|null,positionSeconds:number,runtimeSeconds:number,percent:number,platform:string|null,title:string|null,posterPath:string|null,updatedAt:string}>>}
 */
/**
 * Progreso local ("Continuar viendo").
 *
 * `throwOnError` distingue DOS COSAS QUE NO SON LA MISMA: "el servidor dice que
 * no tienes nada" y "no he podido preguntar". Por defecto sigue devolviendo `[]`
 * ante cualquier fallo, que es lo que esperan los consumidores que solo quieren
 * un dato de adorno (el % de una ficha, una fila del dashboard).
 *
 * Quien PINTA la lista entera debe pedir `throwOnError: true`: para esa página
 * un `[]` inventado por un fallo de red significa vaciar la pantalla y, peor,
 * guardar ese vacío en su caché — con lo que el error sobrevive a la navegación.
 */
export async function getLocalInProgress({ throwOnError = false } = {}) {
  try {
    const res = await fetch("/api/progress", {
      cache: "no-store",
      credentials: "include",
    });
    if (!res.ok) {
      if (throwOnError) {
        throw new Error(`Progreso local HTTP ${res.status}`);
      }
      return [];
    }
    const json = await res.json().catch(() => null);
    return Array.isArray(json?.results) ? json.results : [];
  } catch (error) {
    if (throwOnError) throw error;
    return [];
  }
}

// Caché de la página "Continuar viendo" (pintado instantáneo; la escribe
// ContinueWatchingClient). Quien quite una entrada desde otro sitio la poda aquí
// para que la página no la vuelva a pintar antes de recargar.
export const CONTINUE_WATCHING_CACHE_KEY = "showverse:continue-watching:page:v2";

/** Quita una entrada (por id de watch_progress) de la caché de "Continuar viendo". */
function forgetContinueWatchingEntry(progressId) {
  if (typeof window === "undefined" || !progressId) return;
  try {
    const raw = window.localStorage.getItem(CONTINUE_WATCHING_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    const items = (Array.isArray(parsed?.items) ? parsed.items : [])
      .filter((item) => String(item?.progressId) !== String(progressId));
    if (items.length) {
      window.localStorage.setItem(CONTINUE_WATCHING_CACHE_KEY, JSON.stringify({ ...parsed, items }));
    } else {
      window.localStorage.removeItem(CONTINUE_WATCHING_CACHE_KEY);
    }
  } catch {
    /* modo privado / cuota */
  }
}

// La entrada ya no está en el servidor: fuera de la caché y de la página
// "Continuar viendo" si está montada, se quite desde donde se quite (la propia
// página, el modal de visionados o el de episodios, también dentro de una ficha
// embebida: EmbeddedDetailsBridge reenvía el aviso).
function progressEntryRemoved(progressId) {
  forgetContinueWatchingEntry(progressId);
  notifyContinueWatchingRemoved(progressId);
}

/**
 * Fila de "Continuar viendo" de UN título: la película, o el episodio concreto
 * de una serie. null si no está en curso (o no se pudo preguntar).
 */
export function findLocalProgress(rows, { tmdbId, mediaType, season = null, episode = null } = {}) {
  return (Array.isArray(rows) ? rows : []).find((row) => {
    if (Number(row?.tmdbId) !== Number(tmdbId) || row?.mediaType !== mediaType) return false;
    if (mediaType !== "tv") return true;
    return Number(row?.season) === Number(season) && Number(row?.episode) === Number(episode);
  }) || null;
}

/** Descarta una entrada de "Continuar viendo" (progreso local) por su id. */
export async function dismissLocalProgress(id) {
  if (!id) return false;
  try {
    const res = await fetch(`/api/progress?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (res.ok) progressEntryRemoved(id);
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Marca como terminada una entrada de "Continuar viendo": sale de la lista y
 * queda en el historial. Devuelve la entrada de historial creada o null.
 */
export async function completeLocalProgress(id) {
  if (!id) return null;
  try {
    const res = await fetch(`/api/progress/${encodeURIComponent(id)}/complete`, {
      method: "POST",
      credentials: "include",
    });
    if (!res.ok) return null;
    progressEntryRemoved(id);
    const json = await res.json().catch(() => null);
    return json?.item || null;
  } catch {
    return null;
  }
}

export function normalizeProgressSearchResults(results) {
  const seen = new Set();
  const normalized = [];

  for (const item of Array.isArray(results) ? results : []) {
    const mediaType =
      item?.media_type === "movie" || item?.media_type === "tv"
        ? item.media_type
        : null;
    const id = Number(item?.id);
    const title = String(item?.title || item?.name || "").trim();
    if (!mediaType || !Number.isFinite(id) || id <= 0 || !title) continue;

    const key = `${mediaType}:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);

    normalized.push({
      id,
      media_type: mediaType,
      title,
      original_title: item.original_title || item.original_name || "",
      poster_path: item.poster_path || null,
      release_date: item.release_date || item.first_air_date || null,
      vote_average: Number(item.vote_average) || 0,
      popularity: Number(item.popularity) || 0,
    });
  }

  return normalized;
}

export async function searchProgressTitles(query, { signal } = {}) {
  const normalizedQuery = String(query || "").trim();
  if (normalizedQuery.length < 2) return [];

  const res = await fetch(
    `/api/progress?search=${encodeURIComponent(normalizedQuery)}`,
    {
      cache: "no-store",
      credentials: "include",
      signal,
    },
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error || tr("No se pudieron buscar títulos"));
  }
  return normalizeProgressSearchResults(json?.results);
}

// `options` (opcional, como en las entradas automáticas):
//   { percent: 0..0.89, platform: id corto | null, season, episode }
export async function addManualProgress(item, options = {}) {
  const mediaType = item?.media_type === "tv" ? "tv" : "movie";
  const { percent, platform, season, episode } = options;
  const extra = {};
  if (typeof percent === "number" && Number.isFinite(percent)) extra.percent = percent;
  if (platform !== undefined) extra.platform = platform || null;
  if (mediaType === "tv" && Number(season) > 0 && Number(episode) > 0) {
    extra.season = Number(season);
    extra.episode = Number(episode);
  }
  const res = await fetch("/api/progress", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tmdbId: Number(item?.id),
      mediaType,
      title: item?.title || item?.name || "",
      posterPath: item?.poster_path || null,
      ...extra,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json?.item) {
    throw new Error(json?.error || tr("No se pudo añadir el título"));
  }
  return json.item;
}
