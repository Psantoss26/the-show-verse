import "../testing/registerPathAlias.mjs";
import assert from "node:assert/strict";
import test from "node:test";

process.env.NEXT_PUBLIC_TMDB_API_KEY ||= "test";
const { fetchTitleVideos, loadSeasonVideos, loadTitleVideos } = await import("./titleVideos.js");
const { fetchBestTrailer } = await import("../dashboard/media.js");

const video = (key, lang, type = "Trailer", site = "YouTube") => ({ key, site, type, iso_639_1: lang });
const keys = (videos) => videos.map((v) => v.key);

// Imita a TMDb: sin `include_video_language` solo da los del idioma pedido, y
// de la lista solo atiende los cinco primeros.
function stubTmdb(videos) {
  const asked = [];
  globalThis.fetch = async (url) => {
    const params = new URL(url).searchParams;
    const include = params.get("include_video_language");
    if (include) asked.push(include);
    const langs = include ? include.split(",").slice(0, 5) : [params.get("language").slice(0, 2)];
    return Response.json({ results: videos.filter((v) => langs.includes(v.iso_639_1)) });
  };
  return asked;
}

test("con vídeos en el idioma del usuario o en inglés no se piden otros idiomas", async () => {
  const asked = stubTmdb([video("es", "es"), video("en", "en"), video("ja", "ja")]);
  assert.deepEqual(keys(await fetchTitleVideos("tv", 1, { originalLanguage: "ja" })), ["en", "es"]);
  assert.deepEqual(asked, []);
});

test("los vídeos que ya trae la ficha bastan para no pedir otros idiomas", async () => {
  const asked = stubTmdb([video("ja", "ja")]);
  const initialVideos = [video("inicial", null)];
  assert.deepEqual(keys(await fetchTitleVideos("tv", 1, { originalLanguage: "ja", initialVideos })), ["inicial"]);
  assert.deepEqual(asked, []);
});

test("sin ellos salen los del idioma original, con el tráiler primero", async () => {
  const asked = stubTmdb([video("clip", "ja", "Clip"), video("pv", "ja"), video("fr", "fr")]);
  assert.deepEqual(keys(await fetchTitleVideos("tv", 75214, { originalLanguage: "ja" })), ["pv", "clip"]);
  assert.deepEqual(asked, ["ja"]);
});

test("sin vídeos en el idioma original se buscan en los demás, de cinco en cinco", async () => {
  for (const lang of ["ja", "tr", "uk", "cn"]) {
    const asked = stubTmdb([video("otro", lang)]);
    assert.deepEqual(keys(await fetchTitleVideos("movie", 1, { originalLanguage: "en" })), ["otro"], lang);
    assert.ok(asked.every((list) => list.split(",").length <= 5));
  }
});

test("un vídeo que no se puede reproducir no cuenta como vídeo encontrado", async () => {
  stubTmdb([video("raro", "en", "Trailer", "Otro"), video("ja", "ja")]);
  assert.deepEqual(keys(await fetchTitleVideos("tv", 1, { originalLanguage: "ja" })), ["ja"]);
});

test("sin vídeos en ningún idioma la lista queda vacía", async () => {
  stubTmdb([]);
  assert.deepEqual(await fetchTitleVideos("tv", 1, { originalLanguage: "ja" }), []);
});

test("la vista previa, la temporada y «Ver tráiler» también usan otros idiomas", async () => {
  stubTmdb([video("ja", "ja")]);
  assert.deepEqual(keys(await loadTitleVideos("tv", 2)), ["ja"]);
  assert.deepEqual(keys(await loadSeasonVideos(2, 1)), ["ja"]);
  assert.equal((await fetchBestTrailer(2, "tv"))?.key, "ja");
});

// TMDb responde con un error que no se reintenta.
function stubTmdbDown() {
  const state = { requests: 0 };
  globalThis.fetch = async () => {
    state.requests += 1;
    return Response.json({}, { status: 403 });
  };
  return state;
}

test("si TMDb falla no se insiste con los demás idiomas", async () => {
  const state = stubTmdbDown();
  assert.deepEqual(await fetchTitleVideos("tv", 1, { originalLanguage: "ja" }), []);
  assert.equal(state.requests, 2);
});

test("un fallo al pedir los vídeos de una temporada no se memoriza", async () => {
  const state = stubTmdbDown();
  assert.deepEqual(await loadSeasonVideos(3, 1, "ja"), []);
  assert.equal(state.requests, 1);
  stubTmdb([video("ja", "ja")]);
  assert.deepEqual(keys(await loadSeasonVideos(3, 1, "ja")), ["ja"]);
});

test("si solo fallan los otros idiomas tampoco se memoriza la temporada vacía", async () => {
  globalThis.fetch = async (url) =>
    new URL(url).searchParams.get("include_video_language") === "es,en,null"
      ? Response.json({ results: [] })
      : Response.json({}, { status: 403 });
  assert.deepEqual(await loadSeasonVideos(4, 1, "ja"), []);
  stubTmdb([video("ja", "ja")]);
  assert.deepEqual(keys(await loadSeasonVideos(4, 1, "ja")), ["ja"]);
});

test("una temporada sin vídeos en ningún idioma sí se memoriza", async () => {
  stubTmdb([]);
  assert.deepEqual(await loadSeasonVideos(5, 1, "ja"), []);
  const state = stubTmdbDown();
  assert.deepEqual(await loadSeasonVideos(5, 1, "ja"), []);
  assert.equal(state.requests, 0);
});

test("la temporada admite el idioma original como promesa", async () => {
  const asked = stubTmdb([video("fr", "fr"), video("ja", "ja")]);
  assert.deepEqual(keys(await loadSeasonVideos(6, 1, Promise.resolve("ja"))), ["ja"]);
  assert.deepEqual(asked, ["es,en,null", "ja"]);
});

test("«Ver tráiler» sin inglés: primero el idioma del usuario y luego el original", async () => {
  stubTmdb([video("fr", "fr"), video("ja", "ja"), video("es", "es")]);
  assert.equal((await fetchBestTrailer(7, "tv", "ja"))?.key, "es");
  stubTmdb([video("fr", "fr"), video("ja", "ja")]);
  assert.equal((await fetchBestTrailer(7, "tv", "fr"))?.key, "fr");
  assert.equal((await fetchBestTrailer(7, "tv", "ja"))?.key, "ja");
});
