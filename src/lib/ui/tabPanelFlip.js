// Cambio de alto del panel de pestañas (Detalles · Producción · Sinopsis) sin
// animar `height`.
//
// Antes el contenedor interpolaba su alto con WAAPI. Parece barato (una sola
// escritura), pero `height` no corre en el compositor: en cada fotograma el
// navegador recoloca y repinta TODO lo que hay debajo (la barra de secciones y
// las secciones de la ficha, miles de píxeles con cristal). Medido en la app
// de Android a 120 Hz (2026-12-04): el hilo principal tardaba 13-16 ms por
// fotograma durante los 340 ms del cambio (pintado ~5, prepaint ~3, layerize
// ~3) y se perdía uno de cada dos; el cambio Detalles ↔ Sinopsis, que solo
// mueve 58 px, daba un 26 % de fotogramas tarde.
//
// Ahora es un FLIP: el contenedor toma su alto nuevo de una vez y lo que se
// desplaza por ello (lo que hay debajo) arranca con un `translate` que lo deja
// donde estaba y se desliza a su sitio en el compositor. Qué
// se mueve no se adivina: se miden antes y después los hermanos de cada
// antepasado del contenedor y se anima el que cambió de posición (lo fijo, lo
// sticky ya pegado o lo que queda a un lado no se mueve y se descarta solo).

export const TAB_PANEL_FLIP_DURATION_MS = 340;
export const TAB_PANEL_FLIP_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

// Por debajo de esto no se anima: medio píxel es redondeo de subpíxel.
const MIN_SHIFT_PX = 0.5;

// Elementos que pueden desplazarse al cambiar el alto de `container`: los
// hermanos de cada antepasado hasta <body>. Un hermano con `display: contents`
// no tiene caja propia, así que se miran sus hijos.
export function flipCandidates(
  container,
  { getDisplay = (el) => getComputedStyle(el).display, stop = globalThis.document?.body } = {},
) {
  const out = [];
  const add = (el) => {
    if (getDisplay(el) === "contents") {
      for (const child of el.children) add(child);
    } else {
      out.push(el);
    }
  };
  for (let el = container; el?.parentElement && el !== stop; el = el.parentElement) {
    for (const sibling of el.parentElement.children) {
      if (sibling !== el) add(sibling);
    }
  }
  return out;
}

// Posición vertical en pantalla de cada candidato. Incluye el `transform` de
// un FLIP anterior a medias: es donde se VE, que es de donde debe arrancar un
// cambio encadenado.
export function readTops(elements) {
  const tops = new Map();
  for (const el of elements) tops.set(el, el.getBoundingClientRect().top);
  return tops;
}

// Desplazamientos a animar: elemento → píxeles que hay que subirlo (negativo)
// o bajarlo para que arranque donde estaba antes.
//
// Lo que empieza y acaba por debajo de `viewportBottom` (fuera de la pantalla)
// no se anima: no se ve, y bajado con `translate` estira el alto de la página
// en cada fotograma. Eso pasaba con lo que va detrás de la ficha en <body> al
// encoger el panel (Sinopsis → Detalles), y en la WebView de Android cada
// cambio de alto del contenido cuesta un fotograma: 20 de 40 perdidos.
export function flipShifts(before, after, viewportBottom = Infinity) {
  const shifts = new Map();
  for (const [el, top] of before) {
    if (!after.has(el)) continue;
    const afterTop = after.get(el);
    const dy = top - afterTop;
    if (Math.abs(dy) < MIN_SHIFT_PX) continue;
    if (Math.min(top, afterTop) >= viewportBottom) continue;
    shifts.set(el, dy);
  }
  return shifts;
}

// Lanza las animaciones. Con la propiedad `translate`, no `transform`: se
// compone con el `transform` propio del elemento (p. ej. `transform-gpu`) sin
// pisarlo y corre en el compositor. `transform` con `composite: "add"` hacía
// lo mismo en pantalla, pero Chrome no lleva al compositor efectos que no sean
// `replace`: medido en la app, el hilo principal seguía con estilo + layerize
// en cada fotograma y Sinopsis → Detalles perdía 17 de 41.
// Un elemento con `translate` propio se deja quieto (se pisaría).
export function playFlip(shifts, getTranslate = (el) => getComputedStyle(el).translate) {
  const animations = [];
  for (const [el, dy] of shifts) {
    if (!el.isConnected || typeof el.animate !== "function") continue;
    const own = getTranslate(el);
    if (own && own !== "none") continue;
    animations.push(
      el.animate([{ translate: `0 ${dy}px` }, { translate: "0 0" }], {
        duration: TAB_PANEL_FLIP_DURATION_MS,
        easing: TAB_PANEL_FLIP_EASING,
      }),
    );
  }
  return animations;
}
