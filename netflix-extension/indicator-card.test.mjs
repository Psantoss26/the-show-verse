import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Card = require("./indicator-card.js");

const base = {
  title: "Origen",
  posterUrl: "https://image.tmdb.org/t/p/w342/abc.jpg",
  logoUrl: "chrome-extension://id/icon-48.png",
  detailsUrl: "https://theshowverse.test/details/movie/27205",
  canCorrect: true,
};

test("el póster es el protagonista y abre la ficha en otra pestaña", () => {
  const html = Card.buildMarkup(base);
  assert.match(html, /<a class="tsv-poster" data-action="open" href="https:\/\/theshowverse\.test\/details\/movie\/27205" target="_blank" rel="noopener noreferrer"/);
  assert.ok(html.includes('class="tsv-poster-img" src="https://image.tmdb.org/t/p/w342/abc.jpg"'));
});

test("sin texto sobre el póster: ni título ni plataforma (solo aria-label)", () => {
  const html = Card.buildMarkup({ ...base, platformName: "Prime Video" });
  assert.ok(!html.includes("Prime Video"));
  assert.ok(!/>[^<]*Origen[^<]*</.test(html), "el título no se pinta");
  assert.ok(html.includes('aria-label="Ver «Origen» en The Show Verse"'));
  assert.ok(!html.includes("tsv-title") && !html.includes("tsv-eyebrow"));
});

test("botones: «Ver ficha» y corregir solo con icono; sin logo encima del póster", () => {
  const html = Card.buildMarkup(base);
  assert.ok(html.includes("<span>Ver ficha</span>"));
  assert.ok(html.includes('data-action="correct"'));
  assert.ok(html.includes('aria-label="¿No es correcto? Corregir la detección"'));
  // Ni logo de The Show Verse sobre el póster.
  assert.ok(!html.includes("tsv-brand"));
  assert.equal((html.match(/icon-48\.png/g) || []).length, 1, "el logo solo en el hueco sin póster");
  // Sin detección registrada no se ofrece corregir.
  assert.ok(!Card.buildMarkup({ ...base, canCorrect: false }).includes('data-action="correct"'));
});

test("usa el logo oficial y cae a él sin póster", () => {
  const html = Card.buildMarkup({ ...base, posterUrl: "" });
  assert.ok(html.includes('class="tsv-poster no-image"'));
  assert.ok(!html.includes("tsv-poster-img"));
  assert.ok(html.includes('<div class="tsv-fallback"><img src="chrome-extension://id/icon-48.png" alt="" /></div>'));
});

test("el título nunca se interpreta como HTML", () => {
  const html = Card.buildMarkup({ ...base, title: '<img src=x onerror="alert(1)">' });
  assert.ok(!html.includes("<img src=x"));
  assert.ok(html.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
});

test("el ancho crece con la ventana, entre 200 y 260 px", () => {
  assert.match(Card.CSS, /width: clamp\(200px, min\(13vw, 26vh\), 260px\)/);
});

test("radios pequeños, como en la web", () => {
  const radii = [...Card.CSS.matchAll(/border-radius:\s*(\d+)px/g)].map((m) => Number(m[1]));
  assert.ok(radii.length > 0);
  assert.ok(radii.every((r) => r <= 10), `radios: ${radii.join(", ")}`);
});

test("cerrar: botón en la esquina superior derecha, fuera del enlace y solo con el ratón encima", () => {
  const html = Card.buildMarkup(base);
  assert.match(html, /<button type="button" class="tsv-close" data-action="close" title="Cerrar" aria-label="Cerrar">/);
  // No va dentro del enlace del póster: un botón no se anida en un <a>.
  const posterLink = html.slice(html.indexOf('<a class="tsv-poster'), html.indexOf("</a>") + 4);
  assert.ok(!posterLink.includes("tsv-close"));
  assert.match(Card.CSS, /\.tsv-close \{[^}]*position: absolute;[^}]*top: 6px;[^}]*right: 6px;/);
  assert.match(Card.CSS, /\.tsv-close \{[^}]*opacity: 0;/);
  assert.match(Card.CSS, /\.tsv-wrap:hover \.tsv-close, \.tsv-close:focus-visible \{ opacity: 1;/);
  assert.match(Card.CSS, /@media \(hover: none\) \{ \.tsv-close \{ opacity: 1;/);
});
