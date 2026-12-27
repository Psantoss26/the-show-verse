import assert from "node:assert/strict";
import test from "node:test";

import { shouldShowModeSwitch } from "./shareModeSwitch.js";

const format = { codec: "avc", mimeType: "video/mp4" };

test("el selector está desde el primer fotograma mientras se comprueba el códec", () => {
  // Si aparece al acabar la comprobación, el modal da un salto recién abierto.
  assert.equal(shouldShowModeSwitch({ hasStory: true, videoFormat: undefined, hasEncoder: true }), true);
  assert.equal(shouldShowModeSwitch({ hasStory: true, videoFormat: format, hasEncoder: true }), true);
});

test("sin codificador, sin códec válido o sin historia no hay selector", () => {
  assert.equal(shouldShowModeSwitch({ hasStory: true, videoFormat: undefined, hasEncoder: false }), false);
  assert.equal(shouldShowModeSwitch({ hasStory: true, videoFormat: null, hasEncoder: true }), false);
  assert.equal(shouldShowModeSwitch({ hasStory: false, videoFormat: format, hasEncoder: true }), false);
});
