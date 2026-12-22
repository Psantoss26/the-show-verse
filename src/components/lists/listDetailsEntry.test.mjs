import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const layoutUrl = new URL("./UnifiedListDetailsLayout.jsx", import.meta.url);
const toolsUrl = new URL("./ListDetailsTools.jsx", import.meta.url);
const cssUrl = new URL("../../app/globals.css", import.meta.url);

// Entrada de los detalles de listas y colecciones: la de la ficha
// (`sv-details-entry`, solo transform en CSS). Un fundido de `opacity` en el
// bloque deja plano el cristal de sus piezas, la `y` de Framer va en JS y un
// `transition-all` en la barra retrasaba cada fotograma de la entrada.
test("la cabecera entra con sv-details-entry y sin Framer", async () => {
  const source = await readFile(layoutUrl, "utf8");

  assert.match(source, /\$\{isBackNav \? '' : 'sv-details-entry'\}/);
  assert.match(source, /max-sm:!\[animation:none\]/);
  assert.doesNotMatch(source, /initial=\{isBackNav \|\| reduceMotion/);
  assert.doesNotMatch(source, /initial=\{animateMobileEntry \?/);
  // El título móvil sobre el mosaico entra como el logo de la ficha.
  assert.match(source, /animateMobileEntry \? 'sv-mobile-logo-reveal' : ''/);
});

test("la barra de herramientas entra tras la cabecera, sin fundido ni transition-all", async () => {
  const source = await readFile(toolsUrl, "utf8");
  const start = source.indexOf("ref={filtersRef}");
  const bar = source.slice(source.lastIndexOf("<", start), source.indexOf(">\n", start + 1) + 1);

  assert.match(bar, /^<div/);
  assert.match(bar, /sv-details-entry sv-details-entry--tabs/);
  assert.doesNotMatch(bar, /className=\{`[^`]*transition-all/);
  assert.doesNotMatch(bar, /initial=/);
});

test("sv-details-entry solo anima transform, con backwards y respeta reduced motion", async () => {
  const css = await readFile(cssUrl, "utf8");
  const keyframes = css.match(/@keyframes sv-details-entry \{[\s\S]*?\n\}/)?.[0] || "";

  assert.ok(keyframes, "faltan los keyframes sv-details-entry");
  assert.doesNotMatch(keyframes, /opacity/);
  assert.match(css, /\.sv-details-entry \{\s*animation: sv-details-entry [^;]*backwards;/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\.sv-details-entry \{\s*animation: none;/);
});

// Sin descripción, el recuadro sale igual (avisa de que no hay): sin él quedaba
// un hueco vacío. Las pantallas de error no pasan `description` y no lo llevan.
test("el recuadro de la descripción sale también sin texto", async () => {
  const source = await readFile(layoutUrl, "utf8");

  assert.match(source, /const hasInfoTabs = typeof description === 'string'/);
  assert.match(source, /descriptionPending \? '\\u00a0' : ''/);
  for (const path of [
    "./TraktListDetailsClient.jsx",
    "./CollectionDetailsClient.jsx",
    "../../app/lists/[listId]/page.jsx",
  ]) {
    const client = await readFile(new URL(path, import.meta.url), "utf8");
    assert.match(client, /description=\{(\w+) \? \1\.description \|\| '' : undefined\}/, path);
    assert.match(client, /descriptionPending=/, path);
  }
});
