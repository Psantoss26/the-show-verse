import "../testing/registerPathAlias.mjs";
import assert from "node:assert/strict";
import test from "node:test";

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
