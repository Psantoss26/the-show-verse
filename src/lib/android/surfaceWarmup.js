// PRECALENTADO DE SUPERFICIES de la app de Android.
//
// La GPU del WebView crea los programas con los que pinta (unos 5 ms cada uno) la
// primera vez que los necesita, y los pierde al cerrar la app: la primera
// apertura de cada menú, modal o página de cada sesión iba a tirones. Qué
// programas hacen falta depende de la combinación exacta de recortes, sombras,
// degradados y desenfoques, así que no sirve un catálogo de piezas sueltas.
//
// Aquí se guarda una muestra anónima de cada superficie que se abre
// (surfaceSamples.js) y en el arranque siguiente se vuelven a pintar, de una en
// una y casi transparentes, mientras no se toca la pantalla.

import { buildSample, sampleSurface, visibleSurface } from "./surfaceSamples.js";

const CACHE_NAME = "showverse-android-surfaces-v1";
const ENTRY_PREFIX = "/__sv-surface/";
export const MAX_SURFACES = 20;
const MAX_ENTRY_CHARS = 120_000;
// La entrada de un modal o de una página ya ha acabado.
export const CAPTURE_DELAY_MS = 700;
const CAPTURE_ATTEMPTS = 4;
export const SAMPLE_VISIBLE_MS = 300;
// Sin tocar la pantalla este rato antes de seguir pintando.
export const QUIET_MS = 1200;
const LOADING_SELECTOR = '[aria-busy="true"], .animate-pulse';

function hash(text) {
  let value = 5381;
  for (let i = 0; i < text.length; i += 1) value = ((value * 33) ^ text.charCodeAt(i)) >>> 0;
  return value.toString(36);
}

/**
 * Nombre de una superficie: la sección, si es una página; si es un modal, sus
 * primeras clases (el marco, la cabecera y su icono).
 */
export function surfaceKey(surface, pathname) {
  if (!surface.overlay) return `page-${pathname.split("/")[1] || "home"}`;
  const classes = surface.roots.flatMap((root) =>
    [root, ...[...root.querySelectorAll("*")].slice(0, 30)].map((node) => node.getAttribute("class") || ""),
  );
  return `overlay-${hash(classes.join("|"))}`;
}

/** Menús y modales antes que páginas; dentro de cada grupo, lo último usado. */
export function sortSurfaces(entries) {
  const rank = (entry) => (entry.key.startsWith("overlay-") ? 0 : 1);
  return [...entries].sort((a, b) => rank(a) - rank(b) || b.savedAt - a.savedAt);
}

export async function readSurfaces(caches) {
  try {
    const cache = await caches.open(CACHE_NAME);
    const entries = await Promise.all(
      (await cache.keys()).map(async (request) => (await cache.match(request))?.json().catch(() => null)),
    );
    return sortSurfaces(entries.filter((entry) => entry?.key && Array.isArray(entry.trees)));
  } catch {
    return [];
  }
}

export async function saveSurface(caches, entry) {
  const body = JSON.stringify(entry);
  if (body.length > MAX_ENTRY_CHARS) return;
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(ENTRY_PREFIX + entry.key, new Response(body));
    const saved = await readSurfaces(caches);
    const old = saved.sort((a, b) => b.savedAt - a.savedAt).slice(MAX_SURFACES);
    await Promise.all(old.map(({ key }) => cache.delete(ENTRY_PREFIX + key)));
  } catch {
    // Sin almacenamiento no hay muestras: la app funciona igual.
  }
}

/** Guarda una muestra de lo que queda abierto tras cada toque, una vez por sesión. */
export function recordSurfaces(win) {
  const seen = new Set();
  let timer = null;

  const capture = (attempt) => {
    timer = null;
    if (win.document.visibilityState !== "visible") return;
    const surface = visibleSurface(win);
    if (!surface) return;
    const key = surfaceKey(surface, win.location.pathname);
    if (seen.has(key)) return;
    // A medio cargar no pinta lo mismo que ya cargada.
    const loading = surface.roots.some((root) => root.querySelector(LOADING_SELECTOR));
    if (loading && attempt < CAPTURE_ATTEMPTS) {
      schedule(attempt + 1);
      return;
    }
    seen.add(key);
    const trees = surface.roots.map((root) => sampleSurface(root, win)).filter(Boolean);
    if (trees.length) void saveSurface(win.caches, { key, savedAt: Date.now(), trees });
  };

  const schedule = (attempt) => {
    timer = win.setTimeout(() => {
      if (win.requestIdleCallback) win.requestIdleCallback(() => capture(attempt), { timeout: 1000 });
      else capture(attempt);
    }, CAPTURE_DELAY_MS);
  };

  // Un toque no aplaza la captura pendiente: abrir el menú y tocar enseguida un
  // enlace es lo normal, y el menú no llegaría a guardarse.
  const onClick = () => {
    if (timer === null) schedule(1);
  };
  win.document.addEventListener("click", onClick, true);
  return () => {
    win.document.removeEventListener("click", onClick, true);
    if (timer !== null) win.clearTimeout(timer);
  };
}

/** Imágenes de relleno: opaca, como una portada, y con transparencia, como un logo. */
function createFillers(doc) {
  const canvas = doc.createElement("canvas");
  canvas.width = 342;
  canvas.height = 513;
  const context = canvas.getContext("2d");
  if (!context) return {};
  context.fillStyle = "#456";
  context.fillRect(40, 40, 262, 433);
  const logo = canvas.toDataURL("image/png");
  context.fillRect(0, 0, 342, 513);
  return { logo, photo: canvas.toDataURL("image/jpeg") };
}

function mountSample(trees, doc, fillers) {
  const layer = doc.createElement("div");
  layer.inert = true;
  layer.setAttribute("aria-hidden", "true");
  layer.setAttribute("data-sv-surface-warmup", "");
  layer.style.cssText =
    "position:fixed;inset:0;z-index:10000;overflow:hidden;pointer-events:none;opacity:0.01;contain:strict";
  for (const tree of trees) layer.append(buildSample(tree, doc, fillers));
  doc.body.append(layer);
  for (const node of layer.querySelectorAll("[data-sv-sample-scroll]")) {
    const [left, top] = node.getAttribute("data-sv-sample-scroll").split(",").map(Number);
    node.scrollLeft = left;
    node.scrollTop = top;
  }
  return layer;
}

/**
 * Pinta las muestras de una en una. Al tocar la pantalla retira la que haya y
 * espera a que se deje de tocar para repetirla. Devuelve cómo cancelarlo.
 */
export function playSurfaces(win, entries, { mount = mountSample, onDone } = {}) {
  const doc = win.document;
  const queue = [...entries];
  let fillers = null;
  let layer = null;
  let timer = null;

  const clear = () => {
    if (timer !== null) win.clearTimeout(timer);
    timer = null;
    layer?.remove();
    layer = null;
  };
  const stop = () => {
    clear();
    for (const type of ["pointerdown", "scroll"]) doc.removeEventListener(type, onTouch, true);
  };
  const next = () => {
    clear();
    if (!queue.length) {
      stop();
      onDone?.();
      return;
    }
    if (doc.visibilityState !== "visible") {
      timer = win.setTimeout(next, QUIET_MS);
      return;
    }
    if (mount === mountSample) fillers ||= createFillers(doc);
    layer = mount(queue[0].trees, doc, fillers);
    timer = win.setTimeout(() => {
      queue.shift();
      next();
    }, SAMPLE_VISIBLE_MS);
  };
  function onTouch(event) {
    // Colocar el desplazamiento de la propia muestra también avisa.
    if (event?.type === "scroll" && layer?.contains?.(event.target)) return;
    clear();
    timer = win.setTimeout(next, QUIET_MS);
  }

  for (const type of ["pointerdown", "scroll"]) {
    doc.addEventListener(type, onTouch, { capture: true, passive: true });
  }
  next();
  return stop;
}
