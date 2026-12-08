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
// quita cuando la portada de la ficha ya está pintada debajo (o si la
// navegación no llega a hacerse).
//
// PORTADA DE LA FICHA ANTES DE LA FICHA: en vista móvil la capa pinta la
// portada que va a poner la cabecera en cuanto se sabe cuál es y está
// decodificada, con el MISMO componente (details/MobileHeroCover, en modo
// `detached`, desde navigation/DetailsTapShellCover) y en el mismo sitio: su
// alto y su borde superior dependen de la pantalla (ajuste a los botones y al
// navbar, barra de notificaciones de la app), así que se recuerdan de la
// última ficha abierta con esta pantalla (`rememberCoverGeometry`). NO es el
// póster de la tarjeta tocada (la cabecera elige otro: arte sin texto, la
// selección propia o la más votada): `details/mobileHeroPrediction` la calcula
// con las mismas fuentes y la misma política que la ficha, con peticiones que
// salen al apoyar el dedo. Si no se puede saber, la capa se queda oscura.
// Al llegar la ficha, la capa se funde sobre su portada, que está exactamente
// debajo; la portada de la ficha entra sin su animación desde negro
// (`isDetailsTapShellTarget`), así que no hay pantalla negra entre medias.
//
// Solo tras un toque táctil reciente: en escritorio la ficha llega desde el
// panel con su View Transition y precarga, y no hay que taparla.

import { detailsMobileHeroTarget, prefetchDetailsMobileHero } from "../details/mobileHeroPrediction.js";
import { viewportKey } from "./peekHandoff.js";

const TOUCH_MAX_AGE_MS = 1200;
const SHELL_MAX_AGE_MS = 12000;
// Con la respuesta ya llegada, si la URL sigue en la de origen (p. ej. un
// redirect del servidor a esta misma página) la navegación no va a la ficha.
const AFTER_RESPONSE_MAX_MS = 3000;
// Con la URL ya en la ficha, lo que se espera como mucho a su portada (sin
// portada, p. ej. una persona sin foto, la capa se va igual).
const AFTER_COMMIT_MAX_MS = 6000;
// Sin portada de ficha en la página ya cargada: fuera enseguida.
const NO_COVER_GRACE_MS = 400;
const FADE_MS = 220;
// Atrás con la ficha ya pintada: lo que se espera como mucho a la página de
// origen antes de quitar la capa igualmente.
const LEAVE_MAX_MS = 1500;
// Fundido de entrada de la portada de la capa (navigation/DetailsTapShellCover).
export const DETAILS_TAP_SHELL_POSTER_IN_MS = 160;
const COVER_TARGET_SELECTOR = "[data-peek-handoff-target]";
const ENTRY_VEIL_SELECTOR = "[data-details-entry-veil]";
const COVER_GEOMETRY_KEY = "sv:details-tap-shell-cover:v1";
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
    // La precarga COMPLETA de un `<Link prefetch>` (segment-cache de Next 16,
    // FetchStrategy.Full) lleva las mismas cabeceras que una navegación; solo
    // la delata su prioridad baja (las navegaciones van con "auto"). Tomarla
    // por navegación pintaba la capa al deslizar por una cuadrícula de
    // tarjetas con precarga (Historial): pantalla negra o portada de otra ficha.
    if (String(init?.priority ?? "") === "low") return null;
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

// La ficha REAL ya está a la vista (no `details/loading.jsx`). DetailsClient
// pone `aria-busy="false"` al estar lista (no quita el atributo): el antiguo
// `:not([aria-busy])` no la encontraba nunca y, sin portada móvil (la ficha de
// tablet/escritorio, una persona sin foto), la capa negra tapaba la ficha ya
// pintada hasta su tope de 6 s. Medido en la APK en tablet (2026-12-04): ficha
// lista a 1,6 s del toque y pantalla negra hasta 7,4 s. Las fichas ocultas de
// la pila de pantallas (OverlayRouteHost, `display:none`) no cuentan.
// Temporada y episodio no usan `[data-details-root]`: su raíz es
// `[data-subroute-root]` (sin `aria-busy`). Sin contarla, la capa de toque
// esperaba a su tope de 6 s con la página ya pintada (negro de varios segundos
// en la APK en tablet, sin portada móvil que la quitara antes). Mientras
// llega, `details/loading.jsx` sigue siendo `[data-details-root][aria-busy=true]`.
const LOADED_ROOT_SELECTOR = "[data-details-root], [data-subroute-root]";

export function detailsPageLoaded(doc) {
  let shown = false;
  for (const root of doc.querySelectorAll(LOADED_ROOT_SELECTOR)) {
    if (root.getClientRects().length === 0) continue;
    if (root.getAttribute("aria-busy") === "true") return false;
    shown = true;
  }
  return shown;
}

// Una portada de ficha A LA VISTA (las de fichas ocultas en la pila no son de
// esta ficha y no deben retener la capa).
export function visibleCoverTarget(doc, selector = COVER_TARGET_SELECTOR) {
  for (const box of doc.querySelectorAll(selector)) {
    if (box.getClientRects().length > 0) return box;
  }
  return null;
}

// Relevos propios que ya enseñan algo encima mientras carga la ficha: la
// vista previa que crece hasta la cabecera, las copias congeladas de
// anterior/siguiente y el velo con el arte del título del panel lateral
// (DetailModal → «Ver ficha completa», `[data-details-route-transition]`).
// Taparlos con la capa negra solo añade negro cuando el velo se retira.
export const OWN_RELAY_SELECTOR = ".sv-sequence-snapshot, [data-peek-handoff-pending], [data-peek-handoff-active], [data-details-route-transition]";

export function isRecentTouch(lastTouchAt, now, maxAge = TOUCH_MAX_AGE_MS) {
  return lastTouchAt != null && now - lastTouchAt >= 0 && now - lastTouchAt <= maxAge;
}

// El último gesto táctil fue un TOQUE (reciente y sin desplazar): deslizar con
// el dedo sobre una tarjeta nunca abre la capa, aunque algo pida una ficha
// mientras tanto.
export function isTapGesture({ lastTouchAt, scrolled }, now) {
  return !scrolled && isRecentTouch(lastTouchAt, now);
}

// Lo que se mueve el dedo antes de contar como deslizar (px CSS).
const TAP_SLOP_PX = 12;
let lastTouchAt = null;
let touchStart = null;
let touchScrolled = false;
// { id, fetchId, node, poster, target, origin, startedAt, respondedAt, committedAt, loadedAt, routeShown, leavingAt, fading, timer }
let shell = null;
let nextShellId = 1;
// Cada petición RSC que la capa cubre: Next puede repetir la de la misma ficha
// (p. ej. con un `router.refresh` de la página de origen) y abortar la anterior.
let nextFetchId = 1;
// Capas ya soltadas que aún se están fundiendo sobre la ficha.
const fadingNodes = new Set();

// La portada que pinta la capa, para navigation/DetailsTapShellCover:
// `{ id, node, kind, lowSrc, src, stills, top, height }` o null.
let shellCover = null;
const coverListeners = new Set();
let coverPreload = null;

function setShellCover(next) {
  if (shellCover === next) return;
  shellCover = next;
  for (const listener of coverListeners) listener();
}

export function subscribeDetailsTapShellCover(listener) {
  coverListeners.add(listener);
  return () => coverListeners.delete(listener);
}

export function getDetailsTapShellCover() {
  return shellCover;
}

// El componente que pinta la portada se carga aparte (solo hace falta en el
// móvil): se pide al apoyar el dedo, así está listo cuando llega la predicción.
export function registerDetailsTapShellCoverPreload(load) {
  coverPreload = load;
}

// Dónde pinta la ficha su portada con esta pantalla: borde superior
// (`--mobile-cover-top`) y alto (`--mobile-cover-h`), en px, aparte para título,
// temporada y episodio (sus botones no ocupan lo mismo). Sin medida de esa clase
// vale la de un título; sin ninguna, bajo la franja de la barra de
// notificaciones (0 si no hay) y 2:3 del ancho, que es el mínimo de la ficha.
export function coverGeometryKey(viewport, kind) {
  return kind === "season" || kind === "episode" ? `${viewport}:${kind}` : viewport;
}

function readCoverGeometry(kind) {
  try {
    const all = JSON.parse(window.localStorage.getItem(COVER_GEOMETRY_KEY) || "{}");
    const viewport = viewportKey();
    const known = all[coverGeometryKey(viewport, kind)] || all[viewport];
    if (known && known.height > 0) return known;
  } catch {
    // Sin almacenamiento: la estimación.
  }
  const strip = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--sv-cover-strip"));
  return { top: Math.round(Number.isFinite(strip) ? strip : 0), height: Math.ceil(window.innerWidth * 1.5) };
}

// Se mide con la portada de la ficha ya pintada y sin scroll: su caja (sin el
// sobrebarrido, que es un transform) y el `top` resuelto de su envoltorio.
function rememberCoverGeometry(box, kind) {
  try {
    if (window.scrollY !== 0) return;
    const wrapper = box.closest(".sv-hero-scroll-out");
    const top = wrapper ? parseFloat(getComputedStyle(wrapper).top) : NaN;
    const height = box.offsetHeight;
    if (!Number.isFinite(top) || !(height > 0)) return;
    const all = JSON.parse(window.localStorage.getItem(COVER_GEOMETRY_KEY) || "{}");
    const key = coverGeometryKey(viewportKey(), kind);
    if (all[key]?.top === top && all[key]?.height === height) return;
    all[key] = { top, height };
    window.localStorage.setItem(COVER_GEOMETRY_KEY, JSON.stringify(all));
  } catch {
    // Sin almacenamiento: la próxima vez se estima.
  }
}

// La ruta a la que va la capa, para MobileHeroCover: su portada entra sin
// animación (la capa ya la está enseñando encima y se funde sobre ella).
export function isDetailsTapShellTarget(pathname) {
  return !!shell && !shell.fading && shell.target === pathname;
}

function removeShell() {
  if (!shell) return;
  const { node, timer } = shell;
  shell = null;
  window.clearTimeout(timer);
  // Un fotograma más: la ficha (o su loading) ya está pintada debajo. La
  // portada se va con la capa, no antes: soltarla primero pintaba un
  // fotograma de capa oscura.
  const done = () => {
    node.remove();
    if (shellCover?.node === node) setShellCover(null);
  };
  window.requestAnimationFrame(done);
  window.setTimeout(done, 100);
}

// Velo de entrada de DetailsClient (`[data-details-entry-veil]`) aún sin
// retirar del todo, en una ficha a la vista. Tapa la portada: fundir la capa
// mientras él también se desvanece cruza dos fundidos y la portada se
// oscurece un instante (medido en la APK, 2026-12-05: velo al ~5 % al empezar
// el fundido de la capa, caída de brillo del 2–11 % durante ~80 ms). Con
// transición, `getComputedStyle` da la opacidad del momento.
export function entryVeilCovering(doc, opacityOf) {
  for (const veil of doc.querySelectorAll(ENTRY_VEIL_SELECTOR)) {
    if (veil.getClientRects().length === 0) continue;
    if (Number(opacityOf(veil)) > 0) return true;
  }
  return false;
}

// Portada de la ficha a la vista y ya pintada (imagen cargada, su entrada
// sin `opacity-0`, que MobileHeroCover quita al estar lista, y nada encima).
function readyCover() {
  const box = visibleCoverTarget(document);
  if (box) {
    const img = box.querySelector("img");
    if (!img || !img.complete || !img.naturalWidth) return null;
    const entry = box.closest(".sv-mobile-poster-entry");
    if (entry && entry.classList.contains("opacity-0")) return null;
    if (entryVeilCovering(document, (el) => window.getComputedStyle(el).opacity)) return null;
    return box;
  }
  return null;
}

// La capa se funde sobre la portada de la ficha (o sobre la ficha sin ella).
function fadeShell(cover) {
  if (!shell || shell.fading) return;
  const current = shell;
  current.fading = true;
  window.clearTimeout(current.timer);
  shell = null;
  const { node } = current;
  node.style.pointerEvents = "none";
  // La portada de la capa está en el mismo sitio que la de la ficha: basta
  // fundirla encima. Se recuerda dónde ha quedado para la próxima.
  if (cover) rememberCoverGeometry(cover, detailsMobileHeroTarget(current.target)?.type);
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  fadingNodes.add(node);
  const done = () => {
    fadingNodes.delete(node);
    node.remove();
    if (shellCover?.node === node) setShellCover(null);
  };
  if (reduce) {
    done();
    return;
  }
  const fade = node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: "ease-out", fill: "forwards" });
  fade.finished.then(done, done);
  window.setTimeout(done, FADE_MS + 200);
}

function watchShell() {
  if (!shell) return;
  const now = performance.now();
  const path = window.location.pathname;
  if (path === shell.target) {
    // Ya en la ficha: esperar a que su portada esté pintada debajo.
    if (shell.committedAt == null) shell.committedAt = now;
    const cover = readyCover();
    if (cover) return fadeShell(cover);
    // Página ya cargada (no el loading) y sin portada a la vista.
    if (detailsPageLoaded(document) && !visibleCoverTarget(document)) {
      if (shell.loadedAt == null) shell.loadedAt = now;
      if (now - shell.loadedAt > NO_COVER_GRACE_MS) return fadeShell(null);
    }
    if (now - shell.committedAt > AFTER_COMMIT_MAX_MS) return fadeShell(null);
    shell.timer = window.setTimeout(watchShell, 32);
    return;
  }
  // Atrás con la ficha ya en pantalla: se quita al volver la página de origen
  // (`detailsTapShellRouteCommitted`); esto es solo por si no llega a volver.
  if (shell.leavingAt != null && now - shell.leavingAt > LEAVE_MAX_MS) return removeShell();
  // En otra página (la navegación se sustituyó por otra).
  if (path !== shell.origin) return removeShell();
  if (now - shell.startedAt > SHELL_MAX_AGE_MS) return removeShell();
  if (shell.respondedAt != null && now - shell.respondedAt > AFTER_RESPONSE_MAX_MS) return removeShell();
  // rAF no corre con la pestaña oculta: el temporizador cubre ese caso.
  shell.timer = window.setTimeout(watchShell, 50);
}

// La portada que pondrá la ficha, donde la pondrá, en cuanto se sabe y está
// decodificada (si la capa sigue ahí y la ficha aún no la ha pintado). La pinta
// navigation/DetailsTapShellCover, que se funde él mismo al montar.
function predictShellPoster(id, target) {
  const pending = prefetchDetailsMobileHero(target);
  if (!pending) return;
  pending.then((result) => {
    if (!result || !shell || shell.id !== id || shell.fading || shell.poster) return;
    if (readyCover()) return;
    shell.poster = true;
    setShellCover({ id, node: shell.node, ...result, ...readCoverGeometry(result.kind) });
  });
}

function showShell(target) {
  // La MISMA ficha pedida otra vez (Next repite la petición): la capa sigue
  // tal cual. Empezar de nuevo quitaba su portada y la volvía a fundir desde
  // negro: un parpadeo del póster.
  if (shell && shell.target === target) {
    shell.respondedAt = null;
    return shell;
  }
  if (shell) {
    shell.id = nextShellId++;
    shell.target = target;
    shell.startedAt = performance.now();
    shell.respondedAt = null;
    shell.committedAt = null;
    shell.loadedAt = null;
    // La portada de la ficha anterior (la pinta React: nada de quitar nodos a mano).
    setShellCover(null);
    shell.poster = null;
    shell.routeShown = false;
    shell.leavingAt = null;
    predictShellPoster(shell.id, target);
    return shell;
  }
  const node = document.createElement("div");
  node.setAttribute(SHELL_ATTR, "");
  node.setAttribute("aria-hidden", "true");
  document.body.appendChild(node);
  shell = { id: nextShellId++, fetchId: 0, node, poster: null, target, origin: window.location.pathname, startedAt: performance.now(), respondedAt: null, committedAt: null, loadedAt: null, routeShown: false, leavingAt: null, fading: false, timer: 0 };
  predictShellPoster(shell.id, target);
  watchShell();
  return shell;
}

// Quita la capa ya, en el mismo fotograma.
function removeShellNow() {
  if (!shell) return;
  const { node, timer } = shell;
  shell = null;
  window.clearTimeout(timer);
  node.remove();
  setShellCover(null);
}

// ATRÁS mientras la capa está encima.
function leaveOnBack() {
  // Una capa que se está fundiendo tiene debajo la ficha ya pintada con la
  // misma portada: fuera ya, o seguiría fundiéndose sobre la página de origen.
  for (const node of fadingNodes) {
    node.remove();
    if (shellCover?.node === node) setShellCover(null);
  }
  fadingNodes.clear();
  if (!shell) return;
  // La ficha aún no está en pantalla: debajo sigue la página de origen,
  // ya pintada. Fuera en este fotograma.
  if (!shell.routeShown) return removeShellNow();
  // Con la ficha (a medio pintar) debajo, la capa sigue hasta que React pinta
  // la página de origen: quitarla ahora enseñaría la ficha un instante.
  if (shell.leavingAt == null) shell.leavingAt = performance.now();
}

// OverlayRouteHost avisa en cada commit de ruta (layout effect, antes de
// pintar): la ficha de la capa ya está en pantalla, o se ha dejado tras ella.
export function detailsTapShellRouteCommitted(pathname) {
  if (!shell) return;
  if (pathname === shell.target) {
    shell.routeShown = true;
    return;
  }
  if (shell.routeShown) removeShellNow();
}

function shouldCoverNavigation() {
  if (!isTapGesture({ lastTouchAt, scrolled: touchScrolled }, performance.now())) return false;
  if (document.querySelector(OWN_RELAY_SELECTOR)) return false;
  return true;
}

export function installDetailsTapShell() {
  // En window y no en el módulo: con HMR el módulo se reevalúa y volvería a
  // envolver fetch.
  if (typeof window === "undefined" || window[INSTALLED_KEY] || typeof window.fetch !== "function") return;
  window[INSTALLED_KEY] = true;

  window.addEventListener("pointerdown", (event) => {
    lastTouchAt = event.pointerType === "touch" ? performance.now() : null;
    touchStart = lastTouchAt != null ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
    touchScrolled = false;
    if (lastTouchAt != null && coverPreload) {
      const load = coverPreload;
      coverPreload = null;
      load().catch(() => { coverPreload = load; });
    }
  }, { capture: true, passive: true });
  // Deslizar: el navegador se queda el gesto para desplazar (pointercancel) o,
  // si la página lo gestiona (touch-action: none), el dedo se aleja del punto
  // de apoyo. Ese gesto ya no es un toque.
  window.addEventListener("pointercancel", (event) => {
    if (event.pointerType === "touch") touchScrolled = true;
  }, { capture: true, passive: true });
  window.addEventListener("pointermove", (event) => {
    if (touchScrolled || !touchStart || event.pointerId !== touchStart.id) return;
    if (Math.hypot(event.clientX - touchStart.x, event.clientY - touchStart.y) > TAP_SLOP_PX) touchScrolled = true;
  }, { capture: true, passive: true });
  // Atrás mientras carga: la navegación pendiente se abandona.
  window.addEventListener("popstate", leaveOnBack);

  const nativeFetch = window.fetch;
  window.fetch = function detailsTapShellFetch(input, init) {
    const target = rscNavigationTarget(input, init, window.location.href);
    // Otra navegación (p. ej. la barra inferior) sustituye a la de la ficha.
    if (target && shell && !isDetailsPath(target)) removeShell();
    if (target && isDetailsPath(target) && shouldCoverNavigation()) {
      const current = showShell(target);
      const fetchId = nextFetchId++;
      current.fetchId = fetchId;
      const pending = nativeFetch.call(this, input, init);
      // Si falla o se aborta (navegación sustituida): fuera, salvo que otra
      // petición (de esta ficha o de otra) ya la haya retomado.
      pending.then(
        () => { if (shell && shell.fetchId === fetchId) shell.respondedAt = performance.now(); },
        () => { if (shell && shell.fetchId === fetchId) removeShell(); },
      );
      return pending;
    }
    return nativeFetch.call(this, input, init);
  };
}
