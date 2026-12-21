import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  buildStoryMotion,
  DRAG_START_PX,
  dragDismissFrame,
  dragGestureKind,
  shouldDismissDrag,
} from "./storyViewerMotion.js";

test("el arrastre hacia abajo baja el visor sin encogerlo y apaga el fondo", () => {
  const f = dragDismissFrame(200, 800);
  assert.equal(f.translateY, 200);
  assert.ok(f.backdropOpacity < 1 && f.backdropOpacity >= 0);
  assert.match(f.transform, /^translate3d\(0px, 200px, 0\)$/);
});

test("hacia arriba no se mueve (resistencia) y nada pasa de sus topes", () => {
  const up = dragDismissFrame(-120, 800);
  assert.equal(up.translateY, 0);
  assert.equal(up.backdropOpacity, 1);
  const far = dragDismissFrame(5000, 800);
  assert.equal(far.backdropOpacity, 0);
});

test("el gesto se decide por el eje dominante pasado el umbral", () => {
  assert.equal(dragGestureKind(3, 4), null);
  assert.equal(dragGestureKind(2, DRAG_START_PX + 1), "dismiss");
  assert.equal(dragGestureKind(DRAG_START_PX + 1, 2), "horizontal");
  // Hacia arriba no es cerrar.
  assert.equal(dragGestureKind(0, -(DRAG_START_PX + 5)), "vertical-up");
});

test("se cierra al pasar la distancia o con un tirón rápido; si no, vuelve", () => {
  assert.equal(shouldDismissDrag({ dy: 140, velocity: 0, viewportHeight: 800 }), true);
  assert.equal(shouldDismissDrag({ dy: 40, velocity: 0.9, viewportHeight: 800 }), true);
  assert.equal(shouldDismissDrag({ dy: 40, velocity: 0.1, viewportHeight: 800 }), false);
  assert.equal(shouldDismissDrag({ dy: 10, velocity: 2, viewportHeight: 800 }), false);
  assert.equal(shouldDismissDrag({ dy: 140, velocity: -0.8, viewportHeight: 800 }), false);
});

const viewport = { width: 1000, height: 800 };
const panelRect = { left: 300, top: 40, width: 400, height: 720 };

test("la salida baja el visor entero fuera de la pantalla, sin encoger ni fundirse", () => {
  const m = buildStoryMotion({ phase: "exit", panelRect, viewport });
  const to = m.panel.keyframes.at(-1).transform;
  assert.ok(Number(to.match(/, (\d+)px, 0\)$/)[1]) >= viewport.height - panelRect.top);
  assert.doesNotMatch(JSON.stringify(m), /scale/);
  assert.equal(m.panelFade, null);
  assert.equal(m.panel.options.fill, "forwards");
  assert.equal(m.backdrop.keyframes.at(-1).opacity, 0);
  // Tras un arrastre arranca lanzada; desde parado, suave.
  const drag = buildStoryMotion({ phase: "exit", panelRect, viewport, fromDrag: true });
  assert.notEqual(drag.panel.options.easing, m.panel.options.easing);
});

test("la entrada sube el visor y trae sus piezas escalonadas", () => {
  const m = buildStoryMotion({ phase: "enter", panelRect, viewport });
  assert.match(m.panel.keyframes[0].transform, /^translate3d\(0px, 96px, 0\)$/);
  assert.doesNotMatch(JSON.stringify(m), /scale/);
  const delays = m.parts.map((p) => p.options.delay);
  assert.deepEqual(delays, [...delays].sort((a, b) => a - b));
  const viewer = readFileSync(new URL("../../components/today/TodayStoryViewer.jsx", import.meta.url), "utf8");
  for (const p of m.parts) assert.ok(viewer.includes(p.selector.slice(1, -1)), p.selector);
});

test("con movimiento reducido solo hay fundidos", () => {
  for (const phase of ["enter", "exit"]) {
    const m = buildStoryMotion({ phase, panelRect, viewport, reducedMotion: true });
    assert.equal(m.panel, null);
    assert.equal(m.parts, undefined);
    assert.ok(m.panelFade && m.backdrop);
  }
});

test("el visor usa su propio movimiento con el hook de los modales", () => {
  const viewer = readFileSync(new URL("../../components/today/TodayStoryViewer.jsx", import.meta.url), "utf8");
  assert.match(viewer, /useActionModalMotion\(open, \{ buildMotion: buildStoryMotion \}\)/);
  assert.match(viewer, /ref=\{panelRef\}/);
  assert.match(viewer, /ref=\{backdropRef\}/);
  assert.doesNotMatch(viewer, /if \(!open \|\| !group/);
});
