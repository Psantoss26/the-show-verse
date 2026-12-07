// Copia local del estado de Trakt de la ficha: qué se lee de localStorage al
// entrar en un título, qué se guarda y cuándo hay que reintentar o se puede
// abrir el historial sin esperar a Trakt.
import test from "node:test";
import assert from "node:assert/strict";

import {
  hasUsableInitialTraktState,
  shouldRetryShowSync,
  showWatchedCacheEntry,
  showWatchedFromCache,
  traktStateFromCache,
  traktStatusCacheEntry,
} from "./traktStatusCache.js";

const base = () => ({
  loading: true,
  connected: false,
  found: false,
  traktId: 7,
  traktUrl: null,
  watched: false,
  plays: 0,
  lastWatchedAt: null,
  rating: null,
  favorite: false,
  inWatchlist: false,
  progress: null,
  history: [],
  error: "x",
});

test("estado guardado: se aplica sobre el inicial y ordena el historial", () => {
  const next = traktStateFromCache(base(), {
    connected: true,
    found: true,
    traktId: 9,
    traktUrl: "https://trakt.tv/movies/x",
    watched: true,
    plays: 2,
    rating: 8,
    favorite: 1,
    inWatchlist: 0,
    progress: { pct: 40 },
    history: [
      { id: 1, watched_at: "2025-01-01T00:00:00.000Z" },
      { id: 2, watched_at: "2026-01-01T00:00:00.000Z" },
    ],
  });
  assert.equal(next.loading, false);
  assert.equal(next.connected, true);
  assert.equal(next.traktId, 9);
  assert.equal(next.watched, true);
  assert.equal(next.plays, 2);
  assert.equal(next.rating, 8);
  assert.equal(next.favorite, true);
  assert.equal(next.inWatchlist, false);
  assert.deepEqual(next.progress, { pct: 40 });
  assert.deepEqual(next.history.map((e) => e.id), [2, 1]);
  assert.equal(next.lastWatchedAt, "2026-01-01T00:00:00.000Z");
  assert.equal(next.error, "");
});

test("estado guardado sin `connected` booleano o ausente: no se usa", () => {
  assert.equal(traktStateFromCache(base(), null), null);
  assert.equal(traktStateFromCache(base(), { connected: "yes" }), null);
});

test("estado guardado: puntuación no numérica y sin traktId", () => {
  const next = traktStateFromCache(base(), { connected: false, rating: "8" });
  assert.equal(next.rating, null);
  assert.equal(next.traktId, null);
  assert.deepEqual(next.history, []);
});

test("episodios vistos guardados: visto si hay alguno, conectado por defecto", () => {
  const hit = showWatchedFromCache({ watchedBySeason: { 1: [1, 2], 2: [] }, traktId: 3 });
  assert.deepEqual(hit, {
    watchedBySeason: { 1: [1, 2], 2: [] },
    connected: true,
    found: true,
    traktId: 3,
    watched: true,
  });
  const none = showWatchedFromCache({ watchedBySeason: { 1: [] }, connected: false, found: false });
  assert.equal(none.watched, false);
  assert.equal(none.connected, false);
  assert.equal(none.traktId, undefined);
});

test("episodios vistos guardados con forma incorrecta: no se usan", () => {
  assert.equal(showWatchedFromCache(null), null);
  assert.equal(showWatchedFromCache({ watchedBySeason: [] }), null);
  assert.equal(showWatchedFromCache({ watchedBySeason: "x" }), null);
});

test("entrada guardada del estado: solo conectado; desconectado y cargado se borra", () => {
  const entry = traktStatusCacheEntry({ ...base(), connected: true, loading: false, rating: 6 }, 100);
  assert.equal(entry.action, "set");
  assert.equal(entry.value.updatedAt, 100);
  assert.equal(entry.value.rating, 6);
  assert.equal(entry.value.traktId, 7);
  assert.equal("loading" in entry.value, false);
  assert.deepEqual(traktStatusCacheEntry({ connected: false, loading: false }, 1), { action: "remove" });
  assert.deepEqual(traktStatusCacheEntry({ connected: false, loading: true }, 1), { action: "keep" });
  assert.deepEqual(traktStatusCacheEntry(null, 1), { action: "keep" });
});

test("entrada guardada de episodios: espera a que estén cargados", () => {
  const trakt = { connected: true, found: true, traktId: 3 };
  assert.deepEqual(showWatchedCacheEntry(trakt, { 1: [1] }, false, 5), { action: "keep" });
  assert.deepEqual(showWatchedCacheEntry(trakt, { 1: [1] }, true, 5), {
    action: "set",
    value: { connected: true, found: true, traktId: 3, updatedAt: 5, watchedBySeason: { 1: [1] } },
  });
  assert.deepEqual(showWatchedCacheEntry(trakt, null, true, 5).value.watchedBySeason, {});
  assert.deepEqual(showWatchedCacheEntry({ connected: false }, {}, true, 5), { action: "remove" });
});

test("estado inicial usable: del servidor o de la copia; episodios solo en series", () => {
  const none = {
    endpointType: "movie",
    hasInitialTraktStatus: false,
    hasCachedTraktStatus: false,
    hasInitialShowWatched: true,
    hasCachedShowWatched: true,
  };
  assert.equal(hasUsableInitialTraktState(none), false);
  assert.equal(hasUsableInitialTraktState({ ...none, endpointType: "tv" }), true);
  assert.equal(hasUsableInitialTraktState({ ...none, hasCachedTraktStatus: true }), true);
});

test("reintento de la serie: cargando, sin sesión aún o sin episodios", () => {
  assert.equal(shouldRetryShowSync("movie", { loading: true }, false), false);
  assert.equal(shouldRetryShowSync("tv", { loading: true }, true), true);
  assert.equal(shouldRetryShowSync("tv", { connected: false, error: "" }, true), true);
  assert.equal(shouldRetryShowSync("tv", { connected: false, error: "boom" }, true), false);
  assert.equal(shouldRetryShowSync("tv", { connected: true }, false), true);
  assert.equal(shouldRetryShowSync("tv", { connected: true }, true), false);
});
