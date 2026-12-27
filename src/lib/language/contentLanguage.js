// Idioma de la web y de las portadas elegido por el usuario.
//
// Sin cookies (visitantes) todo va en inglés, también las portadas.

export const LANGUAGE_COOKIE = "showverse_lang";
export const ART_LANGUAGE_COOKIE = "showverse_art_lang";

/** Idioma de quien no ha elegido ninguno. */
export const DEFAULT_LANGUAGE = "en";

const TMDB_LOCALES = { es: "es-ES", en: "en-US" };

function normalizeLanguage(value) {
  const language = String(value || "").toLowerCase().split("-")[0];
  return Object.hasOwn(TMDB_LOCALES, language) ? language : null;
}

/** Valores de las cookies → idioma de textos, de TMDb y de portadas. */
export function resolveContentLanguage({ lang, art } = {}) {
  const active = normalizeLanguage(lang) || DEFAULT_LANGUAGE;
  return { lang: active, tmdb: TMDB_LOCALES[active], art: normalizeLanguage(art) || active };
}

/** Valores que deben tener las cookies según las preferencias (null = borrar). */
export function languageCookies(preferences) {
  if (!preferences) return { lang: null, art: null };
  return {
    lang: normalizeLanguage(preferences.language) || DEFAULT_LANGUAGE,
    art: normalizeLanguage(preferences.uiSettings?.artLanguage),
  };
}

/** Separa por idioma una clave de caché; sin idioma no la cambia. */
export function languageCacheKey(key, { lang, art } = {}) {
  return art ? `${key}:${lang}-${art}` : key;
}

/** Cabecera con la que el backend sabe en qué idioma está la web. */
export function backendLanguageHeaders(request) {
  const lang = request?.cookies?.get?.(LANGUAGE_COOKIE)?.value;
  return request?.cookies ? { "X-ShowVerse-Language": resolveContentLanguage({ lang }).lang } : {};
}
