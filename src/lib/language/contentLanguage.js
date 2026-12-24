// Idioma de la web y de las portadas elegido por el usuario.
//
// Sin cookies (visitantes) `art` es null: todo queda
// como siempre, incluido el orden de idiomas de las portadas.

export const LANGUAGE_COOKIE = "showverse_lang";
export const ART_LANGUAGE_COOKIE = "showverse_art_lang";

const TMDB_LOCALES = { es: "es-ES", en: "en-US" };

function normalizeLanguage(value) {
  const language = String(value || "").toLowerCase().split("-")[0];
  return Object.hasOwn(TMDB_LOCALES, language) ? language : null;
}

/** Valores de las cookies → idioma de textos, de TMDb y de portadas. */
export function resolveContentLanguage({ lang, art } = {}) {
  const chosen = normalizeLanguage(lang);
  const active = chosen || "es";
  return { lang: active, tmdb: TMDB_LOCALES[active], art: chosen && (normalizeLanguage(art) || chosen) };
}

/** Valores que deben tener las cookies según las preferencias (null = borrar). */
export function languageCookies(preferences) {
  if (!preferences) return { lang: null, art: null };
  return {
    lang: normalizeLanguage(preferences.language) || "es",
    art: normalizeLanguage(preferences.uiSettings?.artLanguage),
  };
}

/** Separa por idioma una clave de caché; sin idioma elegido no la cambia. */
export function languageCacheKey(key, { lang, art } = {}) {
  return art ? `${key}:${lang}-${art}` : key;
}

/** Cabecera con la que el backend sabe en qué idioma está la web. */
export function backendLanguageHeaders(request) {
  const lang = request?.cookies?.get?.(LANGUAGE_COOKIE)?.value;
  return request?.cookies ? { "X-ShowVerse-Language": resolveContentLanguage({ lang }).lang } : {};
}
