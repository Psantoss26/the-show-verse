import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../../components/${path}`, import.meta.url), "utf8");

test("releer Trakt en la ficha rápida no pone en carga visionado ni puntuación", async () => {
  const source = await read("dashboard/DetailModal.jsx");
  const refresh = source.match(/const refreshTraktStatus = async[\s\S]*?\n  \};/)?.[0];
  assert.ok(refresh);
  assert.doesNotMatch(refresh, /setTraktStatusLoading\(true\)/);
});

test("abrir el historial en la ficha completa relee el estado en segundo plano", async () => {
  const source = await read("details/hooks/useTraktStatusSync.js");
  const effect = source.match(/if \(!traktWatchedOpen\) return;[\s\S]*?\}, \[/)?.[0];
  assert.ok(effect);
  assert.match(effect, /loadTraktMovieWatched\(\{ background: true, force: true \}\)/);
  assert.match(effect, /reloadTraktStatus\(\{ background: true, force: true \}\)/);
});

test("el botón de visionado no cambia de aspecto mientras se guarda", async () => {
  const source = await read("trakt/TraktWatchedControl.jsx");
  assert.match(source, /const disabled = !!loading;/);
  assert.match(source, /if \(!busy\) onOpen\?\.\(event\)/);
});

test("guardar un visionado en la ficha completa no pone en carga la puntuación", async () => {
  const source = await read("details/DetailsClient.jsx");
  const rate = source.match(/rate=\{\{[\s\S]*?onRate: handleUnifiedRate/)?.[0];
  assert.ok(rate);
  assert.doesNotMatch(rate, /!!traktBusy/);
});
