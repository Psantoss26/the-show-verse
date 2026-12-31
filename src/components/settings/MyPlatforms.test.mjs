import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("el selector deja quitar todas, guarda en la cuenta y dice si falla", async () => {
  const source = await read("./MyPlatformsModal.jsx");
  assert.match(source, /saveUiSettings\(\{ streamingPlatforms: /);
  assert.match(source, /role="alert"/);
  assert.match(source, /useServerOnline\(\)/);
  // Elegir ninguna es válido: el botón no depende de cuántas haya marcadas.
  assert.doesNotMatch(source, /disabled=\{[^}]*draft\.(size|length)/);
});

test("Ajustes abre el selector de mis plataformas", async () => {
  const source = await read("../../app/profile/settings/ProfileSettingsClient.jsx");
  assert.match(source, /<MyPlatformsModal/);
});
