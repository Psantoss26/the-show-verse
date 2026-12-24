import { AUTH_USER_CACHE_KEY } from "../auth/authUserCache.js";
import { LANGUAGE_COOKIE } from "../language/contentLanguage.js";

/** Idioma de las filas: de momento solo Inicio está traducido. */
export function engineRowsLanguage(surface, lang) {
  return surface === "home" && lang === "en" ? "en" : "es";
}

export function engineRowsPath(surface, lang) {
  const query = engineRowsLanguage(surface, lang) === "en" ? "?language=en" : "";
  return `/api/dashboard/${surface}${query}`;
}

// LAS FILAS DE INICIO, PEDIDAS AL LEER EL HTML.
//
// `useEngineRows` no puede pedirlas hasta que React hidrata y AuthContext lee la
// copia del usuario: con sesión, «Recomendaciones de hoy para ti» y «Más
// esperadas» esperaban a que se descargara y ejecutara todo el JavaScript. Este
// script va en el <head> del layout raíz y lanza la MISMA petición en cuanto el
// navegador lo lee; el hook recoge la respuesta en vez de repetirla.
//
// Solo en Inicio y con sesión guardada: sin ella, las filas ya vienen en el HTML.
export const EARLY_ENGINE_ROWS_SCRIPT = `(function(){try{
if(location.pathname!=="/")return;
var k=${JSON.stringify(AUTH_USER_CACHE_KEY)};
var raw=window.localStorage.getItem(k)||window.sessionStorage.getItem(k);
var u=raw&&(JSON.parse(raw)||{}).user;
if(!u||!u.id)return;
var en=/(?:^|; )${LANGUAGE_COOKIE}=en(?:;|$)/.test(document.cookie);
var r=fetch(en?${JSON.stringify(engineRowsPath("home", "en"))}:${JSON.stringify(engineRowsPath("home", "es"))},{cache:"no-store",credentials:"include",priority:"high"});
r.catch(function(){});
window.__svEarlyEngineRows={surface:"home",scope:"user:"+u.id,language:en?"en":"es",at:Date.now(),response:r};
}catch(e){}})();`;

// Pasado este tiempo, la respuesta ya no cuenta como recién pedida.
const EARLY_MAX_AGE_MS = 60 * 1000;

// La petición adelantada, si es de esta superficie, usuario e idioma. Se entrega
// UNA vez: las revalidaciones posteriores van a la red.
export function takeEarlyEngineResponse(surface, scope, language = "es", now = Date.now()) {
  if (typeof window === "undefined") return null;
  const early = window.__svEarlyEngineRows;
  if (!early || early.surface !== surface) return null;
  delete window.__svEarlyEngineRows;
  if (early.scope !== scope || early.language !== language || now - early.at > EARLY_MAX_AGE_MS) return null;
  return early.response;
}
