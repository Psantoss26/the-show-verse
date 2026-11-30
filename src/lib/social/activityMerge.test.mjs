import assert from "node:assert/strict";
import test from "node:test";

import {
  activityTitleKey,
  mergeContiguousTitleEvents,
  TITLE_MERGE_WINDOW_MS,
  titleActivityMarks,
  titleActivityTargetLabel,
} from "./activityMerge.js";

const ev = (id, type, extra = {}) => ({
  id,
  type,
  tmdbId: 10,
  mediaType: "movie",
  createdAt: `2026-11-30T1${id % 10}:00:00Z`,
  ...extra,
});

test("une los eventos contiguos del mismo título", () => {
  const out = mergeContiguousTitleEvents([
    ev(3, "review", { body: "Muy buena", rating: 4 }),
    ev(2, "rating", { rating: 8.5 }),
    ev(1, "watched"),
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0].id, "title:3");
  assert.equal(out[0].titleActivity.events.length, 3);
  assert.equal(out[0].titleActivity.rating, 8.5);
  assert.equal(out[0].titleActivity.watchedCount, 1);
  assert.equal(out[0].titleActivity.review.body, "Muy buena");
});

test("no une lo que no es contiguo ni reordena el feed", () => {
  const out = mergeContiguousTitleEvents([
    ev(3, "rating", { rating: 7 }),
    ev(2, "watched", { tmdbId: 20 }),
    ev(1, "watched"),
  ]);
  assert.deepEqual(out.map((e) => e.id), [3, 2, 1]);
  assert.ok(out.every((e) => e.titleActivity.events.length === 1));
});

test("listas, me gusta y seguimientos cortan el bloque y salen tal cual", () => {
  const like = { id: 9, type: "like_list", createdAt: "2026-11-30T09:00:00Z" };
  const out = mergeContiguousTitleEvents([ev(3, "watched"), like, ev(1, "favorite")]);
  assert.equal(out.length, 3);
  assert.equal(out[1], like);
  assert.equal(out[1].titleActivity, undefined);
});

test("episodios distintos o serie frente a episodio no se mezclan", () => {
  const tv = { mediaType: "tv" };
  const out = mergeContiguousTitleEvents([
    ev(4, "rating", { ...tv, rating: 9 }),
    ev(3, "watched", { ...tv, season: 1, episode: 2 }),
    ev(2, "rating", { ...tv, season: 1, episode: 2, ratingTarget: "episode", rating: 8 }),
    ev(1, "watched", { ...tv, seasonNumber: 1, episodeNumber: 1 }),
  ]);
  assert.deepEqual(out.map((e) => e.titleActivity.events.length), [1, 2, 1]);
  assert.equal(titleActivityTargetLabel(out[1]), "S01E02");
});

test("en Social solo se une lo del mismo autor", () => {
  const a = { author: { id: "a" } };
  const b = { author: { id: "b" } };
  const events = [ev(2, "watched", a), ev(1, "rating", { ...b, rating: 6 })];
  assert.equal(mergeContiguousTitleEvents(events, { byAuthor: true }).length, 2);
  assert.equal(mergeContiguousTitleEvents(events).length, 1);
  assert.notEqual(activityTitleKey(events[0], { byAuthor: true }), activityTitleKey(events[1], { byAuthor: true }));
});

test("marcas en el orden del modal Actividad, con vistas repetidas contadas", () => {
  const [entry] = mergeContiguousTitleEvents([
    ev(4, "favorite"),
    ev(3, "watched"),
    ev(2, "rating", { rating: 7.5 }),
    ev(1, "watched"),
  ]);
  const marks = titleActivityMarks(entry.titleActivity);
  assert.deepEqual(marks.map((m) => m.id), ["rating", "watched", "favorite"]);
  assert.equal(marks[1].label, "Vista 2 veces");
  assert.equal(marks[0].value, "7.5");
});

test("la entrada toma los datos del evento más reciente", () => {
  const [entry] = mergeContiguousTitleEvents([
    ev(1, "watched", { createdAt: "2026-11-01T10:00:00Z", posterPath: "/viejo.jpg" }),
    ev(2, "rating", { createdAt: "2026-11-02T10:00:00Z", posterPath: "/nuevo.jpg", rating: 5 }),
  ]);
  assert.equal(entry.createdAt, "2026-11-02T10:00:00Z");
  assert.equal(entry.posterPath, "/nuevo.jpg");
  assert.equal(entry.id, "title:1");
});

test("en Social, con ventana, se unen los registros intercalados de dos personas", () => {
  const a = { author: { id: "a" } };
  const b = { author: { id: "b" } };
  const at = (h) => ({ createdAt: `2026-11-30T${String(h).padStart(2, "0")}:00:00Z` });
  const events = [
    ev(4, "watched", { ...a, ...at(12) }),
    ev(3, "watched", { ...b, ...at(12) }),
    ev(2, "rating", { ...a, ...at(10), rating: 8 }),
    ev(1, "rating", { ...b, ...at(10), rating: 8 }),
  ];
  assert.equal(mergeContiguousTitleEvents(events, { byAuthor: true }).length, 4);
  const out = mergeContiguousTitleEvents(events, { byAuthor: true, windowMs: TITLE_MERGE_WINDOW_MS });
  assert.deepEqual(out.map((e) => e.id), ["title:4", "title:3"]);
  assert.deepEqual(out.map((e) => e.author.id), ["a", "b"]);
  assert.ok(out.every((e) => e.titleActivity.rating === 8 && e.titleActivity.watchedCount === 1));
});

test("con ventana, fuera de ella o con otro objetivo no se une", () => {
  const a = { author: { id: "a" } };
  const like = { id: 9, type: "like_list", createdAt: "2026-11-30T08:00:00Z" };
  const out = mergeContiguousTitleEvents(
    [
      ev(3, "watched", { ...a, createdAt: "2026-11-30T20:00:00Z" }),
      like,
      ev(2, "rating", { ...a, createdAt: "2026-11-30T08:00:00Z", rating: 6 }),
      ev(1, "rating", { ...a, tmdbId: 11, createdAt: "2026-11-30T07:00:00Z", rating: 5 }),
    ],
    { byAuthor: true, windowMs: TITLE_MERGE_WINDOW_MS },
  );
  assert.deepEqual(out.map((e) => e.id), [3, 9, 2, 1]);
});

test("con ventana, un bloque viejo de la misma clave no se pierde al abrir otro", () => {
  const a = { author: { id: "a" } };
  const other = { author: { id: "b" } };
  const out = mergeContiguousTitleEvents(
    [
      ev(3, "watched", { ...a, createdAt: "2026-11-30T20:00:00Z" }),
      ev(2, "watched", { ...other, createdAt: "2026-11-30T10:00:00Z" }),
      ev(1, "rating", { ...a, createdAt: "2026-11-30T09:00:00Z", rating: 7 }),
    ],
    { byAuthor: true, windowMs: TITLE_MERGE_WINDOW_MS },
  );
  assert.deepEqual(out.map((e) => e.id), [3, 2, 1]);
});

test("con sameDay, la vista importada (12:00 UTC) se une a la nota de la noche con otros en medio", () => {
  process.env.TZ = "Europe/Madrid";
  const a = { author: { id: "a" } };
  const b = { author: { id: "b" } };
  const opts = { byAuthor: true, windowMs: TITLE_MERGE_WINDOW_MS, sameDay: true };
  const events = [
    ev(6, "favorite", { ...a, createdAt: "2026-10-31T21:59:42Z" }),
    ev(5, "rating", { ...a, createdAt: "2026-10-31T21:59:42Z", rating: 6 }),
    ev(4, "favorite", { ...b, createdAt: "2026-10-31T21:50:00Z" }),
    ev(3, "rating", { ...b, createdAt: "2026-10-31T21:50:00Z", rating: 6 }),
    ev(2, "watched", { ...a, createdAt: "2026-10-31T12:00:00Z" }),
    ev(1, "watched", { ...b, createdAt: "2026-10-31T12:00:00Z" }),
  ];
  assert.equal(mergeContiguousTitleEvents(events, { byAuthor: true, windowMs: TITLE_MERGE_WINDOW_MS }).length, 4);
  const out = mergeContiguousTitleEvents(events, opts);
  assert.deepEqual(out.map((e) => e.id), ["title:6", "title:4"]);
  assert.ok(out.every((e) => e.titleActivity.rating === 6 && e.titleActivity.favorite && e.titleActivity.watchedCount === 1));
});

test("con sameDay, otro día fuera de la ventana sigue aparte", () => {
  process.env.TZ = "Europe/Madrid";
  const a = { author: { id: "a" } };
  const like = { id: 9, type: "like_list", createdAt: "2026-10-31T08:00:00Z" };
  const out = mergeContiguousTitleEvents(
    [
      ev(3, "rating", { ...a, createdAt: "2026-10-31T21:00:00Z", rating: 6 }),
      like,
      ev(2, "watched", { ...a, createdAt: "2026-10-30T12:00:00Z" }),
    ],
    { byAuthor: true, windowMs: TITLE_MERGE_WINDOW_MS, sameDay: true },
  );
  assert.deepEqual(out.map((e) => e.id), [3, 9, 2]);
});
