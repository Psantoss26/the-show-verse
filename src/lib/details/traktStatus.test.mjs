// Estado de Trakt de la ficha: qué respuesta vale y cuándo se conserva la anterior.
import test from "node:test";
import assert from "node:assert/strict";

import {
  withTimeout,
  hasResolvedTraktBootstrap,
  hasMeaningfulTraktSnapshot,
  isDegradedTraktPayload,
  shouldPreservePreviousTraktStatus,
  normalizeTraktHistoryEntries,
  buildTraktStateFromHistory,
  isPossiblyStaleEmptyMovieTraktStatus,
} from "./traktStatus.js";

const watched = { connected: true, found: true, watched: true, plays: 2 };

test("withTimeout resuelve a tiempo y rechaza al pasarse", async () => {
  assert.equal(await withTimeout(Promise.resolve("ok"), 50), "ok");
  await assert.rejects(withTimeout(new Promise(() => {}), 5), /Timeout/);
});

test("bootstrap resuelto: desconectado o conectado sin error", () => {
  assert.equal(hasResolvedTraktBootstrap(null), false);
  assert.equal(hasResolvedTraktBootstrap({}), false);
  assert.equal(hasResolvedTraktBootstrap({ connected: false, error: "x" }), true);
  assert.equal(hasResolvedTraktBootstrap({ connected: true }), true);
  assert.equal(hasResolvedTraktBootstrap({ connected: true, error: "x" }), false);
});

test("instantánea con datos y respuesta degradada", () => {
  assert.equal(hasMeaningfulTraktSnapshot({ connected: true }), false);
  assert.equal(hasMeaningfulTraktSnapshot({ plays: "1" }), true);
  assert.equal(hasMeaningfulTraktSnapshot({ history: [{}] }), true);
  assert.equal(isDegradedTraktPayload({ degraded: true }), true);
  assert.equal(isDegradedTraktPayload({ error: "x" }), true);
  assert.equal(isDegradedTraktPayload({ error: "x", found: true }), false);
  assert.equal(isDegradedTraktPayload("x"), false);
});

test("una respuesta degradada no borra lo que ya se sabía", () => {
  assert.equal(shouldPreservePreviousTraktStatus({ degraded: true, connected: true }, watched), true);
  assert.equal(shouldPreservePreviousTraktStatus({ degraded: true, connected: false }, watched), false);
  assert.equal(shouldPreservePreviousTraktStatus({ connected: true }, watched), false);
  assert.equal(shouldPreservePreviousTraktStatus({ degraded: true }, { connected: true }), false);
});

test("historial normalizado: sin entradas incompletas y del más reciente al más antiguo", () => {
  const out = normalizeTraktHistoryEntries([
    { id: 1, watched_at: "2024-01-01T00:00:00Z" },
    { historyId: 2, watchedAt: "2025-01-01T00:00:00Z" },
    { id: 3 },
    null,
  ]);
  assert.deepEqual(out.map((e) => e.id), [2, 1]);
  assert.equal(out[0].watched_at, "2025-01-01T00:00:00Z");
  assert.equal(out[0].watchedAt, "2025-01-01T00:00:00Z");
  assert.deepEqual(normalizeTraktHistoryEntries("x"), []);
});

test("estado derivado del historial", () => {
  const s = buildTraktStateFromHistory({
    plays: 1,
    history: [
      { id: 1, watched_at: "2024-01-01T00:00:00Z" },
      { id: 2, watched_at: "2025-01-01T00:00:00Z" },
    ],
  });
  assert.equal(s.watched, true);
  assert.equal(s.plays, 2);
  assert.equal(s.lastWatchedAt, "2025-01-01T00:00:00Z");

  const empty = buildTraktStateFromHistory({ plays: 0, lastWatchedAt: "2020-01-01", history: [] });
  assert.equal(empty.watched, false);
  assert.equal(empty.lastWatchedAt, null);

  const playsOnly = buildTraktStateFromHistory({ plays: 3, lastWatchedAt: "2020-01-01" });
  assert.equal(playsOnly.watched, true);
  assert.equal(playsOnly.lastWatchedAt, "2020-01-01");
});

test("película vista que de pronto llega vacía: posible respuesta atrasada", () => {
  const empty = { connected: true, found: true, watched: false, plays: 0, history: [] };
  assert.equal(isPossiblyStaleEmptyMovieTraktStatus(empty, watched, "movie"), true);
  assert.equal(isPossiblyStaleEmptyMovieTraktStatus(empty, watched, "tv"), false);
  assert.equal(isPossiblyStaleEmptyMovieTraktStatus({ ...empty, plays: 1 }, watched, "movie"), false);
  assert.equal(isPossiblyStaleEmptyMovieTraktStatus(empty, { connected: true }, "movie"), false);
});
