import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { LIQUID_GLASS_HOVER_PILL_CLIP } from "./liquidGlass.js";

// Píldoras de cristal que aparecen al pasar el ratón por las tarjetas. Sin el
// clip-path, el backdrop-filter se pinta ~1 px más grande mientras anima el
// zoom del póster y el canto superior parpadea al acabar (ver liquidGlass.js).
const INDICATORS = [
  ["components/discover/DiscoverClient.jsx", "function DiscoverHoverIndicator"],
  ["components/details/RecommendationHoverIndicator.jsx", "export default function RecommendationHoverIndicator"],
  ["components/lists/ListPosterCard.jsx", "function ListDetailsHoverIndicator"],
  ["app/in-progress/InProgressClient.jsx", "function InProgressPosterHoverIndicator"],
  ["app/in-progress/InProgressClient.jsx", "function CompletedHoverIndicator"],
  ["app/lists/ListsClient.jsx", "function ListItemHoverIndicator"],
  ["app/dashboard/[section]/DashboardSectionClient.jsx", "function SectionHoverIndicator"],
  ["app/continue-watching/ContinueWatchingClient.jsx", "function ContinueWatchingPosterHoverIndicator"],
  ["app/watchlist/WatchlistClient.jsx", "function WatchlistHoverIndicator"],
  ["app/biblioteca/BibliotecaClient.jsx", "function LibraryHoverIndicator"],
  ["app/favorites/FavoritesClient.jsx", "function FavoriteHoverIndicator"],
  ["components/social/PosterTile.jsx", "export function PosterIndicatorPill"],
];

test("el cristal crece 2 px arriba y abajo y el recorte lo devuelve a la píldora", () => {
  const cls = LIQUID_GLASS_HOVER_PILL_CLIP.split(" ");
  assert.ok(cls.includes("py-0.5"), "crece 2 px arriba y abajo");
  assert.ok(cls.includes("-mb-0.5"), "el contenido no se mueve (anclada por abajo)");
  assert.ok(cls.includes("[clip-path:inset(2px_0_round_9999px)]"), "recorte de 2 px en vertical, forma rounded-full");
});

test("las píldoras indicadoras de hover recortan su cristal y no llevan sombra exterior", async () => {
  for (const [file, marker] of INDICATORS) {
    const source = await readFile(new URL(`../../${file}`, import.meta.url), "utf8");
    const start = source.indexOf(marker);
    assert.ok(start >= 0, `${file}: no se encontró ${marker}`);
    // Primer className con el cristal a partir del marcador (puede ocupar varias líneas).
    const rest = source.slice(start);
    const glass = rest.indexOf("${LIQUID_GLASS_PANEL}");
    const open = rest.lastIndexOf("className={`", glass);
    const line = glass >= 0 && open >= 0 ? rest.slice(open, rest.indexOf("`}", glass)) : "";
    assert.ok(line, `${file}: sin LIQUID_GLASS_PANEL`);
    assert.match(line, /\$\{LIQUID_GLASS_HOVER_PILL_CLIP\}/, `${file}: falta el recorte`);
    assert.doesNotMatch(line, / shadow-xl/, `${file}: shadow-xl quedaría recortada`);
    // El -mb-0.5 del recorte solo compensa el crecimiento si va anclada por abajo.
    assert.match(line, /bottom-/, `${file}: la píldora debe ir anclada con bottom-*`);
    assert.doesNotMatch(line, /\b(top-|py-|pt-|pb-)/, `${file}: top-*/py-* rompen el crecimiento del cristal`);
    // Subir la píldora al aparecer deja, mientras se mueve una fracción de
    // píxel, una fila de cristal sin tinte bajo el canto inferior.
    assert.doesNotMatch(line, /(^|[\s:])translate-y-/, `${file}: sin desplazamiento vertical en la entrada`);
  }
});

test("Calendario usa la misma píldora que Historial", async () => {
  const source = await readFile(
    new URL("../../app/calendar/CalendarClient.jsx", import.meta.url),
    "utf8",
  );
  assert.match(source, /<PosterIndicatorPill compactIndicator=\{compact\} hoverExpand=\{compact\}>/);
  // Compacta: fuera de la tarjeta que se amplía. Cuadrícula: `group/card`.
  assert.match(source, /bottomOverlay=\{\s+<CalendarHoverIndicator/);
  assert.match(source, /group group\/card overflow-hidden/);
  // Fecha en blanco y con el mismo margen a la derecha que el icono a la izquierda.
  const start = source.indexOf("function CalendarHoverIndicator");
  const indicator = source.slice(start, source.indexOf("\n}\n", start));
  assert.match(indicator, /h-6 pr-\[7px\][^"]*" : "h-9 pr-2\.5[^`]*text-white`/);
  assert.doesNotMatch(indicator, /amber/);
});

test("las secciones del dashboard amplían la tarjeta como Favoritos", async () => {
  for (const file of ["app/favorites/FavoritesClient.jsx", "app/dashboard/[section]/DashboardSectionClient.jsx"]) {
    const source = await readFile(new URL(`../../${file}`, import.meta.url), "utf8");
    assert.match(source, /<HoverExpandZoom>/, `${file}: la imagen se amplía con la tarjeta`);
    assert.match(source, /group overflow-hidden \$\{cardRadius\} shadow-md/, `${file}: radio proporcional`);
    // Un zoom propio de la imagen se suma al de la tarjeta y va a destiempo.
    assert.doesNotMatch(source, /sv-crisp-zoom group-hover:scale-100/, `${file}: sin zoom propio`);
  }
});

test("Descubrir y Biblioteca sacan el indicador de la tarjeta que se amplía, como Favoritos", async () => {
  for (const [file, name] of [
    ["app/favorites/FavoritesClient.jsx", "FavoriteHoverIndicator"],
    ["components/discover/DiscoverClient.jsx", "DiscoverHoverIndicator"],
    ["app/biblioteca/BibliotecaClient.jsx", "LibraryHoverIndicator"],
  ]) {
    const source = await readFile(new URL(`../../${file}`, import.meta.url), "utf8");
    // Dentro heredaba la escala de la tarjeta y cambiaba de tamaño al abrir y cerrar.
    assert.match(
      source,
      new RegExp(`overlayAnchor="bottom"\\s+fixedOverlay=\\{\\s*<${name}[^>]*\\bcompact\\s+inOverlay`),
      `${file}: indicador en fixedOverlay`,
    );
    const body = source.slice(source.indexOf(`function ${name}`));
    assert.match(body, /inOverlay \? HOVER_OVERLAY_SHOW :/, `${file}: clases del overlay`);
    assert.match(body, /duration-\[var\(--sv-collapse-ms,360ms\)\]/, `${file}: mismo cierre que la tarjeta`);
  }
});

test("Biblioteca amplía la tarjeta compacta también con muchos títulos", async () => {
  const source = await readFile(new URL("../../app/biblioteca/BibliotecaClient.jsx", import.meta.url), "utf8");
  // Con `enabled={false}` tampoco saldría el indicador, que va en el overlay.
  assert.doesNotMatch(source, /enabled=\{canOpen/);
  assert.doesNotMatch(source, /enableHoverLift/);
});
