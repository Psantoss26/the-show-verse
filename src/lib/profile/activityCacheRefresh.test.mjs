import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("Las secciones guardadas se revalidan al volver al perfil", async () => {
  const source = await readFile(
    new URL("../../app/u/[username]/ProfileSection.jsx", import.meta.url),
    "utf8",
  );

  // Tramo entre pintar la copia guardada y pedir la página: ninguna sección
  // puede salirse antes de la petición.
  const start = source.indexOf("setItems(cachedSection.items);");
  const end = source.indexOf("`/api/users/${encodeURIComponent(username)}/${section}?", start);
  assert.ok(start >= 0 && end > start);
  const beforeFetch = source.slice(start, end);
  const earlyExit = beforeFetch.slice(0, beforeFetch.indexOf("(async () => {"));
  assert.ok(earlyExit.includes("if (!cachedSection)"));
  assert.doesNotMatch(earlyExit, /\breturn\b/);
});
