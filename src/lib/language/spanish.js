import { resolveContentLanguage } from "./contentLanguage.js";
import { createTranslator } from "./translate.js";

/** Idioma por defecto de los ayudantes que también usan páginas sin traducir. */
export const SPANISH = { ...resolveContentLanguage(), t: createTranslator() };
