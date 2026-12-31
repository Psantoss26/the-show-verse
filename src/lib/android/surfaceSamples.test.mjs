import assert from "node:assert/strict";
import test from "node:test";

import { buildSample, isLocalImage, maskText, safeStyle, sampleSurface } from "./surfaceSamples.js";

const ORIGIN = "https://web.test";

function node(localName, attributes = {}, children = [], extra = {}) {
  return {
    nodeType: 1,
    localName,
    attributes: Object.entries(attributes).map(([name, value]) => ({ name, value })),
    childNodes: children.map((c) => (typeof c === "string" ? { nodeType: 3, nodeValue: c } : c)),
    scrollLeft: 0,
    scrollTop: 0,
    rect: { top: 0, left: 0, right: 100, bottom: 100, width: 100, height: 100 },
    getBoundingClientRect() { return this.rect; },
    ...extra,
  };
}

const win = {
  innerWidth: 400,
  innerHeight: 800,
  location: { origin: ORIGIN },
  getComputedStyle: (element) => ({ display: "block", position: "static", ...element.css }),
};

test("el texto se enmascara con el mismo largo", () => {
  assert.equal(maskText("Año 2026: Dune"), "Nnn 0000: Nnnn");
});

test("solo las imágenes de la propia web son locales", () => {
  assert.equal(isLocalImage("/logo.png"), true);
  assert.equal(isLocalImage(`${ORIGIN}/icons/a.svg`, ORIGIN), true);
  for (const url of ["https://image.tmdb.org/t/p/a.jpg", "//cdn.test/a.png", "/api/img/a.png", ""]) {
    assert.equal(isLocalImage(url, ORIGIN), false, url);
  }
  assert.equal(safeStyle('background:url("https://x.test/a.jpg");fill:url(#g)'), "background:none;fill:url(#g)");
});

test("la muestra no guarda títulos, enlaces ni portadas", () => {
  const tree = sampleSurface(
    node("a", { href: "/details/tv/1", class: "card sv-topbar", "aria-label": "Dune", onclick: "x()" }, [
      node("img", { alt: "Dune", src: "x" }, [], { src: "https://image.tmdb.org/dune.jpg" }),
      node("script", {}, ["secreto"]),
      "Dune",
    ]),
    win,
  );
  assert.deepEqual(tree, ["span", { class: "card" }, ["img", { "data-sv-sample-image": "photo" }], "Nnnn"]);
});

test("lo que queda fuera de pantalla deja solo su hueco", () => {
  const rect = { top: 900, left: 0, right: 100, bottom: 950, width: 100, height: 50 };
  const tree = sampleSurface(node("div", {}, [node("p", {}, ["x"], { rect })]), win);
  assert.deepEqual(tree[2], ["div", { style: "flex:none;width:100px;height:50px" }]);
});

test("una superficie demasiado grande no se guarda", () => {
  assert.equal(sampleSurface(node("div", {}, Array.from({ length: 1000 }, () => node("i"))), win), null);
});

test("al reconstruir no se crean scripts ni manejadores", () => {
  const created = [];
  const doc = {
    createTextNode: (text) => ({ text }),
    createElement(tag) {
      const element = { tag, set: {}, setAttribute(k, v) { this.set[k] = v; }, append() {} };
      created.push(element);
      return element;
    },
  };
  buildSample(
    ["div", { class: "a", onclick: "x()" }, ["script", {}], ["img", { "data-sv-sample-image": "photo" }]],
    doc,
    { photo: "data:foto" },
  );
  assert.deepEqual(created.map((e) => e.tag), ["div", "img"]);
  assert.deepEqual(created[0].set, { class: "a" });
  assert.equal(created[1].set.src, "data:foto");
});
