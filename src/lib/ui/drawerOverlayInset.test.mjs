import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

// Al cerrar un episodio abierto desde el modal de agrupación, el fondo opaco del
// modal esperaba a que el panel se desmontara para volver a ocupar la ventana:
// dejaba un hueco del ancho del panel (medido: 498 px).
test("los paneles sueltan su ancho al EMPEZAR a salir, no al desmontarse", () => {
  assert.match(read("../../components/dashboard/DetailModal.jsx"), /useDrawerWidthVar\(isRightPlacement, panelWidth, isPresent\)/);
  assert.match(read("../../components/dashboard/SubrouteDetailsPanel.jsx"), /useDrawerWidthVar\(right, panelWidth, isPresent\)/);
});

test("los modales de episodios agrupados siguen el reloj del panel", () => {
  for (const path of ["../../components/social/GroupedEpisodesModal.jsx", "../../app/history/HistoryClient.jsx"]) {
    const src = read(path);
    assert.match(src, /useDrawerOverlayInset\(\)/);
    assert.match(src, /ref=\{drawerInset\.ref\}/);
    assert.match(src, /style=\{drawerInset\.style\}/);
    assert.match(src, /transition-\[right\][^"`]*motion-reduce:transition-none/);
  }
  const hook = read("./useDrawerOverlayInset.js");
  assert.match(hook, /syncTransitionsWithPanel\(\s*\[ref\.current\],\s*\["right"\]/);
  assert.match(hook, /SHEET_ENTER/);
  assert.match(hook, /SHEET_EXIT/);
});
