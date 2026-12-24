import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const listsPage = readFileSync(
  new URL("../../app/lists/ListsClient.jsx", import.meta.url),
  "utf8",
);

test("las tres fuentes se muestran en un selector segmentado con iconos", () => {
  assert.match(listsPage, /function ListsSourceSelector/);
  assert.match(listsPage, /get label\(\) \{ return tr\("Mis listas"\); \}[\s\S]*?Icon: ListVideo/);
  assert.match(listsPage, /get label\(\) \{ return tr\("Comunidad"\); \}[\s\S]*?Icon: Users/);
  assert.match(listsPage, /get label\(\) \{ return tr\("Colecciones"\); \}[\s\S]*?Icon: Layers/);
  assert.match(listsPage, /aria-pressed={active}/);
  // En escritorio cada sección muestra su título, no solo la activa (como en
  // el resto de menús de secciones); en móvil, solo iconos.
  assert.match(
    listsPage,
    /<Icon className="h-4 w-4 shrink-0" \/>[\s\S]{0,120}?<span className="hidden[^"]*lg:inline[^"]*">\s*{label}\s*<\/span>/,
  );
  assert.doesNotMatch(listsPage, /active && \(\s*<span className="hidden[^"]*lg:inline/);
});

test("el selector de fuente está junto al buscador (en móvil, entre el buscador y el menú) y ya no existe el filtro FUENTE", () => {
  const mobileToolbar = listsPage.slice(
    listsPage.indexOf("{/* Mobile: search + toggle */}"),
    listsPage.indexOf("{/* Mobile: collapsible filters */}"),
  );
  const desktopToolbar = listsPage.slice(
    listsPage.indexOf("{/* Desktop */}"),
    listsPage.indexOf("<AnimatePresence>", listsPage.indexOf("{/* Desktop */}")),
  );

  assert.match(mobileToolbar, /<ListsSourceSelector/);
  assert.match(desktopToolbar, /<ListsSourceSelector/);
  // Móvil: buscador, secciones y, a la derecha, el botón del desplegable.
  assert.ok(
    mobileToolbar.indexOf("<Search") <
      mobileToolbar.indexOf("<ListsSourceSelector"),
  );
  assert.ok(
    mobileToolbar.indexOf("<ListsSourceSelector") <
      mobileToolbar.indexOf("<SlidersHorizontal"),
  );
  assert.ok(
    desktopToolbar.indexOf("<ListsSourceSelector") <
      desktopToolbar.indexOf("<Search"),
  );
  assert.doesNotMatch(listsPage, /label="Fuente"/);
});
