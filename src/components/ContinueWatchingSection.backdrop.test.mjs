import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Vista previa de Continuar viendo y Calendario: el backdrop ya decidido se lee
// al montar. Con el estado naciendo en `null` y la caché leída en un efecto,
// cada hover pintaba 1-2 fotogramas de shimmer antes de la imagen (medido
// 2026-12-03 con Playwright: shimmer ~35 ms en cada hover; 0 tras el arreglo).

const src = readFileSync(new URL("./ContinueWatchingSection.jsx", import.meta.url), "utf8");
const hook = src.slice(src.indexOf("function useShowBackdrop("), src.indexOf("function useShowPoster("));

test("useShowBackdrop inicializa la ruta y `ready` desde la caché", () => {
  assert.match(hook, /useState\(\(\) => getKnownShowBackdrop\(show\)\)/);
  assert.match(hook, /useState\(\(\) => !!getKnownShowBackdrop\(show\)\)/);
  assert.doesNotMatch(hook, /useState\(null\)/);
});

test("useShowBackdrop depende del título, no del objeto", () => {
  assert.match(hook, /\}, \[showId, type\]\);/);
  assert.doesNotMatch(hook, /\}, \[show\]\);/);
});
