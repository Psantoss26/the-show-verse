import "../../../../lib/testing/registerPathAlias.mjs";
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import test from "node:test";

// Lo que Next pone en el proceso y `unstable_cache` necesita.
globalThis.AsyncLocalStorage ??= AsyncLocalStorage;
// `unstable_cache` fuera de Next: una caché que nunca acierta.
globalThis.__incrementalCache = {
  generateSimpleCacheKey: async (key) => key,
  get: async () => null,
  set: async () => {},
};
process.env.NEXT_PUBLIC_TMDB_API_KEY = "test";

// TMDb de mentira: textos según `language`, y las portadas de todos los idiomas.
const asked = [];
globalThis.fetch = async (input) => {
  const url = new URL(input);
  asked.push(url);
  const lang = url.searchParams.get("language");
  const path = url.pathname.replace("/3", "");
  if (path === "/search/collection") return Response.json({ results: [{ id: 10 }] });
  if (path.startsWith("/collection/")) {
    const id = Number(path.split("/").pop());
    return Response.json({ id, name: `Saga ${lang}`, parts: [{ id: id * 10, title: `Título ${lang}`, release_date: "2000-01-01" }] });
  }
  if (path.endsWith("/images")) {
    const poster = (iso) => ({ iso_639_1: iso, file_path: `/${iso}.jpg`, width: 1000, height: 1500, vote_average: 5, vote_count: 5 });
    return Response.json({ posters: [poster("en"), poster("es")], backdrops: [] });
  }
  return Response.json({ original_language: "en" });
};

const featured = await import("./featured/route.js");
const search = await import("./search/route.js");
const collectionRoute = await import("../collection/route.js");
const { resolveArtworkPicks } = await import("../../../../lib/tmdb/artworkPicks.server.js");

async function firstFeatured(query = "") {
  const res = await featured.GET(new Request(`http://x/api/tmdb/collections/featured?v=6${query}`));
  const [collection] = (await res.json()).collections;
  return { name: collection.name, title: collection.previewItems[0].title, poster: collection.previewItems[0]._listPreviewPoster };
}

test("las colecciones destacadas siguen el idioma de la URL, sin mezclarse", async () => {
  const [plain, spanish, english, mixed] = await Promise.all([
    firstFeatured(),
    firstFeatured("&lang=es&art=en"),
    firstFeatured("&lang=en&art=en"),
    firstFeatured("&lang=en&art=es"),
  ]);
  assert.deepEqual(plain, { name: "Saga en-US", title: "Título en-US", poster: "/en.jpg" });
  assert.deepEqual(spanish, { name: "Saga es-ES", title: "Título es-ES", poster: "/en.jpg" });
  assert.deepEqual(english, { name: "Saga en-US", title: "Título en-US", poster: "/en.jpg" });
  assert.deepEqual(mixed, { name: "Saga en-US", title: "Título en-US", poster: "/es.jpg" });
});

test("el buscador de colecciones sigue el idioma de la URL", async () => {
  const name = async (query) =>
    (await (await search.GET(new Request(`http://x/api/tmdb/collections/search?query=saga${query}`))).json()).collections[0].name;
  assert.equal(await name(""), "Saga en-US");
  assert.equal(await name("&lang=es"), "Saga es-ES");
  assert.equal(await name("&lang=en"), "Saga en-US");
});

test("la ficha de una colección sigue el idioma de la URL", async () => {
  const load = async (query) =>
    (await collectionRoute.GET(new Request(`http://x/api/tmdb/collection?id=10&lite=1${query}`))).json();
  assert.equal((await load("&lang=es")).items[0].title, "Título es-ES");
  assert.equal((await load("")).items[0].title, "Título en-US");
  const english = await load("&lang=en");
  assert.equal(english.items[0].title, "Título en-US");
  assert.equal(english.collection.name, "Saga en-US");
});

test("cambiar el idioma de las portadas no pide nada nuevo a TMDb", async () => {
  const urlsFor = async (art) => {
    asked.length = 0;
    const picks = await resolveArtworkPicks("movie:999", { art });
    return { poster: picks.poster, urls: asked.map(String).sort() };
  };
  const spanish = await urlsFor("es");
  const english = await urlsFor("en");
  assert.equal(spanish.poster, "/es.jpg");
  assert.equal(english.poster, "/en.jpg");
  // Las mismas URLs: Next las sirve de su caché de un día.
  assert.equal(spanish.urls.length, 2);
  assert.deepEqual(english.urls, spanish.urls);
  // Y volver al anterior no llega ni a mirarla.
  assert.deepEqual((await urlsFor("es")).urls, []);
});
