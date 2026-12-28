import assert from "node:assert/strict";
import test from "node:test";

import { SLIDE_LEAD, SLIDE_WAIT, SLIDE_DURATION, TEXT_DURATION, recapMotion } from "./recapMotion.js";

const FRAME = 390;
const WIDTH = { slide: FRAME + 2 * SLIDE_LEAD, layer: FRAME };

// `translateX(calc(100% * k + Npx))` en px, con el % sobre el ancho de la capa.
function px(state, width) {
  const match = /^translateX\(calc\(100% \* (-?[\d.]+) \+ (-?[\d.]+)px\)\)$/.exec(state.transform);
  assert.ok(match, `transform inesperado: ${state.transform}`);
  return width * Number(match[1]) + Number(match[2]);
}

const at = (from, to, progress) => from + (to - from) * progress;

for (const direction of [1, -1]) {
  test(`la pantalla nueva entra por el lado del avance (${direction})`, () => {
    const { slide } = recapMotion();
    const enter = px(slide.enter(direction), WIDTH.slide);
    assert.equal(enter, direction * (FRAME + SLIDE_LEAD));
    // Su borde delantero queda justo fuera del marco: no asoma antes de arrancar.
    assert.equal(Math.abs(enter) - SLIDE_LEAD, FRAME);
    assert.equal(px(slide.center, WIDTH.slide), 0);
    assert.equal(px(slide.exit(direction), WIDTH.slide), -direction * FRAME);
  });

  test(`en ningún momento queda una rendija entre las dos (${direction})`, () => {
    const { slide } = recapMotion();
    const enter = px(slide.enter(direction), WIDTH.slide);
    const exit = px(slide.exit(direction), WIDTH.slide);
    for (let i = 0; i <= 200; i += 1) {
      const progress = i / 200;
      const incoming = at(enter, 0, progress) * direction - SLIDE_LEAD; // borde delantero de la que entra
      const outgoing = at(0, exit, progress) * direction + FRAME; // borde trasero del contenido de la que sale
      assert.ok(incoming <= outgoing + 1e-6, `rendija de ${incoming - outgoing} px en ${progress}`);
    }
  });

  test(`la figura va más lenta que la pantalla y el texto llega después (${direction})`, () => {
    const { figure, content } = recapMotion();
    assert.ok(Math.abs(px(figure.enter(direction), WIDTH.layer) + direction * 0.45 * FRAME) < 1e-6);
    assert.ok(Math.abs(px(figure.exit(direction), WIDTH.layer) - direction * 0.45 * FRAME) < 1e-6);
    assert.ok(Math.abs(px(content.enter(direction), WIDTH.layer) - direction * 0.6 * FRAME) < 1e-6);
    assert.equal(px(figure.center, WIDTH.layer), 0);
    assert.equal(px(content.center, WIDTH.layer), 0);
  });
}

test("todas las capas arrancan a la vez y las franjas aguantan hasta la llegada", () => {
  const { slide, figure, content, guard } = recapMotion();
  for (const state of [slide.center, slide.exit(1), figure.center, figure.exit(1), content.center]) {
    assert.equal(state.transition.delay, SLIDE_WAIT);
  }
  assert.equal(slide.center.transition.duration, SLIDE_DURATION);
  assert.equal(content.center.transition.duration, TEXT_DURATION);
  assert.ok(guard.center.transition.delay >= SLIDE_WAIT + SLIDE_DURATION);
});

test("con «reducir movimiento» el cambio es directo: sin desplazar ni fundir", () => {
  const { slide, figure, content } = recapMotion({ reduced: true });
  for (const layer of [slide, figure, content]) {
    for (const state of [layer.enter, layer.center, layer.exit]) {
      const value = typeof state === "function" ? state(1) : state;
      assert.equal(value.transform, undefined);
      assert.equal(value.opacity, undefined);
      if (value.transition) assert.equal(value.transition.duration, 0);
    }
  }
  // La que entra tapa a la que sale desde el primer fotograma.
  assert.ok(slide.enter.zIndex > slide.exit.zIndex);
});
