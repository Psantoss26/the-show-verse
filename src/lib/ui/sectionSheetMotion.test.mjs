import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  SHEET_ENTER,
  SHEET_EXIT,
  SHEET_PANEL_FRAMES,
} from "./sectionSheetMotion.js";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("en el teléfono el panel ocupa siempre la pantalla completa", () => {
  const sheet = read("components/details/sectionSheet/SectionSheet.jsx");
  assert.match(sheet, /className=\{`fixed inset-0 \$\{layerClassName\} /);
  assert.doesNotMatch(sheet, /data-sv-sheet-anchor|anchorTop|window\.scrollBy/);
  assert.doesNotMatch(read("components/details/DetailsClient.jsx"), /data-sv-sheet-(anchor|keep)/);
  assert.doesNotMatch(read("app/globals.css"), /data-sv-sheet-anchored/);
});

test("con un panel abierto la barra superior conserva su cristal", () => {
  assert.equal(read("components/navigation/Navbar.jsx").match(/data-sv-sheet-keep=""/g)?.length, 1);
  assert.match(read("lib/ui/coveredPage.js"), /\[data-sv-sheet-keep\]/);
});

test("con un panel abierto la página tapada conserva sus capas", () => {
  // Quitarle `will-change` o `transform-gpu` la obliga a rasterizarse de nuevo
  // y el cristal del panel la leía en negro durante un fotograma.
  const css = read("app/globals.css");
  const start = css.indexOf("[data-sv-covered] {");
  assert.ok(start > 0);
  const rule = css.slice(start, css.indexOf("}", start));
  assert.match(rule, /backdrop-filter: none !important/);
  assert.match(rule, /animation-play-state: paused !important/);
  assert.doesNotMatch(rule, /will-change|transform/);
});

test("entrada y salida: una sola definición, solo transform en el panel", () => {
  assert.ok(SHEET_ENTER.duration > SHEET_EXIT.duration);
  for (const frame of SHEET_PANEL_FRAMES) assert.deepEqual(Object.keys(frame), ["transform"]);
  const sheet = read("components/details/sectionSheet/SectionSheet.jsx");
  assert.match(sheet, /SHEET_ENTER/);
  assert.match(sheet, /SHEET_EXIT/);
  // Ya no hay animación CSS propia que pueda divergir de la de WAAPI.
  assert.doesNotMatch(read("app/globals.css"), /sv-sheet-in/);
  assert.doesNotMatch(sheet, /sv-sheet-in/);
});

test("abrir un panel no cambia la sección marcada en el menú de detrás", () => {
  // Si la píldora saltaba a la sección del panel (o se ocultaba si no tenía
  // entrada en el menú), la página de detrás cambiaba mientras el panel entraba.
  const details = read("components/details/DetailsClient.jsx");
  assert.match(details, /onChange=\{onSectionMenuChange\}/);
  const menu = read("components/details/DetailsSectionMenu.jsx");
  assert.match(menu, /<DetailsSectionMenu items=\{items\} activeId=\{activeId\}/);
  assert.doesNotMatch(details, /sheetId \|\| activeId/);
});

test("los paneles de la ficha y del actor siguen montados mientras salen", () => {
  for (const path of [
    "components/details/sectionSheet/DetailsSectionSheets.jsx",
    "components/details/sectionSheet/ActorSectionSheets.jsx",
  ]) {
    const source = read(path);
    assert.match(source, /useSheetPresence\(/, path);
    assert.match(source, /<SectionSheetPresence\.Provider value=\{presence\}>/, path);
  }
});

test("al volver atrás a una ficha con un panel abierto, el panel no vuelve a entrar", () => {
  // OverlayRouteHost guarda la ficha en <Activity>: al revelarla React repite
  // el efecto del panel, que ya estaba abierto (o acabando de salir).
  const sheet = read("components/details/sectionSheet/SectionSheet.jsx");
  assert.match(sheet, /const revealed = isScreenReveal\(\);/);
  // Abierto: en reposo, pero la página de detrás se vuelve a tapar.
  assert.match(sheet, /if \(reduce \|\| instant \|\| revealed\) \{\s*markCovered\(\);/);
  // A medio cerrar: se desmonta sin repetir la salida.
  assert.match(sheet, /if \(reduce \|\| revealed\) \{\s*done\(\);/);
});
