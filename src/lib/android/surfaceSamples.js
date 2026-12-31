// Muestras de las superficies abiertas en la app de Android (menú, buscador,
// páginas de usuario, modales) para volver a pintarlas al arrancar. Ver
// surfaceWarmup.js.
//
// Una muestra es un árbol JSON: [etiqueta, atributos, ...hijos] o un texto. Solo
// guarda ASPECTO: el texto va enmascarado, y de los atributos, los de estilo. De
// las imágenes solo se conservan las de la propia web; el resto (portadas,
// avatares) se cambia por una de relleno: no se guarda qué títulos se han visto y
// repintar no descarga nada.

const SVG_NS = "http://www.w3.org/2000/svg";
const MAX_NODES = 900;
const SKIPPED_TAGS = new Set([
  "script", "style", "link", "meta", "title", "template", "noscript",
  "iframe", "video", "audio", "canvas", "object", "embed",
]);
// Etiquetas que se cambian por otra con el mismo aspecto y sin comportamiento.
const REPLACED_TAGS = { main: "div", a: "span", aside: "div", nav: "div", form: "div" };
// Lo que mira la web para saber qué hay abierto: una muestra no debe contar.
const MARKER_CLASS = /^(?:sv-topbar|sv-toast-stack)$/;
const MARKER_DATA =
  /^data-(?:sv-|details-|embedded-|scroll-|mobile-|nav-|online-|calendar-|profile-tabs-|watchlist-card|favorite-card)/;
const DATA_VALUE = /^[a-z-]{0,24}$/;
const SVG_ATTRIBUTE =
  /^(?:viewBox|d|x|y|x1|y1|x2|y2|cx|cy|r|rx|ry|width|height|points|transform|fill|stroke|offset|opacity|gradient(?:Units|Transform)|preserveAspectRatio|(?:fill|stroke|clip|stop)-[a-z-]+)$/;
const LOCAL_IMAGE = /^\/(?!\/|api\/)[\w./-]+\.(?:png|webp|svg|jpe?g)$/;
const FILLER_ATTRIBUTE = "data-sv-sample-image";

/** Mismo largo y mismo tipo de letra, sin lo que decía. */
export function maskText(text) {
  return String(text)
    .replace(/\s+/g, " ")
    .replace(/[\p{L}\p{M}]/gu, (letter) => (/\p{Lu}/u.test(letter) ? "N" : "n"))
    .replace(/\p{N}/gu, "0")
    .slice(0, 160);
}

export function isLocalImage(url, origin = "") {
  const value = String(url || "");
  const local = origin && value.startsWith(`${origin}/`) ? value.slice(origin.length) : value;
  return LOCAL_IMAGE.test(local);
}

/** El estilo en línea, sin las imágenes que no se pueden guardar. */
export function safeStyle(style, origin = "") {
  return String(style || "").replace(/url\(\s*(["']?)(.*?)\1\s*\)/g, (match, _quote, url) =>
    url.startsWith("#") || isLocalImage(url, origin) ? match : "none",
  );
}

function sampleAttributes(element, tag, svg, origin) {
  const attributes = {};
  for (const { name, value } of element.attributes) {
    if (name === "class") {
      attributes.class = value.split(/\s+/).filter((c) => c && !MARKER_CLASS.test(c)).join(" ");
    } else if (name === "style") {
      attributes.style = safeStyle(value, origin);
    } else if (name === "aria-hidden" || (name.startsWith("data-") && !MARKER_DATA.test(name) && DATA_VALUE.test(value))) {
      attributes[name] = value;
    } else if (svg && (SVG_ATTRIBUTE.test(name) || name === "id")) {
      attributes[name] = value;
    }
  }
  if (tag === "img") {
    const src = element.currentSrc || element.src;
    if (isLocalImage(src, origin)) attributes.src = src;
    else if (src) attributes[FILLER_ATTRIBUTE] = /\.png(?:$|\?)/.test(src) ? "logo" : "photo";
  }
  return attributes;
}

/**
 * Muestra de `root` con lo que se ve de él en pantalla. `null` si no cabe: una
 * muestra a medias no pinta lo mismo.
 */
export function sampleSurface(root, win) {
  const { innerWidth, innerHeight } = win;
  const origin = win.location.origin;
  let nodes = 0;

  const visit = (node, insideSvg) => {
    if (node.nodeType === 3) return node.nodeValue ? maskText(node.nodeValue) : null;
    if (node.nodeType !== 1) return null;
    const tag = node.localName;
    if (SKIPPED_TAGS.has(tag) || nodes > MAX_NODES) return null;
    const svg = insideSvg || tag === "svg";
    const scroll = [node.scrollLeft, node.scrollTop];
    if (!insideSvg) {
      const rect = node.getBoundingClientRect();
      const style = win.getComputedStyle(node);
      if (style.display === "none") return null;
      // Fuera de pantalla no pinta nada; se deja el hueco para no mover el resto.
      const outside =
        rect.bottom <= 0 || rect.top >= innerHeight || rect.right <= 0 || rect.left >= innerWidth;
      if (outside && rect.width > 0 && rect.height > 0) {
        if (style.position === "absolute" || style.position === "fixed") return null;
        nodes += 1;
        return ["div", { style: `flex:none;width:${Math.round(rect.width)}px;height:${Math.round(rect.height)}px` }];
      }
    }
    nodes += 1;
    const attributes = sampleAttributes(node, tag, svg, origin);
    if (scroll[0] || scroll[1]) attributes["data-sv-sample-scroll"] = scroll.map(Math.round).join(",");
    const value = tag === "input" || tag === "textarea" ? maskText(node.value || node.placeholder || "") : "";
    if (value) attributes.placeholder = value;
    const children = [];
    for (const child of node.childNodes) {
      const sampled = visit(child, svg);
      if (sampled !== null) children.push(sampled);
    }
    return [REPLACED_TAGS[tag] || tag, attributes, ...children];
  };

  const tree = visit(root, false);
  return tree && nodes <= MAX_NODES ? tree : null;
}

/** Vuelve a crear los elementos de una muestra. `fillers`: { photo, logo }, URLs. */
export function buildSample(tree, doc, fillers = {}, insideSvg = false) {
  if (typeof tree === "string") return doc.createTextNode(tree);
  const [tag, attributes, ...children] = tree;
  if (SKIPPED_TAGS.has(tag)) return doc.createTextNode("");
  const svg = insideSvg || tag === "svg";
  const element = svg ? doc.createElementNS(SVG_NS, tag) : doc.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (!/^on/i.test(name)) element.setAttribute(name, value);
  }
  const filler = fillers[attributes[FILLER_ATTRIBUTE]];
  if (filler) element.setAttribute("src", filler);
  for (const child of children) element.append(buildSample(child, doc, fillers, svg));
  return element;
}

const COVER_RATIO = 0.4;

/**
 * Lo que hay abierto ahora mismo: las capas fijas que tapan el centro de la
 * pantalla (un modal y su velo), de abajo arriba; o, sin ninguna, la página.
 */
export function visibleSurface(win) {
  const doc = win.document;
  const area = win.innerWidth * win.innerHeight;
  const layers = [];
  // Dos puntos: el menú lateral deja libre la mitad derecha.
  for (const x of [0.25, 0.75]) {
    for (const hit of doc.elementsFromPoint(win.innerWidth * x, win.innerHeight / 2)) {
      let layer = null;
      for (let node = hit; node && node !== doc.body; node = node.parentElement) {
        if (win.getComputedStyle(node).position === "fixed") layer = node;
      }
      if (!layer) break;
      const rect = layer.getBoundingClientRect();
      if (rect.width * rect.height >= area * COVER_RATIO && !layers.includes(layer)) layers.push(layer);
    }
  }
  if (layers.length) return { overlay: true, roots: layers.reverse() };
  let page = null;
  for (
    let node = doc.elementFromPoint(win.innerWidth / 2, win.innerHeight / 2);
    node && node !== doc.body && !node.hasAttribute("data-scroll-restoration-root");
    node = node.parentElement
  ) {
    page = node;
  }
  return page ? { overlay: false, roots: [page] } : null;
}
