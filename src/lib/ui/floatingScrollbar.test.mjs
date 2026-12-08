import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

import { getThumbGeometry, getDragScrollTop } from "./floatingScrollbar.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("sin nada que desplazar no hay píldora", () => {
  assert.equal(getThumbGeometry({ scrollTop: 0, scrollHeight: 800, viewport: 800 }), null);
});

test("la píldora es proporcional y recorre el carril con 8 px de aire", () => {
  const base = { scrollHeight: 2000, viewport: 1000 };
  // Carril: 1000 - 16 = 984; mitad visible de la página.
  assert.deepEqual(getThumbGeometry({ ...base, scrollTop: 0 }), { size: 492, offset: 0 });
  assert.deepEqual(getThumbGeometry({ ...base, scrollTop: 1000 }), { size: 492, offset: 492 });
});

test("en páginas muy largas no baja de 40 px y el rebote no la saca del carril", () => {
  const base = { scrollHeight: 100000, viewport: 1000 };
  assert.deepEqual(getThumbGeometry({ ...base, scrollTop: -50 }), { size: 40, offset: 0 });
  assert.deepEqual(getThumbGeometry({ ...base, scrollTop: 200000 }), { size: 40, offset: 944 });
});

test("arrastrar la píldora todo el carril recorre toda la página", () => {
  const drag = { startScrollTop: 0, scrollHeight: 2000, viewport: 1000 };
  assert.equal(getDragScrollTop({ ...drag, delta: 492 }), 1000);
  assert.equal(getDragScrollTop({ ...drag, delta: 246 }), 500);
  assert.equal(getDragScrollTop({ ...drag, delta: -100 }), 0);
  assert.equal(getDragScrollTop({ ...drag, delta: 5000 }), 1000);
});

const css = read("../../app/globals.css");

test("la página ya no reserva hueco: la barra nativa de <html> se oculta con ratón", () => {
  assert.match(css, /@media \(hover: hover\) and \(pointer: fine\) and \(forced-colors: none\) \{\s*html \{\s*scrollbar-width: none;/);
  assert.doesNotMatch(css, /^html \{\s*scrollbar-gutter: stable;/m);
});

test("no quedan variantes de barra sueltas", () => {
  assert.doesNotMatch(css, /\.sv-scroll\b|\.soundtrack-scrollbar|--details-sheet-thumb/);
  const root = new URL("../../", import.meta.url);
  const offenders = readdirSync(root, { recursive: true })
    .filter((file) => /\.(js|jsx)$/.test(file))
    .filter((file) =>
      /scrollbar-color:|scrollbar-width:thin|scrollbarWidth: ["']thin|\bsv-scroll\b|soundtrack-scrollbar|custom-scrollbar/.test(
        readFileSync(new URL(file, root), "utf8").replace(/^\s*\/\/.*$/gm, ""),
      ),
    );
  assert.deepEqual(offenders, []);
});

test("la píldora de la página sigue al panel acoplado", () => {
  const provider = read("../../components/dashboard/DetailModalProvider.jsx");
  assert.match(provider, /DRAWER_INSET_CONSUMERS =\s*"[^"]*\.sv-page-scrollbar/);
});
