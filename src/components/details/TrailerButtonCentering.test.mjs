import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

// El Play del botón «Ver tráiler» se centra con flex (icono + texto en un
// grupo con gap), nunca con márgenes sueltos del icono.
test("la píldora de tráiler agrupa icono y texto con flex y gap", async () => {
  const src = await read("./DetailActionsRow.jsx");
  assert.match(src, /inline-flex items-center justify-center gap-2/);
  assert.match(src, /<Play className=\{`shrink-0 fill-current \$\{PLAY_ICON_OPTICAL_CLASS\} \$\{trailerIconSize\}`\} \/>/);
});

for (const file of [
  "./SubrouteDetailsActionRow.jsx",
  "../../app/movies/MoviesPageClient.jsx",
  "../../app/series/SeriesPageClient.jsx",
]) {
  test(`${file}: el Play del tráiler no lleva margen suelto`, async () => {
    const src = await read(file);
    assert.doesNotMatch(src, /<Play className="[^"]*\bml-/);
    assert.doesNotMatch(src, /<Play className=\{`[^`]*\bml-/);
  });
}
