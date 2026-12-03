import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  DRAG_START_PX,
  dragDismissFrame,
  dragGestureKind,
  pickStoryExitOrigin,
  shouldDismissDrag,
} from "./storyViewerMotion.js";

test("el arrastre hacia abajo baja y encoge el visor y apaga el fondo", () => {
  const f = dragDismissFrame(200, 800);
  assert.equal(f.translateY, 200);
  assert.ok(f.scale < 1 && f.scale >= 0.8);
  assert.ok(f.backdropOpacity < 1 && f.backdropOpacity >= 0);
  assert.match(f.transform, /^translate3d\(0px, 200px, 0\) scale\(0\.\d+\)$/);
});

test("hacia arriba no se mueve (resistencia) y nada pasa de sus topes", () => {
  const up = dragDismissFrame(-120, 800);
  assert.equal(up.translateY, 0);
  assert.equal(up.scale, 1);
  assert.equal(up.backdropOpacity, 1);
  const far = dragDismissFrame(5000, 800);
  assert.equal(far.scale, 0.8);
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

test("la salida vuelve a lo que se pulsó si sigue en la misma historia", () => {
  const opened = { id: "card" };
  const ring = { id: "ring" };
  const find = (key) => (key === "b" ? ring : null);
  assert.equal(pickStoryExitOrigin({ openedKey: "a", currentKey: "a", openedEl: opened, findRing: find }), opened);
  // Otra historia: a su aro del carril, si lo hay; si no, sin origen.
  assert.equal(pickStoryExitOrigin({ openedKey: "a", currentKey: "b", openedEl: opened, findRing: find }), ring);
  assert.equal(pickStoryExitOrigin({ openedKey: "a", currentKey: "c", openedEl: opened, findRing: find }), null);
  // Sin elemento pulsado (apertura sin toque), el aro de la historia actual.
  assert.equal(pickStoryExitOrigin({ openedKey: "b", currentKey: "b", openedEl: null, findRing: find }), ring);
});

test("el visor usa la entrada y salida compartidas y marca los aros", () => {
  const viewer = readFileSync(new URL("../../components/today/TodayStoryViewer.jsx", import.meta.url), "utf8");
  assert.match(viewer, /useActionModalMotion\(open, \{ exitOrigin/);
  assert.match(viewer, /ref=\{panelRef\}/);
  assert.match(viewer, /ref=\{backdropRef\}/);
  assert.doesNotMatch(viewer, /if \(!open \|\| !group/);
  const parts = readFileSync(new URL("../../components/today/TodayParts.jsx", import.meta.url), "utf8");
  assert.match(parts, /data-story-ring=\{group\.key\}/);
});
