// Secciones de las fichas en pantallas táctiles: lo que está fuera de la
// pantalla no se maqueta ni se pinta (`content-visibility: auto`), para que al
// desplazar rápido el móvil no tenga que rasterizar toda la ficha y no queden
// huecos vacíos. Las reglas están en globals.css (`.sv-details-sections`).
//
// Una sección nunca vista mediría su tamaño ESTIMADO: al volver atrás, la ficha
// se restauraría en otro punto y el menú saltaría mal. Por eso cada sección se
// pinta primero entera, como siempre, y solo se marca cuando lleva un rato
// montada: a partir de ahí el navegador recuerda su alto real
// (`contain-intrinsic-size: auto`).

export const DETAILS_SECTIONS_CLASS = "sv-details-sections";
const SETTLED_CLASS = "sv-details-section--settled";
const MEASURING_CLASS = "sv-details-sections--measuring";
export const SECTION_SETTLE_MS = 1200;

// Ref de React con limpieza: `ref={observeDetailsSections}` en el contenedor.
export function observeDetailsSections(container) {
  if (!container || !window.matchMedia?.("(hover: none) and (pointer: coarse)").matches) {
    return undefined;
  }

  const seenAt = new WeakMap();
  let timer = 0;

  const pass = () => {
    timer = 0;
    const now = performance.now();
    let pending = false;
    for (const section of container.getElementsByClassName("group/section")) {
      if (section.classList.contains(SETTLED_CLASS)) continue;
      if (!seenAt.has(section)) seenAt.set(section, now);
      if (now - seenAt.get(section) >= SECTION_SETTLE_MS) {
        section.classList.add(SETTLED_CLASS);
      } else {
        pending = true;
      }
    }
    if (pending) timer = window.setTimeout(pass, SECTION_SETTLE_MS);
  };
  const schedule = () => {
    if (!timer) timer = window.setTimeout(pass, 100);
  };

  // Las secciones llegan por tandas (la mitad inferior se monta después).
  // Si llega contenido a una sección ya asentada (premios, vídeos…), su alto
  // recordado es el viejo: se maqueta entera otra vez y se vuelve a asentar.
  const observer = new MutationObserver((records) => {
    for (const { target } of records) {
      const section = target.closest?.(".group\\/section");
      if (!section?.classList.contains(SETTLED_CLASS)) continue;
      section.classList.remove(SETTLED_CLASS);
      seenAt.delete(section);
    }
    schedule();
  });
  observer.observe(container, { childList: true, subtree: true });
  schedule();

  return () => {
    observer.disconnect();
    window.clearTimeout(timer);
  };
}

// Mide con todas las secciones a su tamaño real: una maquetación completa, una
// vez por salto y no por fotograma.
export function measureWithSectionsRevealed(el, measure) {
  const container = el.closest(`.${DETAILS_SECTIONS_CLASS}`);
  container?.classList.add(MEASURING_CLASS);
  try {
    return measure();
  } finally {
    container?.classList.remove(MEASURING_CLASS);
  }
}
