import "../../../../../lib/testing/registerPathAlias.mjs";
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import test from "node:test";

// Lo que Next pone en el proceso y `unstable_cache` necesita. Apunta lo guardado.
globalThis.AsyncLocalStorage ??= AsyncLocalStorage;
const saved = [];
globalThis.__incrementalCache = {
  generateSimpleCacheKey: async (key) => key,
  get: async () => null,
  set: async (key) => {
    saved.push(String(key));
  },
};
process.env.NEXT_PUBLIC_TMDB_API_KEY = "test";

const { FEATURED_COLLECTION_IDS } = await import("../../../../../lib/tmdb/featuredCollections.js");
const [brokenId] = FEATURED_COLLECTION_IDS;
let brokenStatus = 404;

globalThis.fetch = async (input) => {
  const path = new URL(input).pathname.replace("/3", "");
  if (path === `/collection/${brokenId}`) {
    return Response.json({ status_message: "fallo" }, { status: brokenStatus });
  }
  if (path.startsWith("/collection/")) {
    const id = Number(path.split("/").pop());
    return Response.json({ id, name: `Saga ${id}`, parts: [{ id: id * 10, title: "Título" }] });
  }
  if (path.endsWith("/images")) return Response.json({ posters: [], backdrops: [] });
  return Response.json({ original_language: "en" });
};

const { GET } = await import("./route.js");

async function load() {
  saved.length = 0;
  const res = await GET(new Request("http://x/api/tmdb/collections/featured?v=6"));
  const { collections } = await res.json();
  return {
    count: collections.length,
    cacheControl: res.headers.get("Cache-Control"),
    catalogSaved: saved.some((key) => key.includes("featured-collections-summary")),
  };
}

test("una colección borrada de TMDb (404) no impide guardar el catálogo", async () => {
  brokenStatus = 404;
  const { count, cacheControl, catalogSaved } = await load();
  assert.equal(count, FEATURED_COLLECTION_IDS.length - 1);
  assert.match(cacheControl, /^public/);
  assert.equal(catalogSaved, true);
});

test("un fallo pasajero de TMDb responde lo que hay, sin guardarlo", async () => {
  brokenStatus = 503;
  const { count, cacheControl, catalogSaved } = await load();
  assert.equal(count, FEATURED_COLLECTION_IDS.length - 1);
  assert.equal(cacheControl, "no-store");
  assert.equal(catalogSaved, false);
});
