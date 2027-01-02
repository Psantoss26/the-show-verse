import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

// Como en la ficha: mientras se lee el estado el botón va en `pending` (guarda
// el toque), y nunca se da por leído lo que ha fallado.
test("personas, colecciones y listas pasan el estado del corazón sin remontarlo", async () => {
  for (const path of ["../person/ActorDetails.jsx", "./CollectionDetailsClient.jsx", "./TraktListDetailsClient.jsx"]) {
    const source = await read(path);
    assert.match(source, /likeState=\{likeButtonState\(/, path);
    assert.doesNotMatch(source, /key=\{[\w.]*[rR]eady \? ["']ready["'] : ["']pending["']\}/, path);
  }
  const button = await read("../community/ListLikeButton.jsx");
  assert.match(button, /pending=\{reading\}/);
});

test("«Tu progreso» espera en pending, no desactivado", async () => {
  assert.match(await read("./ListProgressAction.jsx"), /pending=\{reading\}/);
  assert.match(await read("../person/ActorDetails.jsx"), /pending=\{progressPending\}/);
});

test("los estados que fallan se reintentan", async () => {
  for (const path of [
    "../../hooks/useTmdbLike.js",
    "../social/useViewerTitleStates.js",
    "./TraktListDetailsClient.jsx",
    "../person/ActorDetails.jsx",
  ]) {
    assert.match(await read(path), /loadWithRetry\(/, path);
  }
});

test("«Tu progreso» traduce «lista» cuando la página no pasa otro nombre", async () => {
  const source = await read("./ListProgressAction.jsx");
  assert.doesNotMatch(source, /noun = "lista"/);
  assert.match(source, /noun \?\? t\("lista"\)/);
});
