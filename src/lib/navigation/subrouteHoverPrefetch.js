// Personas, temporadas y episodios: pedir la página ENTERA al apuntar su
// enlace con el ratón.
//
// El servidor las resuelve en 50-130 ms, pero si al hacer clic llega a pintarse
// `details/loading.jsx`, React retiene el contenido ~300 ms tras esa carga: se
// veían a los ~380 ms. Con los datos ya en el navegador se pintan en ~80-140.
//
// SOLO CON RATÓN, NO AL TOCAR: con una precarga completa en curso, Next espera
// a que termine en vez de enseñar la carga, y con el servidor lento el toque se
// queda sin respuesta (medido con 1,5 s de retardo: 2,9 s frente a 1,55). Al
// apuntar hay margen antes del clic, y se exige una pausa sobre el enlace para
// no pedir páginas al cruzar una fila de tarjetas.

const HOVER_INTENT_MS = 80;
const MAX_RTT_MS = 200;

const SUBROUTE_PATH =
  /^\/details\/(?:person\/[^/]+|tv\/[^/]+\/season\/[^/]+(?:\/episode\/[^/]+)?)\/?$/;

export function subroutePrefetchPath(href, origin) {
  try {
    const url = new URL(href, origin);
    if (url.origin !== origin || !SUBROUTE_PATH.test(url.pathname)) return null;
    return url.pathname + url.search;
  } catch {
    return null;
  }
}

export function connectionAllowsPrefetch(connection) {
  if (!connection) return true;
  if (connection.saveData) return false;
  if (connection.effectiveType && connection.effectiveType !== "4g") return false;
  return !(connection.rtt > MAX_RTT_MS);
}

export function installSubrouteHoverPrefetch(prefetch, doc = document, win = window) {
  let timer = null;
  let hovered = null;

  const cancel = () => {
    clearTimeout(timer);
    timer = null;
    hovered = null;
  };
  const onOver = (event) => {
    const link = event.pointerType === "mouse" ? event.target?.closest?.("a[href]") : null;
    if (link === hovered) return;
    cancel();
    if (!link) return;
    hovered = link;
    const path = subroutePrefetchPath(link.href, win.location.origin);
    if (!path || !connectionAllowsPrefetch(win.navigator.connection)) return;
    // Sin memoria propia: Next ya reutiliza lo precargado y sabe cuándo caduca.
    timer = setTimeout(() => prefetch(path), HOVER_INTENT_MS);
  };

  doc.addEventListener("pointerover", onOver, { passive: true });
  // El clic navega por su cuenta: una precarga a la vez solo lo retrasaría.
  doc.addEventListener("pointerdown", cancel, { passive: true });
  doc.documentElement.addEventListener("pointerleave", cancel, { passive: true });
  return () => {
    cancel();
    doc.removeEventListener("pointerover", onOver);
    doc.removeEventListener("pointerdown", cancel);
    doc.documentElement.removeEventListener("pointerleave", cancel);
  };
}
