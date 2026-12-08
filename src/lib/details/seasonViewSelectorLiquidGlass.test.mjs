import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Hasta 2026-10-29 la temporada tenía un selector de vistas (Lista / Rejilla)
// con el cristal de las secciones. Se quitó: hay UNA sola vista, un episodio
// por fila con <EpisodeCard>. Lo que se comprueba es que el selector no vuelva
// a medias (sin cristal, con bordes) por una restauración parcial.
test("la temporada tiene una sola vista de episodios, sin selector", async () => {
  const source = await readFile(
    new URL("../../components/details/SeasonDetailsClient.jsx", import.meta.url),
    "utf8",
  );

  assert.doesNotMatch(source, /aria-label="Modo de vista de episodios"/);
  assert.match(source, /<EpisodeCard\b/);
});
