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
// portada que va a poner la cabecera (MobileHeroCover: pegada arriba, a todo
// el ancho, 2:3) en cuanto se sabe cuál es y está decodificada. NO es el
// póster de la tarjeta tocada (la cabecera elige otro: arte sin texto, la
// selección propia o la más votada): `details/mobileHeroPrediction` la calcula
// con las mismas fuentes y la misma política que la ficha, con peticiones que
// salen al apoyar el dedo. Si no se puede saber, la capa se queda oscura.
// Al llegar la ficha, la capa se ajusta a la caja de su portada y se funde
// encima; la portada de la ficha entra sin su animación desde negro
// (`isDetailsTapShellTarget`), así que no hay pantalla negra entre medias.
//
// Solo tras un toque táctil reciente: en escritorio la ficha llega desde el
// panel con su View Transition y precarga, y no hay que taparla.

import { prefetchDetailsMobileHero } from "../details/mobileHeroPrediction.js";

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
const POSTER_IN_MS = 160;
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

let lastTouchAt = null;
// { id, node, poster, posterPath, target, origin, startedAt, respondedAt, committedAt, loadedAt, fading, timer }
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
  // Solo se ajusta a la portada si es la misma imagen (lo normal); si la
  // ficha acabó eligiendo otra, la capa se funde sin más.
  const coverPath = cover ? tmdbImagePath(cover.querySelector("img")?.currentSrc || cover.querySelector("img")?.src) : null;
  if (poster && cover && !reduce && coverPath === current.posterPath) {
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

// La portada que pondrá la ficha, donde la pondrá, en cuanto se sabe y está
// decodificada (si la capa sigue ahí y la ficha aún no la ha pintado).
function predictShellPoster(id, target) {
  const pending = prefetchDetailsMobileHero(target);
  if (!pending) return;
  pending.then((result) => {
    if (!result || !shell || shell.id !== id || shell.fading || shell.poster) return;
    if (readyCover()) return;
    const img = document.createElement("img");
    img.alt = "";
    img.decoding = "sync";
    img.src = result.src;
    img.setAttribute("data-details-tap-shell-poster", "");
    shell.node.appendChild(img);
    shell.poster = img;
    shell.posterPath = result.path;
    if (!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      img.animate([{ opacity: 0 }, { opacity: 1 }], { duration: POSTER_IN_MS, easing: "ease-out" });
    }
  });
}

function showShell(target) {
  if (shell) {
    shell.id = nextShellId++;
    shell.target = target;
    shell.startedAt = performance.now();
    shell.respondedAt = null;
    shell.committedAt = null;
    shell.loadedAt = null;
    shell.node.replaceChildren();
    shell.poster = null;
    shell.posterPath = null;
    predictShellPoster(shell.id, target);
    return shell.id;
  }
  const node = document.createElement("div");
  node.setAttribute(SHELL_ATTR, "");
  node.setAttribute("aria-hidden", "true");
  document.body.appendChild(node);
  shell = { id: nextShellId++, node, poster: null, posterPath: null, target, origin: window.location.pathname, startedAt: performance.now(), respondedAt: null, committedAt: null, loadedAt: null, fading: false, timer: 0 };
  predictShellPoster(shell.id, target);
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
