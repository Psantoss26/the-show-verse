importScripts("sync-reliability.js", "letterboxd-export.js", "letterboxd-push.js");

// background.js - Service worker with dynamic origin resolution and diagnostic logging

async function addLog(message, type = "info") {
  const logEntry = {
    time: new Date().toLocaleTimeString(),
    message,
    type
  };
  chrome.storage.local.get(["logs"], (result) => {
    let logs = result.logs || [];
    logs.unshift(logEntry);
    logs = logs.slice(0, 10); // Keep last 10 entries
    chrome.storage.local.set({ logs });
  });
}

const NETFLIX_NOT_LOGGED_IN = "No has iniciado sesión en Netflix. Inicia sesión en netflix.com primero.";

async function getRealNetflixAccountDetails() {
  try {
    console.log("[The Show Verse Service Worker] Fetching Netflix account details...");

    // IMPORTANTE: en un service worker MV3 el origen es chrome-extension://, por
    // lo que la petición a netflix.com es cross-origin. Sin credentials:"include"
    // las cookies de sesión NO se envían y Netflix responde como invitado.
    const res = await fetch("https://www.netflix.com/YourAccount", {
      credentials: "include",
      redirect: "follow",
    });

    if (res.status === 401 || res.status === 403) {
      return { error: NETFLIX_NOT_LOGGED_IN };
    }
    if (!res.ok) {
      console.warn("[The Show Verse Service Worker] Netflix account page status:", res.status);
      return { error: `No se pudo acceder a tu cuenta de Netflix (HTTP ${res.status}).` };
    }

    // Netflix redirige las páginas privadas a /login (o a la landing "/") cuando
    // no hay sesión. /YourAccount y /account son páginas válidas de sesión activa.
    let finalPath = "";
    try {
      finalPath = new URL(res.url).pathname.toLowerCase();
    } catch (_) {}
    const redirectedToLogin = /^\/(login|signin|signup)?$/.test(finalPath);

    const html = await res.text();

    // Señales POSITIVAS de sesión activa en el reactContext de Netflix. Estas son
    // fiables, a diferencia de buscar "login"/"authURL" (que existen logueado).
    const memberSignal =
      /"membershipStatus"\s*:\s*"(CURRENT_MEMBER|ACTIVE|FORMER_MEMBER)"/i.test(html) ||
      /"isSignedInUser"\s*:\s*true/i.test(html) ||
      /"userGuid"\s*:\s*"[A-Z0-9]+"/i.test(html);
    const anonymous = /"membershipStatus"\s*:\s*"ANONYMOUS"/i.test(html);

    if (!memberSignal && (redirectedToLogin || anonymous)) {
      console.warn("[The Show Verse Service Worker] No active Netflix session detected.");
      return { error: NETFLIX_NOT_LOGGED_IN };
    }

    // Email sin enmascarar desde el estado JSON.
    const emailPattern = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/;
    const jsonEmailMatch =
      html.match(new RegExp(`"(?:email|membershipEmail|emailAddress|userEmail)"\\s*:\\s*"${emailPattern.source}"`, "i"));
    let email = jsonEmailMatch ? jsonEmailMatch[1] : null;

    // Guid estable de la cuenta para fallback de identidad.
    const guidMatch = html.match(/"userGuid"\s*:\s*"([A-Z0-9]+)"/i) || html.match(/"guid"\s*:\s*"([A-Z0-9]+)"/i);
    const guid = guidMatch ? guidMatch[1] : null;

    // Si sólo hay un email enmascarado (pa****@gmail.com) no sirve como identidad
    // válida; usamos un identificador sintético estable basado en el guid.
    if (email && email.includes("*")) email = null;
    if (!email && guid) {
      email = `netflix-${guid.toLowerCase()}@users.theshowverse.local`;
    }

    if (!email) {
      console.warn("[The Show Verse Service Worker] Session active but account id not found.");
      return { error: "Sesión de Netflix detectada, pero no se pudo identificar la cuenta. Vuelve a intentarlo." };
    }

    // Nombre del perfil activo desde la página de navegación.
    let profileName = "Principal";
    try {
      const resBrowse = await fetch("https://www.netflix.com/browse", {
        credentials: "include",
        redirect: "follow",
      });
      if (resBrowse.ok) {
        const htmlBrowse = await resBrowse.text();
        const profileMatch =
          htmlBrowse.match(/"currentProfile"[^}]*?"name"\s*:\s*"([^"]+)"/i) ||
          htmlBrowse.match(/"profileName"\s*:\s*"([^"]+)"/i) ||
          htmlBrowse.match(/"name"\s*:\s*"([^"]+)"/);
        if (profileMatch) {
          profileName = profileMatch[1].trim() || "Principal";
        }
      }
    } catch (e) {
      console.error("[The Show Verse Service Worker] Error fetching browse page:", e);
    }

    console.log(`[The Show Verse Service Worker] Netflix account detected (Profile: ${profileName})`);
    return { email, profileName };
  } catch (e) {
    console.error("[The Show Verse Service Worker] Failed to fetch Netflix details:", e);
    return { error: "No se pudo conectar con Netflix. Asegúrate de tener netflix.com abierto y con sesión iniciada." };
  }
}

// ──────────────────────────────────────────────
// Lectura de la actividad de visionado real de Netflix.
// El service worker reutiliza la sesión activa (cookies) para llamar a la API
// interna de Netflix y obtener el historial completo, sin que el usuario suba
// nada manualmente.
// ──────────────────────────────────────────────

const ALARM_ACTIVITY_POLL = "netflixActivityPoll";
const ACTIVITY_POLL_PERIOD_MIN = 30;
const ACTIVITY_BACKFILL_MAX_PAGES = 20;
const ACTIVITY_INCREMENTAL_MAX_PAGES = 2;
const ACTIVITY_IMPORT_CHUNK = 200;
const SYNC_PAUSED_KEY = "streamingSyncPaused";
const SYNC_PAUSED_MESSAGE = "Sincronización pausada desde la extensión.";

function getStored(keys) {
  return new Promise((resolve) => chrome.storage.local.get(keys, resolve));
}

function setStored(values) {
  return new Promise((resolve) => chrome.storage.local.set(values, resolve));
}

async function isSyncPaused() {
  const result = await getStored([SYNC_PAUSED_KEY]);
  return Boolean(result[SYNC_PAUSED_KEY]);
}

// Obtiene el BUILD_IDENTIFIER necesario para la API shakti de Netflix.
async function getNetflixBuildId() {
  const res = await fetch("https://www.netflix.com/viewingactivity", { credentials: "include" });
  if (!res.ok) return null;
  const html = await res.text();

  const loginPage = html.includes("emailOrPhone") || html.includes("/login");
  const match =
    html.match(/"BUILD_IDENTIFIER"\s*:\s*"([^"]+)"/) ||
    html.match(/BUILD_IDENTIFIER\\?"\s*:\s*\\?"([^"\\]+)/);

  if (!match) {
    return loginPage ? { error: "No has iniciado sesión en Netflix." } : null;
  }
  return { buildId: match[1] };
}

// Epoch en milisegundos de un elemento. Netflix devuelve ms; normalizamos por
// si llegaran en segundos.
function itemEpochMs(item) {
  let epoch = Number(item?.date);
  if (!Number.isFinite(epoch) || epoch <= 0) return 0;
  if (epoch < 1e12) epoch *= 1000;
  return epoch;
}

// Convierte un elemento de viewingactivity en una fila normalizada {title,date,videoId}.
function normalizeViewedItem(item) {
  if (!item) return null;
  const epoch = itemEpochMs(item);
  if (!epoch) return null;
  const date = new Date(epoch).toISOString();
  const videoId = item.movieID != null ? String(item.movieID) : undefined;

  // Episodio: Netflix expone series + seriesTitle + seasonDescriptor + episodeTitle.
  if (item.series) {
    const seriesTitle = item.seriesTitle || item.title || "";
    const seasonDescriptor = item.seasonDescriptor || "";
    const episodeTitle = item.episodeTitle || item.videoTitle || "";
    if (!seriesTitle || !seasonDescriptor || !episodeTitle) return null;
    return { title: `${seriesTitle}: ${seasonDescriptor}: ${episodeTitle}`, date, videoId };
  }

  // Película.
  const title = item.title || item.videoTitle || "";
  if (!title) return null;
  return { title, date, videoId };
}

// Descarga la actividad de visionado paginada. Se detiene al llegar a una página
// vacía o, en modo incremental, al pasar la marca de agua.
async function fetchViewingActivity({ maxPages, sinceEpoch = 0 }) {
  const ctx = await getNetflixBuildId();
  if (!ctx) return { error: "No se pudo leer la sesión de Netflix." };
  if (ctx.error) return { error: ctx.error };

  const rows = [];
  let reachedKnown = false;

  for (let pg = 0; pg < maxPages && !reachedKnown; pg += 1) {
    let res;
    try {
      res = await fetch(`https://www.netflix.com/api/shakti/${ctx.buildId}/viewingactivity?pg=${pg}`, {
        credentials: "include",
        headers: { Accept: "application/json" },
      });
    } catch (e) {
      break;
    }
    if (!res.ok) break;

    const json = await res.json().catch(() => null);
    const viewedItems = Array.isArray(json?.viewedItems) ? json.viewedItems : [];
    if (viewedItems.length === 0) break;

    for (const item of viewedItems) {
      if (sinceEpoch && itemEpochMs(item) <= sinceEpoch) {
        reachedKnown = true;
        continue;
      }
      const row = normalizeViewedItem(item);
      if (row) rows.push(row);
    }
  }

  return { rows };
}

// Lee la actividad y la envía a la app para resolverla e insertarla en el historial.
async function syncViewingActivity({ full = false } = {}) {
  if (await isSyncPaused()) {
    return { success: false, paused: true, error: SYNC_PAUSED_MESSAGE };
  }

  const { showVerseOrigin, netflixSyncToken, netflixActivityHighWater } = await getStored([
    "showVerseOrigin",
    "netflixSyncToken",
    "netflixActivityHighWater",
  ]);

  const origin = showVerseOrigin || "http://localhost:3000";
  if (!netflixSyncToken) {
    return { success: false, error: "Sincronización no vinculada." };
  }

  const sinceEpoch = full ? 0 : Number(netflixActivityHighWater || 0);
  const maxPages = full ? ACTIVITY_BACKFILL_MAX_PAGES : ACTIVITY_INCREMENTAL_MAX_PAGES;

  const { rows, error } = await fetchViewingActivity({ maxPages, sinceEpoch });
  if (error) {
    addLog(`Lectura de actividad fallida: ${error}`, "error");
    return { success: false, error };
  }

  if (!rows || rows.length === 0) {
    if (full) addLog("Sin nueva actividad de Netflix que importar.", "info");
    return { success: true, imported: 0, fetched: 0 };
  }

  let imported = 0;
  let fetched = 0;
  for (let i = 0; i < rows.length; i += ACTIVITY_IMPORT_CHUNK) {
    const chunk = rows.slice(i, i + ACTIVITY_IMPORT_CHUNK);
    try {
      const res = await fetch(`${origin}/api/netflix/extension-import`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${netflixSyncToken}`,
        },
        body: JSON.stringify({ items: chunk }),
        credentials: "omit",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        addLog(`Importación de actividad fallida: ${json.error || res.status}`, "error");
        return { success: false, error: json.error || `HTTP ${res.status}`, imported };
      }
      imported += Number(json.imported || 0);
      fetched += Number(json.fetched || chunk.length);
    } catch (e) {
      addLog(`Error de conexión al importar actividad: ${e.message}`, "error");
      return { success: false, error: e.message, imported };
    }
  }

  // Avanza la marca de agua hasta el visionado más reciente procesado.
  const newHighWater = rows.reduce((max, row) => {
    const epoch = new Date(row.date).getTime();
    return epoch > max ? epoch : max;
  }, Number(netflixActivityHighWater || 0));
  await setStored({
    netflixActivityHighWater: newHighWater,
    netflixActivityLastSyncAt: new Date().toISOString(),
  });

  addLog(
    imported > 0
      ? `Historial de Netflix actualizado (+${imported}).`
      : "Actividad de Netflix ya estaba al día.",
    imported > 0 ? "success" : "info",
  );
  return { success: true, imported, fetched };
}

function ensureActivityAlarm() {
  chrome.alarms.get(ALARM_ACTIVITY_POLL, (alarm) => {
    if (!alarm) {
      chrome.alarms.create(ALARM_ACTIVITY_POLL, { periodInMinutes: ACTIVITY_POLL_PERIOD_MIN });
    }
  });
}

// ── Sitios de streaming añadidos por el usuario (content scripts dinámicos) ──
const CUSTOM_SITE_JS = ["sync-reliability.js", "detection-core.js", "platform-enhancers.js", "browse-detection.js", "diagnostic-capture.js", "indicator-card.js", "content.js"];

function customSiteScriptId(origin) {
  let host = origin;
  try {
    host = new URL(origin).hostname;
  } catch (e) {
    /* usamos el origin tal cual */
  }
  return "tsv-site-" + host.replace(/[^a-z0-9]/gi, "-");
}

function originPattern(origin) {
  return origin.replace(/\/$/, "") + "/*";
}

async function registerCustomSite(origin) {
  const id = customSiteScriptId(origin);
  try {
    await chrome.scripting.unregisterContentScripts({ ids: [id] }).catch(() => {});
    await chrome.scripting.registerContentScripts([
      {
        id,
        matches: [originPattern(origin)],
        js: CUSTOM_SITE_JS,
        runAt: "document_idle",
        allFrames: true,
      },
    ]);
    return true;
  } catch (e) {
    console.error("[The Show Verse SW] registerCustomSite failed:", e);
    return false;
  }
}

async function unregisterCustomSite(origin) {
  try {
    await chrome.scripting.unregisterContentScripts({
      ids: [customSiteScriptId(origin)],
    });
  } catch (e) {
    /* ya no estaba registrado */
  }
}

// Re-registra los sitios personalizados tras instalar/arrancar el SW (los
// content scripts dinámicos no persisten entre reinicios del service worker).
function reregisterCustomSites() {
  chrome.storage.local.get(["customSites"], async (r) => {
    const sites = r.customSites || [];
    for (const origin of sites) {
      const hasPerm = await chrome.permissions
        .contains({ origins: [originPattern(origin)] })
        .catch(() => false);
      if (hasPerm) await registerCustomSite(origin);
    }
  });
}

// Cola duradera: los mensajes se guardan antes de confirmar su recepción.
const PROGRESS_OUTBOX_KEY = "streamingProgressOutbox";
const PROGRESS_ALARM = "streamingProgressRetry";
async function syncOwner(config) {
  const bytes = new TextEncoder().encode(`${config.showVerseOrigin}|${config.netflixSyncToken}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}
const progressOutbox = TSVSyncReliability.createOutbox({
  read: async () => (await chrome.storage.local.get(PROGRESS_OUTBOX_KEY))[PROGRESS_OUTBOX_KEY],
  write: async state => { await chrome.storage.local.set({ [PROGRESS_OUTBOX_KEY]: state }); },
  send: async (payload, owner) => {
    const config = await getStored(["showVerseOrigin", "netflixSyncToken", SYNC_PAUSED_KEY]);
    if (config[SYNC_PAUSED_KEY] || !config.netflixSyncToken || await syncOwner(config) !== owner) return { paused: true };
    const res = await fetch(`${config.showVerseOrigin}/api/netflix/${payload.recordProgress ? "extension-sync" : "extension-progress"}`, {
      method: "POST", credentials: "omit", signal: AbortSignal.timeout(25_000),
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.netflixSyncToken}` },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => null);
    return { status: res.status, valid: json?.ok === true,
      retryAfter: Math.min(3600, Number(res.headers.get("Retry-After")) || 0) * 1000 };
  },
});
async function drainProgress() {
  const config = await getStored(["showVerseOrigin", "netflixSyncToken", SYNC_PAUSED_KEY]);
  if (!config.showVerseOrigin || !config.netflixSyncToken || config[SYNC_PAUSED_KEY]) return;
  await progressOutbox.drain(await syncOwner(config));
}
function ensureProgressAlarm() {
  chrome.alarms.create(PROGRESS_ALARM, { periodInMinutes: 1 });
}
// Textos que el usuario (o el consenso) marcó como «no había ninguna ficha»: el
// content-script los descarta antes de tratar la pantalla como una ficha. Se
// guardan en storage y se refrescan cada pocas horas (la alarma de progreso
// corre cada minuto y solo pide la lista cuando ha caducado).
const NOT_A_TITLE_KEY = "tsvNotATitle";
const NOT_A_TITLE_TTL_MS = 6 * 60 * 60 * 1000;
async function refreshNotATitle({ force = false } = {}) {
  const config = await getStored(["showVerseOrigin", "netflixSyncToken", NOT_A_TITLE_KEY]);
  if (!config.showVerseOrigin || !config.netflixSyncToken) return;
  const current = config[NOT_A_TITLE_KEY];
  if (!force && current && Date.now() - (current.fetchedAt || 0) < NOT_A_TITLE_TTL_MS) return;
  const res = await fetch(`${config.showVerseOrigin}/api/netflix/detection-rules`, {
    credentials: "omit", signal: AbortSignal.timeout(15_000),
    headers: { Authorization: `Bearer ${config.netflixSyncToken}` },
  });
  if (!res.ok) return;
  const json = await res.json().catch(() => null);
  if (!json || typeof json.platforms !== "object") return;
  await setStored({ [NOT_A_TITLE_KEY]: { platforms: json.platforms, fetchedAt: Date.now() } });
}
chrome.runtime.onInstalled.addListener(ensureProgressAlarm);
chrome.runtime.onStartup.addListener(() => { ensureProgressAlarm(); drainProgress().catch(() => {}); });
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === PROGRESS_ALARM) {
    drainProgress().catch(() => {});
    refreshNotATitle().catch(() => {});
  }
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.netflixSyncToken || changes.showVerseOrigin) {
    getStored(["showVerseOrigin", "netflixSyncToken"]).then(async config => {
      if (!config.netflixSyncToken) {
        await progressOutbox.clear();
        await chrome.storage.local.remove(NOT_A_TITLE_KEY);
      } else {
        await progressOutbox.rebind(await syncOwner(config));
        await refreshNotATitle({ force: true });
      }
    }).catch(() => {});
  }
  if (changes[SYNC_PAUSED_KEY]?.newValue === false) drainProgress().catch(() => {});
});
ensureProgressAlarm();

// Envío a Letterboxd (letterboxd-push.js): cada pocos minutos pide la cola a
// The Show Verse. Si la opción está apagada en Ajustes, la cola llega vacía y
// no se toca letterboxd.com.
const LETTERBOXD_PUSH_ALARM = "letterboxdPush";
// Una sola pasada a la vez: si la web pide «Enviar ahora» con otra en marcha,
// espera a esa y devuelve su resultado.
let letterboxdPushInFlight = null;
function runLetterboxdPush() {
  if (!letterboxdPushInFlight) {
    letterboxdPushInFlight = doLetterboxdPush().finally(() => {
      letterboxdPushInFlight = null;
    });
  }
  return letterboxdPushInFlight;
}
async function doLetterboxdPush() {
  const config = await getStored(["showVerseOrigin", "netflixSyncToken", SYNC_PAUSED_KEY]);
  if (!config.showVerseOrigin || !config.netflixSyncToken) {
    return { success: false, code: "unauthorized", error: "La extensión no está vinculada a tu cuenta de The Show Verse." };
  }
  if (config[SYNC_PAUSED_KEY]) {
    return { success: false, code: "paused", error: "La sincronización de la extensión está en pausa." };
  }
  const result = await pushLetterboxdOutbox({
    origin: config.showVerseOrigin, syncToken: config.netflixSyncToken, storage: chrome.storage.local,
  });
  if (result.sent) addLog(`Letterboxd: ${result.sent} ${result.sent === 1 ? "cambio enviado" : "cambios enviados"}.`, "success");
  if (result.failed) addLog(`Letterboxd: ${result.failed} sin enviar (se reintenta).`, "warning");
  if (result.code === "not_logged_in") addLog("Letterboxd: inicia sesión en letterboxd.com para enviar tus cambios.", "warning");
  return result;
}
function answerLetterboxdPush(sendResponse) {
  runLetterboxdPush()
    .then(sendResponse)
    .catch((e) => sendResponse({ success: false, code: "extension", error: e?.message || "Error de la extensión." }));
  return true;
}
function ensureLetterboxdPushAlarm() {
  chrome.alarms.get(LETTERBOXD_PUSH_ALARM, (alarm) => {
    if (!alarm) chrome.alarms.create(LETTERBOXD_PUSH_ALARM, { periodInMinutes: 2 });
  });
}
chrome.runtime.onInstalled.addListener(ensureLetterboxdPushAlarm);
chrome.runtime.onStartup.addListener(ensureLetterboxdPushAlarm);
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === LETTERBOXD_PUSH_ALARM) runLetterboxdPush().catch((e) => console.error("[The Show Verse SW] Letterboxd push failed:", e));
});
ensureLetterboxdPushAlarm();

// Al instalar o actualizar la extensión, Chrome no inyecta los content scripts
// del manifiesto en las pestañas que ya estaban abiertas. Una pestaña de
// The Show Verse abierta en Ajustes → Conexiones no la detectaría hasta
// recargarla (y en un navegador sin el ID de la Store configurado no hay otra
// vía), así que metemos el puente en esas pestañas a mano.
const SHOWVERSE_TAB_PATTERNS = (chrome.runtime.getManifest().content_scripts || [])
  .find((entry) => (entry.js || []).includes("content-showverse.js"))?.matches || [];
async function injectBridgeIntoOpenTabs() {
  if (!SHOWVERSE_TAB_PATTERNS.length) return;
  try {
    const tabs = await chrome.tabs.query({ url: SHOWVERSE_TAB_PATTERNS });
    for (const tab of tabs) {
      if (!tab.id || tab.discarded) continue;
      chrome.scripting
        .executeScript({ target: { tabId: tab.id }, files: ["content-showverse.js"] })
        .catch(() => {});
    }
  } catch (e) {
    console.warn("[The Show Verse SW] No se pudo preparar las pestañas abiertas:", e);
  }
}
chrome.runtime.onInstalled.addListener(injectBridgeIntoOpenTabs);

chrome.runtime.onInstalled.addListener(ensureActivityAlarm);
chrome.runtime.onStartup.addListener(ensureActivityAlarm);
chrome.runtime.onInstalled.addListener(reregisterCustomSites);
chrome.runtime.onStartup.addListener(reregisterCustomSites);

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== ALARM_ACTIVITY_POLL) return;
  chrome.storage.local.get(["netflixSyncToken", SYNC_PAUSED_KEY], (result) => {
    if (result.netflixSyncToken && !result[SYNC_PAUSED_KEY]) {
      syncViewingActivity({ full: false }).catch((e) =>
        console.error("[The Show Verse SW] Activity poll failed:", e),
      );
    }
  });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Exportación oficial de Letterboxd con la sesión de este navegador
  // (letterboxd-export.js). La pide la web para sincronizar todo el historial.
  // «Enviar ahora» de Ajustes: la cola de Letterboxd sin esperar a la alarma.
  if (message.action === "letterboxdPush") return answerLetterboxdPush(sendResponse);

  if (message.action === "letterboxdExport") {
    addLog("Descargando la exportación de Letterboxd...", "info");
    fetchLetterboxdExport().then((result) => {
      addLog(
        result.success ? "Exportación de Letterboxd descargada." : `Letterboxd: ${result.error}`,
        result.success ? "success" : "error",
      );
      sendResponse(result);
    });
    return true;
  }

  // 1. Dynamic host origin registration
  if (message.action === "registerSite") {
    const { origin } = message;
    registerCustomSite(origin).then((ok) => {
      if (!ok) {
        sendResponse({ success: false, error: "No se pudo registrar el sitio" });
        return;
      }
      chrome.storage.local.get(["customSites"], (r) => {
        const sites = new Set(r.customSites || []);
        sites.add(origin);
        chrome.storage.local.set({ customSites: Array.from(sites) }, () => {
          addLog(`Sitio de streaming añadido: ${origin}`, "success");
          sendResponse({ success: true });
        });
      });
    });
    return true;
  }

  if (message.action === "unregisterSite") {
    const { origin } = message;
    unregisterCustomSite(origin).then(() => {
      chrome.storage.local.get(["customSites"], (r) => {
        const sites = (r.customSites || []).filter((s) => s !== origin);
        chrome.storage.local.set({ customSites: sites }, () => {
          chrome.permissions
            .remove({ origins: [originPattern(origin)] })
            .catch(() => {});
          addLog(`Sitio de streaming quitado: ${origin}`, "info");
          sendResponse({ success: true });
        });
      });
    });
    return true;
  }

  if (message.action === "registerOrigin") {
    // Una pestaña de preview/local no debe redirigir los envíos de una cuenta vinculada.
    getStored(["netflixSyncToken"]).then(config => {
      if (!config.netflixSyncToken && sender.url && new URL(sender.url).origin === message.origin) {
        return setStored({ showVerseOrigin: message.origin });
      }
    }).then(() => sendResponse({ success: true }));
    return true;
  }

  if (message.action === "storeSyncConfig") {
    const { origin, syncToken, email, profileName } = message;
    if (!origin || !syncToken) {
      sendResponse({ success: false, error: "Faltan origin o token de sincronización." });
      return true;
    }

    chrome.storage.local.set({
      showVerseOrigin: origin,
      netflixSyncToken: syncToken,
      netflixAccountEmail: email || "",
      netflixProfileName: profileName || "Principal",
      netflixConnectedAt: new Date().toISOString(),
      netflixActivityHighWater: 0,
      [SYNC_PAUSED_KEY]: false
    }, () => {
      addLog("Sincronización automática vinculada.", "success");
      ensureActivityAlarm();
      // Backfill inicial del historial real de Netflix en segundo plano.
      syncViewingActivity({ full: true }).catch((e) =>
        console.error("[The Show Verse SW] Initial backfill failed:", e),
      );
      sendResponse({ success: true });
    });
    return true;
  }

  if (message.action === "clearSyncConfig") {
    chrome.storage.local.remove([
      "netflixSyncToken",
      "netflixAccountEmail",
      "netflixProfileName",
      "netflixConnectedAt",
      "netflixActivityHighWater",
      "netflixActivityLastSyncAt",
      SYNC_PAUSED_KEY
    ], () => {
      addLog("Sincronización automática desvinculada.", "info");
      chrome.alarms.clear(ALARM_ACTIVITY_POLL);
      sendResponse({ success: true });
    });
    return true;
  }

  if (message.action === "syncNetflixActivity") {
    syncViewingActivity({ full: Boolean(message.full) })
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ success: false, error: err.message }));
    return true; // respuesta asíncrona
  }

  if (message.action === "setSyncPaused") {
    const paused = Boolean(message.paused);
    chrome.storage.local.set({ [SYNC_PAUSED_KEY]: paused }, () => {
      addLog(
        paused ? "Sincronización pausada por el usuario." : "Sincronización reanudada.",
        paused ? "info" : "success",
      );
      if (paused) {
        chrome.alarms.clear(ALARM_ACTIVITY_POLL);
      } else {
        ensureActivityAlarm();
      }
      sendResponse({ success: true, paused });
    });
    return true;
  }

  if (message.action === "getSyncStatus") {
    chrome.storage.local.get([
      "showVerseOrigin",
      "netflixSyncToken",
      "netflixAccountEmail",
      "netflixProfileName",
      "netflixConnectedAt",
      PROGRESS_OUTBOX_KEY,
      SYNC_PAUSED_KEY
    ], (result) => {
      sendResponse({
        success: true,
        connected: Boolean(result.netflixSyncToken),
        paused: Boolean(result[SYNC_PAUSED_KEY]),
        origin: result.showVerseOrigin || "",
        email: result.netflixAccountEmail || "",
        profileName: result.netflixProfileName || "",
        pending: result[PROGRESS_OUTBOX_KEY]?.entries?.length || 0,
        lastSyncError: result[PROGRESS_OUTBOX_KEY]?.lastError || null,
        connectedAt: result.netflixConnectedAt || null
      });
    });
    return true;
  }

  // 2. Fetch Netflix account details
  if (message.action === "getNetflixDetails") {
    addLog("Detectando cuenta activa de Netflix...", "info");
    getRealNetflixAccountDetails()
      .then((details) => {
        if (details) {
          if (details.error) {
            addLog(`Detección fallida: ${details.error}`, "error");
            sendResponse({ success: false, error: details.error });
          } else if (details.email) {
            addLog("Cuenta de Netflix detectada.", "success");
            sendResponse({ success: true, email: details.email, profileName: details.profileName });
          } else {
            const errMsg = "No se pudo extraer el correo electrónico de Netflix.";
            addLog(`Detección fallida: ${errMsg}`, "error");
            sendResponse({ success: false, error: errMsg });
          }
        } else {
          const errMsg = "No se pudo conectar con los servicios de Netflix.";
          addLog(`Detección fallida: ${errMsg}`, "error");
          sendResponse({ success: false, error: errMsg });
        }
      })
      .catch((err) => {
        addLog(`Error al detectar cuenta: ${err.message}`, "error");
        sendResponse({ success: false, error: err.message, status: 0 });
      });
    return true; // Keep message channel open for async response
  }

  // 3. Sync watch event
  if (message.action === "syncNetflix") {
    const { videoId, mainTitle, subTitle } = message;
    addLog(`Reproducción detectada: "${mainTitle}"`, "info");

    chrome.storage.local.get(["showVerseOrigin", "netflixSyncToken", SYNC_PAUSED_KEY], (result) => {
      const origin = result.showVerseOrigin || "http://localhost:3000";
      const syncToken = result.netflixSyncToken || "";
      if (result[SYNC_PAUSED_KEY]) {
        sendResponse({ success: false, paused: true, error: SYNC_PAUSED_MESSAGE });
        return;
      }
      if (!syncToken) {
        const errMsg = "Abre The Show Verse y pulsa Conectar Netflix para activar la sincronización.";
        addLog(errMsg, "error");
        sendResponse({ success: false, error: errMsg });
        return;
      }
      
      console.log(`[The Show Verse SW] Syncing "${mainTitle}" to: ${origin}/api/netflix/extension-sync`);

      fetch(`${origin}/api/netflix/extension-sync`, {
        signal: AbortSignal.timeout(25_000),
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${syncToken}`
        },
        body: JSON.stringify({ videoId, mainTitle, subTitle }),
        credentials: "omit"
      })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (res.ok) {
          addLog(`Sincronizado: "${mainTitle}"`, "success");
          sendResponse({ success: true, synced: json.synced });
        } else {
          const errorMsg = json.error || `HTTP ${res.status}`;
          addLog(`Fallo al sincronizar: ${errorMsg}`, "error");
          sendResponse({ success: false, error: errorMsg, status: res.status });
        }
      })
      .catch((err) => {
        addLog(`Error de conexión: ${err.message}`, "error");
        sendResponse({ success: false, error: err.message, status: 0 });
      });
    });
    return true; // Keep message channel open for async response
  }

  // 3b. Sincronización de reproducción multiplataforma (Prime, Max, Disney+, Plex, Netflix).
  if (message.action === "syncWatch") {
    const {
      platform,
      platformName,
      contentId,
      mainTitle,
      subTitle,
      season,
      episode,
      // Señales enriquecidas (PlaybackSignal).
      showName,
      episodeName,
      movieTitle,
      seasonEpisodeText,
      tabTitle,
      artworkUrl,
      durationSec,
      positionSec,
      resolveOnly,
      detectionKind,
      identitySource,
      releaseYear,
      absoluteEpisode,
      seasonEpisodeIndex,
      mediaTypeHint,
      originalTitle,
    } = message;
    if (!resolveOnly) {
      addLog(`Reproducción detectada en ${platformName || platform || "streaming"}: "${mainTitle}"`, "info");
    }

    chrome.storage.local.get(["showVerseOrigin", "netflixSyncToken", SYNC_PAUSED_KEY], (result) => {
      const origin = result.showVerseOrigin || "http://localhost:3000";
      const syncToken = result.netflixSyncToken || "";
      if (result[SYNC_PAUSED_KEY]) {
        sendResponse({ success: false, paused: true, error: SYNC_PAUSED_MESSAGE });
        return;
      }
      if (!syncToken) {
        const errMsg = "Abre The Show Verse y pulsa Conectar para activar la sincronización.";
        addLog(errMsg, "error");
        sendResponse({ success: false, error: errMsg });
        return;
      }

      fetch(`${origin}/api/netflix/extension-sync`, {
        signal: AbortSignal.timeout(25_000),
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${syncToken}`
        },
        body: JSON.stringify({
          platform: platform || "netflix",
          videoId: contentId || undefined,
          contentId: contentId || undefined,
          mainTitle,
          subTitle,
          season: season || undefined,
          episode: episode || undefined,
          // Señales enriquecidas para el resolutor del backend.
          showName: showName || undefined,
          episodeName: episodeName || undefined,
          movieTitle: movieTitle || undefined,
          seasonEpisodeText: seasonEpisodeText || undefined,
          tabTitle: tabTitle || undefined,
          artworkUrl: artworkUrl || undefined,
          durationSec: durationSec || undefined,
          positionSec: positionSec || undefined,
          resolveOnly: resolveOnly || undefined,
          // Ficha navegando o reproducción: lo guarda la detección corregible.
          detectionKind: detectionKind || undefined,
          platformName: platformName || undefined,
          // De dónde salió la identidad (p. ej. metadatos de Netflix) y su año.
          identitySource: identitySource || undefined,
          releaseYear: releaseYear || undefined,
          // Posición del episodio contando todas las temporadas de la plataforma.
          absoluteEpisode: absoluteEpisode || undefined,
          // Posición dentro de su temporada en la plataforma.
          seasonEpisodeIndex: seasonEpisodeIndex || undefined,
          // Tipo seguro según la plataforma ("movie" | "tv").
          mediaTypeHint: mediaTypeHint || undefined,
          // Título original según la plataforma: desempata homónimos.
          originalTitle: originalTitle || undefined,
        }),
        credentials: "omit"
      })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (res.ok) {
          if (!resolveOnly) {
            addLog(`Sincronizado (${platformName || platform}): "${mainTitle}"`, "success");
          }
          // `origin` para que el content-script pueda montar la URL de detalles
          // (indicador de acceso rápido a The Show Verse).
          sendResponse({ success: true, synced: json.synced, origin });
        } else {
          const errorMsg = json.error || `HTTP ${res.status}`;
          addLog(`Fallo al sincronizar: ${errorMsg}`, "error");
          sendResponse({ success: false, error: errorMsg, status: res.status });
        }
      })
      .catch((err) => {
        addLog(`Error de conexión: ${err.message}`, "error");
        sendResponse({ success: false, error: err.message, status: 0 });
      });
    });
    return true;
  }

  // Progreso confirmado al persistir; el transporte reintenta aunque se cierre la pestaña.
  if (message.action === "syncProgress" || message.action === "queuePlayback") {
    (async () => {
      const config = await getStored(["showVerseOrigin", "netflixSyncToken", SYNC_PAUSED_KEY]);
      if (config[SYNC_PAUSED_KEY]) return { success: false, paused: true };
      if (!config.netflixSyncToken || !config.showVerseOrigin) return { success: false, status: 401, error: "Vuelve a vincular la extensión." };
      const fields = ["recordProgress", "mainTitle", "subTitle", "showName", "episodeName", "movieTitle", "seasonEpisodeText", "tabTitle", "durationSec", "positionSec", "seriesFromHint", "queueTitle", "albumArtist", "notifTitle", "notifText", "notifSubText", "tmdbId", "mediaType", "season", "episode", "title", "posterPath", "platform", "positionSeconds", "runtimeSeconds", "confidence", "estimated", "detectionId", "contentId", "identitySource", "releaseYear", "absoluteEpisode", "seasonEpisodeIndex", "mediaTypeHint", "originalTitle"];
      const payload = Object.fromEntries(fields.filter(k => message[k] != null).map(k => [k, message[k]]));
      if (message.action === "queuePlayback") payload.recordProgress = true;
      payload.eventId = crypto.randomUUID();
      payload.observedAt = new Date().toISOString();
      await progressOutbox.enqueue(await syncOwner(config), payload);
      drainProgress().catch(() => {});
      return { success: true, queued: true };
    })().then(sendResponse).catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }

});

chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
  // Exportación oficial de Letterboxd con la sesión de este navegador
  // (letterboxd-export.js). La pide la web para sincronizar todo el historial.
  // «Enviar ahora» de Ajustes: la cola de Letterboxd sin esperar a la alarma.
  if (message.action === "letterboxdPush") return answerLetterboxdPush(sendResponse);

  if (message.action === "letterboxdExport") {
    addLog("Descargando la exportación de Letterboxd...", "info");
    fetchLetterboxdExport().then((result) => {
      addLog(
        result.success ? "Exportación de Letterboxd descargada." : `Letterboxd: ${result.error}`,
        result.success ? "success" : "error",
      );
      sendResponse(result);
    });
    return true;
  }

  if (message.action === "ping") {
    // La versión viaja en el ping para que Ajustes → Conexiones pueda mostrarla:
    // es la única forma de comprobar, tras actualizar a mano la extensión, que el
    // navegador está ejecutando la versión que se acaba de cargar.
    sendResponse({
      success: true,
      installed: true,
      version: chrome.runtime.getManifest().version,
    });
    return false;
  }

  if (message.action === "getNetflixDetails") {
    addLog("Detectando cuenta activa de Netflix...", "info");
    getRealNetflixAccountDetails()
      .then((details) => {
        if (details?.email) {
          addLog("Cuenta de Netflix detectada.", "success");
          sendResponse({ success: true, email: details.email, profileName: details.profileName });
          return;
        }

        const error = details?.error || "No se detectó sesión activa en Netflix.";
        addLog(`Detección fallida: ${error}`, "error");
        sendResponse({ success: false, error });
      })
      .catch((err) => {
        addLog(`Error al detectar cuenta: ${err.message}`, "error");
        sendResponse({ success: false, error: err.message, status: 0 });
      });
    return true;
  }

  if (message.action === "storeSyncConfig") {
    const { origin, syncToken, email, profileName } = message;
    if (!origin || !syncToken) {
      sendResponse({ success: false, error: "Faltan origin o token de sincronización." });
      return false;
    }

    chrome.storage.local.set({
      showVerseOrigin: origin,
      netflixSyncToken: syncToken,
      netflixAccountEmail: email || "",
      netflixProfileName: profileName || "Principal",
      netflixConnectedAt: new Date().toISOString(),
      netflixActivityHighWater: 0,
      [SYNC_PAUSED_KEY]: false
    }, () => {
      addLog("Sincronización automática vinculada.", "success");
      ensureActivityAlarm();
      syncViewingActivity({ full: true }).catch((e) =>
        console.error("[The Show Verse SW] Initial backfill failed:", e),
      );
      sendResponse({ success: true });
    });
    return true;
  }

  if (message.action === "syncNetflixActivity") {
    syncViewingActivity({ full: Boolean(message.full) })
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ success: false, error: err.message }));
    return true;
  }

  if (message.action === "clearSyncConfig") {
    chrome.storage.local.remove([
      "netflixSyncToken",
      "netflixAccountEmail",
      "netflixProfileName",
      "netflixConnectedAt",
      "netflixActivityHighWater",
      "netflixActivityLastSyncAt",
      SYNC_PAUSED_KEY
    ], () => {
      addLog("Sincronización automática desvinculada.", "info");
      chrome.alarms.clear(ALARM_ACTIVITY_POLL);
      sendResponse({ success: true });
    });
    return true;
  }

  return false;
});
