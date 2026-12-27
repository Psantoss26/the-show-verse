import { resolveContentLanguage } from "./contentLanguage.js";
import { createTranslator } from "./translate.js";

/**
 * Español, el idioma en que se escriben los textos y se genera el HTML; no es el
 * idioma por defecto de la web (DEFAULT_LANGUAGE). `art` null: portadas sin preferencia.
 */
export const SPANISH = { ...resolveContentLanguage({ lang: "es" }), art: null, t: createTranslator() };
