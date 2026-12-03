// /src/lib/navigation/detailsTapShell.js
// FICHA AL INSTANTE AL TOCAR UNA TARJETA (móvil / app Android).
//
// Una navegación de cliente a /details/... sin precarga NO pinta nada hasta
// que el servidor responde a la petición RSC: hasta entonces Next deja la
// página de origen congelada y ni siquiera enseña `details/loading.jsx`, que
// llega en esa misma respuesta. Medido (2026-12-03) en dev: 1,9 s sin
// retardo y 3,3 s con 3 s de latencia en RSC; en producción depende de lo
// cargado que esté el NAS (The Show Verse Sync en otro dispositivo, etc.).
//
// Aquí no se espera al servidor: en cuanto Next PIDE la ficha (la petición
// RSC de navegación sale en el mismo toque, venga de un <Link> o de
// router.push) se pinta la misma superficie oscura que `details/loading.jsx`
// (colores de arranque de DetailsClient), bajo las barras de navegación. Se
// quita cuando la URL ya es la de la ficha (Next actualiza la URL al hacer
// commit, con su DOM ya puesto) o si la navegación no llega a hacerse.
//
// Solo tras un toque táctil reciente: en escritorio la ficha llega desde el
// panel con su View Transition y precarga, y no hay que taparla.

const TOUCH_MAX_AGE_MS = 1200;
const SHELL_MAX_AGE_MS = 12000;
// Con la respuesta ya llegada, si la URL sigue en la de origen (p. ej. un
// redirect del servidor a esta misma página) la navegación no va a la ficha.
const AFTER_RESPONSE_MAX_MS = 3000;
const INSTALLED_KEY = "__svDetailsTapShell";
const SHELL_ATTR = "data-details-tap-shell";

function headerValue(headers, name) {
  if (!headers) return null;
  if (typeof headers.get === "function") return headers.get(name);
  if (Array.isArray(headers)) {
    const hit = headers.find(([key]) => String(key).toLowerCase() === name);
    return hit ? hit[1] : null;
  }
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name);
  return key ? headers[key] : null;
}

// Ruta de destino si `fetch(input, init)` es la petición RSC de una
// NAVEGACIÓN de Next (no una precarga, una acción de servidor ni un refresco
// de la página actual). Si no, null.
export function rscNavigationTarget(input, init, currentHref) {
  try {
    const request = typeof Request !== "undefined" && input instanceof Request ? input : null;
    const method = String(init?.method || request?.method || "GET").toUpperCase();
    if (method !== "GET") return null;
    const headers = init?.headers || request?.headers;
    if (String(headerValue(headers, "rsc") ?? "") !== "1") return null;
    if (headerValue(headers, "next-router-prefetch") != null) return null;
    if (headerValue(headers, "next-router-segment-prefetch") != null) return null;
    const rawUrl = request ? request.url : String(input?.href ?? input);
    const url = new URL(rawUrl, currentHref);
    const current = new URL(currentHref);
    if (url.origin !== current.origin) return null;
    if (url.pathname === current.pathname) return null;
    return url.pathname;
  } catch {
    return null;
  }
}

export function isDetailsPath(pathname) {
  return typeof pathname === "string" && pathname.startsWith("/details/");
}

export function isRecentTouch(lastTouchAt, now, maxAge = TOUCH_MAX_AGE_MS) {
  return lastTouchAt != null && now - lastTouchAt >= 0 && now - lastTouchAt <= maxAge;
}

let lastTouchAt = null;
let shell = null; // { id, node, target, origin, startedAt, respondedAt, timer }
let nextShellId = 1;

function removeShell() {
  if (!shell) return;
  const { node, timer } = shell;
  shell = null;
  window.clearTimeout(timer);
  // Un fotograma más: la ficha (o su loading) ya está pintada debajo.
  window.requestAnimationFrame(() => node.remove());
  window.setTimeout(() => node.remove(), 100);
}

function watchShell() {
  if (!shell) return;
  // En la ficha, o en otra página (la navegación se sustituyó por otra).
  if (window.location.pathname !== shell.origin) return removeShell();
  const now = performance.now();
  if (now - shell.startedAt > SHELL_MAX_AGE_MS) return removeShell();
  if (shell.respondedAt != null && now - shell.respondedAt > AFTER_RESPONSE_MAX_MS) return removeShell();
  // rAF no corre con la pestaña oculta: el temporizador cubre ese caso.
  shell.timer = window.setTimeout(watchShell, 50);
}

function showShell(target) {
  if (shell) {
    shell.id = nextShellId++;
    shell.target = target;
    shell.startedAt = performance.now();
    shell.respondedAt = null;
    return shell.id;
  }
  const node = document.createElement("div");
  node.setAttribute(SHELL_ATTR, "");
  node.setAttribute("aria-hidden", "true");
  document.body.appendChild(node);
  shell = { id: nextShellId++, node, target, origin: window.location.pathname, startedAt: performance.now(), respondedAt: null, timer: 0 };
  watchShell();
  return shell.id;
}

function shouldCoverNavigation() {
  if (!isRecentTouch(lastTouchAt, performance.now())) return false;
  // Relevos propios que ya enseñan algo encima mientras carga: la vista previa
  // que crece hasta la cabecera y las copias congeladas de anterior/siguiente.
  if (document.querySelector(".sv-sequence-snapshot, [data-peek-handoff-pending], [data-peek-handoff-active]")) return false;
  return true;
}

export function installDetailsTapShell() {
  // En window y no en el módulo: con HMR el módulo se reevalúa y volvería a
  // envolver fetch.
  if (typeof window === "undefined" || window[INSTALLED_KEY] || typeof window.fetch !== "function") return;
  window[INSTALLED_KEY] = true;

  window.addEventListener("pointerdown", (event) => {
    lastTouchAt = event.pointerType === "touch" ? performance.now() : null;
  }, { capture: true, passive: true });
  // Atrás mientras carga: la navegación pendiente se abandona.
  window.addEventListener("popstate", () => removeShell());

  const nativeFetch = window.fetch;
  window.fetch = function detailsTapShellFetch(input, init) {
    const target = rscNavigationTarget(input, init, window.location.href);
    // Otra navegación (p. ej. la barra inferior) sustituye a la de la ficha.
    if (target && shell && !isDetailsPath(target)) removeShell();
    if (target && isDetailsPath(target) && shouldCoverNavigation()) {
      const id = showShell(target);
      const pending = nativeFetch.call(this, input, init);
      // Si falla o se aborta (navegación sustituida): fuera, salvo que otra
      // ficha ya la haya retomado (otro id).
      pending.then(
        () => { if (shell && shell.id === id) shell.respondedAt = performance.now(); },
        () => { if (shell && shell.id === id) removeShell(); },
      );
      return pending;
    }
    return nativeFetch.call(this, input, init);
  };
}
