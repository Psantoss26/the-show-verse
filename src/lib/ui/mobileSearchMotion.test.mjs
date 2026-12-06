import test from "node:test";
import assert from "node:assert/strict";
import {
  MOBILE_SEARCH_ENTER,
  MOBILE_SEARCH_EXIT,
  MOBILE_SEARCH_FOCUS_DELAY_MS,
  MOBILE_SEARCH_VEIL,
  MOBILE_SEARCH_BAR,
  MOBILE_SEARCH_DROPDOWN,
} from "./mobileSearchMotion.js";

const keys = (o) => Object.keys(o.initial ?? {});

test("el velo con desenfoque anima blur y color, nunca opacity", () => {
  for (const state of ["initial", "animate", "exit"]) {
    assert.ok(!("opacity" in MOBILE_SEARCH_VEIL[state]), state);
  }
  assert.equal(MOBILE_SEARCH_VEIL.initial.backdropFilter, "blur(0px)");
  assert.notEqual(MOBILE_SEARCH_VEIL.animate.backdropFilter, "blur(0px)");
  assert.equal(MOBILE_SEARCH_VEIL.exit.backdropFilter, MOBILE_SEARCH_VEIL.initial.backdropFilter);
});

test("la barra solo se mueve con transform (sin opacity)", () => {
  assert.ok(!keys(MOBILE_SEARCH_BAR).includes("opacity"));
  const { transition, ...exit } = MOBILE_SEARCH_BAR.exit;
  assert.ok(transition);
  assert.deepEqual(exit, MOBILE_SEARCH_BAR.initial);
});

test("el desplegable móvil se revela con clip-path, sin opacity, y conserva su sombra", () => {
  for (const state of ["initial", "animate", "exit"]) {
    assert.ok(!("opacity" in MOBILE_SEARCH_DROPDOWN[state]), state);
    assert.match(MOBILE_SEARCH_DROPDOWN[state].clipPath, /^inset\(/);
  }
  assert.match(MOBILE_SEARCH_DROPDOWN.animate.clipPath, /-\d+px/);
});

test("el teclado se abre cuando acaba la entrada, no a mitad", () => {
  assert.ok(MOBILE_SEARCH_FOCUS_DELAY_MS >= MOBILE_SEARCH_ENTER.duration * 1000);
  assert.ok(MOBILE_SEARCH_EXIT.duration < MOBILE_SEARCH_ENTER.duration);
});
