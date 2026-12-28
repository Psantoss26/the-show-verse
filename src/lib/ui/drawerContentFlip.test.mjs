import assert from "node:assert/strict";
import test from "node:test";

import { growthClipInsets, shiftWithPanel, syncTransitionsWithPanel, travelsInView } from "./drawerContentFlip.js";

const rect = (width, height) => ({ width, height });

test("la raíz de la página nunca se recorta: lleva el fondo fijo detrás de las barras", () => {
  // Colección corta (o aún cargando): la raíz mide justo una pantalla
  // (min-h-screen). Recortarla al cerrar el drawer recortaba también su fondo
  // `fixed inset-0` y las barras superior y lateral se veían sobre el negro.
  assert.equal(growthClipInsets(rect(1000, 1000), rect(2000, 1000), 1000, true), null);
  assert.equal(growthClipInsets(rect(1000, 600), rect(2000, 600), 1000, true), null);
});

test("una caja de una pantalla de alto o más no se recorta", () => {
  assert.equal(growthClipInsets(rect(1000, 1000), rect(2000, 1000), 1000, false), null);
});

test("una caja pequeña con fondo que crece se recorta a su medida anterior", () => {
  assert.deepEqual(growthClipInsets(rect(300, 40), rect(500, 40), 1000, false), { right: 200, bottom: 0 });
});

test("al encoger no hay nada que recortar", () => {
  assert.equal(growthClipInsets(rect(500, 40), rect(300, 40), 1000, false), null);
});

// Navbar que se aparta del drawer: su `transition` CSS (320 ms, frenando) iba
// por libre y al cerrar volvía a su sitio antes que el panel.
test("las transiciones del navbar copian duración, curva y startTime del panel", async () => {
  const timing = (a) => Object.assign(a, { effect: { updateTiming(t) { a.timing = t; } } });
  const panelAnimation = { startTime: 1234, effect: { getKeyframes: () => [{ transform: "x" }] } };
  const shift = timing({ transitionProperty: "transform", startTime: 999 });
  const scale = timing({ transitionProperty: "scale", startTime: 999 });
  const navbar = { isConnected: true, getAnimations: () => [shift, scale] };
  globalThis.window = { requestAnimationFrame: (cb) => cb() };
  globalThis.document = {
    querySelectorAll: () => [{ getAnimations: () => [panelAnimation] }],
  };
  try {
    syncTransitionsWithPanel([navbar], ["transform"], { duration: 260, easing: "ease-in" });
    assert.equal(shift.startTime, 1234);
    assert.deepEqual(shift.timing, { duration: 260, easing: "ease-in" });
    // Lo que no sigue al hueco (la escala del compactado) no se toca.
    assert.equal(scale.startTime, 999);
    assert.equal(scale.timing, undefined);
  } finally {
    delete globalThis.window;
    delete globalThis.document;
  }
});

test("solo se anima lo que cruza la pantalla durante el viaje", () => {
  const at = (top) => ({ top, bottom: top + 300 });
  assert.equal(travelsInView(at(1600), at(1700), 1000), false);
  assert.equal(travelsInView(at(-900), at(-800), 1000), false);
  assert.equal(travelsInView(at(1600), at(700), 1000), true);
  // Fuera antes y después, pero la atraviesa.
  assert.equal(travelsInView(at(-900), at(1600), 1000), true);
});

test("la barra táctil viaja con el panel y, a medias, sale de donde se ve", () => {
  const created = [];
  const el = {
    animate(frames) {
      const animation = {
        frames,
        playState: "paused",
        finished: new Promise(() => {}),
        pause() {},
        cancel() { this.playState = "idle"; },
        effect: {
          updateTiming: (timing) => { animation.timing = timing; },
          getComputedTiming: () => ({ progress: 0.25 }),
        },
      };
      created.push(animation);
      return animation;
    },
  };
  globalThis.window = { requestAnimationFrame: (cb) => cb() };
  globalThis.document = {
    querySelectorAll: () => [{
      getAnimations: () => [{ startTime: 50, effect: { getKeyframes: () => [{ transform: "x" }] } }],
    }],
  };
  try {
    shiftWithPanel([{ el, share: 0.5, rest: ["-50%", "-50%"] }], 800, { duration: 420, easing: "e" });
    assert.equal(created[0].frames[0].translate, "calc(-50% + 400px) -50%");
    assert.equal(created[0].startTime, 50);
    // Quedaban 300 px por recorrer: 300 − 400.
    shiftWithPanel([{ el, share: 0.5, rest: ["-50%", "-50%"] }], -800, { duration: 260, easing: "e" });
    assert.equal(created[0].playState, "idle");
    assert.equal(created[1].frames[0].translate, "calc(-50% + -100px) -50%");
  } finally {
    delete globalThis.window;
    delete globalThis.document;
  }
});
