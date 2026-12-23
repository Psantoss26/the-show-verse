"use client";

import { createContext, useContext, useMemo } from "react";
import { SPANISH } from "./spanish";
import { createTranslator } from "./translate";

// Las páginas sin proveedor (todas las que aún no están traducidas) quedan en
// español y con el orden de portadas de siempre.
const LanguageContext = createContext(SPANISH);

/** `messages` llega del servidor y solo en inglés: en español no pesa nada. */
export function LanguageProvider({ lang, tmdb, art, messages, children }) {
  const value = useMemo(
    () => ({ lang, tmdb, art, t: createTranslator(messages) }),
    [lang, tmdb, art, messages],
  );
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

/** `{ t, lang, tmdb, art }`; `tmdb` sirve también de locale para fechas y cifras. */
export function useLanguage() {
  return useContext(LanguageContext);
}
