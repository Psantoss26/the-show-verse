// Idioma de las imágenes elegidas en «Portadas y fondos». Las que llevan texto
// (pósters, fondo de las tarjetas y logos) se eligen por separado en cada
// idioma de portadas; las demás (fondo de la ficha, portada móvil…) son comunes.
// El servidor tiene la misma tabla en backend/src/lib/artworkLanguage.js.
import { onLanguageCookiesChange, readClientLanguage } from "./languageCookiesClient.js";

const ARTWORK_LANGUAGES = ["es", "en"];
const DEFAULT_ARTWORK_LANGUAGE = "es";
const COMMON_ARTWORK_LANGUAGE = "any";

const TITLE_KINDS = ["poster", "cardBackdrop", "logo"];
const LANGUAGE_KINDS = {
  movie: TITLE_KINDS,
  tv: TITLE_KINDS,
  season: ["poster"],
  // En una colección `background` es la portada en modo backdrop, con título.
  collection: ["poster", "background"],
};

const isRecord = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const normalizeType = (type) => (type === "show" ? "tv" : type || "movie");

export function supportedArtworkLanguage(value) {
  const language = String(value || "").toLowerCase().split("-")[0];
  return ARTWORK_LANGUAGES.includes(language) ? language : DEFAULT_ARTWORK_LANGUAGE;
}

// Se pregunta por cada tarjeta en cada render: la cookie se lee una sola vez y
// se vuelve a leer cuando cambia (entrar o salir de una cuenta no recarga).
let current = null;
const changeListeners = new Set();

onLanguageCookiesChange(() => {
  const before = current;
  current = null;
  if (before && before !== artworkLanguage()) for (const listener of changeListeners) listener();
});

/** Avisa al cambiar de idioma de portadas, para soltar lo guardado del anterior. */
export function onArtworkLanguageChange(listener) {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

/** Idioma de portadas activo en el navegador. */
export function artworkLanguage() {
  if (current) return current;
  if (typeof document === "undefined") return DEFAULT_ARTWORK_LANGUAGE;
  current = supportedArtworkLanguage(readClientLanguage().art);
  return current;
}

/** Solo para pruebas: fija el idioma (`null` = volver a leerlo). */
export function setArtworkLanguageForTests(language) {
  current = language;
}

/** Idioma en el que se guarda una elección ('any' si la imagen es común). */
export function artworkChangeLanguage({ type, kind, language }) {
  if (!LANGUAGE_KINDS[normalizeType(type)]?.includes(kind)) return COMMON_ARTWORK_LANGUAGE;
  return supportedArtworkLanguage(language);
}

/**
 * Elecciones de un título que valen en un idioma, como `{ kind: ruta }`. La
 * entrada guardada lleva en la raíz lo común y lo español, y el resto en `langs`.
 */
export function artworkEntryForLanguage(type, entry, language = artworkLanguage()) {
  if (!isRecord(entry)) return {};
  const { langs, ...root } = entry;
  if (language === DEFAULT_ARTWORK_LANGUAGE) return root;
  for (const kind of LANGUAGE_KINDS[normalizeType(type)] || []) delete root[kind];
  const own = isRecord(langs) && isRecord(langs[language]) ? langs[language] : {};
  return { ...root, ...own };
}

/** Clave de la copia local de una elección; en español, la de siempre. */
export function localArtworkKey(type, id, kind, language = artworkLanguage()) {
  const key = `showverse:${normalizeType(type)}:${id}:${kind}`;
  const stored = artworkChangeLanguage({ type, kind, language });
  return stored === COMMON_ARTWORK_LANGUAGE || stored === DEFAULT_ARTWORK_LANGUAGE ? key : `${key}:${stored}`;
}

/** Parámetro para las consultas de imágenes de la comunidad; vacío en español. */
export function artworkLanguageQuery(language = artworkLanguage()) {
  return language === DEFAULT_ARTWORK_LANGUAGE ? "" : `art=${language}`;
}

/** Dirección de una consulta de imágenes votadas, con su idioma de portadas. */
export function withArtworkLanguage(url, language) {
  const query = artworkLanguageQuery(supportedArtworkLanguage(language));
  return query ? `${url}${url.includes("?") ? "&" : "?"}${query}` : url;
}
