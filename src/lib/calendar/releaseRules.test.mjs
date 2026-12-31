import test from "node:test";
import assert from "node:assert/strict";
import {
  isWorthyRelease,
  mergeReleases,
  needsReleaseLookup,
  releaseInWindow,
} from "./releaseRules.js";

const RANGE = { start: "2026-12-28", end: "2027-12-31" };
const country = (code, ...dates) => ({
  iso_3166_1: code,
  release_dates: dates.map(([release_date, type]) => ({
    release_date: `${release_date}T00:00:00.000Z`,
    type,
  })),
});

test("la fecha es la del estreno en cines españoles, no la de una première anterior", () => {
  const results = [country("ES", ["2027-01-02", 1], ["2027-01-15", 3])];
  assert.deepEqual(releaseInWindow(results, "2027-01-10", RANGE), {
    date: "2027-01-15",
    international: false,
  });
});

test("una película ya estrenada en España no vuelve por su fecha internacional", () => {
  const results = [country("ES", ["2026-11-20", 3]), country("US", ["2027-01-10", 3])];
  assert.equal(releaseInWindow(results, "2027-01-10", RANGE), null);
});

test("sin ninguna fecha española vale la internacional, y se dice", () => {
  const results = [country("US", ["2027-05-01", 3])];
  assert.deepEqual(releaseInWindow(results, "2027-05-01", RANGE), {
    date: "2027-05-01",
    international: true,
  });
  assert.equal(releaseInWindow(results, "2028-05-01", RANGE), null);
  assert.equal(releaseInWindow([], "", RANGE), null);
});

test("lo que solo sale en digital en España usa esa fecha", () => {
  const results = [country("ES", ["2027-02-03", 4])];
  assert.deepEqual(releaseInWindow(results, "2026-10-01", RANGE), {
    date: "2027-02-03",
    international: false,
  });
});

test("en la lista general solo entra lo que tiene póster y algo de popularidad", () => {
  assert.equal(isWorthyRelease({ poster_path: "/a.jpg", popularity: 2 }), true);
  assert.equal(isWorthyRelease({ poster_path: "/a.jpg", popularity: 1.9 }), false);
  assert.equal(isWorthyRelease({ poster_path: null, popularity: 90 }), false);
});

test("al juntar no se repite ninguna y la pendiente conserva la popularidad", () => {
  const popular = [
    { id: 1, title: "Una", release_date: "2027-01-15", popularity: 40 },
    { id: 2, title: "Dos", release_date: "2027-01-08", popularity: 5 },
  ];
  const mine = [
    { id: 1, title: "Una", release_date: "2027-01-15" },
    { id: 3, title: "Rara", release_date: "2027-01-10" },
  ];
  const merged = mergeReleases(popular, mine);
  assert.deepEqual(
    merged.map(({ id, mine: own, popularity }) => [id, Boolean(own), popularity ?? null]),
    [[2, false, 5], [3, true, null], [1, true, 40]],
  );
});

test("solo se consultan las fechas de películas que aún pueden estrenarse", () => {
  const movie = (release_date) => ({ id: 1, media_type: "movie", release_date });
  assert.equal(needsReleaseLookup(movie("2027-03-01"), RANGE), true);
  assert.equal(needsReleaseLookup(movie(null), RANGE), true);
  // Estrenada fuera hace unos meses: en España puede estar por llegar.
  assert.equal(needsReleaseLookup(movie("2026-08-01"), RANGE), true);
  assert.equal(needsReleaseLookup(movie("2019-08-01"), RANGE), false);
  assert.equal(needsReleaseLookup({ id: 1, media_type: "tv", release_date: "2027-03-01" }, RANGE), false);
});
