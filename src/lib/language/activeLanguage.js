// Idioma activo para lo que no es un componente: ayudantes de lib/, textos de
// módulo y avisos. Lo fijan ClientLanguageProvider y useLanguage() al pintar, así
// que cambia a la vez que t(). En el servidor solo dura lo que ese pintado; fuera
// de él es siempre español.
//
// Un componente que pinte algo de aquí tiene que llamar a useLanguage(): si no,
// no se repinta cuando llegan los textos en inglés.
import { SPANISH } from "./spanish.js";

let active = SPANISH;

export function setActiveLanguage(language) {
  active = language;
}

/**
 * Idioma de quien está pintando. React pinta sin pausas, así que en el servidor
 * se devuelve el español en cuanto termina el tramo: el módulo lo comparten
 * todas las peticiones.
 */
export function paintInLanguage(language) {
  active = language;
  if (typeof window === "undefined" && language !== SPANISH) {
    queueMicrotask(() => {
      active = SPANISH;
    });
  }
}

/** El idioma activo entero, para ayudantes que reciben el idioma como opción. */
export const activeLanguage = () => active;

/** t() fuera de un componente. */
export const tr = (text, values) => active.t(text, values);

/** Locale para fechas y cifras: «es-ES» o «en-US». */
export const activeLocale = () => active.tmdb;

let chosenLocale = null;
export function setContentLocale(locale) {
  chosenLocale = locale;
}

/**
 * Idioma en que se piden los datos (títulos, sinopsis, vídeos). Es el elegido
 * desde la primera petición, aunque los textos en inglés aún estén bajando y
 * activeLocale() siga en español.
 */
export const contentLocale = () => chosenLocale || activeLocale();

/** ¿Aún se pinta en español mientras bajan los textos del idioma elegido? */
export const languagePending = (language) => contentLocale() !== language.tmdb;

/** Para rutas propias con caché pública: el español no cambia la URL. */
export const contentLocaleQuery = () => (contentLocale() === "en-US" ? "?language=en-US" : "");

/**
 * Filas de opciones definidas en el módulo ([valor, "Texto"]): la columna `index`
 * se traduce cada vez que se lee, también al desestructurar.
 */
export function trRows(rows, ...indexes) {
  for (const row of rows) {
    for (const index of indexes.length ? indexes : [1]) {
      const text = row[index];
      Object.defineProperty(row, index, { get: () => tr(text), enumerable: true });
    }
  }
  return rows;
}

/** Formato de fechas o cifras de módulo en el idioma activo; uno por idioma, que crearlos es caro. */
function activeFormat(Format, options) {
  const formats = new Map();
  return {
    format(value) {
      const locale = activeLocale();
      if (!formats.has(locale)) formats.set(locale, new Format(locale, options));
      return formats.get(locale).format(value);
    },
  };
}
export const activeDateFormat = (options) => activeFormat(Intl.DateTimeFormat, options);
export const activeNumberFormat = (options) => activeFormat(Intl.NumberFormat, options);
