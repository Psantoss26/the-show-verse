import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// `[class*="…"] > *` (o con un espacio): Chrome no sabe a qué descendientes
// afecta y, con cualquier cambio de clase de cualquier elemento, recalcula su
// subárbol entero. Un envoltorio de la página eran 7200 nodos y 250 ms.
test("no class attribute selector reaches every descendant", async () => {
  const css = (await readFile(new URL("../../app/globals.css", import.meta.url), "utf8")).replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
  assert.doesNotMatch(css, /\[class[~|^$*]?=[^\]]*\](?:[.:#[][^\s{},>]*)*\s*[\s>]\s*\*/);
});

test("the reveal animations carry the class that freezes them on history restore", async () => {
  for (const file of ["MobileDetailsHero.jsx", "DetailsClient.jsx"]) {
    const source = await readFile(new URL(`../../components/details/${file}`, import.meta.url), "utf8");
    const animations = source.match(/["'][^"'\n]*\*:animate-sv-mobile-(?:scoreboard|secondary)-reveal[^"'\n]*["']/g);
    assert.equal(animations?.length, 2, file);
    for (const animation of animations) assert.match(animation, /sv-mobile-reveal-children /, file);
  }
});
