import "../testing/registerPathAlias.mjs";
import assert from "node:assert/strict";
import test from "node:test";

process.env.NEXT_PUBLIC_TMDB_API_KEY = "test";
const { fetchBestWatchingBackdrop, fetchBestWatchingPoster } = await import("./media.js");

// Continuar viendo pedía el /images de TMDb de cada tarjeta (24 en la primera
// visita) antes de poder pintar ninguna portada.
test("las portadas de lo que está a medias se piden al servidor en un solo lote", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push(String(url));
    const { items } = JSON.parse(init.body);
    const artwork = Object.fromEntries(
      items.map((key) => [key, { poster: `/p-${key}.jpg`, dashboardBackdrop: `/b-${key}.jpg` }]),
    );
    return new Response(JSON.stringify({ artwork }));
  });
  const got = await Promise.all([
    fetchBestWatchingPoster(1, "tv"),
    fetchBestWatchingPoster(2, "movie"),
    fetchBestWatchingBackdrop(1, "tv"),
  ]);
  assert.deepEqual(got, ["/p-tv:1.jpg", "/p-movie:2.jpg", "/b-tv:1.jpg"]);
  assert.deepEqual(calls, ["/api/tmdb/artwork"]);
});
