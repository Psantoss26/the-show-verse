import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

import { getThumbGeometry, getDragScrollTop, getSettleDelay, getGlideStep } from "./floatingScrollbar.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("sin nada que desplazar no hay píldora", () => {
  assert.equal(getThumbGeometry({ scrollTop: 0, scrollHeight: 800, viewport: 800 }), null);
});

test("la píldora es proporcional y recorre el carril con 8 px de aire", () => {
  const base = { scrollHeight: 2000, viewport: 1000 };
  // Carril: 1000 - 16 = 984; mitad visible de la página.
  assert.deepEqual(getThumbGeometry({ ...base, scrollTop: 0 }), { size: 492, offset: 0, travel: 492 });
  assert.deepEqual(getThumbGeometry({ ...base, scrollTop: 1000 }), { size: 492, offset: 492, travel: 492 });
});

test("en páginas muy largas no baja de 40 px y el rebote no la saca del carril", () => {
  const base = { scrollHeight: 100000, viewport: 1000 };
  assert.deepEqual(getThumbGeometry({ ...base, scrollTop: -50 }), { size: 40, offset: 0, travel: 944 });
  assert.deepEqual(getThumbGeometry({ ...base, scrollTop: 200000 }), { size: 40, offset: 944, travel: 944 });
});

test("arrastrar la píldora todo el carril recorre toda la página", () => {
  const drag = { startScrollTop: 0, scrollHeight: 2000, viewport: 1000 };
  assert.equal(getDragScrollTop({ ...drag, delta: 492 }), 1000);
  assert.equal(getDragScrollTop({ ...drag, delta: 246 }), 500);
  assert.equal(getDragScrollTop({ ...drag, delta: -100 }), 0);
  assert.equal(getDragScrollTop({ ...drag, delta: 5000 }), 1000);
});

test("la posición no se redondea: la píldora se mueve sin escalones", () => {
  const { offset } = getThumbGeometry({ scrollTop: 1, scrollHeight: 2000, viewport: 1000 });
  assert.equal(offset, 0.492);
});

test("mientras la página crece la píldora espera a que el alto se asiente", () => {
  const load = { startedAt: 0, scrollHeight: 5000, viewport: 900 };
  assert.equal(getSettleDelay({ ...load, now: 1000, changedAt: 1000 }), 700);
  assert.equal(getSettleDelay({ ...load, now: 1500, changedAt: 1000 }), 200);
  assert.equal(getSettleDelay({ ...load, now: 1700, changedAt: 1000 }), 0);
});

test("un esqueleto que apenas desborda espera más: todavía no es la página", () => {
  const skeleton = { startedAt: 0, scrollHeight: 964, viewport: 900 };
  assert.equal(getSettleDelay({ ...skeleton, now: 500, changedAt: 500 }), 2000);
});

test("una página que no para de crecer no deja la píldora oculta para siempre", () => {
  const load = { startedAt: 0, scrollHeight: 5000, viewport: 900 };
  assert.equal(getSettleDelay({ ...load, now: 4800, changedAt: 4800 }), 200);
  assert.equal(getSettleDelay({ ...load, now: 6000, changedAt: 6000 }), 0);
});

test("al arrastrar, la página se desliza hacia el destino en vez de saltar", () => {
  const first = getGlideStep({ current: 0, target: 100, elapsed: 16 });
  assert.ok(first > 0 && first < 100);
  assert.ok(getGlideStep({ current: first, target: 100, elapsed: 16 }) > first);
  // Mismo recorrido por segundo a 60 que a 120 Hz.
  const half = getGlideStep({ current: 0, target: 100, elapsed: 8 });
  const twice = getGlideStep({ current: half, target: 100, elapsed: 8 });
  assert.ok(Math.abs(twice - first) < 1e-9);
});

test("el deslizamiento termina exactamente en el destino", () => {
  assert.equal(getGlideStep({ current: 99.7, target: 100, elapsed: 16 }), 100);
  assert.equal(getGlideStep({ current: 0, target: 100, elapsed: 2000 }), 100);
});

const component = read("../../components/navigation/PageScrollbar.jsx");

test("el movimiento va ligado al scroll en el compositor, con respaldo", () => {
  assert.match(component, /new window\.ScrollTimeline\(/);
  assert.match(component, /setKeyframes\(/);
  assert.match(component, /thumb\.style\.transform/);
});

test("cada navegación vuelve a esperar al tamaño final", () => {
  assert.match(component, /usePathname\(\)/);
  assert.match(component, /\}, \[pathname\]\);/);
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

test("con un panel lateral abierto la píldora de la página se oculta", () => {
  const provider = read("../../components/dashboard/DetailModalProvider.jsx");
  // Por regla CSS propia, no con un atributo en <html> (recalcula el documento).
  assert.match(provider, /\.sv-page-scrollbar \{\}/);
  assert.match(provider, /setDrawerScrollbarHidden\(true\)/);
  assert.match(provider, /setDrawerScrollbarHidden\(false\)/);
  // Ya no se coloca en el canto del panel.
  assert.doesNotMatch(provider, /DRAWER_INSET_CONSUMERS =\s*"[^"]*\.sv-page-scrollbar/);
  assert.doesNotMatch(css, /\.sv-page-scrollbar \{[^}]*--sv-detail-drawer-inset/);
});

test("mientras la página carga sigue oculta y el tamaño cambia suave", () => {
  assert.match(css, /\.sv-page-scrollbar\[data-settling\] \{\s*opacity: 0;\s*pointer-events: none;/);
  assert.match(css, /\.sv-page-scrollbar:not\(\[data-settling\]\) \{\s*transition:[^;]*height/);
});

test("oculta mientras se asienta; después los cambios de tamaño son suaves", () => {
  assert.match(css, /\.sv-page-scrollbar\[data-settling\] \{\s*opacity: 0;\s*pointer-events: none;/);
  assert.match(css, /\.sv-page-scrollbar:not\(\[data-settling\]\) \{\s*transition:[^;]*height/);
});

test("arrastrando no se vuelve a medir la página: mover el ratón solo fija el destino", () => {
  const move = component.match(/const onPointerMove = [\s\S]*?\n    };/)[0];
  assert.doesNotMatch(move, /measure\(\)|scrollTo\(/);
});
