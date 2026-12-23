import { cookies } from "next/headers";
import { ART_LANGUAGE_COOKIE, LANGUAGE_COOKIE, resolveContentLanguage } from "./contentLanguage";

/** Idioma de esta petición. Leer cookies hace dinámica la página que lo llama. */
export async function readRequestLanguage() {
  const store = await cookies();
  return resolveContentLanguage({
    lang: store.get(LANGUAGE_COOKIE)?.value,
    art: store.get(ART_LANGUAGE_COOKIE)?.value,
  });
}

/** Diccionario que necesita el navegador: ninguno en español. */
export async function loadMessages(lang) {
  return lang === "en" ? (await import("./en.js")).default : null;
}
