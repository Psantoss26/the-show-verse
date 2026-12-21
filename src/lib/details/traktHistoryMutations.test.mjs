// Cambios optimistas del historial de Trakt en la ficha: qué estado se pinta
// mientras Trakt confirma un visionado marcado, añadido, cambiado o borrado.
import test from "node:test";
import assert from "node:assert/strict";

import {
  optimisticPlayIso,
  pickMutationHistoryId,
  traktStateAfterToggle,
  traktStateWithCompletedProgress,
  traktStateWithPlay,
  traktStateWithUpdatedPlay,
  traktStateWithoutPlay,
} from "./traktHistoryMutations.js";

const prev = {
  connected: true,
  rating: 8,
  watched: true,
  plays: 2,
  history: [
    { id: 11, watched_at: "2026-01-05T20:00:00.000Z" },
    { id: 10, watched_at: "2025-06-01T20:00:00.000Z" },
  ],
};

test("fecha optimista: mediodía UTC del día elegido", () => {
  assert.equal(optimisticPlayIso("2026-12-07"), "2026-12-07T12:00:00.000Z");
});

test("id del visionado en la respuesta de Trakt, en cualquiera de sus formas", () => {
  assert.equal(pickMutationHistoryId({ historyId: 5, id: 6 }), 5);
  assert.equal(pickMutationHistoryId({ id: 6 }), 6);
  assert.equal(pickMutationHistoryId({ ids: [7, 8] }), 7);
  assert.equal(pickMutationHistoryId({ result: { ids: [9] } }), 9);
  assert.equal(pickMutationHistoryId({ historyId: 0 }), 0);
  assert.equal(pickMutationHistoryId({}, "temp-1"), "temp-1");
  assert.equal(pickMutationHistoryId(null), null);
});

test("marcar visto: un visionado provisional delante del historial", () => {
  const next = traktStateAfterToggle(prev, true, { nowIso: "2026-12-07T10:00:00.000Z", tempId: "temp-1" });
  assert.equal(next.watched, true);
  assert.equal(next.plays, 3);
  assert.equal(next.history[0].id, "temp-1");
  assert.equal(next.lastWatchedAt, "2026-12-07T10:00:00.000Z");
  assert.equal(next.rating, 8);
});

test("quitar visto: historial vacío y sin reproducciones", () => {
  const next = traktStateAfterToggle(prev, false, { nowIso: "x", tempId: "y" });
  assert.equal(next.watched, false);
  assert.equal(next.plays, 0);
  assert.deepEqual(next.history, []);
  assert.equal(next.lastWatchedAt, null);
});

test("añadir visionado: entra en su sitio por fecha y cuenta uno más", () => {
  const next = traktStateWithPlay(prev, { id: 12, watchedAt: "2025-09-01T12:00:00.000Z", plays: 3 });
  assert.equal(next.plays, 3);
  assert.deepEqual(next.history.map((e) => e.id), [11, 12, 10]);
  assert.equal(next.lastWatchedAt, "2026-01-05T20:00:00.000Z");
  assert.equal(next.watched, true);
});

test("añadir el primer visionado con historial sin array", () => {
  const next = traktStateWithPlay({ watched: false, plays: 0, history: null }, {
    id: "temp-2",
    watchedAt: "2026-12-07T12:00:00.000Z",
    plays: 1,
  });
  assert.equal(next.watched, true);
  assert.equal(next.plays, 1);
  assert.equal(next.history.length, 1);
});

test("cambiar fecha: el visionado toma su nuevo id y fecha", () => {
  const next = traktStateWithUpdatedPlay(prev, {
    historyId: "10",
    nextHistoryId: 20,
    watchedAt: "2026-02-01T12:00:00.000Z",
    plays: 2,
  });
  assert.deepEqual(next.history.map((e) => e.id), [20, 11]);
  assert.equal(next.history[0].watchedAt, "2026-02-01T12:00:00.000Z");
  assert.equal(next.lastWatchedAt, "2026-02-01T12:00:00.000Z");
});

test("borrar visionado: fuera del historial; el último deja la ficha sin ver", () => {
  const one = traktStateWithoutPlay(prev, { historyId: 11, plays: 1 });
  assert.deepEqual(one.history.map((e) => e.id), [10]);
  assert.equal(one.plays, 1);
  assert.equal(one.lastWatchedAt, "2025-06-01T20:00:00.000Z");

  const none = traktStateWithoutPlay({ ...prev, history: [prev.history[0]], plays: 1 }, { historyId: "11", plays: 0 });
  assert.equal(none.watched, false);
  assert.equal(none.plays, 0);
  assert.equal(none.lastWatchedAt, null);
});

test("completar «Continuar viendo»: suma el visionado que devuelve el servidor", () => {
  const item = { id: "nuevo", watchedAt: "2026-12-01T20:00:00.000Z" };
  const next = traktStateWithCompletedProgress(prev, item);
  assert.equal(next.watched, true);
  assert.equal(next.plays, 3);
  assert.equal(next.history[0].id, "nuevo");
  assert.equal(next.lastWatchedAt, item.watchedAt);

  const first = traktStateWithCompletedProgress({ plays: 0, history: [] }, item);
  assert.equal(first.watched, true);
  assert.equal(first.plays, 1);
});
