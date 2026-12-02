import assert from "node:assert/strict";
import test from "node:test";
import { plexCacheKey, plexProviderFromResponse, plexQuery } from "./usePlexProvider.js";

test("la consulta de Plex lleva temporada y episodio solo cuando tocan", () => {
  const base = { title: "Breaking Bad", tmdbId: 1396, year: 2008, imdbId: "tt0903747" };
  const season = new URLSearchParams(plexQuery({ ...base, season: 2 }));
  assert.equal(season.get("type"), "tv");
  assert.equal(season.get("season"), "2");
  assert.equal(season.get("episode"), null);
  const episode = new URLSearchParams(plexQuery({ ...base, season: 2, episode: 5 }));
  assert.equal(episode.get("episode"), "5");
  assert.equal(episode.get("imdbId"), "tt0903747");
  assert.equal(new URLSearchParams(plexQuery({ ...base, episode: 5 })).get("episode"), null);
  assert.equal(new URLSearchParams(plexQuery({ ...base, year: null })).get("year"), null);
});

test("cada temporada y episodio tiene su propia caché", () => {
  assert.equal(plexCacheKey({ tmdbId: 1, season: 2 }), "plex-v13:tv:1:s2");
  assert.equal(plexCacheKey({ tmdbId: 1, season: 2, episode: 3 }), "plex-v13:tv:1:s2:e3");
  assert.notEqual(plexCacheKey({ tmdbId: 1, season: 0 }), plexCacheKey({ tmdbId: 1 }));
});

test("la plataforma Plex lleva solo la ficha web y la HTTPS, nunca el slug de la serie", () => {
  assert.equal(plexProviderFromResponse(null), null);
  assert.equal(plexProviderFromResponse({ available: false, plexUrl: "x" }), null);
  const provider = plexProviderFromResponse({
    available: true,
    plexUrl: "https://app.plex.tv/desktop/#!/server/a/details?key=%2Flibrary%2Fmetadata%2F9",
    plexUniversalUrl: "https://watch.plex.tv/show/breaking-bad/season/2/episode/5",
    plexSlugUrl: "plex://show/breaking-bad",
  });
  assert.equal(provider.isPlex, true);
  assert.deepEqual(provider.url, {
    web: "https://app.plex.tv/desktop/#!/server/a/details?key=%2Flibrary%2Fmetadata%2F9",
    universal: "https://watch.plex.tv/show/breaking-bad/season/2/episode/5",
  });
});
