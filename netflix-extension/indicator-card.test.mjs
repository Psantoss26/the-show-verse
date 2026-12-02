import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Card = require("./indicator-card.js");

const base = {
  title: "Origen",
  platformName: "Prime Video",
  posterUrl: "https://image.tmdb.org/t/p/w342/abc.jpg",
  logoUrl: "chrome-extension://id/icon-48.png",
  detailsUrl: "https://theshowverse.test/details/movie/27205",
  canCorrect: true,
};

test("el póster es el protagonista y abre la ficha en otra pestaña", () => {
  const html = Card.buildMarkup(base);
  assert.match(html, /<a class="tsv-poster" data-action="open" href="https:\/\/theshowverse\.test\/details\/movie\/27205" target="_blank" rel="noopener noreferrer"/);
  assert.ok(html.includes('class="tsv-poster-img" src="https://image.tmdb.org/t/p/w342/abc.jpg"'));
  assert.ok(html.includes('title="Detectado en Prime Video"><span>Prime Video</span>'));
  assert.ok(html.includes('<div class="tsv-title">Origen</div>'));
});

test("botones: «Ver ficha», corregir solo con icono y cerrar", () => {
  const html = Card.buildMarkup(base);
  assert.ok(html.includes("<span>Ver ficha</span>"));
  assert.ok(html.includes('data-action="correct"'));
  assert.ok(html.includes('aria-label="¿No es correcto? Corregir la detección"'));
  assert.ok(html.includes('data-action="close"'));
  // Sin detección registrada no se ofrece corregir.
  assert.ok(!Card.buildMarkup({ ...base, canCorrect: false }).includes('data-action="correct"'));
});

test("usa el logo oficial y cae a él sin póster", () => {
  const html = Card.buildMarkup({ ...base, posterUrl: "" });
  assert.ok(html.includes('class="tsv-poster no-image"'));
  assert.ok(!html.includes("tsv-poster-img"));
  assert.ok(html.includes('<div class="tsv-fallback"><img src="chrome-extension://id/icon-48.png" alt="" /></div>'));
});

test("el título y la plataforma nunca se interpretan como HTML", () => {
  const html = Card.buildMarkup({
    ...base,
    title: '<img src=x onerror="alert(1)">',
    platformName: "<b>Net</b>",
  });
  assert.ok(!html.includes("<img src=x"));
  assert.ok(html.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
  assert.ok(html.includes("<span>&lt;b&gt;Net&lt;/b&gt;</span>"));
});

test("radios pequeños, como en la web", () => {
  const radii = [...Card.CSS.matchAll(/border-radius:\s*(\d+)px/g)].map((m) => Number(m[1]));
  assert.ok(radii.length > 0);
  assert.ok(radii.every((r) => r <= 10), `radios: ${radii.join(", ")}`);
});
