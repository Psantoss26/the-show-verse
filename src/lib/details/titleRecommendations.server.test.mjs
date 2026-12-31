import "../testing/registerPathAlias.mjs";
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import test from "node:test";

// Lo que Next pone en el proceso y `unstable_cache` necesita.
globalThis.AsyncLocalStorage ??= AsyncLocalStorage;

test("las recomendaciones se piden a TMDb en el idioma indicado", async () => {
  delete process.env.TRAKT_CLIENT_ID;
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(new URL(url).searchParams.get("language"));
    return Response.json({ results: [] });
  };
  const { fetchTitleRecommendations } = await import("./titleRecommendations.server.js");

  await fetchTitleRecommendations("movie", 603);
  assert.deepEqual([...new Set(asked)], ["es-ES"]);

  asked.length = 0;
  await fetchTitleRecommendations("movie", 603, { tmdb: "en-US" });
  assert.deepEqual([...new Set(asked)], ["en-US"]);
});

test("los relacionados se piden a TMDb de pocos en pocos y se reintentan si frena", async () => {
  process.env.TRAKT_CLIENT_ID = "test";
  // `unstable_cache` fuera de Next: una caché que nunca acierta.
  globalThis.__incrementalCache = {
    generateSimpleCacheKey: async (key) => key,
    get: async () => null,
    set: async () => {},
  };
  let active = 0;
  let peak = 0;
  const attempts = new Map();
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    if (url.hostname === "api.trakt.tv") {
      if (url.pathname.endsWith("/related")) {
        return Response.json(Array.from({ length: 30 }, (_, i) => ({ ids: { tmdb: 1000 + i } })));
      }
      return Response.json([{ type: "movie", movie: { ids: { trakt: 1, slug: "x", tmdb: 604 } } }]);
    }
    if (url.pathname.endsWith("/recommendations")) return Response.json({ results: [] });
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active -= 1;
    const count = (attempts.get(url.pathname) || 0) + 1;
    attempts.set(url.pathname, count);
    if (url.pathname.endsWith("/1003") && count === 1) {
      return new Response("", { status: 429, headers: { "retry-after": "0" } });
    }
    const id = Number(url.pathname.split("/").pop());
    return Response.json({ id, title: `T${id}`, poster_path: "/p.jpg", vote_average: 8, vote_count: 5000, genres: [] });
  };
  const { fetchTitleRecommendations } = await import("./titleRecommendations.server.js");
  await fetchTitleRecommendations("movie", 604);

  assert.equal(attempts.size, 30);
  assert.ok(peak <= 8, `hubo ${peak} peticiones a la vez`);
  assert.equal(attempts.get("/3/movie/1003"), 2);
});
