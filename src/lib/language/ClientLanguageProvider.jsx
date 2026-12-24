"use client";

import { startTransition, useEffect, useState } from "react";
import { paintInLanguage, setContentLocale } from "./activeLanguage";
import { createClientLanguageStore } from "./clientLanguageStore";
import { LanguageContext } from "./LanguageProvider";
import { readClientLanguage } from "./languageCookiesClient";
import { SPANISH } from "./spanish";

const store = createClientLanguageStore({
  read: readClientLanguage,
  load: async () => {
    const parts = await Promise.all([import("./enApp"), import("./enSettings"), import("./en")]);
    return Object.assign({}, ...parts.map((part) => part.default));
  },
});

// Se piden al cargar este módulo, sin esperar a hidratar.
if (typeof window !== "undefined") {
  store.start();
  setContentLocale(store.getSnapshot().language.tmdb);
}

// El HTML llega en español para todos; al hidratar hay que partir de ahí.
const SERVER_SNAPSHOT = { ready: false, language: SPANISH };

/**
 * Idioma de toda la web. Hasta tener los textos en inglés, `sv-lang-pending`
 * los deja transparentes (globals.css) para que no se vea el español primero.
 * El cambio va en una transición: React termina antes de hidratar lo pendiente.
 */
export function ClientLanguageProvider({ children }) {
  const [{ ready, language }, setSnapshot] = useState(SERVER_SNAPSHOT);

  useEffect(() => {
    const sync = () => {
      const next = store.getSnapshot();
      if (next.ready) startTransition(() => setSnapshot(next));
    };
    sync();
    return store.subscribe(sync);
  }, []);

  // Al pintar, y no en un efecto: los hijos ya usan tr() en esta misma pasada.
  paintInLanguage(language);

  return (
    <LanguageContext.Provider value={language}>
      <div className={ready ? "contents" : "contents sv-lang-pending"}>{children}</div>
    </LanguageContext.Provider>
  );
}
