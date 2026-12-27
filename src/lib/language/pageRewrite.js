import { resolveContentLanguage } from "./contentLanguage.js";

// Páginas estáticas con versión en inglés: el proxy las sirve desde la ruta
// interna /i18n/en/… sin cambiar la dirección que ve el usuario.
const TRANSLATED_STATIC_PAGES = new Set(["/", "/movies", "/series"]);

/** Ruta interna para este idioma, o null si se sirve la página de siempre. */
export function languageRewritePath(pathname, lang) {
  if (resolveContentLanguage({ lang }).lang !== "en" || !TRANSLATED_STATIC_PAGES.has(pathname)) return null;
  return pathname === "/" ? "/i18n/en" : `/i18n/en${pathname}`;
}

/** Dirección que ve el usuario: `/i18n/en` solo existe dentro del servidor. */
export function visiblePathname(pathname) {
  const internal = /^\/i18n\/en(\/.*)?$/.exec(pathname || "");
  return internal ? internal[1] || "/" : pathname;
}
