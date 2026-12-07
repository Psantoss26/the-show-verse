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
  keepsPreviousTraktStatus,
  preservedTraktStatus,
  tvTraktStatusFrom,
  movieTraktStatusFrom,
  classifyTraktStatusError,
  traktStatusAfterError,
  backendAccountStates,
  MOVIE_STATUS_CONFIRM_DELAYS,
  movieStatusConfirmed,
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

test("conservar el estado anterior: nunca con force", () => {
  const empty = { connected: true, found: true, watched: false, plays: 0, history: [] };
  assert.equal(keepsPreviousTraktStatus(empty, watched, "movie", false), true);
  assert.equal(keepsPreviousTraktStatus(empty, watched, "movie", true), false);
  assert.equal(keepsPreviousTraktStatus(watched, watched, "movie", false), false);
});

test("estado conservado: solo id y URL de la respuesta", () => {
  const prev = { connected: false, loading: true, watched: true, traktId: 5, traktUrl: "a", error: "x" };
  assert.deepEqual(preservedTraktStatus(prev, { traktId: null, traktUrl: "" }), {
    connected: true,
    loading: false,
    watched: true,
    traktId: 5,
    traktUrl: "a",
    error: "",
  });
  assert.equal(preservedTraktStatus(prev, { traktId: 9 }).traktId, 9);
});

test("estado de serie: visto según episodios si ya están cargados", () => {
  const prev = { traktUrl: "u", rating: 7, extra: 1 };
  const next = { connected: true, found: true, watched: false, plays: "3", rating: "8", history: [1] };
  const out = tvTraktStatusFrom(prev, next, undefined);
  assert.equal(out.watched, false);
  assert.equal(out.plays, 3);
  assert.equal(out.rating, null);
  assert.equal(out.traktId, null);
  assert.equal(out.traktUrl, "u");
  assert.equal(out.progress, null);
  assert.equal(out.extra, 1);
  assert.equal(tvTraktStatusFrom(prev, next, true).watched, true);
});

test("estado de película: conectada salvo false explícito", () => {
  const prev = { rating: 6, traktId: 4 };
  const out = movieTraktStatusFrom(prev, { found: true, history: "x" });
  assert.equal(out.connected, true);
  assert.equal(out.rating, 6);
  assert.equal(out.traktId, 4);
  assert.deepEqual(out.history, []);
  assert.equal(movieTraktStatusFrom(prev, { connected: false }).connected, false);
  assert.equal(movieTraktStatusFrom(prev, { rating: 9 }).rating, 9);
});

test("clase de fallo de la consulta de estado", () => {
  assert.deepEqual(classifyTraktStatusError(new Error("Timeout")), {
    isRateLimit: false,
    isAuthRejection: false,
    isTransient: true,
  });
  assert.equal(classifyTraktStatusError({ status: 403 }).isAuthRejection, true);
  assert.equal(classifyTraktStatusError({ status: 503 }).isTransient, true);
  assert.equal(classifyTraktStatusError({ code: "TRAKT_TRANSIENT" }).isTransient, true);
  assert.equal(classifyTraktStatusError({ message: "Rate limit" }).isRateLimit, true);
  assert.equal(classifyTraktStatusError({ status: 404, message: "No encontrado" }).isTransient, false);
  assert.equal(classifyTraktStatusError(null).isTransient, false);
});

test("estado tras un fallo", () => {
  const prev = { connected: false, loading: true, error: "antes" };
  const auth = traktStatusAfterError(prev, { status: 401 }, { background: false, connectedIfTransient: false });
  assert.equal(auth.connected, true);
  assert.equal(auth.error, "");
  const transient = traktStatusAfterError(prev, new Error("Timeout"), { background: false, connectedIfTransient: true });
  assert.equal(transient.connected, true);
  assert.equal(transient.loading, false);
  const hard = traktStatusAfterError(prev, new Error("Roto"), { background: false, connectedIfTransient: true });
  assert.equal(hard.connected, false);
  assert.equal(hard.error, "Roto");
  assert.equal(traktStatusAfterError(prev, {}, { background: false }).error, "Error recargando Trakt");
  assert.equal(traktStatusAfterError(prev, new Error("Roto"), { background: true }).error, "antes");
  assert.equal(
    traktStatusAfterError(prev, { message: "temporalmente no disponible" }, { background: false }).error,
    "",
  );
});

test("backendAccountStates: solo con respuesta del backend", () => {
  assert.equal(backendAccountStates({ source: "trakt", favorite: true }), null);
  assert.equal(backendAccountStates(null), null);
  assert.deepEqual(backendAccountStates({ source: "backend", favorite: 1, inWatchlist: true, rating: 7 }), {
    favorite: true,
    watchlist: true,
    rating: 7,
  });
  // Sin puntuación en la respuesta, undefined: no borra la actual.
  assert.equal(backendAccountStates({ source: "backend" }).rating, undefined);
  assert.equal(backendAccountStates({ source: "backend", rating: null }).rating, null);
});

test("movieStatusConfirmed: sin visto esperado basta una respuesta con contenido", () => {
  assert.equal(MOVIE_STATUS_CONFIRM_DELAYS[0], 0);
  assert.equal(movieStatusConfirmed(null), false);
  assert.equal(movieStatusConfirmed({ connected: true, found: true }), false);
  assert.equal(movieStatusConfirmed({ found: false }), true);
  assert.equal(movieStatusConfirmed({ connected: false }), true);
  assert.equal(movieStatusConfirmed({ lastWatchedAt: "2026-01-01" }), true);
  assert.equal(movieStatusConfirmed({ plays: 2 }), true);
});

test("movieStatusConfirmed: visto e historial esperados", () => {
  const entry = (id) => ({ id, watched_at: `2026-01-0${id}T00:00:00Z` });
  const two = { history: [entry(1), entry(2)] };
  assert.equal(movieStatusConfirmed(two, { expectedWatched: true }), true);
  assert.equal(movieStatusConfirmed(two, { expectedWatched: false }), false);
  assert.equal(movieStatusConfirmed({ watched: false }, { expectedWatched: false }), true);
  assert.equal(movieStatusConfirmed(two, { expectedWatched: true, minHistoryEntries: 3 }), false);
  assert.equal(movieStatusConfirmed(two, { expectedWatched: true, minHistoryEntries: 2 }), true);
  // Las exactas mandan sobre el mínimo.
  assert.equal(movieStatusConfirmed(two, { expectedWatched: true, minHistoryEntries: 1, expectedHistoryEntries: 1 }), false);
  assert.equal(movieStatusConfirmed({ history: [entry(1)] }, { expectedHistoryEntries: 1 }), true);
  // Entradas sin fecha no cuentan.
  assert.equal(movieStatusConfirmed({ history: [{ id: 1 }] }, { expectedWatched: true }), false);
});
