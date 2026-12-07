import assert from "node:assert/strict";
import test from "node:test";

import {
  STREAMING_CACHE_TTL,
  STREAMING_CINEMA_CACHE_TTL,
  freshCacheEntry,
  plexCacheKey,
  plexQuery,
  plexUrlFromResponse,
  streamingCacheKey,
  streamingQuery,
  streamingTtlFor,
  withPlexProvider,
} from "./streamingAvailability.js";

test("claves de caché de plataformas y Plex", () => {
  assert.equal(streamingCacheKey("tv", 1396), "streaming:v3:tv:1396");
  assert.equal(plexCacheKey("movie", 693134), "plex-v13:movie:693134");
});

test("caché: caduca según su TTL, más corto con cines", () => {
  const now = 1_000_000_000;
  const streaming = { providers: [], timestamp: now - STREAMING_CINEMA_CACHE_TTL - 1 };
  assert.equal(freshCacheEntry(streaming, streamingTtlFor, now), streaming);
  const withCinema = { ...streaming, cinema: { chains: [] } };
  assert.equal(freshCacheEntry(withCinema, streamingTtlFor, now), null);
  assert.equal(
    freshCacheEntry({ timestamp: now - STREAMING_CACHE_TTL }, STREAMING_CACHE_TTL, now),
    null,
  );
  assert.equal(freshCacheEntry(null, STREAMING_CACHE_TTL, now), null);
  // Sin fecha no vale.
  assert.equal(freshCacheEntry({ providers: [] }, STREAMING_CACHE_TTL, now), null);
});

test("parámetros de /api/streaming y /api/plex", () => {
  const base = { title: "Breaking Bad", endpointType: "tv", id: 1396 };
  assert.equal(
    streamingQuery({ ...base, yearIso: "2008", imdbId: "tt0903747" }).toString(),
    "title=Breaking+Bad&type=tv&year=2008&imdbId=tt0903747&tmdbId=1396",
  );
  assert.equal(streamingQuery({ ...base, yearIso: "" }).toString(), "title=Breaking+Bad&type=tv&tmdbId=1396");
  assert.equal(
    plexQuery({ ...base, yearIso: "2008", imdbId: "tt0903747" }).toString(),
    "title=Breaking+Bad&type=tv&tmdbId=1396&year=2008&imdbId=tt0903747",
  );
});

test("enlaces de Plex de la respuesta", () => {
  const urls = plexUrlFromResponse({ plexUrl: "https://plex/web", plexUniversalUrl: "https://watch.plex.tv/show/x" });
  assert.equal(urls.web, "https://plex/web");
  assert.equal(urls.universal, "https://watch.plex.tv/show/x");
  assert.equal(urls.slug, null);
  assert.equal(Object.keys(urls).length, 12);
  assert.equal(plexUrlFromResponse(null).web, null);
});

test("Plex se añade al final solo si está disponible", () => {
  const netflix = { provider_id: 8, provider_name: "Netflix" };
  assert.deepEqual(withPlexProvider([netflix], false, { web: "x" }), [netflix]);
  assert.deepEqual(withPlexProvider(null, true, null), []);
  const combined = withPlexProvider([netflix], true, { web: "x" });
  assert.equal(combined.length, 2);
  assert.equal(combined[1].isPlex, true);
  assert.deepEqual(combined[1].url, { web: "x" });
});
