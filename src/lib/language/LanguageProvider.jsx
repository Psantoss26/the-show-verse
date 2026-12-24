"use client";

import { createContext, useContext, useMemo } from "react";
import { paintInLanguage } from "./activeLanguage";
import { SPANISH } from "./spanish";
import { createTranslator } from "./translate";

// Sin proveedor: español y el orden de portadas de siempre.
export const LanguageContext = createContext(SPANISH);

/**
 * Páginas que el servidor ya pinta en su idioma (ficha, Inicio en inglés).
 * `messages` solo llega en inglés y lleva lo que hace falta en ese HTML; el
 * resto lo pone el proveedor de fuera (ClientLanguageProvider), cuyo velo no
 * les afecta: `sv-lang-server`, en globals.css.
 */
export function LanguageProvider({ lang, tmdb, art, messages, children }) {
  const { t: outer } = useContext(LanguageContext);
  const value = useMemo(
    () => ({ lang, tmdb, art, t: createTranslator(messages, outer) }),
    [lang, tmdb, art, messages, outer],
  );
  return (
    <LanguageContext.Provider value={value}>
      {messages ? <div className="contents sv-lang-server">{children}</div> : children}
    </LanguageContext.Provider>
  );
}

/** `{ t, lang, tmdb, art }`; `tmdb` sirve también de locale para fechas y cifras. */
export function useLanguage() {
  const language = useContext(LanguageContext);
  // tr() dice lo mismo que el t() de quien está pintando: un <Suspense> que se
  // hidrata tarde sigue en español aunque el resto ya haya pasado al inglés.
  // En el servidor igual, o el HTML no coincidiría con lo que se hidrata.
  paintInLanguage(language);
  return language;
}
