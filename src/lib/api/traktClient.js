// /src/lib/api/traktClient.js
import { offlineMutationFetch } from "@/lib/offline/syncQueue";
import {
  cacheAddHistory,
  cacheRemoveHistory,
  cacheRemoveHistoryItem,
  clearWatchDerivedCaches,
} from "@/lib/userLists/optimisticListCache";
import { normalizeHistoryEntryIds } from "@/lib/trakt/historyEntryIds";
import { unwrapCommentResponse } from "@/lib/community/commentResponse";
import { commentFiltersQuery } from "@/lib/details/commentFilters";
import { contentLocale, tr } from "@/lib/language/activeLanguage";

async function safeJson(res) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

let traktAuthBootstrapPromise = null;
let traktAuthBootstrapAt = 0;
let traktAuthBootstrapValue = null;
const inFlightGetRequests = new Map();
const GET_REQUEST_TIMEOUT_MS = 20000;

// Fallo pasajero (servidor caído o saturado, rate limit, red, timeout): no dice
// nada sobre si la cuenta está conectada.
function isTransientRequestError(error) {
  if (error?.code === "TRAKT_TRANSIENT") return true;
  if (error?.name === "TimeoutError" || error?.name === "AbortError") return true;
  const status = error?.status;
  if (typeof status === "number") return status >= 500 || status === 429;
  return /fetch|network|timeout|aborted/i.test(error?.message || "");
}

function matchQueryValue(urlString, key, expected) {
  if (expected == null) return false;
  try {
    const url = new URL(urlString, "http://localhost");
    return url.searchParams.get(key) === String(expected);
  } catch {
    return false;
  }
}

export function invalidateTraktGetCache({
  tmdbId,
  traktId,
  includeAuth = false,
} = {}) {
  for (const key of Array.from(inFlightGetRequests.keys())) {
    const matchesItemStatus =
      key.startsWith("/api/trakt/item/status?") &&
      (matchQueryValue(key, "tmdbId", tmdbId) ||
        matchQueryValue(key, "traktId", traktId));
    const matchesShowWatched =
      key.startsWith("/api/trakt/show/watched?") &&
      (matchQueryValue(key, "tmdbId", tmdbId) ||
        matchQueryValue(key, "traktId", traktId));
    const matchesMovieWatched =
      key.startsWith("/api/trakt/movie/watched?") &&
      (matchQueryValue(key, "tmdbId", tmdbId) ||
        matchQueryValue(key, "traktId", traktId));

    if (matchesItemStatus || matchesShowWatched || matchesMovieWatched) {
      inFlightGetRequests.delete(key);
    }
  }

  if (includeAuth) {
    traktAuthBootstrapPromise = null;
    traktAuthBootstrapAt = 0;
    traktAuthBootstrapValue = null;
  }
}

async function fetchGetJsonDeduped(
  url,
  { credentials = "include", cache = "no-store", force = false } = {},
) {
  // Si force=true, añadir timestamp para evitar deduplicación y caché
  const fetchUrl = force
    ? `${url}${url.includes("?") ? "&" : "?"}_t=${Date.now()}`
    : url;

  if (!force && inFlightGetRequests.has(fetchUrl)) {
    return inFlightGetRequests.get(fetchUrl);
  }

  const promise = (async () => {
    // Timeout REAL (aborta la petición). Sin él, una petición que no llegaba a
    // responder dejaba su promesa colgada en `inFlightGetRequests` y cualquier
    // consulta posterior a la misma URL se enganchaba a ella: los botones de
    // estado se quedaban cargando para siempre.
    const res = await fetch(fetchUrl, {
      cache,
      credentials,
      signal: AbortSignal.timeout(GET_REQUEST_TIMEOUT_MS),
    });
    const json = await safeJson(res);
    if (!res.ok) {
      const err = new Error(json?.error || `HTTP ${res.status}`);
      err.status = res.status;
      err.payload = json;
      throw err;
    }
    return json;
  })().finally(() => {
    inFlightGetRequests.delete(fetchUrl);
  });

  inFlightGetRequests.set(fetchUrl, promise);
  return promise;
}

async function ensureTraktAuthReady({ force = false } = {}) {
  if (typeof window === "undefined") return { connected: false };

  const now = Date.now();
  if (!force && traktAuthBootstrapValue && now - traktAuthBootstrapAt < 5000) {
    return traktAuthBootstrapValue;
  }

  if (!force && traktAuthBootstrapPromise) {
    return traktAuthBootstrapPromise;
  }

  traktAuthBootstrapPromise = (async () => {
    const res = await fetch("/api/trakt/auth/status", {
      cache: "no-store",
      credentials: "include",
    });
    // 5xx/429 (el túnel Cloudflare responde así con el NAS apagado): NO es
    // "desconectado", es SERVIDOR CAÍDO. Señalamos `unavailable` para que los
    // llamantes lo distingan y caigan a su caché offline en vez de forzar el
    // prompt de login. Se cachea 5s como el resto (evita reconsultar en bucle).
    if (res.status >= 500 || res.status === 429) {
      const status = { connected: false, unavailable: true };
      traktAuthBootstrapValue = status;
      traktAuthBootstrapAt = Date.now();
      return status;
    }
    const json = await safeJson(res);
    const status = json || { connected: false };
    traktAuthBootstrapValue = status;
    traktAuthBootstrapAt = Date.now();
    return status;
  })();

  try {
    return await traktAuthBootstrapPromise;
  } finally {
    traktAuthBootstrapPromise = null;
  }
}

/**
 * Normaliza watchedAt para enviar al backend de forma consistente.
 * Devuelve "YYYY-MM-DD" o null
 */
function normalizeWatchedAtForApi(input) {
  if (input == null) return null;

  if (input instanceof Date && !Number.isNaN(input.getTime())) {
    return input.toISOString().slice(0, 10);
  }

  const s = String(input).trim();
  if (!s) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (m) {
    const dd = String(parseInt(m[1], 10)).padStart(2, "0");
    const mm = String(parseInt(m[2], 10)).padStart(2, "0");
    const yyyy = m[3];
    const ymd = `${yyyy}-${mm}-${dd}`;
    return /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? ymd : null;
  }

  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);

  return null;
}

/**
 * Normaliza watchedAt para endpoints de HISTORIAL (plays) en Trakt.
 * Devuelve ISO completo (ej: 2026-01-14T12:34:56.000Z) o null.
 */
function normalizeWatchedAtForHistoryApi(input) {
  if (input == null) return null;

  // Date
  if (input instanceof Date && !Number.isNaN(input.getTime())) {
    return input.toISOString();
  }

  const s = String(input).trim();
  if (!s) return null;

  // YYYY-MM-DD -> medianoche UTC
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(`${s}T00:00:00.000Z`);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }

  // DD/MM/YYYY o DD-MM-YYYY (por si llega así)
  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (m) {
    const dd = String(parseInt(m[1], 10)).padStart(2, "0");
    const mm = String(parseInt(m[2], 10)).padStart(2, "0");
    const yyyy = m[3];
    const d = new Date(`${yyyy}-${mm}-${dd}T00:00:00.000Z`);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }

  // ISO o cualquier string parseable
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return d.toISOString();

  return null;
}

export async function traktAuthStatus() {
  return ensureTraktAuthReady({ force: true });
}

export async function traktDisconnect() {
  const res = await fetch("/api/trakt/auth/disconnect", { method: "POST" });
  const json = await safeJson(res);
  if (!res.ok) throw new Error(json?.error || "Disconnect failed");
  return json;
}

export async function traktGetItemStatus({
  type,
  tmdbId,
  traktId,
  force = false,
} = {}) {
  const qs = new URLSearchParams({ type: String(type) });
  if (tmdbId != null) qs.set("tmdbId", String(tmdbId));
  if (traktId != null) qs.set("traktId", String(traktId));
  try {
    const json = await fetchGetJsonDeduped(
      `/api/trakt/item/status?${qs.toString()}`,
      { force },
    );
    if (json?.degraded) {
      const error = new Error(json?.error || "Trakt transient status");
      error.code = "TRAKT_TRANSIENT";
      error.status = 503;
      throw error;
    }
    return json;
  } catch (error) {
    // NINGÚN error puede interpretarse como "no conectado".
    //
    // Antes se consultaba el estado de auth ante cualquier error y, si no había
    // conexión con Trakt, se devolvía un `{connected:false}` FABRICADO. Para
    // quien tiene el estado servido por el backend (Trakt desconectado, que es
    // lo normal), `auth.connected` es siempre false, así que un timeout, un 401
    // pasajero durante el refresco del token o una petición abortada al
    // retroceder rápido se convertían en "no conectado". La ficha lo tomaba por
    // una respuesta buena, no actualizaba favorito/pendiente/visto/puntuación
    // —solo se rellenan con `source === "backend"`— y TODOS los botones se
    // quedaban desmarcados hasta pulsar uno o recargar.
    //
    // NI SIQUIERA UN 401 vale: ese rechazo lo emite el proxy del backend (por
    // ejemplo con el access token recién caducado y el refresco en vuelo) y no
    // dice nada sobre si la cuenta de Trakt está vinculada. La única fuente
    // autoritativa de eso es /api/trakt/auth/status, que la ficha consulta por
    // su cuenta.
    //
    // Ahora el fallo se PROPAGA y el llamante lo trata como lo que es: algo
    // transitorio, conservando el estado anterior y reintentando.
    throw error;
  }
}

export async function traktSetWatched({ type, tmdbId, watched, watchedAt, title, posterPath }) {
  const watchedAtYmd = normalizeWatchedAtForApi(watchedAt);

  const payload = { type, tmdbId, watched };
  if (watchedAtYmd) payload.watchedAt = watchedAtYmd;

  const res = await offlineMutationFetch("/api/trakt/item/watched", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }, {
    label: watched ? tr("Marcar visto") : tr("Quitar visto"),
    dedupeKey: `trakt:watched:${type}:${tmdbId}`,
  });

  const json = await safeJson(res);
  if (!res.ok)
    throw new Error(json?.error || `Trakt watched HTTP ${res.status}`);
  // En progreso/Completadas cambia al marcar visto: invalidamos esas cachés.
  clearWatchDerivedCaches();
  // Historial: al MARCAR visto (no al quitar) añadimos la entrada de forma
  // OPTIMISTA para que el título aparezca al instante en /history junto al resto
  // (es el botón "visto" de la ficha, la vía principal de añadir al historial).
  if (watched) {
    cacheAddHistory({ type, tmdbId, watchedAt, title, posterPath });
  } else {
    cacheRemoveHistoryItem({ type, tmdbId });
  }
  return json;
}

export async function traktHistoryOp({
  op,
  type,
  tmdbId,
  watchedAt,
  historyId,
  title,
  posterPath,
}) {
  const payload = { op };
  if (type != null) payload.type = type;
  if (tmdbId != null) payload.tmdbId = tmdbId;
  if (historyId != null) payload.historyId = historyId;
  if (title != null) payload.title = title;
  if (posterPath != null) payload.posterPath = posterPath;

  const watchedAtYmd = normalizeWatchedAtForApi(watchedAt);
  if (watchedAtYmd) payload.watchedAt = watchedAtYmd;

  const res = await offlineMutationFetch("/api/trakt/item/history", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }, {
    label: tr("Actualizar historial"),
    dedupeKey:
      op === "remove" && historyId != null
        ? `trakt:history:remove:${historyId}`
        : `trakt:history:${op}:${type || "item"}:${tmdbId || "unknown"}:${watchedAtYmd || historyId || Date.now()}`,
  });

  const json = await safeJson(res);
  if (!res.ok) {
    const err = new Error(json?.error || `Trakt history HTTP ${res.status}`);
    err.status = res.status;
    err.payload = json;
    throw err;
  }
  // Actualización OPTIMISTA de la caché de la página Historial: la nueva
  // visualización aparece al instante al entrar en /history, junto al resto.
  if (op === "add") {
    cacheAddHistory({
      type,
      tmdbId,
      watchedAt,
      title,
      posterPath,
      historyId: json?.historyId ?? json?.id ?? null,
    });
  } else if (op === "remove" && historyId != null) {
    cacheRemoveHistory(historyId);
  }
  return json;
}

export async function traktAddWatchPlay({ type, tmdbId, watchedAt, title, posterPath }) {
  return traktHistoryOp({ op: "add", type, tmdbId, watchedAt, title, posterPath });
}

export async function traktUpdateWatchPlay({
  type,
  tmdbId,
  historyId,
  watchedAt,
  title,
  posterPath,
}) {
  return traktHistoryOp({ op: "update", type, tmdbId, historyId, watchedAt, title, posterPath });
}

export async function traktRemoveWatchPlay({ historyId }) {
  return traktHistoryOp({ op: "remove", historyId });
}

/**
 * Historial global
 */
export async function traktGetHistory({
  type = "all",
  from,
  to,
  page = 1,
  limit = "all",
  extended = "full",
  enrich = true,
} = {}) {
  const qs = new URLSearchParams();
  qs.set("type", type);
  qs.set("page", String(page));
  qs.set("limit", String(limit));
  if (from) qs.set("from", from);
  if (to) qs.set("to", to);
  if (extended) qs.set("extended", extended);
  qs.set("enrich", enrich ? "1" : "0");

  const res = await fetch(`/api/trakt/history?${qs.toString()}`, {
    cache: "no-store",
  });
  const json = await safeJson(res);
  if (!res.ok) {
    const err = new Error(json?.error || `Trakt history HTTP ${res.status}`);
    err.status = res.status;
    err.payload = json;
    throw err;
  }
  return json;
}

/** ✅ NUEVO/CLAVE: carga episodios vistos por show (SIN especiales) */
export async function traktGetShowWatched({ tmdbId, traktId } = {}) {
  const qs = new URLSearchParams();
  if (tmdbId != null) qs.set("tmdbId", String(tmdbId));
  if (traktId != null) qs.set("traktId", String(traktId));
  try {
    const json = await fetchGetJsonDeduped(
      `/api/trakt/show/watched?${qs.toString()}`,
    );
    if (json?.degraded) {
      const error = new Error(json?.error || "Trakt transient show watched");
      error.code = "TRAKT_TRANSIENT";
      error.status = 503;
      throw error;
    }
    return json; // { watchedBySeason }
  } catch (error) {
    // Igual que en `traktGetItemStatus`: un fallo transitorio NO es "no
    // conectado". Para quien tiene el estado en el backend `auth.connected` es
    // siempre false, así que convertirlo en `{connected:false}` dejaba los
    // episodios sin cargar y el botón de visto de la serie cargando sin fin.
    if (isTransientRequestError(error)) throw error;
    const auth = await ensureTraktAuthReady().catch(() => ({
      connected: false,
    }));
    if (!auth?.connected) {
      return { connected: false, found: false, watchedBySeason: {} };
    }
    throw error;
  }
}

export async function traktGetMovieWatched({
  tmdbId,
  traktId,
  force = false,
} = {}) {
  const qs = new URLSearchParams();
  if (tmdbId != null) qs.set("tmdbId", String(tmdbId));
  if (traktId != null) qs.set("traktId", String(traktId));

  try {
    const json = await fetchGetJsonDeduped(
      `/api/trakt/movie/watched?${qs.toString()}`,
      { force },
    );
    if (json?.degraded) {
      const error = new Error(json?.error || "Trakt transient movie watched");
      error.code = "TRAKT_TRANSIENT";
      error.status = 503;
      throw error;
    }
    return json;
  } catch (error) {
    const auth = await ensureTraktAuthReady().catch(() => ({
      connected: false,
    }));
    if (!auth?.connected) {
      return {
        connected: false,
        found: false,
        watched: false,
        plays: 0,
        lastWatchedAt: null,
        history: [],
      };
    }
    throw error;
  }
}

/** ✅ Toggle episodio + devuelve watchedBySeason actualizado */
export async function traktSetEpisodeWatched({
  tmdbId,
  season,
  episode,
  watched,
  watchedAt,
  title,
}) {
  const watchedAtYmd = normalizeWatchedAtForApi(watchedAt);

  const payload = { tmdbId, season, episode, watched };
  if (watchedAtYmd) payload.watchedAt = watchedAtYmd;
  if (title) payload.title = title;

  const res = await offlineMutationFetch("/api/trakt/episode/watched", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }, {
    label: watched ? tr("Marcar episodio visto") : tr("Quitar episodio visto"),
    dedupeKey: `trakt:episode:${tmdbId}:${season}:${episode}`,
  });

  const json = await safeJson(res);
  if (!res.ok)
    throw new Error(json?.error || `Trakt episode watched HTTP ${res.status}`);
  clearWatchDerivedCaches();
  if (!watched) {
    cacheRemoveHistoryItem({
      type: "tv",
      tmdbId,
      season,
      episode,
    });
  }
  return json; // { watchedBySeason }
}

export async function traktSetSeasonWatched({
  tmdbId,
  season,
  watched,
  watchedAt,
}) {
  const watchedAtYmd = normalizeWatchedAtForApi(watchedAt);

  const payload = { tmdbId, season, watched };
  if (watchedAtYmd) payload.watchedAt = watchedAtYmd;

  const res = await offlineMutationFetch("/api/trakt/season/watched", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }, {
    label: watched ? tr("Marcar temporada vista") : tr("Quitar temporada vista"),
    dedupeKey: `trakt:season:${tmdbId}:${season}`,
  });

  const json = await safeJson(res);
  if (!res.ok)
    throw new Error(json?.error || `Trakt season watched HTTP ${res.status}`);
  clearWatchDerivedCaches();
  if (!watched) {
    cacheRemoveHistoryItem({ type: "tv", tmdbId, season });
  }
  return json;
}

// ✅ COMMUNITY: comentarios, listas, temporadas
// `tab` ("popular" | "recent") + `byLikes` (ordenar por me gusta). Se sigue
// aceptando el `sort` de antes (newest | likes30 | likes) para quien aún lo use.
export async function traktGetComments({
  type,
  tmdbId,
  tab,
  byLikes = false,
  sort = "likes",
  page = 1,
  limit = 20,
}) {
  const filters = tab
    ? { tab, byLikes }
    : sort === "newest"
      ? { tab: "recent", byLikes: false }
      : sort === "likes30"
        ? { tab: "recent", byLikes: true }
        : { tab: "popular", byLikes: false };
  const t = type === "show" ? "tv" : type;
  const res = await fetch(
    `/api/community/${t}/${tmdbId}/comments?${commentFiltersQuery(filters)}&page=${page}&limit=${limit}`,
    { cache: "no-store" },
  );
  const json = await res.json();
  if (!res.ok) throw new Error(json?.error || tr("Error cargando comentarios"));
  return json;
}

// Reseñas propias del usuario en el título (vacío sin sesión). Independiente de
// la pestaña y la página de comentarios que se esté mostrando.
export async function traktGetMyComments({ type, tmdbId }) {
  const t = type === "show" ? "tv" : type;
  const res = await fetch(`/api/community/${t}/${tmdbId}/comments?mine=1`, {
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error || tr("Error cargando tus reseñas"));
  return Array.isArray(json?.items) ? json.items : [];
}

export async function traktGetSentiments({ type, tmdbId }) {
  const t = type === "show" ? "tv" : type;
  const res = await fetch(`/api/community/${t}/${tmdbId}/sentiment${contentLocale() === "en-US" ? "?language=en" : ""}`, { cache: "no-store" });
  const json = await res.json().catch(() => ({ good: [], bad: [], comment_count: 0 }));
  if (!res.ok) throw new Error(json?.error || tr("Error cargando sentimientos"));
  return json;
}

export async function traktGetLists({
  type,
  tmdbId,
  tab = "popular",
  page = 1,
  limit = 10,
  countOnly = false,
}) {
  const t = type === "show" ? "tv" : type;
  const res = await fetch(`/api/community/${t}/${tmdbId}/lists?limit=${limit}`, {
    cache: "no-store",
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json?.error || tr("Error cargando listas"));
  // Contract preserved: return json.items (each { list, user, previewPosters }).
  return countOnly ? { pagination: { itemCount: json.items?.length || 0 } } : json;
}

export async function traktGetShowSeasons({ tmdbId, extended = "full" }) {
  const qs = new URLSearchParams({
    tmdbId: String(tmdbId),
    extended: String(extended),
  });
  const res = await fetch(`/api/trakt/community/seasons?${qs.toString()}`, {
    cache: "no-store",
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json?.error || tr("Error cargando temporadas"));
  return json;
}

export async function traktGetScoreboard({
  type,
  tmdbId,
  traktId,
  season,
  episode,
  includeStats = true,
} = {}) {
  const qs = new URLSearchParams({ type: String(type) });
  if (tmdbId != null) qs.set("tmdbId", String(tmdbId));
  if (traktId != null) qs.set("traktId", String(traktId));
  if (season != null) qs.set("season", String(season));
  if (episode != null) qs.set("episode", String(episode));
  if (!includeStats) qs.set("includeStats", "0");
  return fetchGetJsonDeduped(`/api/trakt/scoreboard?${qs.toString()}`, {
    credentials: "include",
    cache: "no-store",
  });
}

export async function traktGetStats({ type, tmdbId, traktId } = {}) {
  const qs = new URLSearchParams({ type: String(type) });
  if (tmdbId != null) qs.set("tmdbId", String(tmdbId));
  if (traktId != null) qs.set("traktId", String(traktId));
  return fetchGetJsonDeduped(`/api/trakt/stats?${qs.toString()}`, {
    credentials: "include",
    cache: "no-store",
  });
}

export async function traktSetRating({
  type,
  tmdbId,
  ids,
  season,
  episode,
  rating,
}) {
  const body = {
    type,
    rating: rating == null ? null : Number(rating),
  };

  // ✅ movie/show: tu route espera tmdbId
  const tmdb = tmdbId ?? ids?.tmdb;
  if (tmdb != null) body.tmdbId = Number(tmdb);

  // ✅ season/episode: por si lo reutilizas (tu backend ya puede resolver por tmdbId+season/episode)
  if (season != null) body.season = Number(season);
  if (episode != null) body.episode = Number(episode);

  // ✅ opcional: si tu backend aceptara traktId directo
  if (ids?.trakt != null) body.traktId = Number(ids.trakt);

  const res = await offlineMutationFetch("/api/trakt/ratings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }, {
    label: rating == null ? tr("Quitar valoracion") : tr("Guardar valoracion"),
    dedupeKey: `trakt:rating:${type}:${body.tmdbId || body.traktId || ids?.trakt || "unknown"}:${season || ""}:${episode || ""}`,
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json?.error || "Trakt rating failed");
    err.status = res.status;
    err.code = json?.code || null;
    throw err;
  }
  return json;
}

export async function traktRemoveRating({ type, ids }) {
  const res = await offlineMutationFetch("/api/trakt/ratings", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type, ids }),
  }, {
    label: tr("Quitar valoracion"),
    dedupeKey: `trakt:rating:remove:${type}:${ids?.tmdb || ids?.trakt || "unknown"}`,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      data?.error || `Trakt remove rating failed (${res.status})`,
    );
  }
  return data;
}

// ✅ GET plays + (opcional) progreso desde startAt (rewatch run)
export async function traktGetShowPlays({ tmdbId, startAt, endBefore } = {}) {
  const qs = new URLSearchParams({ tmdbId: String(tmdbId) });
  if (startAt) qs.set("startAt", String(startAt));
  if (endBefore) qs.set("endBefore", String(endBefore));

  const res = await fetch(`/api/trakt/show/plays?${qs.toString()}`, {
    cache: "no-store",
  });
  const json = await safeJson(res);
  if (!res.ok)
    throw new Error(json?.error || `Trakt show plays HTTP ${res.status}`);
  return json;
}

export async function traktRemoveHistoryEntries({ ids } = {}) {
  const safeIds = normalizeHistoryEntryIds(ids);

  if (!safeIds.length) return { ok: true, data: { deleted: 0 } };

  const res = await fetch("/api/trakt/history/remove", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids: safeIds }),
  });

  const json = await safeJson(res);
  if (!res.ok)
    throw new Error(
      json?.error || `Trakt remove history entries HTTP ${res.status}`,
    );
  for (const historyId of safeIds) cacheRemoveHistory(historyId);
  return json;
}

// ✅ Añadir "visionado completo" (play) como HISTORIAL (ISO, no YYYY-MM-DD)
export async function traktAddShowPlay({ tmdbId, watchedAt }) {
  const watchedAtIso = normalizeWatchedAtForHistoryApi(watchedAt);
  const payload = { tmdbId };
  if (watchedAtIso) payload.watchedAt = watchedAtIso;

  const res = await fetch("/api/trakt/show/plays", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const json = await safeJson(res);
  if (!res.ok)
    throw new Error(json?.error || `Trakt add show play HTTP ${res.status}`);
  return json;
}
/**
 * Obtiene las series en progreso del usuario
 */
export async function traktGetInProgress({ fast = false, limit } = {}) {
  const qs = new URLSearchParams();
  if (fast) qs.set("fast", "1");
  if (limit != null) qs.set("limit", String(limit));
  const url = `/api/trakt/show/in-progress${qs.size ? `?${qs.toString()}` : ""}`;

  const res = await fetch(url, {
    cache: "no-store",
    credentials: "include",
    priority: fast ? "high" : undefined,
  });
  const json = await safeJson(res);
  if (!res.ok)
    throw new Error(json?.error || `Trakt in-progress HTTP ${res.status}`);
  return json;
}
/**
 * Obtiene las series completadas del usuario
 */
export async function traktGetCompleted() {
  const res = await fetch("/api/trakt/show/completed", { cache: "no-store" });
  const json = await safeJson(res);
  if (!res.ok)
    throw new Error(json?.error || `Trakt completed HTTP ${res.status}`);
  return json;
}

/**
 * Obtiene recomendaciones relacionadas desde Trakt para una película o serie
 * @param {Object} params
 * @param {string} params.type - 'movie' o 'tv'
 * @param {string|number} params.tmdbId - ID de TMDb
 * @returns {Promise<{results: Array}>}
 */
export async function getTraktRelated({ type, tmdbId }) {
  const res = await fetch(`/api/trakt/related?type=${type}&tmdbId=${tmdbId}`);
  const json = await safeJson(res);
  if (!res.ok) {
    console.error(`Error fetching Trakt related: ${res.status}`);
    return { results: [] };
  }
  return json || { results: [] };
}
// ✅ Obtener historial de visionados de un episodio específico
export async function traktGetEpisodePlays({ tmdbId, season, episode } = {}) {
  const qs = new URLSearchParams({
    tmdbId: String(tmdbId),
    season: String(season),
    episode: String(episode),
  });
  const res = await fetch(`/api/trakt/episode/plays?${qs.toString()}`, {
    cache: "no-store",
  });
  const json = await safeJson(res);
  if (!res.ok)
    throw new Error(json?.error || `Trakt episode plays HTTP ${res.status}`);
  return json; // { connected, found, plays, lastWatchedAt, history: [{id, watchedAt}] }
}

// ✅ Añadir play de episodio (rewatch-friendly) (ISO, no YYYY-MM-DD)
export async function traktAddEpisodePlay({
  tmdbId,
  season,
  episode,
  watchedAt,
  title,
}) {
  const watchedAtIso = normalizeWatchedAtForHistoryApi(watchedAt);

  const payload = { tmdbId, season, episode };
  if (watchedAtIso) payload.watchedAt = watchedAtIso;
  if (title) payload.title = title;

  const res = await fetch("/api/trakt/episode/play", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const json = await safeJson(res);
  if (!res.ok)
    throw new Error(json?.error || `Trakt episode play HTTP ${res.status}`);
  return json;
}

export async function traktAddComment({ type, tmdbId, comment, spoiler }) {
  const t = type === "show" ? "tv" : type;
  const res = await fetch(`/api/community/${t}/${tmdbId}/comments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ comment, spoiler: !!spoiler }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json?.error || tr("Error al publicar comentario"));
  return unwrapCommentResponse(json);
}

export async function traktUpdateComment({
  commentId,
  comment,
  spoiler,
  type = "movie",
  tmdbId = 0,
}) {
  const t = type === "show" ? "tv" : type;
  const res = await fetch(`/api/community/${t}/${tmdbId}/comments?id=${encodeURIComponent(commentId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ comment, spoiler: !!spoiler }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json?.error || tr("Error al actualizar comentario"));
  return unwrapCommentResponse(json);
}

export async function traktDeleteComment({ commentId, type = "movie", tmdbId = 0 }) {
  const t = type === "show" ? "tv" : type;
  const res = await fetch(`/api/community/${t}/${tmdbId}/comments?id=${encodeURIComponent(commentId)}`, {
    method: "DELETE",
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json?.error || tr("Error al eliminar comentario"));
  return json;
}
