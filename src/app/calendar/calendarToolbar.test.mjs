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
