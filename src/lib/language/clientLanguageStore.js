// Idioma en el navegador: el HTML es el mismo para todos, en español, así que
// se lee de la cookie ya aquí.
import { SPANISH } from "./spanish.js";
import { createTranslator } from "./translate.js";

/** `ready` es false mientras se descargan los textos en inglés. */
export function createClientLanguageStore({ read, load }) {
  const listeners = new Set();
  let snapshot = null;
  let loading = null;

  const publish = (next) => {
    snapshot = next;
    listeners.forEach((listener) => listener());
  };

  const getSnapshot = () => {
    if (!snapshot) {
      const { lang, tmdb, art } = read();
      const language = { lang, tmdb, art, t: createTranslator(null) };
      snapshot = { ready: lang === "es", language };
    }
    return snapshot;
  };

  const start = () => {
    const { ready, language } = getSnapshot();
    if (ready || loading) return;
    loading = Promise.resolve()
      .then(load)
      .then(
        (messages) => publish({ ready: true, language: { ...language, t: createTranslator(messages) } }),
        // Sin los textos, mejor en español que la barra vacía.
        () => publish({ ready: true, language: SPANISH }),
      );
  };

  return {
    getSnapshot,
    start,
    subscribe(listener) {
      listeners.add(listener);
      start();
      return () => listeners.delete(listener);
    },
  };
}
