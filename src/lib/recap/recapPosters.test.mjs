import assert from "node:assert/strict";
import test from "node:test";

import { localizeRecapPosters } from "./recapPosters.js";

const sample = () => ({
  shows: { top: [{ key: "tv:1", posterPath: "/es1.jpg", textlessPosterPath: "/neutro.jpg" }] },
  movies: { top: [{ key: "movie:2", posterPath: "/es2.jpg" }] },
  genres: { top: [{ key: "drama", covers: [{ key: "tv:1", posterPath: "/es1.jpg" }] }] },
  posterWall: [{ key: "movie:9", posterPath: "/es9.jpg", textlessPosterPath: "/n9.jpg" }],
});

test("cada póster pasa al del idioma del usuario, pidiendo cada título una vez", async () => {
  const asked = [];
  const recap = await localizeRecapPosters(sample(), async (key) => {
    asked.push(key);
    return { poster: `/en-${key}.jpg` };
  });
  assert.deepEqual(asked.sort(), ["movie:2", "tv:1"]);
  assert.equal(recap.shows.top[0].posterPath, "/en-tv:1.jpg");
  assert.equal(recap.shows.top[0].textlessPosterPath, "/neutro.jpg");
  assert.equal(recap.movies.top[0].posterPath, "/en-movie:2.jpg");
  assert.equal(recap.genres.top[0].covers[0].posterPath, "/en-tv:1.jpg");
});

test("sin elección, con fallo o si TMDb tarda, se queda el póster que había", async () => {
  for (const resolve of [async () => null, async () => { throw new Error("x"); }, () => new Promise(() => {})]) {
    const recap = await localizeRecapPosters(sample(), resolve, { maxWaitMs: 20 });
    assert.equal(recap.shows.top[0].posterPath, "/es1.jpg");
  }
});

test("un resumen vacío o un error no fallan", async () => {
  assert.equal(await localizeRecapPosters(null, async () => null), null);
  assert.deepEqual(await localizeRecapPosters({ empty: true }, async () => null), { empty: true });
});
