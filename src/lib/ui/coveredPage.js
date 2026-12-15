// Página tapada por una vista lateral (SectionSheet). En el teléfono el panel
// ocupa toda la pantalla: lo de debajo deja de desenfocar y pausa sus
// animaciones mientras dura (por qué, en globals.css, `[data-sv-covered]`).
//
// Se marcan UNO A UNO los elementos con cristal o animación. Antes lo hacía una
// regla con universal colgada de un atributo de <html>, y ponerlo recalculaba
// el estilo del documento entero justo al acabar la entrada: 200-280 ms de
// parón en un móvil. Aquí se lee por tramos, en reposo, y se escribe de una vez
// al final, solo en los elementos que cambian.

export const COVERED_ATTR = "data-sv-covered";
const OPEN_ATTR = "data-sv-sheet-open";

// Lo que se ve por encima del panel (o es el panel): ni se marca ni se recorre.
// La barra superior conserva su cristal: sin él cambiaba de aspecto.
const KEEP_SELECTOR = "[data-detail-modal-layer], .sv-inline-menu, [data-sv-sheet-keep]";
const PHONE_QUERY = "(max-width: 639.98px)";
const CHUNK = 120;

const isSet = (value) => Boolean(value) && value !== "none";

export function needsCover(style) {
  return (
    isSet(style.backdropFilter) || isSet(style.webkitBackdropFilter) || isSet(style.animationName)
  );
}

/**
 * Recorre la página por tramos y marca lo que hay que apagar. `schedule(fn)`
 * devuelve cómo cancelar ese tramo. Devuelve la función que lo deshace, también
 * a mitad del recorrido.
 */
export function coverPage({ body, readStyle, schedule, chunk = CHUNK }) {
  const pending = [...body.children].reverse();
  const found = [];
  let cancelled = false;
  let cancelStep = null;

  const step = () => {
    cancelStep = null;
    if (cancelled) return;
    for (let n = 0; n < chunk && pending.length; n += 1) {
      const el = pending.pop();
      if (el.matches(KEEP_SELECTOR)) continue;
      const style = readStyle(el);
      if (style.display === "none") continue;
      if (needsCover(style)) found.push(el);
      for (let i = el.children.length - 1; i >= 0; i -= 1) pending.push(el.children[i]);
    }
    if (pending.length) cancelStep = schedule(step);
    else for (const el of found) el.setAttribute(COVERED_ATTR, "");
  };
  cancelStep = schedule(step);

  return () => {
    cancelled = true;
    cancelStep?.();
    for (const el of found) el.removeAttribute(COVERED_ATTR);
  };
}

function scheduleIdle(fn) {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(fn, { timeout: 500 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(fn, 16);
  return () => window.clearTimeout(id);
}

let holders = 0;
let uncover = null;

/**
 * Mantiene la página tapada hasta llamar a lo que devuelve. Se suelta en una
 * microtarea: al pasar de un panel a otro el nuevo la toma en el mismo commit y
 * no se desmarca y vuelve a marcar todo.
 */
export function holdPageCover() {
  holders += 1;
  if (holders === 1 && !uncover) {
    const root = document.documentElement;
    root.setAttribute(OPEN_ATTR, "");
    const undo = window.matchMedia?.(PHONE_QUERY).matches
      ? coverPage({ body: document.body, readStyle: (el) => getComputedStyle(el), schedule: scheduleIdle })
      : null;
    uncover = () => {
      root.removeAttribute(OPEN_ATTR);
      undo?.();
    };
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holders -= 1;
    queueMicrotask(() => {
      if (holders > 0 || !uncover) return;
      const undo = uncover;
      uncover = null;
      undo();
    });
  };
}
