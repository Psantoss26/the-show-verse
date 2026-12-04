import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const personalListDetailsPath = new URL(
  "../../app/lists/[listId]/page.jsx",
  import.meta.url,
);

test("Mis listas declara los datos para el layout de detalles compartido", async () => {
  const source = await readFile(personalListDetailsPath, "utf8");
  const start = source.indexOf("<UnifiedListDetailsLayout");
  assert.ok(start >= 0, "no se localiza <UnifiedListDetailsLayout>");
  // Hasta el cierre de la etiqueta de apertura (`>` solo en su línea).
  const layout = source.slice(start, source.indexOf("\n            >", start));

  // El layout ya no recibe metaItems/detailCards/productionCards/infoTabsKey:
  // las pestañas de información salen de `description`, y el marcador de
  // `scoreboardStats` + `scoreboardRatings`.
  assert.match(layout, /description=/);
  assert.match(layout, /scoreboardStats=/);
  assert.match(layout, /scoreboardRatings=/);
  assert.match(layout, /posterItems=/);
  // Desde 2026-12-03 las listas no llevan botón de retroceder.
  assert.doesNotMatch(layout, /backHref=/);
});
