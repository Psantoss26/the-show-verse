import { backendLanguageHeaders } from "@/lib/language/contentLanguage";
import { createRefreshCoalescer } from "./refreshCoalescer.js";

// Un único coalescedor por proceso: todas las rutas proxy que refresquen el
// mismo refresh token a la vez comparten la llamada y reciben el mismo token
// nuevo. Ver el porqué en refreshCoalescer.js.
export const coalesceRefresh = createRefreshCoalescer();

const ACCESS_TOKEN_COOKIE_NAMES = [
  "showverse_access_token",
  "backend_access_token",
  "access_token",
];
const REFRESH_TOKEN_COOKIE_NAMES = [
  "showverse_refresh_token",
  "backend_refresh_token",
  "refresh_token",
];
export const BACKEND_ACCESS_TOKEN_COOKIE = "showverse_access_token";
export const BACKEND_REFRESH_TOKEN_COOKIE = "showverse_refresh_token";
export const BACKEND_AUTH_COOKIE_NAMES = [
  ...ACCESS_TOKEN_COOKIE_NAMES,
  ...REFRESH_TOKEN_COOKIE_NAMES,
  "tmdb_session_id",
  "tmdb_session",
];

function cleanBaseUrl(value) {
  return String(value || "").trim().replace(/\/+$/, "");
}

export function getBackendBaseUrl() {
  return cleanBaseUrl(
    process.env.BACKEND_API_BASE_URL ||
      process.env.NEXT_PUBLIC_API_BASE_URL ||
      process.env.NEXT_PUBLIC_BACKEND_URL,
  );
}

export function getCookieSecure(request) {
  const protocol =
    request?.nextUrl?.protocol ||
    request?.headers?.get?.("x-forwarded-proto") ||
    "";
  return String(protocol).startsWith("https");
}

export function setBackendTokenCookies(
  response,
  { accessToken, refreshToken } = {},
  { secure = true } = {},
) {
  if (accessToken) {
    response.cookies.set(BACKEND_ACCESS_TOKEN_COOKIE, accessToken, {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 15,
    });
  }

  if (refreshToken) {
    response.cookies.set(BACKEND_REFRESH_TOKEN_COOKIE, refreshToken, {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  }

  return response;
}

export function clearBackendAuthCookies(response, { secure = true } = {}) {
  for (const name of BACKEND_AUTH_COOKIE_NAMES) {
    response.cookies.set(name, "", {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
  }

  return response;
}

export function getBackendAccessToken(request) {
  for (const name of ACCESS_TOKEN_COOKIE_NAMES) {
    const value = request?.cookies?.get(name)?.value;
    if (value) return value;
  }

  const auth = request?.headers?.get?.("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7);

  return null;
}

export function getBackendRefreshToken(request) {
  for (const name of REFRESH_TOKEN_COOKIE_NAMES) {
    const value = request?.cookies?.get(name)?.value;
    if (value) return value;
  }

  return null;
}

export function hasBackendCredentials(request) {
  return Boolean(getBackendBaseUrl() && (getBackendAccessToken(request) || getBackendRefreshToken(request)));
}

export function mediaTypeToBackend(type) {
  if (type === "show") return "tv";
  return type;
}

export function mediaTypeFromBackend(mediaType) {
  if (mediaType === "tv") return "show";
  return mediaType;
}

async function refreshBackendAccessToken(baseUrl, refreshToken) {
  if (!refreshToken) return null;

  return coalesceRefresh(refreshToken, async () => {
    const res = await fetch(`${baseUrl}/v1/auth/refresh`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      cache: "no-store",
      body: JSON.stringify({ refreshToken }),
    });

    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.accessToken) return null;

    return {
      accessToken: json.accessToken,
      refreshToken: json.refreshToken || refreshToken,
    };
  });
}

// IP del VISITANTE para el backend. Sin esto, todas las peticiones de Next le
// llegaban con la IP del propio servidor de Next, y el límite de peticiones del
// backend (200/min por IP para quien no tiene sesión) era UNO para todos los
// visitantes anónimos a la vez: con unos pocos navegando, se agotaba y las
// páginas fallaban la primera vez (p. ej. «Listas de la comunidad»). El backend
// confía en el proxy (`trustProxy`) y toma la primera de la cadena.
export function clientIpFromHeaders(headerList) {
  const get = (name) => headerList?.get?.(name) || "";
  const forwarded = get("x-forwarded-for").split(",")[0].trim();
  return forwarded || get("x-real-ip").trim() || null;
}

// Además de la IP, el país (Cloudflare) y el navegador del visitante: el
// registro de peticiones del backend (request_log, estadísticas del
// administrador) vería si no solo el servidor de Next.
export function clientIpHeaders(request) {
  const get = (name) => request?.headers?.get?.(name) || "";
  const headers = {};
  const ip = clientIpFromHeaders(request?.headers);
  if (ip) headers["X-Forwarded-For"] = ip;
  const country = get("cf-ipcountry").trim();
  if (country) headers["CF-IPCountry"] = country;
  const userAgent = get("user-agent").trim();
  if (userAgent) headers["X-Client-User-Agent"] = userAgent.slice(0, 300);
  return headers;
}

async function fetchBackendOnce(baseUrl, path, init, accessToken, request = null) {
  const headers = new Headers(init.headers || {});
  headers.set("Accept", "application/json");
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  for (const [name, value] of Object.entries({
    ...clientIpHeaders(request),
    ...backendLanguageHeaders(request),
  })) {
    if (!headers.has(name)) headers.set(name, value);
  }

  if (init.body != null && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });

  const json = await res.json().catch(() => null);
  return {
    ok: res.ok,
    skipped: false,
    status: res.status,
    json,
    error: json?.error || json?.message || `Backend HTTP ${res.status}`,
  };
}

export async function backendFetchJson(request, path, init = {}) {
  const baseUrl = getBackendBaseUrl();
  let accessToken = getBackendAccessToken(request);
  const refreshToken = getBackendRefreshToken(request);

  if (!baseUrl) {
    return { ok: false, skipped: true, status: 0, json: null, error: "Backend base URL is not configured" };
  }

  let refreshedTokens = null;
  if (!accessToken && refreshToken) {
    refreshedTokens = await refreshBackendAccessToken(baseUrl, refreshToken);
    accessToken = refreshedTokens?.accessToken || null;
  }

  if (!accessToken) {
    return { ok: false, skipped: true, status: 401, json: null, error: "Backend access token is not available" };
  }

  let result = await fetchBackendOnce(baseUrl, path, init, accessToken, request);
  if (result.status === 401 && refreshToken) {
    refreshedTokens = await refreshBackendAccessToken(baseUrl, refreshToken);
    if (refreshedTokens?.accessToken) {
      result = await fetchBackendOnce(baseUrl, path, init, refreshedTokens.accessToken, request);
    }
  }

  return { ...result, refreshedTokens };
}

// Igual que backendFetchJson, pero para recursos que se pueden consultar sin
// sesión. Si hay token, se adjunta para que el backend pueda devolver el estado
// contextual del visor (por ejemplo, si sigue al miembro del perfil).
export async function backendFetchPublicJson(request, path, init = {}) {
  const baseUrl = getBackendBaseUrl();
  let accessToken = getBackendAccessToken(request);
  const refreshToken = getBackendRefreshToken(request);

  if (!baseUrl) {
    return { ok: false, skipped: true, status: 0, json: null, error: "Backend base URL is not configured" };
  }

  let refreshedTokens = null;
  if (!accessToken && refreshToken) {
    refreshedTokens = await refreshBackendAccessToken(baseUrl, refreshToken);
    accessToken = refreshedTokens?.accessToken || null;
  }

  const result = await fetchBackendOnce(baseUrl, path, init, accessToken, request);
  return { ...result, refreshedTokens };
}

export function setBackendAuthCookies(response, backendResult, { secure = true } = {}) {
  const tokens = backendResult?.refreshedTokens;
  if (!tokens) return response;

  return setBackendTokenCookies(response, tokens, { secure });
}

export function normalizeBackendStatus(json, requestedType) {
  const mediaType = json?.mediaType || mediaTypeToBackend(requestedType);
  const type = mediaTypeFromBackend(mediaType);
  const isShow = type === "show";
  const watchedBySeason = json?.watchedBySeason || {};
  const completed = isShow
    ? Object.values(watchedBySeason).reduce((sum, episodes) => {
        return sum + (Array.isArray(episodes) ? episodes.length : 0);
      }, 0)
    : 0;

  return {
    connected: true,
    found: true,
    tmdbId: json?.tmdbId || null,
    mediaType,
    type,
    favorite: Boolean(json?.favorite),
    inWatchlist: Boolean(json?.inWatchlist ?? json?.watchlist),
    watchlist: Boolean(json?.watchlist ?? json?.inWatchlist),
    watched: Boolean(json?.watched),
    plays: Number(json?.plays || 0),
    lastWatchedAt: json?.lastWatchedAt || null,
    history: Array.isArray(json?.history) ? json.history : [],
    rating: json?.rating ?? null,
    ratedAt: json?.ratedAt || null,
    progress: isShow && completed > 0 ? null : json?.progress ?? null,
    completed: json?.completed ?? completed,
    aired: json?.aired ?? 0,
    traktId: null,
    traktUrl: null,
    ...(isShow ? { watchedBySeason } : {}),
    source: "backend",
  };
}
