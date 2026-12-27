import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Historial y Continuar viendo son dos pestañas de la misma sección: su
// cabecera tiene que medir lo mismo o el contenido salta al cambiar.
const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");
const PAGES = ["history/HistoryClient", "continue-watching/ContinueWatchingClient"];

test("Historial y Continuar viendo comparten las medidas de la cabecera", async () => {
  for (const page of PAGES) {
    const source = await read(`../../app/${page}.jsx`);
    for (const name of ["HEADER_CONTAINER", "HEADER_LAYOUT", "HEADER_STATS", "HEADER_STAT_CARD"]) {
      assert.ok(source.includes(`\${${name}}`) || source.includes(`{${name}}`), `${page}: ${name}`);
    }
  }
});

test("sus tarjetas ajustan la etiqueta a una línea", async () => {
  for (const page of PAGES) {
    const source = await read(`../../app/${page}.jsx`);
    assert.match(source, /<PageStatCard \{\.\.\.props\} animateChanges fit className=\{HEADER_STAT_CARD\} \/>/, page);
  }
});

test("la cabecera cambia de disposición por el ancho de la página, no por el de la ventana ni por el del título", async () => {
  const { HEADER_CONTAINER, HEADER_LAYOUT, HEADER_STATS } = await import("./historySectionsHeader.js");
  assert.match(HEADER_CONTAINER, /@container\/history-header/);
  for (const classes of [HEADER_LAYOUT, HEADER_STATS]) {
    assert.match(classes, /@min-\[70rem\]\/history-header:/);
    assert.doesNotMatch(classes, /(^|\s)(lg|xl):|flex-wrap/);
  }
});
