import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { peekOriginRect } from "./peekOrigin.js";

const box = (left, top, width, height) => ({ left, top, width, height });
const card = (rect, images = []) => ({
  getBoundingClientRect: () => rect,
  querySelectorAll: () =>
    images.map((image) => ({ getBoundingClientRect: () => image })),
});

test("una fila con portada (panel de Temporadas) crece desde la portada", () => {
  // Medidas reales en el móvil: con la fila entera la vista previa nacía a
  // tamaño completo, desplazada, y cruzaba la pantalla como un destello.
  const poster = box(20, 40, 127, 191);
  const row = card(box(10, 28, 395, 215), [poster, box(160, 80, 19, 13)]);
  assert.deepEqual(peekOriginRect(row), poster);
});

test("una tarjeta que ya es la portada crece desde ella entera", () => {
  const rect = box(10, 20, 123, 185);
  assert.deepEqual(peekOriginRect(card(rect, [box(10, 20, 123, 185)])), rect);
});

test("una tarjeta apaisada con su imagen completa crece desde ella entera", () => {
  const rect = box(0, 0, 300, 169);
  assert.deepEqual(peekOriginRect(card(rect, [box(0, 0, 300, 169)])), rect);
});

test("una fila sin portada (solo iconos o sin cargar) usa la fila", () => {
  const rect = box(0, 0, 395, 80);
  assert.deepEqual(peekOriginRect(card(rect, [box(5, 5, 20, 20)])), rect);
  assert.deepEqual(peekOriginRect(card(rect, [box(0, 0, 0, 0)])), rect);
});

test("al cerrar, la capa sigue por encima del panel hasta acabar la salida", () => {
  const src = readFileSync(
    new URL("../../components/preview/MobileTitlePeek.jsx", import.meta.url),
    "utf8",
  );
  // `peek` ya es null durante la salida: el nivel no puede depender de él.
  assert.doesNotMatch(src, /zIndex: peek/);
  assert.match(src, /zIndex: overPage \? PEEK_OVER_PAGE_Z : 9999/);
});
