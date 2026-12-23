import "../testing/registerPathAlias.mjs";
import assert from "node:assert/strict";
import test from "node:test";

const { createLimiter, fetchTmdbJson } = await import("./tmdbFetch.server.js");

test("el límite nunca se supera, tampoco al encadenar tareas nuevas", async () => {
  const limit = createLimiter(2);
  let active = 0;
  let peak = 0;
  const task = async () => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 1));
    active -= 1;
  };
  await Promise.all(
    Array.from({ length: 6 }, () => limit(task).then(() => limit(task))),
  );
  assert.equal(peak, 2);
});

test("una señal agotada corta la espera entre reintentos", async () => {
  globalThis.fetch = async () => new Response("", { status: 429, headers: { "retry-after": "30" } });
  const started = Date.now();
  const data = await fetchTmdbJson("https://api.themoviedb.org/3/movie/1", { signal: AbortSignal.timeout(30) });
  assert.equal(data, null);
  assert.ok(Date.now() - started < 1000);
});

test("un error que no es de límite no se reintenta", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; return new Response("", { status: 404 }); };
  assert.equal(await fetchTmdbJson("https://api.themoviedb.org/3/movie/1"), null);
  assert.equal(calls, 1);
});
