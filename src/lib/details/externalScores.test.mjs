import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

import {
  EMPTY_EXTRAS,
  RESET_SCORES,
  directImdbId,
  extrasFromCache,
  hasCachedScores,
  imdbScoreFromDataset,
  isOmdbCacheComplete,
} from "./externalScores.js";

test("id de IMDb directo: imdb_id o external_ids", () => {
  assert.equal(directImdbId({ imdb_id: "tt1" }), "tt1");
  assert.equal(directImdbId({ external_ids: { imdb_id: "tt2" } }), "tt2");
  assert.equal(directImdbId({}), null);
  assert.equal(directImdbId(null), null);
});

test("caché de OMDb: qué hay, qué se pinta y cuándo no hace falta red", () => {
  assert.equal(hasCachedScores(null), false);
  assert.equal(hasCachedScores({ rtScore: 0 }), true);
  assert.equal(hasCachedScores({ awardsFetched: true }), false);

  const fromCache = extrasFromCache({ imdbRating: 8.1, rtScore: 93 });
  assert.equal(fromCache.imdbRating, 8.1);
  assert.equal(fromCache.imdbVotes, null);
  assert.equal(fromCache.rtScore, 93);
  assert.equal(fromCache.mcScore, null);
  assert.ok(!("awardsDetails" in fromCache), "no pisa los premios detallados de TMDb");

  const complete = { fresh: true, imdbRating: 8, imdbVotes: 10, awardsFetched: true };
  assert.equal(isOmdbCacheComplete(complete), true);
  assert.equal(isOmdbCacheComplete({ ...complete, fresh: false }), false);
  assert.equal(isOmdbCacheComplete({ ...complete, imdbVotes: null }), false);
  assert.equal(isOmdbCacheComplete({ ...complete, awardsFetched: false }), false);
  assert.equal(isOmdbCacheComplete(null), false);
});

test("dataset de IMDb: nota numérica obligatoria, votos opcionales", () => {
  assert.deepEqual(imdbScoreFromDataset({ rating: 7.9, votes: 1200 }), { imdbRating: 7.9, imdbVotes: 1200 });
  assert.deepEqual(imdbScoreFromDataset({ rating: 7.9, votes: "1200" }), { imdbRating: 7.9, imdbVotes: null });
  assert.equal(imdbScoreFromDataset({ rating: "7.9" }), null);
  assert.equal(imdbScoreFromDataset({ rating: NaN }), null);
  assert.equal(imdbScoreFromDataset(null), null);
});

test("el reset deja intactos los premios detallados", () => {
  assert.ok(!("awardsDetails" in RESET_SCORES));
  assert.equal(EMPTY_EXTRAS.awardsDetails, null);
  assert.ok(Object.isFrozen(EMPTY_EXTRAS));
});

test("la ficha usa el hook de notas externas", async () => {
  const src = await readFile(new URL("../../components/details/DetailsClient.jsx", import.meta.url), "utf8");
  assert.match(src, /useExternalScores\(\{/);
  assert.doesNotMatch(src, /fetchOmdbByImdb/);
  assert.doesNotMatch(src, /fetchTmdbAwards/);
});
