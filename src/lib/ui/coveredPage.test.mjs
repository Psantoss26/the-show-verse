import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { COVERED_ATTR, coverPage, needsCover } from "./coveredPage.js";

const style = (over = {}) => ({ display: "block", backdropFilter: "none", animationName: "none", ...over });

// DOM mínimo: árbol de nodos con su estilo calculado.
function node(over = {}, children = [], { matches = false } = {}) {
  const attrs = new Map();
  const el = {
    children,
    style: style(over),
    log: null,
    matches: () => matches,
    setAttribute: (k, v) => { el.log?.push("write"); attrs.set(k, v); },
    removeAttribute: (k) => attrs.delete(k),
    hasAttribute: (k) => attrs.has(k),
  };
  return el;
}

function run(body, opts = {}) {
  const queue = [];
  const log = [];
  const uncover = coverPage({
    body,
    readStyle: (el) => { log.push("read"); el.log = log; return el.style; },
    schedule: (fn) => { queue.push(fn); return () => queue.splice(queue.indexOf(fn) >>> 0, 1); },
    chunk: 2,
    ...opts,
  });
  const flush = () => { let n = 0; while (queue.length) { queue.shift()(); n += 1; } return n; };
  return { uncover, flush, queue, log };
}

test("solo se marcan el cristal y las animaciones", () => {
  assert.equal(needsCover(style()), false);
  assert.equal(needsCover(style({ backdropFilter: "blur(8px)" })), true);
  assert.equal(needsCover(style({ backdropFilter: undefined, webkitBackdropFilter: "blur(8px)" })), true);
  assert.equal(needsCover(style({ animationName: "pulse" })), true);
});

test("recorre por tramos y escribe todo junto al final", () => {
  const glass = node({ backdropFilter: "blur(8px)" });
  const plain = node({}, [glass, node(), node({ animationName: "spin" })]);
  const { flush, log } = run(node({}, [plain]));
  assert.ok(flush() > 1);
  assert.ok(glass.hasAttribute(COVERED_ATTR));
  assert.ok(!plain.hasAttribute(COVERED_ATTR));
  assert.equal(log.lastIndexOf("read") < log.indexOf("write"), true);
});

test("no entra en lo oculto ni en modales, menús o la barra superior", () => {
  const inHidden = node({ backdropFilter: "blur(8px)" });
  const inKept = node({ backdropFilter: "blur(8px)" });
  const body = node({}, [node({ display: "none" }, [inHidden]), node({}, [inKept], { matches: true })]);
  run(body).flush();
  assert.ok(!inHidden.hasAttribute(COVERED_ATTR));
  assert.ok(!inKept.hasAttribute(COVERED_ATTR));
});

test("descubrir quita las marcas y cancela un recorrido a medias", () => {
  const glass = node({ backdropFilter: "blur(8px)" });
  const a = run(node({}, [glass]));
  a.flush();
  a.uncover();
  assert.ok(!glass.hasAttribute(COVERED_ATTR));
  const b = run(node({}, [glass, node(), node()]));
  b.queue.shift()();
  b.uncover();
  b.flush();
  assert.ok(!glass.hasAttribute(COVERED_ATTR));
});

test("la hoja de estilos no recalcula toda la página al abrir un panel", () => {
  const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
  // Un universal tras un atributo de <html> invalida el documento entero.
  assert.doesNotMatch(css, /:root\[data-sv-sheet-open\] body/);
  const sheet = readFileSync(new URL("../../components/details/sectionSheet/SectionSheet.jsx", import.meta.url), "utf8");
  assert.match(sheet, /holdPageCover\(/);
});
