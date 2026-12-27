"use client";

// Puente con la app oficial de Android.
//
// Cuando la web se sirve dentro de la app (android-companion/), la carcasa
// inyecta `window.TSVAndroidBridge` con métodos nativos SÍNCRONOS. Este módulo
// es la única puerta a ese objeto: envuelve cada llamada para que la web nunca
// tenga que comprobar si existe, y para que un fallo del puente no rompa la
// página (una versión vieja de la app puede no tener todos los métodos).
//
// Fuera de la app —navegador, PWA instalada— `isAndroidApp()` es false y todo
// esto queda inerte: la web sigue funcionando exactamente igual que hoy.

import { useEffect, useState } from "react";
import { tr } from "../language/activeLanguage.js";

function bridge() {
  if (typeof window === "undefined") return null;
  const raw = window.TSVAndroidBridge;
  return raw && typeof raw.isApp === "function" ? raw : null;
}

/**
 * Avisa a la app de que hay (o no) un modal abierto que se cierra con atrás:
 * con uno abierto, el gesto de atrás solo lo cierra y la app no anima el cambio
 * de página. Una app sin el método sigue con su animación de siempre.
 */
export function setAppModalOpen(open) {
  call("setModalOpen", undefined, Boolean(open));
}

/** ¿La página se está ejecutando dentro de la app de Android? */
export function isAndroidApp() {
  return bridge() != null;
}

/** Llama a un método del puente y nunca lanza: devuelve `fallback` si no puede. */
function call(method, fallback, ...args) {
  const api = bridge();
  if (!api || typeof api[method] !== "function") return fallback;
  try {
    return api[method](...args);
  } catch {
    return fallback;
  }
}

/**
 * Estado de la sincronización de streaming leído del nativo:
 * `{ paired, origin, notificationAccess, accessibilityGranted,
 *    accessibilityEnabled, paused, indicator, version }`
 * o null fuera de la app.
 */
export function readSyncStatus() {
  const raw = call("syncStatus", null);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Empareja este dispositivo con el token que da /api/netflix/pair-mobile.
 * Dentro de la app sustituye al deep link `theshowverse://pair`: no hay que
 * salir de la aplicación ni depender de que el sistema resuelva el esquema.
 */
export function pairDevice(token, origin) {
  return call("pair", false, token, origin) === true;
}

/**
 * Dentro de la app completa con The Show Verse Sync instalada: el token es para
 * Sync, que es quien sincroniza. La app abre su pantalla de emparejamiento.
 */
export function pairSyncApp(token, origin) {
  return call("pairSyncApp", false, token, origin) === true;
}

export function unpairDevice() {
  return call("unpair", false) === true;
}

export function setSyncPaused(paused) {
  return call("setPaused", false, !!paused) === true;
}

export function setQuickAccessIndicator(enabled) {
  return call("setIndicator", false, !!enabled) === true;
}

export function setAccessibilityDetection(enabled) {
  return call("setAccessibility", false, !!enabled) === true;
}

/**
 * Avisa a la app de que el usuario corrigió una detección: olvida la ficha
 * equivocada que recordaba como pista de serie y refresca los textos que no son
 * títulos. Fuera de la app (o en versiones que no lo tienen) no hace nada.
 */
export function notifyDetectionCorrected(detectionId) {
  return call("detectionCorrected", false, String(detectionId || "")) === true;
}

export function openSyncPanel() {
  call("openSyncPanel", undefined);
}

export function openNotificationAccessSettings() {
  call("openNotificationAccessSettings", undefined);
}

export function openAccessibilitySettings() {
  call("openAccessibilitySettings", undefined);
}

export function openServerSettings() {
  call("openServerSettings", undefined);
}

/**
 * Registro nativo de las detecciones de ESTE móvil (lista + corrección). La web
 * ya no las enseña: son de la app. Devuelve false si la app es anterior y no
 * tiene esa pantalla.
 */
export function openDeviceDetections() {
  return call("openDetections", "missing") !== "missing";
}

// ─────────────────────────────────────────────── envío a Letterboxd
// La app completa envía la cola de Letterboxd con una sesión de letterboxd.com
// abierta dentro de ella (android-companion: LetterboxdPusher), sin ordenador.
// Cada pasada acaba con el evento `tsv-letterboxd-push` en window.

export const LETTERBOXD_APP_PUSH_EVENT = "tsv-letterboxd-push";

/**
 * Estado del envío desde la app: `{ available, linked, loggedIn, running,
 * deviceId, last }`, o null fuera de la app o en una versión que no lo tiene.
 */
export function readLetterboxdAppPush() {
  const raw = call("letterboxdPushStatus", null);
  if (!raw) return null;
  try {
    const json = JSON.parse(raw);
    return json?.available ? json : null;
  } catch {
    return null;
  }
}

/** Pide una pasada ya. El resultado llega con el evento LETTERBOXD_APP_PUSH_EVENT. */
export function startLetterboxdAppPush() {
  return call("letterboxdPushNow", false) === true;
}

/** Abre letterboxd.com dentro de la app para iniciar sesión. */
export function openLetterboxdAppLogin() {
  return call("openLetterboxdLogin", false) === true;
}

/** Guarda en la app el token con el que pide la cola (de /api/netflix/pair-mobile). */
export function pairLetterboxdApp(token, origin) {
  return call("pairLetterboxd", false, token, origin) === true;
}

/**
 * Abre The Show Verse Sync. Con ella instalada la app completa le deja la
 * sincronización y el registro (`syncStatus().delegatedToSyncApp`).
 */
export function openSyncApp() {
  return call("openSyncApp", false) === true;
}

/**
 * Bloquea (o libera) "deslizar para recargar" de la app mientras la web tiene
 * abierto un panel con scroll propio. La app solo ve el scroll de la página:
 * sin esto, arrastrar hacia abajo dentro del panel recargaba la web. Fuera de
 * la app, o con una versión de la app sin este método, no hace nada.
 */
export function setAppPullToRefreshLocked(locked) {
  // "missing" distingue una app sin este método (APK anterior) de una llamada
  // correcta, que devuelve undefined.
  return call("setPullToRefreshLocked", "missing", Boolean(locked)) !== "missing";
}

// Bloqueos activos (alertas, búsqueda, menú…): el de la app se libera solo al
// cerrarse el último.
let pullLockCount = 0;
// Alternativa para APKs sin `setPullToRefreshLocked`: el refresco nativo solo
// se dispara con la página EXACTAMENTE arriba del todo, así que basta con
// apartarla 1 px mientras dure el bloqueo (y devolverla si nadie la ha movido).
let nudgedPage = false;

/**
 * Mientras `active` sea true, arrastrar hacia abajo no recarga la app de
 * Android: el gesto es del panel o superposición que la web tiene abierto.
 * Fuera de la app no hace nada.
 */
export function useAppPullToRefreshLock(active) {
  useEffect(() => {
    if (!active || !isAndroidApp()) return undefined;
    pullLockCount += 1;
    if (pullLockCount === 1) {
      const native = setAppPullToRefreshLocked(true);
      if (!native && window.scrollY <= 0) {
        window.scrollTo({ top: 1, behavior: "instant" });
        nudgedPage = window.scrollY > 0;
      }
    }
    return () => {
      pullLockCount = Math.max(0, pullLockCount - 1);
      if (pullLockCount > 0) return;
      setAppPullToRefreshLocked(false);
      if (nudgedPage) {
        nudgedPage = false;
        if (window.scrollY <= 1) window.scrollTo({ top: 0, behavior: "instant" });
      }
    };
  }, [active]);
}

// BARRA DE NOTIFICACIONES (barra de estado) de la app. Dos modos, guardados en
// el nativo: OCULTA (la barra superior de la web ocupa su franja,
// `data-android-immersive`) o VISIBLE (por defecto) y transparente sobre el fondo de cada
// página (`data-android-statusbar`; las portadas empiezan justo debajo y la
// franja muestra la portada difuminada). El nativo cambia la ventana y los
// atributos de <html> al momento; ver WebAppActivity en android-companion.

/** ¿La app instalada deja elegir el modo de la barra de notificaciones? */
export function canChooseStatusBarMode() {
  const api = bridge();
  return Boolean(api && typeof api.setStatusBarVisible === "function");
}

/** ¿Está la barra de notificaciones visible (modo 2)? */
export function readStatusBarVisible() {
  return call("statusBarVisible", false) === true;
}

/** Cambia el modo. false si no se puede (fuera de la app o APK anterior). */
export function setStatusBarVisible(visible) {
  return call("setStatusBarVisible", false, Boolean(visible)) === true;
}

/** Estado del modo para Ajustes: `{ available, visible, setVisible }`. */
export function useAndroidStatusBarMode() {
  const [state, setState] = useState({ available: false, visible: false });
  useEffect(() => {
    setState({ available: canChooseStatusBarMode(), visible: readStatusBarVisible() });
  }, []);
  const setVisible = (visible) => {
    if (setStatusBarVisible(visible)) setState({ available: true, visible: Boolean(visible) });
  };
  return { ...state, setVisible };
}

/** Compartir con el selector del sistema (en la app) o con la Web Share API. */
export function shareFromApp(text, url) {
  if (isAndroidApp()) {
    call("share", undefined, text || "", url || "");
    return true;
  }
  if (typeof navigator !== "undefined" && navigator.share) {
    navigator.share({ text, url }).catch(() => {});
    return true;
  }
  return false;
}

/**
 * ¿La app sabe compartir una IMAGEN? Las versiones anteriores solo comparten
 * texto: ahí la web ofrece únicamente el enlace.
 */
export function canShareImageFromApp() {
  const api = bridge();
  return !!api && typeof api.shareImage === "function";
}

/**
 * Comparte una imagen con el selector del sistema. `base64` sin prefijo
 * `data:`; el nativo la guarda en su caché y la entrega por FileProvider.
 */
export function shareImageFromApp({ base64, mimeType, fileName, text, url }) {
  return (
    call("shareImage", false, base64 || "", mimeType || "", fileName || "", text || "", url || "") === true
  );
}

/**
 * ¿La app sabe compartir cualquier fichero (imagen o VÍDEO)? `shareImage` solo
 * acepta imágenes; las versiones con `shareFile` aceptan también MP4/WebM.
 */
export function canShareFileFromApp() {
  const api = bridge();
  return !!api && typeof api.shareFile === "function";
}

/** Comparte una imagen o un vídeo con el selector del sistema (ver shareImageFromApp). */
export function shareFileFromApp({ base64, mimeType, fileName, text, url }) {
  return (
    call("shareFile", false, base64 || "", mimeType || "", fileName || "", text || "", url || "") === true
  );
}

/**
 * ¿La app sabe guardar en Descargas un fichero generado en la página? El
 * WebView no descarga URLs `blob:`; las versiones con `saveFile` sí lo hacen.
 */
export function canSaveFileFromApp() {
  const api = bridge();
  return !!api && typeof api.saveFile === "function";
}

/**
 * ¿La app guarda ficheros de este tipo? Las versiones sin `canSaveFile` solo
 * aceptan las exportaciones y rechazan una imagen: ahí no hay que ofrecerlo.
 */
export function canSaveFileTypeFromApp(mimeType) {
  return canSaveFileFromApp() && call("canSaveFile", false, mimeType || "") === true;
}

/**
 * Guarda un fichero en Descargas (`base64` sin prefijo `data:`): ZIP, CSV o
 * JSON y, si `canSaveFileTypeFromApp` lo confirma, una imagen.
 */
export function saveFileFromApp({ base64, mimeType, fileName }) {
  return call("saveFile", false, base64 || "", mimeType || "", fileName || "") === true;
}

// ---------------------------------------------------------------------------
// Inicio de sesión con Google, nativo.
//
// El botón normal navega a accounts.google.com, y Google RECHAZA su formulario
// dentro de un WebView (`disallowed_useragent`), así que la app no tiene más
// remedio que abrir el navegador: se ve el salto a Chrome y la sesión se crea
// en las cookies del navegador, no en las de la app. Con el puente, el sistema
// devuelve el idToken sin salir de la app y aquí se canjea por la sesión.
//
// El nativo no puede devolver el token en el propio `return` (el selector de
// cuentas tarda lo que tarde el usuario), así que responde llamando a
// `window.__tsvGoogleSignInResult(peticion, json)`. Esto lo envuelve en promesa.
const peticionesGoogle = new Map();

function instalarReceptor() {
  if (typeof window === "undefined" || window.__tsvGoogleSignInResult) return;
  window.__tsvGoogleSignInResult = (peticion, payload) => {
    const resolver = peticionesGoogle.get(peticion);
    if (!resolver) return;
    peticionesGoogle.delete(peticion);
    try {
      resolver(JSON.parse(payload));
    } catch {
      resolver({ ok: false, error: "bad_payload" });
    }
  };
}

/** ¿Puede la app hacer el login sin navegador? */
export function canNativeGoogleSignIn() {
  return call("canSignInWithGoogle", false) === true;
}

/**
 * El formulario que abrió el selector sigue vivo y será quien complete el
 * canje. El recolector global debe esperar en ese caso para no consumir el
 * mismo resultado desde el buzón nativo.
 */
export function hasNativeGoogleSignInInFlight() {
  return peticionesGoogle.size > 0;
}

/**
 * Pide el idToken al sistema. Resuelve con
 * `{ ok, idToken?, cancelled?, error? }`; nunca rechaza.
 */
export function tomarResultadoNativoPendiente() {
  const crudo = call("takeGoogleSignInResult", "");
  if (!crudo) return null;
  try {
    return JSON.parse(crudo);
  } catch {
    return null;
  }
}

const ESPERA_MAX_MS = 25000; // de sobra para elegir una cuenta
const SONDEO_MS = 400;

export function requestNativeGoogleIdToken() {
  if (!canNativeGoogleSignIn()) {
    return Promise.resolve({ ok: false, error: "unavailable" });
  }
  instalarReceptor();
  const peticion = `g${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  return new Promise((resolve) => {
    let resuelto = false;
    let sondeo = null;

    const terminar = (valor, { vaciarBuzonNativo = false } = {}) => {
      if (resuelto) return;
      resuelto = true;
      peticionesGoogle.delete(peticion);
      if (sondeo) window.clearInterval(sondeo);

      // GoogleSignIn deposita el resultado antes de ejecutar el callback. Si
      // este callback directo gana la carrera, retiramos su copia del buzón:
      // de lo contrario AndroidSessionClaim podría leerla al recuperar el foco
      // y canjear el mismo idToken por segunda vez.
      if (vaciarBuzonNativo) tomarResultadoNativoPendiente();
      resolve(valor);
    };

    peticionesGoogle.set(peticion, (valor) =>
      terminar(valor, { vaciarBuzonNativo: true }),
    );
    const lanzada = call("signInWithGoogle", false, peticion);
    if (lanzada !== true) {
      terminar({ ok: false, error: "unavailable" });
      return;
    }

    // SONDEO DEL BUZÓN. El aviso directo del nativo puede perderse —por ejemplo
    // si Android recrea la actividad mientras el selector de cuentas está
    // encima— y entonces esta promesa se quedaba colgada: el modal se cerraba y
    // la pantalla seguía "cargando" para siempre. Preguntando por el buzón, el
    // resultado aparece igual, y si no aparece se corta a los 25 segundos para
    // poder ofrecer el flujo por navegador.
    const desde = Date.now();
    sondeo = window.setInterval(() => {
      const pendiente = tomarResultadoNativoPendiente();
      if (pendiente) {
        terminar(pendiente);
        return;
      }
      if (Date.now() - desde > ESPERA_MAX_MS) terminar({ ok: false, error: "timeout" });
    }, SONDEO_MS);
  });
}

/**
 * Login completo dentro de la app: token del sistema → canje en el servidor
 * (mismo endpoint del backend que usa el flujo web) → cookies en el WebView.
 */
/** Canjea un idToken ya obtenido por una sesión dentro del WebView. */
export async function canjearIdTokenDeGoogle(idToken) {
  try {
    const res = await fetch("/api/auth/google/native", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ idToken }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const error = json?.error || "exchange_failed";
      logToApp(tr("Google: ✗ el servidor rechazó el token ({status} {error})", { status: res.status, error }));
      return { ok: false, error };
    }
    logToApp(tr("Google: ✓ sesión iniciada en la app"));
    return { ok: true };
  } catch {
    logToApp(tr("Google: ✗ sin red al canjear el token"));
    return { ok: false, error: "network" };
  }
}

export async function signInWithGoogleNative() {
  const nativo = await requestNativeGoogleIdToken();
  if (!nativo?.ok || !nativo?.idToken) return nativo || { ok: false };
  return canjearIdTokenDeGoogle(nativo.idToken);
}

/** Deja una línea en el registro nativo (visible en el panel de sincronización). */
export function logToApp(mensaje) {
  call("log", undefined, String(mensaje || "").slice(0, 200));
}

// ---------------------------------------------------------------------------
// Login por navegador con recogida posterior.
//
// El navegador y el WebView no comparten cookies, así que la sesión que crea
// Chrome no llega a la app por sí sola, y el salto de vuelta por `theshowverse://`
// lo bloquea Chrome cuando no nace de un gesto del usuario. La app abre el login
// con un identificador propio y luego RECLAMA la sesión: las cookies se escriben
// en la respuesta de esa reclamación, que sí va a su almacén.
const CLAVE_ENTREGA = "tsv:google:app";

/** Identificador de la entrega en curso, creándolo si hace falta. */
export function empezarLoginPorNavegador() {
  if (typeof window === "undefined") return "";
  const id =
    window.crypto?.randomUUID?.() ||
    `a${Date.now()}${Math.random().toString(36).slice(2)}`;
  try {
    window.sessionStorage.setItem(CLAVE_ENTREGA, id);
  } catch {
    /* sin sessionStorage se pierde la recogida, pero el flujo sigue */
  }
  return id;
}

export function entregaPendiente() {
  if (typeof window === "undefined") return "";
  try {
    return window.sessionStorage.getItem(CLAVE_ENTREGA) || "";
  } catch {
    return "";
  }
}

/**
 * Abre el login en el navegador POR EL NATIVO, que además se queda vigilando y
 * devuelve la app al frente en cuanto el servidor tiene la sesión lista. Es lo
 * que evita el botón "Abrir The Show Verse".
 *
 * Devuelve false si la app instalada es anterior y no conoce el método; entonces
 * la web navega ella misma y la vuelta depende del enlace o de volver a mano.
 */
export function abrirLoginEnNavegadorNativo(url, appId) {
  return call("openLoginInBrowser", false, url, appId) === true;
}

/**
 * Abre una página web SIEMPRE en el navegador, aunque haya una app instalada
 * que se declare dueña del dominio (p. ej. la exportación de Letterboxd, que
 * su app no tiene). Devuelve false fuera de la app o si la app instalada es
 * anterior y no conoce el método.
 */
export function abrirSoloEnNavegadorNativo(url) {
  return call("openInBrowser", false, url) === true;
}

/** El usuario ya está de vuelta: no hace falta seguir vigilando. */
export function pararVigilanciaDeLogin() {
  call("stopLoginWatch", undefined);
}

export function olvidarEntrega() {
  try {
    window.sessionStorage.removeItem(CLAVE_ENTREGA);
  } catch {
    /* nada que hacer */
  }
}

/**
 * Pregunta por la entrega. Devuelve `{ status }` con:
 *   "ready" (sesión ya instalada en esta respuesta) | "pending" | "unknown" |
 *   "error" | "network".
 */
export async function reclamarLoginPorNavegador(appId) {
  const id = appId || entregaPendiente();
  if (!id) return { status: "unknown" };
  try {
    const res = await fetch("/api/auth/google/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ app: id }),
    });
    const json = await res.json().catch(() => ({}));
    if (json?.status === "ready") {
      olvidarEntrega();
      pararVigilanciaDeLogin();
      logToApp(tr("Google: ✓ sesión recogida del navegador"));
      return { status: "ready", next: json.next };
    }
    if (json?.status === "pending") return { status: "pending" };
    olvidarEntrega();
    if (json?.status === "error") {
      logToApp(tr("Google: ✗ el navegador devolvió un error ({error})", { error: json.error }));
      return { status: "error", error: json.error };
    }
    return { status: "unknown" };
  } catch {
    return { status: "network" };
  }
}

export function appVersion() {
  return call("appVersion", null);
}

/**
 * Hook seguro para hidratación: en el servidor y en el primer render devuelve
 * false, y pasa a true tras montar si el puente está. Así el HTML del servidor
 * y el del cliente coinciden (el mismo criterio que el resto de la app).
 */
export function useAndroidApp() {
  const [inApp, setInApp] = useState(false);
  useEffect(() => {
    setInApp(isAndroidApp());
  }, []);
  return inApp;
}

/**
 * Estado de sincronización con relectura al volver a la pestaña: los permisos
 * se conceden en Ajustes del sistema, fuera de la web, así que al regresar hay
 * que preguntar otra vez en vez de fiarse de lo leído al montar.
 */
export function useSyncStatus() {
  const inApp = useAndroidApp();
  const [status, setStatus] = useState(null);

  useEffect(() => {
    if (!inApp) return undefined;
    const refresh = () => setStatus(readSyncStatus());
    refresh();
    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", refresh);
    };
  }, [inApp]);

  return { inApp, status, refresh: () => setStatus(readSyncStatus()) };
}

// ---------------------------------------------------------------------------
// Notificaciones push (Firebase Cloud Messaging).
//
// El WebView no recibe Web Push: las notificaciones con la app cerrada llegan
// por FCM al nativo. La web lee el token por el puente y lo registra en el
// backend (lib/notifications/devicePush.js). Con la app abierta, el nativo no
// pinta nada: avisa a la página con el evento `tsv:push` y es la web la que
// enseña la ventana emergente.

/** ¿Esta build de la app trae Firebase configurado? */
export function supportsAndroidPush() {
  return call("pushAvailable", false) === true;
}

/** "granted" | "denied" | "default" (Android 13+ pide permiso en tiempo de ejecución). */
export function androidPushPermission() {
  const value = call("pushPermission", "denied");
  return ["granted", "denied", "default"].includes(value) ? value : "denied";
}

/** Token FCM de este dispositivo, o "" si aún no lo tiene. */
export function androidPushToken() {
  return call("pushToken", "") || "";
}

const ESPERA_PERMISO_MS = 60000;

/**
 * Pide el permiso de notificaciones del sistema. El diálogo es asíncrono: el
 * nativo responde llamando a `window.__tsvPushPermissionResult(estado)`.
 * Resuelve con el estado final; nunca rechaza.
 */
export function requestAndroidPushPermission() {
  if (androidPushPermission() === "granted") return Promise.resolve("granted");
  return new Promise((resolve) => {
    let hecho = false;
    const terminar = (estado) => {
      if (hecho) return;
      hecho = true;
      window.clearTimeout(tope);
      if (window.__tsvPushPermissionResult === receptor) delete window.__tsvPushPermissionResult;
      resolve(estado);
    };
    const receptor = (estado) => terminar(estado === "granted" ? "granted" : androidPushPermission());
    const tope = window.setTimeout(() => terminar(androidPushPermission()), ESPERA_PERMISO_MS);
    window.__tsvPushPermissionResult = receptor;
    if (call("requestPushPermission", false) !== true) terminar(androidPushPermission());
  });
}

/**
 * Avisa a la app de que la página a la que se ha vuelto ya está pintada. La
 * transición nativa de atrás (AtrasPredictivo) espera este aviso con una
 * captura de la página que se va encima, para no animar la web mientras aún
 * enseña esa misma página o un estado intermedio. Ver AndroidBackPaintSignal.
 */
export function notifyBackPainted() {
  call("backPainted", undefined);
}
