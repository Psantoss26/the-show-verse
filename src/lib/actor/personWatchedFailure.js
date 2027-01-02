// ¿La consulta de lo visto de una persona ha fallado, o de verdad no hay nada?
// Un fallo devuelto como lista vacía dejaba «Tu progreso» sin estado.

/** @returns {"credits" | "history" | "trakt" | null} qué ha fallado */
export function personWatchedFailure({ credits, source, backendStatus = null, moviesOk = false, showsOk = false }) {
  // Sin sesión en ningún sitio no hay nada que contar.
  if (source === "none") return backendStatus && backendStatus !== 401 ? "history" : null;
  if (!credits) return "credits";
  if (source === "trakt" && !(moviesOk && showsOk)) return "trakt";
  return null;
}
