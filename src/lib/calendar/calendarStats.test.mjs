import test from "node:test";
import assert from "node:assert/strict";
import { calendarStats } from "./calendarStats.js";

const movie = (id, mine = false) => ({ key: `movie:${id}`, kind: "movie", mine });
const episode = (showId, number, own = false) => ({
  key: `episode:${showId}-${number}`,
  kind: "episode",
  showId,
  own,
});

test("cuenta películas, episodios y series sin repetir", () => {
  const stats = calendarStats([movie(1), movie(2), episode(7, 1), episode(7, 2), episode(8, 1)]);
  assert.deepEqual(stats, { movies: 2, episodes: 3, shows: 2, own: 0 });
});

test("lo tuyo son títulos: cada serie cuenta una vez aunque traiga varios episodios", () => {
  const stats = calendarStats([movie(1, true), movie(2), episode(7, 1, true), episode(7, 2, true), episode(8, 1)]);
  assert.equal(stats.own, 2);
});

test("una serie sin identificador cuenta por su episodio", () => {
  const stats = calendarStats([
    { key: "episode:a", kind: "episode", showId: null, own: true },
    { key: "episode:b", kind: "episode", showId: null, own: false },
  ]);
  assert.deepEqual([stats.shows, stats.own], [2, 1]);
});

test("sin títulos, todo a cero", () => {
  assert.deepEqual(calendarStats([]), { movies: 0, episodes: 0, shows: 0, own: 0 });
});
