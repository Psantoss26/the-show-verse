import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

import {
  fetchSeasonRatings,
  missingSeasons,
  pickSeasons,
  readSeasonImdbCache,
  seasonImdbCacheKey,
  seasonNumbersOf,
  seasonStructuresMismatch,
  selectVisibleSeasons,
  writeSeasonImdbCache,
} from "./episodeRatings.js";

const memoryStorage = () => {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
};

test("temporadas visibles: TMDb primero, sin especiales; Trakt si TMDb no trae", () => {
  const tmdb = [{ season_number: 0 }, { season_number: 1 }, { season_number: 2 }];
  const trakt = [{ number: 1 }, { number: 2 }, { number: 3 }];
  assert.deepEqual(seasonNumbersOf(selectVisibleSeasons(tmdb, trakt)), [1, 2]);
  assert.deepEqual(seasonNumbersOf(selectVisibleSeasons([], trakt)), [1, 2, 3]);
  assert.deepEqual(selectVisibleSeasons(undefined, undefined), []);
});

test("estructuras: sin datos de un lado no hay desajuste", () => {
  assert.equal(seasonStructuresMismatch(null, [{ season_number: 1, episode_count: 3 }]), false);
  assert.equal(seasonStructuresMismatch({ seasons: [{}] }, []), false);
});

test("caché de temporadas IMDb: lee lo escrito y tolera JSON roto o sin storage", () => {
  const storage = memoryStorage();
  const key = seasonImdbCacheKey(1399, "tt0944947");
  assert.equal(key, "showverse:tv:1399:season-imdb-ratings:tt0944947");
  assert.deepEqual(readSeasonImdbCache(storage, key), {});
  writeSeasonImdbCache(storage, key, { 1: 9.1, 2: null });
  assert.deepEqual(readSeasonImdbCache(storage, key), { 1: 9.1, 2: null });
  storage.setItem(key, "{roto");
  assert.deepEqual(readSeasonImdbCache(storage, key), {});
  assert.deepEqual(readSeasonImdbCache(null, key), {});
  writeSeasonImdbCache(null, key, {}); // no falla
});

test("pendientes y filtrado: null cuenta como consultada", () => {
  assert.deepEqual(missingSeasons([1, 2, 3], { 1: 8, 2: null }), [3]);
  assert.deepEqual(pickSeasons({ 1: 8, 2: null, 5: 7 }, new Set([1, 2])), { 1: 8, 2: null });
});

test("peticiones por temporada: concurrencia limitada, fallos a null, abortos sin anotar", async () => {
  let active = 0;
  let peak = 0;
  const result = await fetchSeasonRatings([1, 2, 3, 4, 5, 6], async (season) => {
    active++;
    peak = Math.max(peak, active);
    await new Promise((r) => setTimeout(r, 1));
    active--;
    if (season === 2) throw new Error("red");
    if (season === 3) return "0";
    return season + 0.5;
  });
  assert.equal(peak, 4);
  assert.deepEqual(result, { 1: 1.5, 2: null, 3: null, 4: 4.5, 5: 5.5, 6: 6.5 });

  const aborted = await fetchSeasonRatings([1, 2], async () => {
    const e = new Error("abort");
    e.name = "AbortError";
    throw e;
  });
  assert.deepEqual(aborted, {});

  let cancelled = false;
  const partial = await fetchSeasonRatings(
    [1, 2, 3],
    async (s) => {
      cancelled = true;
      return s;
    },
    { concurrency: 1, isCancelled: () => cancelled },
  );
  assert.deepEqual(partial, { 1: 1 });
});

test("la ficha usa el hook en lugar del bloque en línea", async () => {
  const src = await readFile(new URL("../../components/details/DetailsClient.jsx", import.meta.url), "utf8");
  assert.match(src, /useEpisodeRatings\(\{/);
  assert.doesNotMatch(src, /\/api\/seriesgraph\/episode-ratings/);
  assert.doesNotMatch(src, /\/api\/ratings\/season\?/);
});
