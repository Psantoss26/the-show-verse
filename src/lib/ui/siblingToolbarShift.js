// Relevo de la barra móvil entre páginas hermanas que no tienen los mismos
// botones (Historial lleva el del calendario; Continuar viendo, no).
//
// Antes el hueco del botón se abría o cerraba con un muelle de framer sobre
// `width` y `margin-left`: cálculo en JS y layout de toda la fila en cada
// fotograma, justo mientras se monta la página nueva. En la app de Android
// (WebView) el buscador y el selector de sección iban a tirones, y el selector
// se movía con una curva distinta de la de su pastilla.
//
// Ahora la fila se pinta ya en su sitio final y solo se anima el camino desde
// donde estaba, con propiedades del compositor (FLIP):
//   - "follow": lo que se desplaza (el selector) → `transform`.
//   - "glass": el cristal del buscador, que crece o encoge → `clip-path` sobre
//     una capa que se alarga a la derecha mientras dura el relevo.
//   - "button" / "ghost": el botón que solo tiene una de las dos, y su copia
//     en la otra (`hidden` fuera del relevo) → `opacity`.
// Misma duración y curva que la pastilla (useSlidingSectionIndicator), para
// que pastilla y selector se muevan como una sola cosa.
//
// EL RELEVO SALE AL TOCAR, a la vez que la pastilla. Antes salía al montarse la
// página nueva (en un OnePlus, 75-300 ms después): la pastilla casi había
// llegado cuando el selector echaba a andar, y se veía un parón a mitad. Ahora
// lo lanza la página que se va (`departSiblingToolbar`), que se queda como
// quedará la nueva, y esta lo retoma con el mismo reloj
// (`arriveSiblingToolbar`) o aparece quieta si ya acabó.

export const SLIDE_MS = 460;
export const SLIDE_EASING = "cubic-bezier(0.25, 0.6, 0.3, 1)";
// Un toque cuya navegación no llega caduca: pastilla y barra vuelven a su sitio.
export const PRESSED_MAX_AGE_MS = 5000;

// Todo se mide como el desplazamiento del selector (px) respecto a su sitio en
// ESTA página. `delta`: dónde lo tiene la hermana (positivo si lo tiene más a
// la derecha, porque le falta el botón). El buscador cambia de ancho en lo
// mismo.
export function siblingShiftKeyframes(delta, from, to, radius = "1rem") {
  // La capa del cristal mide el ancho mayor de los dos y se recorta.
  const extend = Math.max(delta, 0);
  const build = (frame) => [frame(from), frame(to)];
  return {
    extend,
    follow: build((x) => ({ transform: `translate3d(${x}px,0,0)` })),
    glass: build((x) => ({ clipPath: `inset(0px ${extend - x}px 0px 0px round ${radius})` })),
    button: build((x) => {
      const opacity = delta > 0 ? 1 - x / delta : Math.abs(x / delta);
      return { opacity, transform: `scale(${0.85 + 0.15 * opacity})` };
    }),
  };
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

const running = new WeakMap(); // fila → { animations, restore }

function stopShift(row) {
  const current = running.get(row);
  if (!current) return;
  running.delete(row);
  current.animations.forEach((animation) => animation.cancel());
  current.restore();
}

// Desplazamiento pintado ahora mismo (a mitad de un relevo, el intermedio).
function paintedOffset(row) {
  if (!running.has(row)) return 0;
  const el = row.querySelectorAll('[data-sibling-shift="follow"]')[0];
  const transform = el ? getComputedStyle(el).transform : "none";
  return transform === "none" ? 0 : new DOMMatrixReadOnly(transform).m41;
}

// Se queda en el último fotograma hasta que `stopShift` lo deshace.
function playShift(row, { delta, from, to, startedAt }) {
  stopShift(row);
  const frames = siblingShiftKeyframes(delta, from, to);
  const options = { duration: SLIDE_MS, easing: SLIDE_EASING, fill: "forwards" };
  const animations = [];
  const undo = [];
  const each = (role, fn) => row.querySelectorAll(`[data-sibling-shift="${role}"]`).forEach(fn);

  each("follow", (el) => animations.push(el.animate(frames.follow, options)));
  each("glass", (el) => {
    if (frames.extend) {
      el.style.right = `-${frames.extend}px`;
      undo.push(() => el.style.removeProperty("right"));
    }
    animations.push(el.animate(frames.glass, options));
  });
  each("button", (el) => animations.push(el.animate(frames.button, options)));
  each("ghost", (el) => {
    el.hidden = false;
    undo.push(() => {
      el.hidden = true;
    });
    animations.push(el.animate(frames.button, options));
  });
  if (startedAt != null) {
    animations.forEach((animation) => {
      animation.startTime = startedAt;
    });
  }

  const shift = { animations, restore: () => undo.forEach((fn) => fn()) };
  running.set(row, shift);
  return Promise.all(animations.map((a) => a.finished.catch(() => {}))).then(() => {
    // Solo si nadie lo ha sustituido o parado mientras tanto.
    return running.get(row) === shift;
  });
}

const canAnimate = (row) => !!row && !prefersReducedMotion();

// Toque en la hermana: la barra se va ya a la disposición de la otra página.
// `key`: la sección tocada. Devuelve cómo deshacerlo (null si no se anima):
// `cancel` al ocultarse la página, `revert` si la navegación no llega.
export function departSiblingToolbar(row, { flights, groupId, key, delta, now, offset = paintedOffset(row) }) {
  if (!canAnimate(row)) return null;
  playShift(row, { delta, from: offset, to: delta, startedAt: now });
  // En coordenadas de la página nueva, cuyo sitio está `delta` más allá.
  if (now != null) flights.set(groupId, { key, from: offset - delta, startedAt: now });
  return {
    cancel: () => stopShift(row),
    revert: (at) => {
      flights.delete(groupId);
      playShift(row, { delta, from: delta, to: 0, startedAt: at }).then((own) => own && stopShift(row));
    },
  };
}

// Llegada (llamar en un useLayoutEffect, antes de pintar): retoma el relevo que
// lanzó el toque. Sin él, y con `fallback`, lo hace entero desde el principio.
export function arriveSiblingToolbar(row, { flights, groupId, key, delta, now, fallback = true }) {
  const flight = flights.get(groupId);
  const elapsed = flight && now != null ? now - flight.startedAt : -1;
  const valid = flight?.key === key && elapsed >= 0 && elapsed < PRESSED_MAX_AGE_MS;
  if (!valid || elapsed >= SLIDE_MS) flights.delete(groupId);
  if (!canAnimate(row) || (valid ? elapsed >= SLIDE_MS : !fallback)) return Promise.resolve();
  return playShift(row, {
    delta,
    from: valid ? flight.from : delta,
    to: 0,
    startedAt: valid ? flight.startedAt : now,
  }).then((own) => own && stopShift(row));
}
