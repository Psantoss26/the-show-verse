import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = await readFile(new URL("./CalendarClient.jsx", import.meta.url), "utf8");

test("los filtros avanzados acotan la lista y llevan su propia sección", () => {
  assert.match(page, /useProfileAdvancedFilters\(\{\s*section: "calendar",/);
  assert.match(page, /\[\.\.\.filterItems\(found\)\]\.sort/);
});

test("los filtros avanzados no ofrecen «Visto»", () => {
  assert.match(page, /advancedGroupProps = \{ \.\.\.groupProps, showWatched: false \}/);
  assert.equal(page.split("{...advancedGroupProps}").length - 1, 1);
  assert.match(page, /advancedGroupProps=\{advancedGroupProps\}/);
});

test("los presets guardan todas las opciones de la página", () => {
  const panel = page.slice(page.indexOf("<FilterPresetsPanel"));
  const fields = panel.slice(0, panel.indexOf("/>"));
  assert.match(fields, /page="calendar"/);
  for (const field of ["typeFilter", "sortBy", "groupBy", "viewMode", "advanced"]) {
    assert.match(fields, new RegExp(`\\b${field}: \\{`), field);
  }
});

test("los meses de la vista calendario usan la cabecera de grupo de la página", () => {
  assert.match(page, /renderMonthHeader=\{renderWeekMonthHeader\}/);
  assert.match(page, /const renderWeekMonthHeader = [\s\S]*?<CalendarGroupHeader/);
});

test("la semana se pinta con la misma cabecera y rejilla que el día y el mes", () => {
  assert.equal(page.match(/<CalendarCardGrid\b/g).length, 1);
  assert.doesNotMatch(page, /AgendaSection|AgendaHero|AgendaSeries/);
});

test("los desplegables de la barra llevan su título, que solo cede si no deja sitio al buscador", async () => {
  const toolbar = page.slice(page.indexOf("ref={toolbarSearchFitRef}"));
  assert.match(toolbar.slice(0, 120), /data-fit-labels="spare"/);
  assert.doesNotMatch(page, /<InlineDropdown\s+compact/);
  const menu = page.slice(page.indexOf("function InlineDropdownMenu("), page.indexOf("ref={toolbarSearchFitRef}"));
  assert.match(menu, /sv-page-toolbar-label/);
  assert.doesNotMatch(menu, /max-w-0 opacity-0/);

  const hook = await readFile(new URL("../../hooks/usePageToolbarSearchFit.js", import.meta.url), "utf8");
  assert.match(hook, /toolbar\.dataset\.fitLabels === "spare" \? labelPx : iconPx/);
});

test("las filas de la vista de lista llevan el fondo de las páginas de usuario", () => {
  const card = page.slice(
    page.indexOf("const CalendarListCard = memo("),
    page.indexOf("const CalendarCompactCard = memo("),
  );
  assert.match(card, /\$\{LIST_ROW_SURFACE\} \$\{LIST_ROW_SURFACE_HOVER\}/);
  assert.doesNotMatch(card, /bg-zinc-900\/30/);
  assert.match(card, /<CalendarListArt item=\{item\}/);
});

test("la imagen de la lista es la elegida en la ficha o el backdrop con idioma", () => {
  const start = page.indexOf("function CalendarListArt(");
  assert.notEqual(start, -1);
  const art = page.slice(start, page.indexOf("const CalendarListCard = memo("));
  assert.match(art, /useCardArtworkState\([\s\S]*?"cardBackdrop"/);
  assert.match(art, /requestListArtwork\(/);
  // Orden: elegida, con idioma y, solo si falta, la que trae el calendario.
  assert.match(art, /ownPath \|\| \(pending \? null : ladder\?\.cardBackdrop \|\| fallbackPath\)/);
});

test("las agrupaciones van de menor a mayor: día, semana, mes y año", () => {
  const modes = page.slice(page.indexOf("const GROUP_MODES"), page.indexOf("const SORT_MODES"));
  assert.deepEqual([...modes.matchAll(/id: "(\w+)"/g)].map(([, id]) => id), ["day", "agenda", "month", "year"]);
});
