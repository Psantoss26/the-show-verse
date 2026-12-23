import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const componentPath = path.resolve(currentDirectory, "HistoryClient.jsx");

test("las tarjetas usan la píldora de Favoritos: favorito, visto y nota", async () => {
  const source = await readFile(componentPath, "utf8");

  // Cuadrícula: dentro de la tarjeta (`group/card`).
  assert.match(
    source,
    /<PosterViewerIndicator\s+favorite=\{favorite\}\s+watched\s+userRating=\{userRating\}\s+\/>/,
  );
  assert.match(source, /group group\/card overflow-hidden/);
  // Compacta: anclada abajo de la tarjeta que se amplía.
  assert.match(source, /bottomOverlay=\{\s+confirmDel \? null : \(/);
  assert.match(source, /compactIndicator\s+hoverExpand/);
  // El indicador antiguo de tipo y fecha ya no existe.
  assert.doesNotMatch(source, /HistoryHoverIndicator/);
});

test("pide favoritos y notas sin descargar visionados ni pendientes", async () => {
  const source = await readFile(componentPath, "utf8");

  assert.match(
    source,
    /useUserTitleStates\(\{\s+skipWatchCounts: true,\s+skipWatchlist: true,/,
  );
  // Cuadrícula, compacta y vista calendario.
  assert.equal(source.match(/\.\.\.viewerProps\(entry\)/g)?.length, 3);
});

test("no reutiliza la referencia de temporada y episodio como titulo provisional", async () => {
  const source = await readFile(componentPath, "utf8");

  assert.doesNotMatch(
    source,
    /resolvedEpisodeTitle \|\| formatEpisodeBadge\(meta\)/,
  );
  assert.match(
    source,
    /min-h-\[1em\][^>]*>\s*\{resolvedEpisodeTitle\}/,
  );
});

test("restaura el contenido principal y filtros sin animacion al volver atras", async () => {
  const source = await readFile(componentPath, "utf8");

  // `staticChrome` = volver atrás o llegar desde Continuar viendo.
  // Las entradas animan `transform` en cadena (va por WAAPI, no por JS como
  // x/y de framer); lo que se protege es que con staticChrome no haya entrada.
  assert.match(source, /const staticChrome = isBackNav \|\| fromSibling;/);
  assert.match(
    source,
    /className="space-y-6 min-w-0"\s+initial=\{staticChrome \? false : \{ opacity: 0, transform: "translateX\(-20px\)" \}\}/,
  );
  assert.match(
    source,
    /staticChrome \? \{ duration: 0 \} : \{ duration: 0\.5, delay: 0\.3 \}/,
  );
  assert.match(
    source,
    /staticChrome \? "transition-none" : "transition-all duration-300"/,
  );
  assert.match(
    source,
    /initial=\{staticChrome \? false : \{ opacity: 0, transform: "translateY\(10px\)" \}\}/,
  );
  assert.match(
    source,
    /staticChrome \? \{ duration: 0 \} : \{ duration: 0\.4, delay: 0\.5 \}/,
  );
});
