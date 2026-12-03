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
// PÓSTER OPTIMISTA: si el toque fue sobre una tarjeta con póster vertical, la
// capa lo pinta donde irá la portada de la ficha (MobileHeroCover: pegada
// arriba, a todo el ancho, 2:3). Es la imagen ya decodificada de la tarjeta,
// así que sale en el mismo fotograma, y a la vez se pide la w500 que usará la
// ficha (`lowSrc`), que la sustituye en cuanto llega y deja la caché caliente.
// Al llegar la ficha, la capa se ajusta a la caja de su portada y se funde
// encima; la portada de la ficha entra sin su animación desde negro
// (`isDetailsTapShellTarget`), así que no hay pantalla negra entre medias.
//
// Solo tras un toque táctil reciente: en escritorio la ficha llega desde el
// panel con su View Transition y precarga, y no hay que taparla.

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
const COVER_TARGET_SELECTOR = "[data-peek-handoff-target]";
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

// Ruta TMDb (`/abc.jpg`) de una URL de imagen de TMDb, directa o envuelta
// (next/image, proxies con `url=`). Si no es de TMDb, null.
export function tmdbImagePath(src) {
  if (!src) return null;
  let text = String(src);
  try { text = decodeURIComponent(text); } catch { /* tal cual */ }
  const match = text.match(/image\.tmdb\.org\/t\/p\/[a-z0-9_]+(\/[^/?&#]+\.(?:jpe?g|png|webp|avif))/i);
  return match ? match[1] : null;
}

export function isPortraitImage(width, height) {
  return width > 0 && height > 0 && height / width >= 1.3;
}

// Póster vertical de la tarjeta bajo el dedo: la imagen ya cargada cuya caja
// contiene el punto del toque, subiendo desde el elemento tocado.
function posterUnderTouch(event) {
  const { clientX: x, clientY: y } = event;
  let node = event.target instanceof Element ? event.target : null;
  for (let depth = 0; node && depth < 8; depth += 1, node = node.parentElement) {
    const imgs = node.tagName === "IMG" ? [node] : node.querySelectorAll("img");
    for (const img of imgs) {
      if (!img.complete || !isPortraitImage(img.naturalWidth, img.naturalHeight)) continue;
      const r = img.getBoundingClientRect();
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
      return img.currentSrc || img.src;
    }
  }
  return null;
}

let lastTouchAt = null;
let lastTouchPoster = null;
// { id, node, poster, target, origin, startedAt, respondedAt, committedAt, loadedAt, fading, timer }
let shell = null;
let nextShellId = 1;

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
  // Un fotograma más: la ficha (o su loading) ya está pintada debajo.
  window.requestAnimationFrame(() => node.remove());
  window.setTimeout(() => node.remove(), 100);
}

// Portada de la ficha a la vista y ya pintada (imagen cargada y su entrada
// sin `opacity-0`, que MobileHeroCover quita al estar lista).
function readyCover() {
  for (const box of document.querySelectorAll(COVER_TARGET_SELECTOR)) {
    if (box.getClientRects().length === 0) continue;
    const img = box.querySelector("img");
    if (!img || !img.complete || !img.naturalWidth) return null;
    const entry = box.closest(".sv-mobile-poster-entry");
    if (entry && entry.classList.contains("opacity-0")) return null;
    return box;
  }
  return null;
}

// La capa se ajusta a la caja de la portada de la ficha y se funde encima.
function fadeShell(cover) {
  if (!shell || shell.fading) return;
  const current = shell;
  current.fading = true;
  window.clearTimeout(current.timer);
  shell = null;
  const { node, poster } = current;
  node.style.pointerEvents = "none";
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (poster && cover && !reduce) {
    const from = poster.getBoundingClientRect();
    const to = cover.getBoundingClientRect();
    if (from.width > 0 && to.width > 0) {
      // Las dos cajas ya llevan el sobrebarrido (la de la ficha, por su
      // envoltorio escalado; la de la capa, en su ancho).
      const scale = to.width / from.width;
      const dx = to.left + to.width / 2 - (from.left + from.width / 2);
      const dy = to.top - from.top;
      poster.animate(
        [{ transform: "none" }, { transform: `translate(${dx}px, ${dy}px) scale(${scale})` }],
        { duration: FADE_MS, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" },
      );
    }
  }
  if (reduce) {
    node.remove();
    return;
  }
  const fade = node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: "ease-out", fill: "forwards" });
  const done = () => node.remove();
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
    const loaded = document.querySelector("[data-details-root]:not([aria-busy])");
    if (loaded && !document.querySelector(COVER_TARGET_SELECTOR)) {
      if (shell.loadedAt == null) shell.loadedAt = now;
      if (now - shell.loadedAt > NO_COVER_GRACE_MS) return fadeShell(null);
    }
    if (now - shell.committedAt > AFTER_COMMIT_MAX_MS) return fadeShell(null);
    shell.timer = window.setTimeout(watchShell, 32);
    return;
  }
  // En otra página (la navegación se sustituyó por otra).
  if (path !== shell.origin) return removeShell();
  if (now - shell.startedAt > SHELL_MAX_AGE_MS) return removeShell();
  if (shell.respondedAt != null && now - shell.respondedAt > AFTER_RESPONSE_MAX_MS) return removeShell();
  // rAF no corre con la pestaña oculta: el temporizador cubre ese caso.
  shell.timer = window.setTimeout(watchShell, 50);
}

// El póster de la tarjeta donde irá la portada de la ficha; la w500 de la
// ficha lo sustituye en cuanto llega.
function setShellPoster(node, src) {
  node.replaceChildren();
  if (!src) return null;
  const img = document.createElement("img");
  img.alt = "";
  img.decoding = "sync";
  img.src = src;
  img.setAttribute("data-details-tap-shell-poster", "");
  node.appendChild(img);
  const path = tmdbImagePath(src);
  const heroSrc = path ? `https://image.tmdb.org/t/p/w500${path}` : null;
  if (heroSrc && heroSrc !== src) {
    const high = new Image();
    high.fetchPriority = "high";
    high.src = heroSrc;
    const swap = () => { if (img.isConnected) img.src = heroSrc; };
    if (typeof high.decode === "function") high.decode().then(swap, () => {});
    else high.onload = swap;
  }
  return img;
}

function showShell(target) {
  const posterSrc = lastTouchPoster;
  if (shell) {
    shell.id = nextShellId++;
    shell.target = target;
    shell.startedAt = performance.now();
    shell.respondedAt = null;
    shell.committedAt = null;
    shell.loadedAt = null;
    shell.poster = setShellPoster(shell.node, posterSrc);
    return shell.id;
  }
  const node = document.createElement("div");
  node.setAttribute(SHELL_ATTR, "");
  node.setAttribute("aria-hidden", "true");
  const poster = setShellPoster(node, posterSrc);
  document.body.appendChild(node);
  shell = { id: nextShellId++, node, poster, target, origin: window.location.pathname, startedAt: performance.now(), respondedAt: null, committedAt: null, loadedAt: null, fading: false, timer: 0 };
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
    const touch = event.pointerType === "touch";
    lastTouchAt = touch ? performance.now() : null;
    lastTouchPoster = touch ? posterUnderTouch(event) : null;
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
