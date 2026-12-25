import { ART_LANGUAGE_COOKIE, LANGUAGE_COOKIE, languageCookies, resolveContentLanguage } from "./contentLanguage.js";

const ONE_YEAR = 60 * 60 * 24 * 365;

function writeCookie(name, value) {
  const maxAge = value ? ONE_YEAR : 0;
  document.cookie = `${name}=${value || ""}; max-age=${maxAge}; path=/; SameSite=Lax; Secure`;
}

function readCookie(name) {
  const entry = document.cookie.split("; ").find((part) => part.startsWith(`${name}=`));
  return entry ? entry.slice(name.length + 1) : "";
}

const languageCookieText = () => `${readCookie(LANGUAGE_COOKIE)}|${readCookie(ART_LANGUAGE_COOKIE)}`;

const changeListeners = new Set();

/** Avisa cuando cambian las cookies: al entrar en una cuenta no se recarga la página. */
export function onLanguageCookiesChange(listener) {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

/**
 * Deja las cookies de idioma como dicen las preferencias; sin ellas, las borra.
 * Devuelve si han cambiado de verdad: se releen, porque un navegador que no
 * guarda cookies diría «ha cambiado» en cada carga y la recarga sería un bucle.
 */
export function syncLanguageCookies(preferences) {
  if (typeof document === "undefined") return false;
  const before = languageCookieText();
  const { lang, art } = languageCookies(preferences);
  writeCookie(LANGUAGE_COOKIE, lang);
  writeCookie(ART_LANGUAGE_COOKIE, art);
  const changed = languageCookieText() !== before;
  if (changed) for (const listener of changeListeners) listener();
  return changed;
}

/** Idioma activo según las cookies del navegador (en el servidor, sin elegir). */
export function readClientLanguage() {
  if (typeof document === "undefined") return resolveContentLanguage();
  return resolveContentLanguage({ lang: readCookie(LANGUAGE_COOKIE), art: readCookie(ART_LANGUAGE_COOKIE) });
}

/**
 * Idioma elegido, listo para añadir a la URL de una API pública cacheada por
 * URL («&lang=en&art=es»). Vacío si no se ha elegido: la URL de siempre.
 */
export function clientLanguageQuery() {
  if (typeof document === "undefined") return "";
  const lang = readCookie(LANGUAGE_COOKIE);
  const art = readCookie(ART_LANGUAGE_COOKIE);
  return `${lang ? `&lang=${encodeURIComponent(lang)}` : ""}${art ? `&art=${encodeURIComponent(art)}` : ""}`;
}
