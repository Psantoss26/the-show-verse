import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { GROUP_STICKY_TOP_CLASS } from "./groupStickyTop.js";

test("la cabecera fijada queda bajo la barra de búsqueda desde sm, con el hueco de la barra de estado", () => {
  assert.match(GROUP_STICKY_TOP_CLASS, /sm:top-\[calc\(5rem\+var\(--sv-safe-top,0px\)\+56px\)\]/);
  assert.doesNotMatch(GROUP_STICKY_TOP_CLASS, /\b(sm|lg):top-\[\d+px\]/);
});

test("Favoritos, Pendientes y Biblioteca usan el mismo punto de acople", () => {
  for (const file of [
    "src/app/favorites/FavoritesClient.jsx",
    "src/app/watchlist/WatchlistClient.jsx",
    "src/app/biblioteca/BibliotecaClient.jsx",
  ]) {
    const src = fs.readFileSync(new URL(`../../../${file}`, import.meta.url), "utf8");
    assert.ok(src.includes("${GROUP_STICKY_TOP_CLASS}"), file);
    assert.doesNotMatch(src, /sm:top-\[108px\]|lg:top-\[136px\]|sm:top-\[232px\]/, file);
  }
});
