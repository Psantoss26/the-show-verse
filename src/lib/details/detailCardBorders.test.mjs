import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const detailsClient = readFileSync(
  new URL("../../components/DetailsClient.jsx", import.meta.url),
  "utf8",
);
// Filas de tarjetas de la ficha que viven fuera de DetailsClient (Reparto,
// Recomendaciones, Colección y Premios).
const sectionsDir = new URL("../../components/details/sections/", import.meta.url);
const sectionsSource = readdirSync(sectionsDir)
  .filter((name) => name.endsWith(".jsx"))
  .map((name) => readFileSync(new URL(name, sectionsDir), "utf8"))
  .join("\n");
const castRowSource = readFileSync(new URL("DetailsCastRow.jsx", sectionsDir), "utf8");
// `AwardCard` se mudó a `@/components/details/AwardCard` para que la ficha de
// TELÉFONO del DetailModal use la MISMA tarjeta en vez de una copia. Lo que
// vigila este test —que los premios conserven su elevación al hacer hover—
// sigue igual; solo cambia de archivo.
const awardCardSource = readFileSync(
  new URL("../../components/details/AwardCard.jsx", import.meta.url),
  "utf8",
);

test("las tarjetas de las secciones no dibujan contornos al hacer hover", () => {
  assert.doesNotMatch(detailsClient, /hover:after:shadow-\[inset/);
  assert.doesNotMatch(sectionsSource, /hover:after:shadow-\[inset/);
});

test("la imagen seleccionada conserva su indicador verde", () => {
  assert.match(
    detailsClient,
    /isActive[\s\S]*?after:shadow-\[inset_0_0_0_2px_rgba\(52,211,153,1\)\]/,
  );
});

test("DetailsClient conserva indicadores visibles para el foco de teclado", () => {
  assert.match(detailsClient, /focus-visible:(?:outline|ring)-/);
});

test("premios conserva su elevación y vídeos limita el hover a la imagen", () => {
  const awardCard = awardCardSource.slice(
    awardCardSource.indexOf("function AwardCard"),
  );
  // Las tarjetas de la banda sonora van con `key={track.id}` (antes
  // `${id}-soundtrack-…`); sin el marcador el corte se iba hasta el final.
  const soundtrackStart = detailsClient.indexOf("key={track.id}");
  assert.ok(soundtrackStart > 0, "no se localizan las tarjetas de la banda sonora");
  const videoCards = detailsClient.slice(
    detailsClient.indexOf("SECCIÓN: TRÁILER Y VÍDEOS"),
    soundtrackStart,
  );
  const soundtrackCards = detailsClient.slice(
    soundtrackStart,
    detailsClient.indexOf('id="section-sentiment"'),
  );

  assert.match(
    detailsClient,
    /const pointerCardHoverEnabled = supportsHover && !isMobileViewport/,
  );
  assert.match(awardCard, /hover:-translate-y-1 hover:brightness-110/);
  assert.match(awardCard, /group-hover:scale-110/);
  assert.doesNotMatch(videoCards, /hover:-translate-y-1/);
  assert.doesNotMatch(videoCards, /hover:brightness-110/);
  // El zoom de la imagen es `.sv-crisp-zoom` (1.05 por defecto): maquetada
  // ampliada y en reposo a 1/zoom, para que no se vea borrosa al crecer.
  assert.match(videoCards, /sv-crisp-zoom group-hover:scale-100/);
  assert.match(videoCards, /group-hover:scale-105/);
  assert.match(soundtrackCards, /sv-crisp-zoom group-hover:scale-100/);
  assert.match(soundtrackCards, /group-hover:scale-105/);
  assert.doesNotMatch(videoCards, /hover:after:shadow-\[inset/);
});

test("los iconos centrales de vídeo y música no dibujan aros", () => {
  const mediaRows = detailsClient.slice(
    detailsClient.indexOf("SECCIÓN: TRÁILER Y VÍDEOS"),
    detailsClient.indexOf('id="section-sentiment"'),
  );

  assert.match(mediaRows, /<Play className=/);
  assert.match(mediaRows, /<Music2 className=/);
  assert.doesNotMatch(
    mediaRows,
    /w-14 h-14 rounded-full bg-yellow-400\/(?:10|15) border/,
  );
});

test("reparto e invitados del episodio y episodios de la temporada: el hover de la ficha, sin contorno", () => {
  const episodeClient = readFileSync(
    new URL("../../components/EpisodeDetailsClient.jsx", import.meta.url),
    "utf8",
  );
  const seasonClient = readFileSync(
    new URL("../../components/SeasonDetailsClient.jsx", import.meta.url),
    "utf8",
  );
  for (const source of [episodeClient, seasonClient]) {
    assert.doesNotMatch(source, /hover:after:shadow-\[inset/);
  }
  // Mismas tarjetas de persona que «Reparto Principal» de la ficha.
  const personCard =
    'className="block group relative bg-zinc-900 rounded-card overflow-hidden shadow-md lg:hover:shadow-yellow-900/20 transition-all duration-300"';
  assert.ok(castRowSource.includes(personCard));
  assert.equal(episodeClient.split(personCard).length - 1, 2);
});
