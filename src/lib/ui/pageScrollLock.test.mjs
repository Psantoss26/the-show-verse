import assert from "node:assert/strict";
import test from "node:test";

import { lockPageScrollStyles } from "./pageScrollLock.js";

const fakeElement = (style = {}) => {
  const attrs = new Map();
  return {
    style: { overflow: "", overscrollBehavior: "", ...style },
    setAttribute: (name, value) => attrs.set(name, value),
    removeAttribute: (name) => attrs.delete(name),
    hasAttribute: (name) => attrs.has(name),
  };
};

test("bloquea solo <html>: <body> no pasa a ser contenedor de scroll", () => {
  // Con `overflow: hidden` en <html> el del <body> ya no se propaga al
  // viewport: si el body también lleva `hidden`, se vuelve contenedor de
  // scroll (scrollTop 0) y todo lo `sticky` (barra superior, menú de
  // secciones de la ficha) se pega a él y desaparece de la pantalla.
  const html = fakeElement();
  const body = fakeElement();
  lockPageScrollStyles(html, body);
  assert.equal(html.style.overflow, "hidden");
  assert.equal(html.style.overscrollBehavior, "none");
  assert.equal(body.style.overflow, "");
  assert.equal(html.hasAttribute("data-sv-modal-open"), true);
});

test("al soltar repone los valores previos de <html> y quita la marca", () => {
  const html = fakeElement({ overflow: "clip", overscrollBehavior: "contain" });
  const body = fakeElement();
  const restore = lockPageScrollStyles(html, body);
  restore();
  assert.equal(html.style.overflow, "clip");
  assert.equal(html.style.overscrollBehavior, "contain");
  assert.equal(html.hasAttribute("data-sv-modal-open"), false);
});

test("el rebote del body se corta sin tocar su overflow", () => {
  const html = fakeElement();
  const body = fakeElement({ overscrollBehavior: "auto" });
  const restore = lockPageScrollStyles(html, body);
  assert.equal(body.style.overscrollBehavior, "none");
  restore();
  assert.equal(body.style.overscrollBehavior, "auto");
});
