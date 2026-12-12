import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// Con escala de pantalla fraccionaria (125 %, 150 %) el canto inferior de la
// tarjeta ampliada cae a medio píxel y queda semitransparente. La capa .shadow,
// justo debajo con la misma caja, debe ser opaca para que una tarjeta clara
// vecina no asome como una línea en el borde.
test("la capa de sombra de HoverExpandCard tiene fondo opaco bajo la tarjeta", async () => {
  const css = await readFile(new URL("./HoverExpandCard.module.css", import.meta.url), "utf8");
  const block = css.match(/^\.shadow\s*\{([^}]*)\}/m);
  assert.ok(block, "no se encontró la regla .shadow");
  assert.match(block[1], /background-color:\s*#000\s*;/, ".shadow necesita background-color: #000");
  assert.match(block[1], /inset:\s*0\s*;/, ".shadow debe cubrir la misma caja que la tarjeta");
});
