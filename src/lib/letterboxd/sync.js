"use client";

// Sincronización completa con Letterboxd desde el navegador:
//
//   1. La extensión de The Show Verse descarga la exportación oficial de
//      Letterboxd con la sesión de letterboxd.com de este navegador
//      (netflix-extension/letterboxd-export.js). Letterboxd bloquea las
//      lecturas desde el servidor; desde el navegador de la persona, no.
//   2. Se lee aquí (lib/letterboxd/export) y se envía por tandas a
//      /api/letterboxd/import, solo lo nuevo o cambiado desde la última vez.
//   3. Se avisa al backend para que dé el historial por sincronizado.

import {
  LETTERBOXD_APP_PUSH_EVENT,
  pairLetterboxdApp,
  readLetterboxdAppPush,
  startLetterboxdAppPush,
} from "../android/appBridge.js";
import {
  buildLetterboxdImport,
  chunkLetterboxdImport,
  letterboxdChunkKeys,
  pendingLetterboxdImport,
  readLetterboxdFiles,
} from "./export.js";
import { tr } from "../language/activeLanguage.js";

const EXTENSION_ID = process.env.NEXT_PUBLIC_NETFLIX_EXTENSION_ID || "";
const EXPORT_TIMEOUT_MS = 150000;
const PING_TIMEOUT_MS = 1500;
// v3: cada película se identifica por su ficha de Letterboxd; se reenvía todo
// una vez para que el backend corrija lo guardado mal (letterboxdRepair).
// v4: el backend reconoce también las fichas equivocadas que nadie le señala.
const SYNCED_KEY_PREFIX = "showverse:letterboxd:synced:v4:";
const AUTO_KEY = "showverse:letterboxd:lastAutoSync";
export const LETTERBOXD_AUTO_SYNC_MS = 24 * 60 * 60 * 1000;

export class LetterboxdSyncError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function viaExtensionId(message, timeoutMs) {
  return new Promise((resolve) => {
    const runtime = typeof window !== "undefined" ? window.chrome?.runtime : null;
    if (!EXTENSION_ID || typeof runtime?.sendMessage !== "function") {
      resolve(null);
      return;
    }
    const timer = window.setTimeout(() => resolve(null), timeoutMs);
    try {
      runtime.sendMessage(EXTENSION_ID, message, (response) => {
        window.clearTimeout(timer);
        resolve(runtime.lastError ? null : response || null);
      });
    } catch {
      window.clearTimeout(timer);
      resolve(null);
    }
  });
}

// Puente por eventos del DOM (content-showverse.js), cuando no hay mensajería por ID.
function viaDomEvents(requestEvent, responseEvent, timeoutMs) {
  return new Promise((resolve) => {
    if (typeof document === "undefined") {
      resolve(null);
      return;
    }
    const timer = window.setTimeout(() => {
      document.removeEventListener(responseEvent, onResponse);
      resolve(null);
    }, timeoutMs);
    function onResponse(event) {
      window.clearTimeout(timer);
      document.removeEventListener(responseEvent, onResponse);
      resolve(event?.detail || null);
    }
    document.addEventListener(responseEvent, onResponse);
    document.dispatchEvent(new CustomEvent(requestEvent));
  });
}

/** ¿Está la extensión en este navegador? */
export async function detectShowVerseExtension() {
  const byId = await viaExtensionId({ action: "ping" }, PING_TIMEOUT_MS);
  if (byId?.installed || byId?.success) return true;
  const byDom = await viaDomEvents("request-tsv-ext-ping", "response-tsv-ext-ping", PING_TIMEOUT_MS);
  return Boolean(byDom?.installed);
}

/** Pide a la extensión la exportación de Letterboxd. Devuelve un ArrayBuffer. */
export async function requestLetterboxdExport() {
  const response =
    (await viaExtensionId({ action: "letterboxdExport" }, EXPORT_TIMEOUT_MS)) ||
    (await viaDomEvents("request-letterboxd-export", "response-letterboxd-export", EXPORT_TIMEOUT_MS));
  if (!response) {
    throw new LetterboxdSyncError(
      "no_extension",
      tr("No responde la extensión de The Show Verse. Instálala o actualízala (versión 3.2 o posterior) y recarga la página."),
    );
  }
  if (!response.success || !response.base64) {
    throw new LetterboxdSyncError(response.code || "export", response.error || tr("No se pudo descargar la exportación de Letterboxd."));
  }
  const binary = atob(response.base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes.buffer;
}

/**
 * «Enviar ahora»: la extensión envía ya a Letterboxd la cola pendiente, sin
 * esperar a su pasada de cada 2 minutos. Devuelve { sent, failed, skipped }.
 */
function askExtensionPush() {
  return (async () =>
    (await viaExtensionId({ action: "letterboxdPush" }, EXPORT_TIMEOUT_MS)) ||
    (await viaDomEvents("request-letterboxd-push", "response-letterboxd-push", EXPORT_TIMEOUT_MS)))();
}

/**
 * Vuelve a vincular la extensión de este navegador con la cuenta (el mismo
 * paso que «Conectar» en Plataformas de streaming): un token nuevo en el
 * servidor y guardado en la extensión. Hace falta cuando el token que guarda
 * la extensión ya no existe (se borró su vinculación): sin él la extensión no
 * puede leer la cola de envíos y nada llega a Letterboxd.
 */
export async function relinkShowVerseExtension({ email, userId } = {}) {
  let deviceId;
  try {
    deviceId = window.localStorage.getItem("tsv.streaming.browserDeviceId");
    if (!deviceId) {
      deviceId = crypto.randomUUID();
      window.localStorage.setItem("tsv.streaming.browserDeviceId", deviceId);
    }
  } catch {
    deviceId = crypto.randomUUID();
  }
  const bindEmail = email || `tsv-${userId || "user"}@users.theshowverse.local`;
  const res = await fetch("/api/netflix/connect", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: bindEmail, deviceId, profileName: "Streaming" }),
  }).catch(() => null);
  const json = res ? await res.json().catch(() => ({})) : {};
  if (!res?.ok || !json.syncToken) return false;
  const payload = { syncToken: json.syncToken, email: bindEmail, profileName: "Streaming" };
  const bound =
    (await viaExtensionId({ action: "storeSyncConfig", origin: window.location.origin, ...payload }, PING_TIMEOUT_MS * 4)) ||
    (await new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        document.removeEventListener("response-netflix-bind", onResponse);
        resolve(null);
      }, 6000);
      function onResponse(event) {
        window.clearTimeout(timer);
        document.removeEventListener("response-netflix-bind", onResponse);
        resolve(event?.detail || null);
      }
      document.addEventListener("response-netflix-bind", onResponse);
      document.dispatchEvent(new CustomEvent("request-netflix-bind", { detail: payload }));
    }));
  if (bound?.success) window.dispatchEvent(new CustomEvent("netflix-connection-changed", { detail: { connected: true } }));
  return Boolean(bound?.success);
}

/**
 * Libera la cola en el servidor: lo fallido vuelve a pendiente y lo recién
 * marcado no espera sus 10 minutos. Sin esto, «Enviar ahora» no mandaba nada
 * con solo envíos fallidos o recién hechos y decía «nada pendiente».
 */
async function releaseLetterboxdOutbox() {
  const res = await fetch("/api/letterboxd/connection/push", { method: "POST" }).catch(() => null);
  return Boolean(res?.ok);
}

const APP_PUSH_TIMEOUT_MS = 5 * 60 * 1000;

/** Vincula la app (solo para el envío a Letterboxd) con un token nuevo. */
async function pairAppForLetterboxd(deviceId) {
  const res = await fetch("/api/netflix/pair-mobile", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(deviceId ? { deviceId } : {}),
  }).catch(() => null);
  const json = res ? await res.json().catch(() => ({})) : {};
  if (!res?.ok || !json.syncToken) return false;
  return pairLetterboxdApp(json.syncToken, window.location.origin);
}

/** Una pasada de la app y su resultado (el evento con `success`), o null si no llega. */
function askAppPush() {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => done(null), APP_PUSH_TIMEOUT_MS);
    function onResult(event) {
      // El aviso de «sesión iniciada» no trae `success`: no es el final de una pasada.
      if (typeof event?.detail?.success === "boolean") done(event.detail);
    }
    function done(value) {
      window.clearTimeout(timer);
      window.removeEventListener(LETTERBOXD_APP_PUSH_EVENT, onResult);
      resolve(value);
    }
    window.addEventListener(LETTERBOXD_APP_PUSH_EVENT, onResult);
    if (!startLetterboxdAppPush()) done(null);
  });
}

/** «Enviar ahora» dentro de la app de Android: lo envía la propia app. */
async function requestAppLetterboxdPush(status) {
  if (!status.linked) await pairAppForLetterboxd(status.deviceId);
  let response = await askAppPush();
  // Token de la app rechazado (se borró su vinculación): uno nuevo y otra vez.
  if (response && !response.success && response.code === "unauthorized") {
    if (await pairAppForLetterboxd(status.deviceId)) response = await askAppPush();
  }
  return response;
}

export async function requestLetterboxdPush({ email, userId } = {}) {
  await releaseLetterboxdOutbox();
  const appPush = readLetterboxdAppPush();
  if (appPush) {
    const response = await requestAppLetterboxdPush(appPush);
    if (!response) throw new LetterboxdSyncError("push", tr("La app no terminó de enviar a Letterboxd. Vuelve a intentarlo."));
    if (!response.success) {
      const message =
        response.code === "not_logged_in"
          ? tr("Inicia sesión en Letterboxd dentro de la app para enviar tus cambios.")
          : response.code === "unauthorized"
            ? tr("No se pudo vincular la app con tu cuenta. Vuelve a intentarlo.")
            : response.error || tr("No se pudo enviar a Letterboxd.");
      throw new LetterboxdSyncError(response.code || "push", message);
    }
    return {
      sent: Number(response.sent || 0),
      failed: Number(response.failed || 0),
      skipped: Number(response.skipped || 0),
    };
  }
  let response = await askExtensionPush();
  // Token de la extensión rechazado: se vuelve a vincular sola y se reintenta.
  if (response && !response.success && response.code === "unauthorized") {
    if (await relinkShowVerseExtension({ email, userId })) response = await askExtensionPush();
  }
  if (!response) {
    throw new LetterboxdSyncError(
      "no_extension",
      tr("No responde la extensión de The Show Verse. Instálala o actualízala (versión 3.5 o posterior) y recarga la página."),
    );
  }
  if (!response.success) {
    const message =
      response.code === "not_logged_in"
        ? tr("Inicia sesión en letterboxd.com en este navegador para enviar tus cambios.")
        : response.code === "unauthorized"
          ? tr("La extensión no está vinculada a tu cuenta. Vincúlala en Plataformas de streaming y vuelve a intentarlo.")
          : response.error || tr("No se pudo enviar a Letterboxd.");
    throw new LetterboxdSyncError(response.code || "push", message);
  }
  return {
    sent: Number(response.sent || 0),
    failed: Number(response.failed || 0),
    skipped: Number(response.skipped || 0),
  };
}

function storageKey(username) {
  return `${SYNCED_KEY_PREFIX}${String(username || "").toLowerCase()}`;
}

function readSyncedKeys(username) {
  try {
    const raw = window.localStorage.getItem(storageKey(username));
    const list = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(list) ? list : []);
  } catch {
    return new Set();
  }
}

function writeSyncedKeys(username, keys) {
  try {
    window.localStorage.setItem(storageKey(username), JSON.stringify([...keys]));
  } catch {
    /* sin almacenamiento: la próxima vez se reenvía todo (el backend no duplica) */
  }
}

export function readLastAutoSync() {
  try {
    return Number(window.localStorage.getItem(AUTO_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function writeLastAutoSync(value = Date.now()) {
  try {
    window.localStorage.setItem(AUTO_KEY, String(value));
  } catch {
    /* sin almacenamiento */
  }
}

/**
 * Envía la importación por tandas a /api/letterboxd/import.
 * @param onChunk  ({ done, total, totals }) tras cada tanda.
 * @param onChunkDone  (chunk, json) tras cada tanda importada (para recordar sus claves).
 */
export async function runLetterboxdImport(data, { onChunk, onChunkDone, isCancelled, payloads = null } = {}) {
  const chunks = chunkLetterboxdImport(data);
  const totals = {
    historyImported: 0,
    historySkipped: 0,
    ratingsImported: 0,
    ratingsUpdated: 0,
    favoritesImported: 0,
    watchlistImported: 0,
    reviewsImported: 0,
    resolved: 0,
    missing: [],
  };
  let done = 0;
  for (let index = 0; index < chunks.length; index += 1) {
    if (isCancelled?.()) return { totals, cancelled: true };
    const chunk = chunks[index];
    const res = await fetch("/api/letterboxd/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Con la tanda ya resuelta en la simulación, no se vuelve a consultar TMDb.
      body: JSON.stringify(
        payloads?.[index]
          ? { payload: payloads[index], rivals: chunk.rivals, reset: index === 0 }
          : { ...chunk, reset: index === 0 },
      ),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new LetterboxdSyncError("import", json?.error || tr("No se pudo importar desde Letterboxd."));
    const history = json?.import?.chunk?.history || {};
    const ratings = json?.import?.chunk?.ratings || {};
    totals.historyImported += Number(history.imported || 0);
    totals.historySkipped += Number(history.skipped || 0);
    totals.ratingsImported += Number(ratings.imported || 0);
    totals.ratingsUpdated += Number(ratings.updated || 0);
    totals.favoritesImported += Number(json?.import?.chunk?.favorites?.imported || 0);
    totals.watchlistImported += Number(json?.import?.chunk?.watchlist?.imported || 0);
    totals.reviewsImported += Number(json?.import?.chunk?.reviews?.imported || 0);
    totals.resolved += Number(json?.resolved || 0);
    totals.missing.push(...(Array.isArray(json?.missing) ? json.missing : []));
    done += chunk.films.length;
    onChunkDone?.(chunk, json);
    onChunk?.({ done, total: data.films.length, totals: { ...totals, missing: [...totals.missing] } });
  }
  return { totals, cancelled: false };
}

/**
 * Simulación de la importación (nada se escribe): por tandas, lo que entraría
 * y la tanda ya resuelta a TMDb para importarla luego tal cual.
 * @returns {{ summary, payloads, unconfirmed, cancelled }}
 */
export async function previewLetterboxdImport(data, { onChunk, isCancelled } = {}) {
  const chunks = chunkLetterboxdImport(data);
  const summary = { history: 0, ratings: 0, favorites: 0, watchlist: 0, reviews: 0, titleCount: 0, titles: [], missing: [] };
  const payloads = [];
  const unconfirmed = [];
  const titleKeys = new Set();
  let done = 0;
  for (let index = 0; index < chunks.length; index += 1) {
    if (isCancelled?.()) return { summary, payloads, unconfirmed, cancelled: true };
    const chunk = chunks[index];
    const res = await fetch("/api/letterboxd/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...chunk, dryRun: true }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.payload) {
      throw new LetterboxdSyncError("import", json?.error || tr("No se pudo comprobar qué hay nuevo en Letterboxd."));
    }
    payloads.push(json.payload);
    unconfirmed.push(...(json.unconfirmed || []));
    const preview = json.preview || {};
    for (const key of ["history", "ratings", "favorites", "watchlist", "reviews"]) {
      summary[key] += Number(preview[key] || 0);
    }
    // Las tandas van por película: un título no se repite entre tandas.
    summary.titleCount += Number(preview.titleCount || 0);
    for (const title of Array.isArray(preview.titles) ? preview.titles : []) {
      const key = `${title.tmdbId}:${title.mediaType}`;
      if (titleKeys.has(key) || summary.titles.length >= 50) continue;
      titleKeys.add(key);
      summary.titles.push(title);
    }
    summary.missing.push(...(Array.isArray(json?.missing) ? json.missing : []));
    done += chunk.films.length;
    onChunk?.({ done, total: data.films.length });
  }
  return { summary, payloads, unconfirmed, cancelled: false };
}

/**
 * Sincronización completa con la extensión.
 * @param username  usuario de Letterboxd conectado (para recordar lo enviado).
 * @param full      reenviar todo aunque ya se hubiera enviado.
 * @param onPhase   ("export" | "read" | "preview" | "import", { done, total, totals }).
 * @param confirm   (preview) => Promise<boolean>. Si se pasa, antes de importar
 *                  se simula todo y se pide confirmación con lo que entraría
 *                  (sin ella, la sincronización automática importa directa).
 */
let currentSync = null;

export function isLetterboxdSyncRunning() {
  return Boolean(currentSync);
}

export function syncLetterboxdWithExtension(options = {}) {
  // Una sola a la vez (la automática y la del botón de Ajustes comparten esta).
  if (currentSync) return currentSync;
  currentSync = runExtensionSync(options).finally(() => {
    currentSync = null;
  });
  return currentSync;
}

async function runExtensionSync({ username, full = false, onPhase, isCancelled, confirm } = {}) {
  onPhase?.("export", {});
  const buffer = await requestLetterboxdExport();

  onPhase?.("read", {});
  const texts = await readLetterboxdFiles([{ name: "letterboxd.zip", arrayBuffer: async () => buffer }]);
  if (!Object.keys(texts).length) {
    throw new LetterboxdSyncError("export", tr("La exportación de Letterboxd no trae diario, películas vistas, puntuaciones, reseñas, favoritas ni pendientes."));
  }
  const all = buildLetterboxdImport(texts);

  const synced = full ? new Set() : readSyncedKeys(username);
  const pending = pendingLetterboxdImport(all, synced);
  const sent = new Set(synced);

  let payloads = null;
  let previewMissing = null;
  let previewUnconfirmed = [];
  if (confirm && pending.films.length) {
    onPhase?.("preview", { done: 0, total: pending.films.length });
    const preview = await previewLetterboxdImport(pending, {
      isCancelled,
      onChunk: (progress) => onPhase?.("preview", progress),
    });
    const accepted =
      !preview.cancelled &&
      (await confirm({ ...preview.summary, films: all.films.length, pending: pending.films.length, full }));
    if (!accepted) {
      return { films: all.films.length, pending: pending.films.length, cancelled: true, declined: !preview.cancelled };
    }
    payloads = preview.payloads;
    previewMissing = preview.summary.missing;
    previewUnconfirmed = preview.unconfirmed;
  }

  onPhase?.("import", { done: 0, total: pending.films.length });
  const { totals, cancelled } = await runLetterboxdImport(pending, {
    isCancelled,
    payloads,
    onChunk: (progress) => onPhase?.("import", progress),
    onChunkDone: (chunk, json) => {
      const unconfirmed = [...previewUnconfirmed, ...(json.unconfirmed || [])];
      letterboxdChunkKeys(chunk, unconfirmed).forEach((key) => sent.add(key));
      writeSyncedKeys(username, sent);
    },
  });

  const summary = {
    films: all.films.length,
    pending: pending.films.length,
    history: totals.historyImported,
    ratings: totals.ratingsImported + totals.ratingsUpdated,
    favorites: totals.favoritesImported,
    watchlist: totals.watchlistImported,
    reviews: totals.reviewsImported,
    missing: previewMissing || totals.missing,
  };
  if (!cancelled) {
    await fetch("/api/letterboxd/extension-sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ films: summary.films, history: summary.history, ratings: summary.ratings, missing: summary.missing.length }),
    }).catch(() => {});
  }
  return { ...summary, cancelled };
}
