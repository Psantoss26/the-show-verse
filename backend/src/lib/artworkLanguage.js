// Idioma de las imágenes elegidas en «Portadas y fondos». Las que llevan texto
// (pósters, fondo de las tarjetas y logos) se eligen por separado en cada
// idioma de portadas; las demás (fondo de la ficha, portada móvil…) son comunes.
// La web tiene la misma tabla en src/lib/language/artworkLanguage.js.

export const ARTWORK_LANGUAGES = ['es', 'en'];
// Lo elegido antes de separar por idioma, o por una web antigua que no lo manda.
export const DEFAULT_ARTWORK_LANGUAGE = 'es';
// Idioma con el que se guarda el voto de una imagen común.
export const COMMON_ARTWORK_LANGUAGE = 'any';

const TITLE_KINDS = ['poster', 'cardBackdrop', 'logo'];
const LANGUAGE_KINDS = {
  movie: TITLE_KINDS,
  tv: TITLE_KINDS,
  season: ['poster'],
  // En una colección `background` es la portada en modo backdrop, con título.
  collection: ['poster', 'background'],
};

const supported = (value) => {
  const language = String(value || '').toLowerCase().split('-')[0];
  return ARTWORK_LANGUAGES.includes(language) ? language : null;
};

/** Idioma en el que se guarda una elección ('any' si la imagen es común). */
export function artworkChangeLanguage({ type, kind, language }) {
  if (!LANGUAGE_KINDS[type]?.includes(kind)) return COMMON_ARTWORK_LANGUAGE;
  return supported(language) || DEFAULT_ARTWORK_LANGUAGE;
}

/** Idioma de portadas de una consulta pública (`?lang=en&art=es`). */
export function artworkQueryLanguage(query) {
  return supported(query?.art) || supported(query?.lang) || DEFAULT_ARTWORK_LANGUAGE;
}
