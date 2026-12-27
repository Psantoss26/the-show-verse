/* Offline de consulta. Red primero; nunca se sirven errores como instantáneas.
 * API y documentos privados pertenecen a UNA cuenta. Logout/cambio de cuenta
 * invalida también peticiones en vuelo. Los datos no caducan con el build.
 */
const VERSION = new URL(self.location.href).searchParams.get("v") || "unversioned";
const SHELL_CACHE = `showverse-shell-${VERSION}`;
const ASSET_CACHE = `showverse-assets-${VERSION}`;
const META_CACHE = "showverse-offline-meta-v1";
// IDENTIDAD DE LA APP: manifiesto e iconos, en una caché ESTABLE (sin versión
// de build, así que PRUNE_BUILDS no la borra).
//
// Antes seguían la ruta genérica: se guardaban en la caché de assets de ESE
// build solo si el navegador los pedía online, y cada despliegue la retiraba.
// Sin conexión, el navegador podía leer el manifiesto pero no el icono
// `maskable`; al revisar el icono de la app instalada se quedaba con el de
// `purpose: any` —un cuadrado negro a sangre— y el lanzador lo encogía sobre
// una placa blanca. Se precargan al instalar el service worker, se refrescan
// en cada petición con red y sin red salen siempre de aquí.
const IDENTITY_CACHE = "showverse-pwa-identity-v1";
const IDENTITY_ASSETS = [
  "/site.webmanifest",
  "/pwa-maskable-512.png",
  "/pwa-icon-192.png",
  "/pwa-icon-512.png",
  "/pwa-icon-1024.png",
  "/pwa-apple-icon.png",
  "/browser-icon.png",
  "/favicon.ico",
];
const isIdentityAsset = (url) => IDENTITY_ASSETS.includes(url.pathname);
// LAS PORTADAS NO PASAN POR EL WORKER. Un <img> las pide en modo `no-cors` y el
// worker las guardaba tal cual: respuestas OPACAS, que Chrome apunta como ~7 MB
// de cuota cada una (relleno de seguridad), pese a pesar unos KB. Medido: 519
// portadas del dashboard (~25 MB reales) ocupaban 3,9 GB; la cuota se agotaba,
// la copia sin conexión dejaba de caber y se rehacía en cada apertura. Pedirlas
// en modo CORS para guardarlas con su tamaño real hacía la carga 5 veces más
// lenta (otra conexión, sin la prioridad del <img>). No hace falta: TMDb las
// sirve con `max-age` de un año, así que la caché HTTP del navegador ya las da
// sin red. Al activar se borra la caché vieja de portadas opacas.
const OPAQUE_IMAGE_CACHES = ["showverse-offline-images-v1"];
const DATA_PREFIX = "showverse-offline-data-v1-";
const META_URL = new URL("/__offline/session", self.location.origin).href;
const READ_POSTS = new Set(["/api/backend/items/states", "/api/imdb/ratings"]);
let sessionPromise;
let offlineUntil = 0;
// Una sonda fallida no basta para pasar a solo lectura: al abrir la app o
// volver a ella, la primera petición suele fallar mientras la red despierta o el
// servidor arranca en frío, y la siguiente ya funciona. Se repite tras esta
// espera y solo si fallan las dos se declara caído. `var` para que las pruebas
// la acorten.
var HEALTH_CONFIRM_MS = 2000;
let epoch = 0;
let identityChange = Promise.resolve();
let originProbe;
let storageFull = false;
const titlePreparations = new Map();

const absolute = (path) => new URL(path, self.location.origin).href;
const unavailable = (response) => response.status >= 500 || [408, 429].includes(response.status);
const jsonResponse = (body, status = 503) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
});
// Idioma de la web (cookie `showverse_lang`). Un navegador sin `cookieStore` en
// los workers se queda en inglés, el idioma por defecto. Las copias NO llevan idioma en la clave: al
// cambiarlo la página las borra enteras (OFFLINE_CLEAR) y recarga.
async function inEnglish() {
  try { return (await self.cookieStore?.get("showverse_lang"))?.value !== "es"; } catch { return true; }
}
const missing = async () => jsonResponse({ offline: true, error: await inEnglish()
  ? "There is no saved copy of this data on this device."
  : "No hay una copia guardada de estos datos en este dispositivo." });
const isRscRequest = (request, url) => url.searchParams.has("_rsc") || request.headers.get("RSC") === "1" || (request.headers.get("Accept") || "").includes("text/x-component");
const isNavigation = (request) => request.mode === "navigate" || (request.headers.get("Accept") || "").includes("text/html");
// La exportación de datos (/api/user/export) va siempre a la red: es la
// biblioteca entera, no cabe en la copia sin conexión y offline daría una vieja.
// Los nombres de los títulos del buscador (/api/tmdb/title-names) tampoco: cada
// lote es una URL distinta y el navegador ya los guarda (lib/search/titleNames).
const excludedApi = (path) => /\/(?:request-token|pair-mobile|callback|claim|login|connect|disconnect|export|title-names)(?:\/|$)/.test(path) || (!["/api/auth/me", "/api/auth/connections", "/api/spotify/auth/status", "/api/plex/auth/status"].includes(path) && /\/(?:auth|session|private-access)(?:\/|$)/.test(path) && path !== "/api/trakt/auth/status");

async function session() {
  if (!sessionPromise) sessionPromise = (async () => {
    const stored = await (await caches.open(META_CACHE)).match(META_URL);
    return stored ? stored.json() : { owner: null };
  })();
  return sessionPromise;
}

async function broadcast(message) {
  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  clients.forEach((client) => client.postMessage(message));
}
async function connectivity(online) {
  offlineUntil = online ? 0 : Date.now() + 15000;
  await broadcast({ type: "OFFLINE_CONNECTION", online });
}
async function confirmOriginFailure() {
  // A slow third-party integration or one broken endpoint is not a NAS outage.
  // Only the uncached readiness probe may switch the whole app to read-only.
  if (!originProbe) originProbe = health(new Request(absolute("/api/health"), { cache: "no-store" })).finally(() => { originProbe = null; });
  await originProbe;
}

// `force`: vaciar aunque la cuenta sea la misma (un visitante que cambia de idioma).
function changeOwner(owner, { force = false } = {}) {
  identityChange = identityChange.then(async () => {
    const current = await session();
    if (current.owner === owner && !force) return;
    epoch += 1;
    sessionPromise = Promise.resolve({ owner });
    const meta = await caches.open(META_CACHE);
    await meta.put(META_URL, jsonResponse({ owner }, 200));
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(DATA_PREFIX) || key.startsWith("showverse-shell-")).map((key) => caches.delete(key)));
    await broadcast({ type: "OFFLINE_ACCOUNT", owner });
  });
  return identityChange;
}

async function dataCache(owner) {
  return caches.open(`${DATA_PREFIX}${encodeURIComponent(owner || "anonymous")}`);
}
function canonical(input) {
  const url = new URL(typeof input === "string" ? absolute(input) : input.url);
  for (const name of ["_rsc", "_", "ts", "refresh"]) url.searchParams.delete(name);
  if (url.pathname.startsWith("/api/trakt/") && url.searchParams.has("tmdbId")) url.searchParams.delete("traktId");
  url.searchParams.sort();
  return url.href;
}
async function stamped(response) {
  const headers = new Headers(response.headers);
  headers.delete("Vary");
  headers.delete("Set-Cookie");
  headers.set("X-Showverse-Saved-At", String(Date.now()));
  return new Response(await response.arrayBuffer(), { status: response.status, headers });
}
function offlineResponse(response) {
  const headers = new Headers(response.headers);
  headers.set("X-Showverse-Offline", "1");
  headers.set("Cache-Control", "no-store");
  return new Response(response.body, { status: response.status, headers });
}
// true = guardado; false = sin espacio; undefined = cambió la cuenta mientras tanto.
async function tryPut(cache, key, response, generation = epoch) {
  const copy = await stamped(response);
  if (generation !== epoch) return undefined;
  try { await cache.put(key, copy); return true; } catch { return false; }
}
async function reportStorageFull() {
  storageFull = true;
  await broadcast({ type: "OFFLINE_STORAGE_FULL" });
}
async function safePut(cache, key, response, generation = epoch) {
  const saved = await tryPut(cache, key, response, generation);
  if (saved === false) await reportStorageFull();
  return saved;
}
// GUARDAR NO RETIENE LA RESPUESTA. Leer el cuerpo entero, parsearlo y escribirlo
// en Cache Storage se hace en segundo plano (event.waitUntil); la página recibe
// la respuesta en cuanto llega. Antes CADA petición (API, documento, chunk,
// imagen) esperaba a esa copia, y como el worker solo se registra en
// producción, toda la app iba más lenta que en local sin motivo aparente. Sin
// evento (mensajes, preparación de la copia) se sigue esperando: ahí el
// resultado depende de que la copia exista.
function keep(event, work) {
  const done = Promise.resolve(work).catch(() => {});
  if (!event?.waitUntil) return done;
  try { event.waitUntil(done); } catch { /* el evento ya terminó: la copia sigue sola */ }
  return undefined;
}

const PREPARE_TIMEOUT = 90000;
// Lecturas que pueden tardar la primera vez (el índice de listas de la
// comunidad y sus fichas, con cientos de listas y títulos). Cortarlas a los 6 s
// las daba por fallo de conexión y sin copia guardada la app enseñaba «no hay
// una copia guardada en este dispositivo» hasta recargar.
const SLOW_API_TIMEOUT = 20000;
const slowApi = (path) => path.startsWith("/api/community/lists");
async function network(request, timeout = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const abort = () => controller.abort();
  request.signal?.addEventListener("abort", abort, { once: true });
  try { return await fetch(new Request(request, { signal: controller.signal })); }
  finally { clearTimeout(timer); request.signal?.removeEventListener("abort", abort); }
}

async function readKey(request) {
  if (request.method === "GET") return canonical(request);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(await request.clone().text()));
  const hex = Array.from(new Uint8Array(hash), (v) => v.toString(16).padStart(2, "0")).join("");
  const url = new URL(canonical(request));
  url.searchParams.set("__body", hex);
  return url.href;
}

// Estados por entidad: una tarjeta debe funcionar aunque cambie el orden o el
// tamaño del lote POST que la página utiliza para consultarla.
async function storeStates(cache, payload, generation) {
  if (!payload?.states) return;
  await Promise.all(Object.entries(payload.states).map(([key, value]) =>
    safePut(cache, absolute(`/__offline/states/${key}`), jsonResponse(value, 200), generation)));
}
async function cachedStates(cache, request) {
  const body = await request.clone().json().catch(() => null);
  if (!Array.isArray(body?.items)) return null;
  const states = {};
  for (const item of body.items) {
    const key = `${item.mediaType}:${item.tmdbId}`;
    const response = await cache.match(absolute(`/__offline/states/${key}`));
    if (response) states[key] = await response.json();
  }
  return Object.keys(states).length ? offlineResponse(jsonResponse({ states }, 200)) : null;
}

async function cachedCollection(cache, request) {
  const url = new URL(request.url);
  if (!/^\/api\/users\/[^/]+\/(activity|watched|reviews|favorites|watchlist|ratings|lists|followers|following)$/.test(url.pathname)) return null;
  if ([...url.searchParams.keys()].some((key) => !["limit", "offset", "refresh"].includes(key))) return null;
  const saved = await cache.match(absolute(`/__offline/collection${url.pathname}`));
  if (!saved) return null;
  const { items } = await saved.json();
  const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);
  const limit = Math.max(1, Number(url.searchParams.get("limit")) || 60);
  const rows = items.slice(offset, offset + limit);
  const relation = /\/(followers|following)$/.test(url.pathname);
  return offlineResponse(jsonResponse({ [relation ? "users" : "items"]: rows, hasMore: offset + rows.length < items.length, offset: offset + rows.length }, 200));
}
async function cachedHistory(cache, request) {
  const url = new URL(request.url);
  if (url.pathname !== "/api/trakt/history") return null;
  const saved = await cache.match(canonical("/api/trakt/history?type=all&page=1&limit=all&extended=full&enrich=1"))
    || await cache.match(canonical("/api/trakt/history?type=all&page=1&limit=all&extended=full&enrich=0"));
  if (!saved) return null;
  const snapshot = await saved.json();
  if (!Array.isArray(snapshot.items) || snapshot.pagination?.hasMore) return null;
  const type = url.searchParams.get("type") || "all";
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const all = snapshot.items.filter((item) =>
    (type === "all" || item.type === (type === "movies" ? "movie" : "show")) &&
    (!from || String(item.watched_at).slice(0, 10) >= from) &&
    (!to || String(item.watched_at).slice(0, 10) <= to));
  const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
  const limit = Math.max(1, Number(url.searchParams.get("limit")) || all.length || 1);
  const items = all.slice((page - 1) * limit, page * limit);
  return offlineResponse(jsonResponse({ ...snapshot, items,
    stats: { plays: items.length, uniques: new Set(items.map((item) => `${item.type}:${item.tmdbId}`)).size,
      movies: items.filter((item) => item.type === "movie").length, shows: items.filter((item) => item.type === "show").length },
    pagination: { page, limit, returned: items.length, hasMore: page * limit < all.length },
  }, 200));
}

async function apiRead(request, event) {
  const url = new URL(request.url);
  let owner = (await session()).owner;
  let generation = epoch;
  let cache = await dataCache(owner);
  const key = await readKey(request);
  try {
    if (Date.now() < offlineUntil) throw new Error("origin offline");
    // La copia sin conexión (prepare.js) marca sus lecturas: van en segundo
    // plano y algunas son pesadas. Cortarlas a los 6 s no paraba al servidor,
    // que seguía calculándolas, y como contaban como fallo se repetían.
    const response = await network(
      request.clone(),
      request.headers.has("X-Showverse-Prepare") ? PREPARE_TIMEOUT : slowApi(url.pathname) ? SLOW_API_TIMEOUT : undefined,
    );
    // Demasiadas peticiones (429) NO es «sin conexión»: el servidor responde.
    // Se sirve la copia guardada si la hay y, si no, el 429 tal cual para que
    // la app lo trate (reintentar) en vez de pasar TODA la app a modo sin
    // conexión durante 15 s con «no hay una copia guardada».
    if (response.status === 429) {
      const saved = await cache.match(key);
      return saved ? offlineResponse(saved) : response;
    }
    if (unavailable(response)) throw new Error("origin unavailable");
    if (response.ok && !(response.headers.get("Content-Type") || "").includes("application/json")) throw new Error("Invalid API response");
    if (url.pathname === "/api/auth/me" && response.ok) {
      const auth = await response.clone().json();
      // Only an explicit auth response changes the local account. HTML from a
      // captive portal/proxy never erases a valid snapshot.
      if (typeof auth.authenticated === "boolean") {
        await changeOwner(auth.authenticated ? String(auth.user.id) : null);
        owner = (await session()).owner;
        generation = epoch;
        cache = await dataCache(owner);
      }
    }
    if (response.ok && (response.headers.get("Content-Type") || "").includes("application/json")) {
      const copy = response.clone();
      await keep(event, (async () => {
        const payload = await copy.clone().json().catch(() => null);
        if (payload && !payload.degraded && !payload.offline && payload.connected !== false) {
          await safePut(cache, key, copy, generation);
          if (url.pathname === "/api/backend/items/states") await storeStates(cache, payload, generation);
        }
      })());
    }
    // Never replace a genuine 401/403/404 with private cached data.
    return response;
  } catch (error) {
    if (request.signal?.aborted) throw error;
    await confirmOriginFailure();
    if (generation !== epoch) return missing();
    if (url.pathname === "/api/backend/items/states") {
      const states = await cachedStates(cache, request);
      if (states) return states;
    }
    const collection = await cachedCollection(cache, request);
    if (collection) return collection;
    const history = await cachedHistory(cache, request);
    if (history) return history;
    const saved = await cache.match(key);
    return saved ? offlineResponse(saved) : missing();
  }
}

async function immutable(request, event) {
  // An offline document from a previous build must retain its matching chunks.
  const current = await caches.open(ASSET_CACHE);
  const currentSaved = await current.match(request);
  if (currentSaved) return currentSaved;
  const saved = await caches.match(request);
  if (saved) {
    // Shared hashes may still live only in an older build. Retain a current
    // copy before PRUNE_BUILDS retires that build's cache.
    await keep(event, safePut(current, request, saved.clone()));
    return saved;
  }
  const response = await network(request);
  if (response.ok) await keep(event, safePut(current, request, response.clone()));
  return response;
}
async function documentKey(request) {
  const url = new URL(canonical(request));
  // Detail query strings carry presentation / preview context, not another title.
  if (/^\/details\/(movie|tv)\/\d+\/?$/.test(url.pathname)) {
    url.search = "";
    url.pathname = url.pathname.replace(/\/$/, "");
  }
  url.hash = "";
  url.searchParams.set("__owner", (await session()).owner || "anonymous");
  return url.href;
}
async function savedDocument(request) {
  const key = await documentKey(request);
  const names = (await caches.keys()).filter((name) => name.startsWith("showverse-shell-"));
  names.sort((a, b) => a === SHELL_CACHE ? -1 : b === SHELL_CACHE ? 1 : 0);
  for (const name of names) {
    const saved = await (await caches.open(name)).match(key);
    if (saved) return saved;
  }
  return null;
}
// UNA SOLA COPIA DE CADA PÁGINA. Al guardar una ruta en este build se retira la
// del build anterior, y un build que se queda sin páginas se borra con su
// JavaScript. Antes solo se podaba (PRUNE_BUILDS) tras una preparación SIN
// NINGÚN fallo: con uno solo, cada despliegue sumaba otra copia completa de
// todas las fichas (~420 KB cada una), el espacio se agotaba y la copia se
// cortaba siempre hacia el mismo número de páginas («Copia parcial»).
// `exceptCurrent` = false también la quita de este build (la ruta ya no existe).
async function retireDocument(key, { exceptCurrent = true } = {}) {
  let retired = false;
  for (const name of await caches.keys()) {
    if (!name.startsWith("showverse-shell-") || (exceptCurrent && name === SHELL_CACHE)) continue;
    const cache = await caches.open(name);
    if (await cache.delete(key)) retired = true;
    if (name !== SHELL_CACHE && !(await cache.keys()).length) {
      await caches.delete(name);
      await caches.delete(name.replace("showverse-shell-", "showverse-assets-"));
    }
  }
  return retired;
}
async function saveDocument(request, response, generation = epoch) {
  const key = await documentKey(request);
  const copy = response.clone();
  const html = await response.text();
  const assets = new Set([...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
    .map((match) => absolute(match[1].replaceAll("&amp;", "&")))
    .filter((url) => new URL(url).origin === self.location.origin && new URL(url).pathname.startsWith("/_next/static/")));
  // Includes CSS/fonts and page entry chunks even when reached through Next's
  // client router, which otherwise only stores an RSC fragment, not a document.
  const loaded = await Promise.all([...assets].map((url) => immutable(new Request(url)).catch(() => null)));
  if (loaded.some((asset) => !asset?.ok)) return false;
  const shell = await caches.open(SHELL_CACHE);
  let saved = await tryPut(shell, key, copy.clone(), generation);
  // Sin espacio: la copia vieja de ESTA ruta ocupa lo mismo que la nueva y va a
  // sobrar en cuanto se guarde. Se retira antes y se reintenta una vez.
  if (saved === false && await retireDocument(key)) saved = await tryPut(shell, key, copy, generation);
  if (saved === false) await reportStorageFull();
  if (saved) await retireDocument(key);
  return saved;
}
// The saved document already embeds this route's complete Flight stream in its
// `self.__next_f.push([1, "..."])` scripts: concatenated, it is byte-identical
// to the `.rsc` Next itself serves for the route. It is a full-tree (root)
// payload, so it is valid whatever tree the client currently has. Serving it
// lets the App Router navigate offline without loading a new document, which
// in the installed PWA always shows the browser's loading bar. Only documents
// of THIS build qualify: the client rejects a foreign build id (`b`) anyway and
// falls back to a document navigation.
async function savedFlight(request) {
  const saved = await (await caches.open(SHELL_CACHE)).match(await documentKey(request));
  if (!saved) return null;
  const html = await saved.text();
  const encoder = new TextEncoder();
  const parts = [];
  for (const match of html.matchAll(/<script[^>]*>self\.__next_f\.push\(([\s\S]*?)\)<\/script>/g)) {
    let entry;
    try { entry = JSON.parse(match[1]); } catch { return null; }
    if (entry[0] === 1) parts.push(encoder.encode(entry[1]));
    else if (entry[0] === 3) parts.push(Uint8Array.from(atob(entry[1]), (char) => char.charCodeAt(0)));
  }
  if (!parts.length) return null;
  return new Response(new Blob(parts), {
    status: 200,
    headers: { "Content-Type": "text/x-component", "Cache-Control": "no-store", "X-Showverse-Offline": "1" },
  });
}
const isRscPrefetch = (request) => request.headers.has("Next-Router-Prefetch") || request.headers.has("Next-Router-Segment-Prefetch");

// Ventanas cuyo documento salió de la copia guardada porque el servidor no
// respondía: al arrancar preguntan (OFFLINE_STATUS) y ponen el aviso «Sin
// conexión» sin repetir la comprobación entera, que tarda decenas de segundos.
const servedOffline = new Set();
function markServedOffline(event) {
  const id = event?.resultingClientId;
  if (!id) return;
  servedOffline.add(id);
  if (servedOffline.size > 20) servedOffline.delete(servedOffline.values().next().value);
}
// Página guardada a la que abrir cuando no hay copia de la pedida y no hay
// ninguna otra abierta que conservar.
const FALLBACK_ROUTES = ["/", "/favorites", "/watchlist", "/history", "/in-progress"];
async function savedFallback(request) {
  const current = new URL(request.url).pathname;
  for (const path of FALLBACK_ROUTES) {
    if (path !== current && await savedDocument(absolute(path))) return absolute(path);
  }
  return null;
}
const hasOpenWindow = async () => (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).length > 0;

async function navigation(request, event) {
  const generation = epoch;
  try {
    if (Date.now() < offlineUntil) throw new Error("offline");
    const response = await network(request);
    if (unavailable(response)) throw new Error("origin unavailable");
    if (response.ok && !response.redirected && (response.headers.get("Content-Type") || "").includes("text/html")) {
      await keep(event, saveDocument(request, response.clone(), generation));
    }
    return response;
  } catch {
    await confirmOriginFailure();
    if (generation === epoch) {
      const saved = await savedDocument(request);
      if (saved) { markServedOffline(event); return offlineResponse(saved); }
      // Sin ninguna página abierta (la app de Android al arrancar en frío en la
      // última página vista, o una pestaña nueva) el 204 de abajo no conserva
      // nada: dejaba la pantalla vacía. Se abre otra página guardada y, si no
      // hay ninguna, la carga falla para que la app lo explique.
      if (event && !(await hasOpenWindow())) {
        const fallback = await savedFallback(request);
        return fallback ? Response.redirect(fallback, 302) : Response.error();
      }
    }
    // A navigation response with 204 leaves the current document in place.
    // This also protects address-bar / unguarded navigations without replacing
    // the app with an offline screen, an error document, or the wrong route.
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }
}

// UNA FICHA YA PREPARADA NO SE VUELVE A PREPARAR EN UN TIEMPO. Cada apertura de
// la ficha o del modal lateral repetía el documento entero, ~8 lecturas y TODAS
// las temporadas, duplicando lo que la propia página acababa de pedir. Lo que la
// página vuelve a pedir ya refresca su copia al pasar por apiRead.
const TITLE_FRESH_MS = 6 * 60 * 60 * 1000;
const titleMarker = (mediaType, id) => absolute(`/__offline/title/${mediaType}/${id}`);
async function titleIsFresh(mediaType, id, owner) {
  const saved = await (await caches.open(META_CACHE)).match(titleMarker(mediaType, id));
  const mark = saved ? await saved.json().catch(() => null) : null;
  return Boolean(mark && mark.owner === owner && mark.build === VERSION && Date.now() - mark.at < TITLE_FRESH_MS
    && await savedDocument(`/details/${mediaType}/${id}`));
}

async function prepareTitle(message) {
  const { mediaType, id } = message;
  if (!["movie", "tv"].includes(mediaType) || !/^\d+$/.test(String(id))) return { ok: false };
  const owner = (await session()).owner;
  const key = `${owner}:${mediaType}:${id}`;
  if (titlePreparations.has(key)) return titlePreparations.get(key);
  if (await titleIsFresh(mediaType, id, owner)) return { ok: true, fresh: true };
  const work = (async () => {
    await apiRead(new Request(absolute("/api/auth/me"), { credentials: "include" }));
    const generation = epoch;
    const path = `/details/${mediaType}/${id}`;
    const type = mediaType === "tv" ? "show" : "movie";
    const qs = `type=${type}&tmdbId=${id}`;
    const paths = [
      `/api/trakt/item/status?${qs}`, `/api/trakt/${type}/watched?tmdbId=${id}`,
      `/api/trakt/scoreboard?${qs}`, `/api/trakt/scoreboard?${qs}&includeStats=0`,
      `/api/trakt/stats?${qs}`, `/api/community/${mediaType}/${id}/sentiment`,
      `/api/community/${mediaType}/${id}/comments?tab=comments&page=1&limit=20`,
      `/api/community/${mediaType}/${id}/lists?limit=20`,
    ];
    // La misma URL que pide la ficha (contentLocaleQuery): el español no la cambia.
    const locale = await inEnglish() ? "?language=en-US" : "";
    if (mediaType === "tv") for (const season of message.seasons || []) {
      if (Number.isInteger(season) && season >= 0) paths.push(`/api/tmdb/tv/${id}/season/${season}${locale}`);
    }
    // Owned by event.waitUntil, not by the lifetime of DetailsClient/modal.
    await Promise.all([
      navigation(new Request(absolute(path), { headers: { Accept: "text/html" }, credentials: "include" })),
      (async () => {
        for (let start = 0; start < paths.length && generation === epoch; start += 4) {
          await Promise.all(paths.slice(start, start + 4).map((url) => apiRead(new Request(absolute(url), { credentials: "include" })).catch(() => null)));
        }
      })(),
    ]);
    const ok = generation === epoch && Boolean(await savedDocument(path));
    if (ok) {
      try {
        await (await caches.open(META_CACHE)).put(titleMarker(mediaType, id),
          jsonResponse({ owner: (await session()).owner, build: VERSION, at: Date.now() }, 200));
      } catch { /* cuota: se prepara de nuevo la próxima vez */ }
    }
    return { ok };
  })().finally(() => titlePreparations.delete(key));
  titlePreparations.set(key, work);
  return work;
}

async function probeHealth(request) {
  try {
    const response = await network(request, 4500);
    const payload = response.ok ? await response.clone().json().catch(() => null) : null;
    return { response, online: Boolean(response.ok && payload?.ok === true) };
  } catch { return { response: null, online: false }; }
}
const deviceOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;
async function health(request) {
  let result = await probeHealth(request);
  // Sin red en el dispositivo no hay nada que confirmar (ver HEALTH_CONFIRM_MS).
  if (!result.online && !deviceOffline()) {
    await new Promise((resolve) => setTimeout(resolve, HEALTH_CONFIRM_MS));
    // Petición nueva: la del cliente puede haberse cancelado mientras tanto.
    result = await probeHealth(new Request(request.url, { cache: "no-store" }));
  }
  await connectivity(result.online);
  return result.online ? result.response : missing();
}

async function cacheIdentity() {
  const cache = await caches.open(IDENTITY_CACHE);
  await Promise.all(IDENTITY_ASSETS.map(async (path) => {
    try {
      const response = await fetch(path, { cache: "no-cache" });
      if (response.ok) await cache.put(path, response);
    } catch { /* sin red: se conserva la copia anterior */ }
  }));
}
// Red primero (un icono nuevo se recoge en cuanto hay conexión) y, sin ella,
// la copia estable. La clave es la ruta sin query: `?v=2` y similares son la
// misma imagen.
async function identity(request) {
  const cache = await caches.open(IDENTITY_CACHE);
  const key = new URL(request.url).pathname;
  try {
    if (Date.now() < offlineUntil) throw new Error("offline");
    const response = await network(request);
    if (unavailable(response)) throw new Error("origin unavailable");
    if (response.ok) {
      try { await cache.put(key, response.clone()); } catch { /* cuota */ }
    }
    return response;
  } catch {
    return (await cache.match(key)) || (await caches.match(request, { ignoreSearch: true })) || Response.error();
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(Promise.all([cacheIdentity(), self.skipWaiting()]));
});
self.addEventListener("activate", (event) => {
  // Do not erase private snapshots on deploy. Page preparation replaces saved
  // documents first; PRUNE_BUILDS then retires their old executable assets.
  event.waitUntil(Promise.all([
    self.clients.claim(),
    ...OPAQUE_IMAGE_CACHES.map((name) => caches.delete(name)),
  ]));
});
self.addEventListener("message", (event) => {
  const message = event.data;
  if (message === "SKIP_WAITING") { self.skipWaiting(); return; }
  event.waitUntil((async () => {
    let result = { ok: true };
    if (message?.type === "OFFLINE_CLEAR") await changeOwner(null, { force: true });
    if (message?.type === "OFFLINE_PREPARE_BEGIN") storageFull = false;
    if (message?.type === "OFFLINE_STATUS") result = { owner: (await session()).owner, online: Date.now() >= offlineUntil, storageFull, servedOffline: servedOffline.has(event.source?.id) };
    if (message?.type === "OFFLINE_PREPARE_TITLE") result = await prepareTitle(message);
    if (message?.type === "OFFLINE_HAS_ROUTE") {
      const url = new URL(message.path, self.location.origin);
      result = { available: url.origin === self.location.origin && !url.pathname.startsWith("/api/") && Boolean(await savedDocument(url.href)) };
    }
    if (message?.type === "OFFLINE_COLLECTION") {
      const owner = (await session()).owner;
      result = { ok: false };
      if (owner && message.owner === owner && /^\/api\/users\/[^/]+\/[a-z]+$/.test(message.path) && Array.isArray(message.items)) {
        const cache = await dataCache(owner);
        const saved = await safePut(cache, absolute(`/__offline/collection${message.path}`), jsonResponse({ items: message.items }, 200));
        result = { ok: saved === true };
      }
    }
    if (message?.type === "OFFLINE_SAVE_ROUTE") {
      const url = new URL(message.path, self.location.origin);
      if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
      const key = await documentKey(url.href);
      const shell = await caches.open(SHELL_CACHE);
      // Reanudar una copia interrumpida: lo que ya se guardó en esta pasada (en
      // este build y después de `freshSince`) no se vuelve a descargar.
      const fresh = Number(message.freshSince) > 0 ? await shell.match(key) : null;
      if (fresh && Number(fresh.headers.get("X-Showverse-Saved-At")) >= Number(message.freshSince)) {
        result = { ok: true, reused: true };
      } else {
        const response = await navigation(new Request(url, { headers: { Accept: "text/html" }, credentials: "include" }));
        const target = response.redirected ? new URL(response.url) : null;
        const moved = target && target.origin === self.location.origin && !target.pathname.startsWith("/api/")
          && !/^\/(?:login|register|auth)(?:\/|$)/.test(target.pathname) && target.pathname !== url.pathname;
        if ([404, 410].includes(response.status)) {
          // La página ya no existe (una lista borrada, un título retirado): se
          // olvida. Si no, contaría como fallo en cada copia para siempre.
          await retireDocument(key, { exceptCurrent: false });
          result = { ok: false, gone: true };
        } else if (moved && response.ok) {
          // La ruta se ha MUDADO (p. ej. /profile/neural → /profile/neuronal):
          // se olvida la vieja y se guarda la nueva, que ya viene en la
          // respuesta. Una redirección al login NO entra aquí: sería la sesión,
          // no la página, y se conserva la copia.
          await retireDocument(key, { exceptCurrent: false });
          await saveDocument(new Request(target.href, { headers: { Accept: "text/html" } }), response);
          result = { ok: false, gone: true, movedTo: target.pathname + target.search };
        } else {
          // Only a copy in THIS build's shell counts: an older build's document
          // would still run that build's code offline.
          const current = await shell.match(key);
          result = { ok: response.status === 200 && !response.redirected && response.headers.get("X-Showverse-Offline") !== "1" && Boolean(current) };
        }
      }
    }
    if (message?.type === "OFFLINE_ROUTES") {
      const owner = (await session()).owner || "anonymous";
      const paths = new Set();
      for (const name of (await caches.keys()).filter((key) => key.startsWith("showverse-shell-"))) {
        for (const key of await (await caches.open(name)).keys()) {
          const url = new URL(key.url);
          if (url.searchParams.get("__owner") !== owner) continue;
          url.searchParams.delete("__owner");
          paths.add(url.pathname + url.search);
        }
      }
      // Más las fichas de TODOS los títulos visitados por la cuenta (índice
      // estable de META, ver prepareTitle): una ficha cuya copia se perdió
      // vuelve a guardarse en la siguiente copia en vez de faltar para siempre.
      const meta = await caches.open(META_CACHE);
      const prefix = absolute("/__offline/title/");
      for (const request of await meta.keys()) {
        if (!request.url.startsWith(prefix)) continue;
        const [mediaType, id] = request.url.slice(prefix.length).split("/");
        if (!["movie", "tv"].includes(mediaType) || !/^\d+$/.test(id || "")) continue;
        const mark = await (await meta.match(request))?.json().catch(() => null);
        if (mark?.owner === owner) paths.add(`/details/${mediaType}/${id}`);
      }
      result = { paths: [...paths] };
    }
    if (message?.type === "PRUNE_BUILDS") {
      // SOLO LO QUE YA TIENE RELEVO. La copia puede haber guardado parte de las
      // páginas con el worker del build anterior (un despliegue a mitad de la
      // copia, o una copia reanudada): borrar ese build entero se llevaba fichas
      // sin copia en el actual, que además dejaban de figurar en OFFLINE_ROUTES
      // y no se recuperaban nunca. Se quita de cada build anterior lo que ya está
      // en este; el build queda borrado, con su JavaScript, solo si se vacía.
      const keys = await caches.keys();
      const current = new Set((await (await caches.open(SHELL_CACHE)).keys()).map((request) => request.url));
      // Un worker que aún no ha cedido el sitio no poda un build POSTERIOR al
      // suyo: las versiones son marcas de tiempo del despliegue.
      const newer = (name) => Number(name.slice("showverse-shell-".length)) > Number(VERSION);
      for (const name of keys.filter((k) => k.startsWith("showverse-shell-") && k !== SHELL_CACHE && !newer(k))) {
        const cache = await caches.open(name);
        for (const request of await cache.keys()) if (current.has(request.url)) await cache.delete(request);
        if (!(await cache.keys()).length) await caches.delete(name);
      }
      const shells = new Set((await caches.keys()).filter((k) => k.startsWith("showverse-shell-")));
      await Promise.all((await caches.keys()).filter((k) => k.startsWith("showverse-assets-") && k !== ASSET_CACHE
        && !shells.has(k.replace("showverse-assets-", "showverse-shell-"))).map((k) => caches.delete(k)));
    }
    event.ports?.[0]?.postMessage(result);
  })().catch(() => event.ports?.[0]?.postMessage({ ok: false })));
});

// ── Notificaciones push ─────────────────────────────────────────────────────
// El backend (backend/src/lib/push.js) manda { title, body, url, image, tag,
// alertIds }. Con la app A LA VISTA el aviso se enseña dentro, como ventana
// emergente (InAppNotifications); si no, como notificación del sistema.
function pushPayload(event) {
  try {
    const message = event.data?.json();
    return message && typeof message.title === "string" ? message : null;
  } catch {
    return null;
  }
}

async function appWindows() {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  return windows.filter((client) => new URL(client.url).origin === self.location.origin);
}

self.addEventListener("push", (event) => {
  const message = pushPayload(event);
  if (!message) return;
  event.waitUntil((async () => {
    const windows = await appWindows();
    if (windows.some((client) => client.focused || client.visibilityState === "visible")) {
      for (const client of windows) client.postMessage({ type: "TSV_PUSH", message });
      return;
    }
    await self.registration.showNotification(message.title, {
      body: message.body || "",
      icon: "/pwa-icon-192.png",
      badge: "/pwa-icon-192.png",
      ...(message.image && { image: message.image }),
      // Mismo título, misma notificación: la nueva sustituye a la anterior.
      ...(message.tag && { tag: message.tag, renotify: true }),
      data: { url: message.url || "/" },
    });
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin);
  if (target.origin !== self.location.origin) return;
  const path = target.pathname + target.search;
  event.waitUntil((async () => {
    const [client] = await appWindows();
    if (client) {
      // La página navega con el router (sin recargar la app entera).
      await client.focus();
      client.postMessage({ type: "TSV_NAVIGATE", path });
      return;
    }
    await self.clients.openWindow(path);
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === "/api/health") { event.respondWith(health(request)); return; }
  if (url.pathname.startsWith("/api/")) {
    if (request.method !== "GET" && !READ_POSTS.has(url.pathname)) {
      event.respondWith((async () => {
        if (url.pathname === "/api/auth/logout") await changeOwner(null);
        if (Date.now() < offlineUntil) return jsonResponse({ offline: true, error: await inEnglish()
          ? "Offline mode: view only. No changes have been saved."
          : "Modo sin conexión: solo consulta. No se ha guardado ningún cambio." });
        const response = await fetch(request);
        if (response.ok && ["/api/auth/login", "/api/auth/register", "/api/auth/google/native"].includes(url.pathname)) {
          const auth = await response.clone().json().catch(() => null);
          if (auth?.user?.id) await changeOwner(String(auth.user.id));
        }
        // Writes are never replayed. Refresh cached reads after a confirmed write.
        if (response.ok) await broadcast({ type: "OFFLINE_DATA_CHANGED" });
        return response;
      })());
      return;
    }
    if (!excludedApi(url.pathname)) event.respondWith(apiRead(request, event));
    return;
  }
  if (request.method !== "GET") return;
  if (isIdentityAsset(url)) { event.respondWith(identity(request)); return; }
  if (url.pathname.startsWith("/_next/static/")) { event.respondWith(immutable(request, event)); return; }
  if (isRscRequest(request, url)) {
    // Network flight responses are never cached: they depend on the router tree
    // sent by the client. Offline, a navigation (not a prefetch, whose segment
    // format differs) is answered with the full-tree stream of the saved page.
    // Anything else fails and Next falls back to a document navigation.
    event.respondWith((async () => {
      const generation = epoch;
      try {
        if (Date.now() < offlineUntil) throw new Error("offline");
        const response = await network(request);
        if (unavailable(response)) throw new Error("origin unavailable");
        return response;
      } catch {
        if (isRscPrefetch(request)) return Response.error();
        await confirmOriginFailure();
        const saved = generation === epoch ? await savedFlight(request).catch(() => null) : null;
        return saved || Response.error();
      }
    })());
    return;
  }
  if (isNavigation(request)) { event.respondWith(navigation(request, event)); return; }
  event.respondWith((async () => {
    const cache = await caches.open(ASSET_CACHE);
    try {
      const response = await network(request);
      if (unavailable(response)) throw new Error("offline");
      if (response.ok) keep(event, safePut(cache, request, response.clone()));
      return response;
    } catch { return (await caches.match(request)) || Response.error(); }
  })());
});
