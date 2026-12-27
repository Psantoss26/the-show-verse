import { test } from "node:test";
import assert from "node:assert/strict";
import { createLetterboxdFilmReader, parseLetterboxdTmdb } from "./filmPage.js";

const page = (body, { status = 200, url = "https://letterboxd.com/film/paprika-2006/" } = {}) => {
  const res = new Response(`<html><head></head>${body}<p>resto</p></html>`, { status });
  Object.defineProperty(res, "url", { value: url });
  return res;
};
const PAPRIKA = '<body class="film" data-tmdb-type="movie" data-tmdb-id="4977">';

test("lee el id de TMDb del <body>", () => {
  assert.deepEqual(parseLetterboxdTmdb(PAPRIKA), { tmdbId: 4977, mediaType: "movie" });
  assert.deepEqual(parseLetterboxdTmdb('<body data-tmdb-id="12" data-tmdb-type="tv">'), { tmdbId: 12, mediaType: "tv" });
  assert.equal(parseLetterboxdTmdb('<body data-tmdb-type="movie" data-tmdb-id="">'), null);
  assert.equal(parseLetterboxdTmdb('<body><a data-tmdb-type="movie" data-tmdb-id="5">'), null);
});

test("abre la ficha una sola vez y descarta lo que no es una ficha", async () => {
  let calls = 0;
  const read = createLetterboxdFilmReader({ fetchPage: async () => { calls += 1; return page(PAPRIKA); } });
  assert.deepEqual(await read("https://boxd.it/23wW"), { tmdbId: 4977, mediaType: "movie" });
  await read("https://boxd.it/23wW");
  assert.equal(await read("https://evil.test/x"), null);
  assert.equal(calls, 1);

  const entry = createLetterboxdFilmReader({ fetchPage: async () => page(PAPRIKA, { url: "https://letterboxd.com/ana/film/paprika-2006/" }) });
  assert.equal(await entry("https://boxd.it/abc"), null);
  const gone = createLetterboxdFilmReader({ fetchPage: async () => page("", { status: 404 }) });
  assert.equal(await gone("https://boxd.it/abc"), null);
});

test("si Letterboxd bloquea o no responde, deja de insistir un rato", async () => {
  for (const [fail, expected] of [
    [async () => page("", { status: 403 }), 1],
    [async () => { throw new Error("timeout"); }, 3],
    [async () => page("", { status: 503 }), 3],
  ]) {
    let calls = 0;
    let time = 0;
    const read = createLetterboxdFilmReader({ fetchPage: () => { calls += 1; return fail(); }, now: () => time });
    for (let index = 0; index < 6; index += 1) await assert.rejects(read(`https://boxd.it/a${index}`));
    assert.equal(calls, expected);
    time = 6 * 60 * 1000;
    await assert.rejects(read("https://boxd.it/a9"));
    assert.equal(calls, expected + 1);
  }
});

test("como mucho cuatro fichas a la vez", async () => {
  let active = 0;
  let peak = 0;
  const read = createLetterboxdFilmReader({
    fetchPage: async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((done) => setTimeout(done, 5));
      active -= 1;
      return page(PAPRIKA);
    },
  });
  const found = await Promise.all(Array.from({ length: 12 }, (_, index) => read(`https://boxd.it/c${index}`)));
  assert.equal(found.filter(Boolean).length, 12);
  assert.equal(peak, 4);
});
