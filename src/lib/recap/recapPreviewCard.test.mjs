import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const card = readFileSync(new URL("../../components/recap/RecapPreviewCard.jsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../../components/recap/recap.module.css", import.meta.url), "utf8");
const link = card.slice(card.indexOf("<Link"), card.indexOf("{recap ? (", card.indexOf("<Link")));

test("la tarjeta es 16:9, como los fondos: nunca de alto fijo, y solo en la fila de Stats con tope", () => {
  assert.match(link, /\baspect-video\b/);
  assert.doesNotMatch(link, /(?<!max-)\bh-\d+\b/);
  assert.match(link, /fill \? "max-h-56" : "max-w-\[480px\]"/);
});

test("si el tope la deja más ancha que 16:9, el fondo se ve entero y se funde hacia el texto", () => {
  assert.match(link, /styles\.previewBox\b/);
  assert.match(card, /styles\.previewBackdrop\b/);
  assert.match(css, /@container recapPreview \(min-aspect-ratio: 19 \/ 10\) \{\s*\.previewBackdrop \{[^}]*mask-image/);
});

test("el hover no mueve ni escala la caja que recorta (dejaba un filo claro en los cantos)", () => {
  assert.doesNotMatch(link, /(?<!group-)hover:-?(translate|scale)/);
  assert.match(link, /\bsv-card-sheen\b/);
});

test("la barra marca el ritmo y se pausa: no hay un temporizador aparte", () => {
  assert.doesNotMatch(card, /setInterval/);
  assert.match(card, /onAnimationEnd=/);
  assert.match(card, /animationPlayState/);
});

test("el zoom de la vista previa nace del borde superior y acaba sin recorte", () => {
  assert.match(css, /\.previewDrift \{[^}]*transform-origin: 50% 0/);
  assert.match(css, /@keyframes previewDrift \{[^@]*to \{ transform: scale\(1\); \}/);
  assert.doesNotMatch(card, /styles\.kenBurns/);
});

test("el retrato fija su alto (una imagen absoluta no se estira con top y bottom)", () => {
  const portrait = card.match(/const PORTRAIT = "([^"]+)"/)[1];
  assert.match(portrait, /\bh-\[calc\(100%-/);
});

test("el abanico del género usa una transformación válida", () => {
  assert.doesNotMatch(card, /translateX\(calc\([^)]*\), /);
});
