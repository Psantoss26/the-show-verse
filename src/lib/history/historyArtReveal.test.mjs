import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

// Al volver de una ficha, <Activity> repite los efectos de la página del
// Historial. Si Poster/Backdrop vaciaban su ruta al repetirse, todas las
// tarjetas pintaban un fotograma su icono de reserva (parpadeo en la APK).
const sourceUrl = new URL("../../app/history/HistoryClient.jsx", import.meta.url);

async function artSource(name, nextName) {
  const source = await readFile(sourceUrl, "utf8");
  const start = source.indexOf(`function ${name}(`);
  const end = source.indexOf(`function ${nextName}`, start);
  assert.ok(start >= 0 && end > start, `No se encontró ${name}`);
  return source.slice(start, end);
}

for (const [name, nextName] of [
  ["Poster", "HistoryArtImage"],
  ["Backdrop", "historyFlipKey"],
]) {
  test(`${name} del Historial no vacía la imagen al repetirse su efecto para el mismo título`, async () => {
    const source = await artSource(name, nextName);
    assert.doesNotMatch(source, /set(Poster|Backdrop)Path\(null\)/);
    // La ruta guardada va con su título: solo se enseña si es el de la tarjeta.
    assert.match(source, /artKey/);
  });
}
