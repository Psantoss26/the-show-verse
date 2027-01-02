import assert from "node:assert/strict";
import test from "node:test";

import { httpError, likeButtonState, loadWithRetry } from "./viewerActionState.js";

const noWait = async () => {};

test("un fallo suelto se reintenta hasta tener el estado real", async () => {
  let calls = 0;
  const value = await loadWithRetry(
    async () => {
      calls += 1;
      if (calls < 3) throw httpError(503);
      return { liked: true };
    },
    { wait: noWait },
  );
  assert.deepEqual(value, { liked: true });
  assert.equal(calls, 3);
});

test("un 404 no se reintenta; un 429 sí", async () => {
  let calls = 0;
  await assert.rejects(
    loadWithRetry(async () => { calls += 1; throw httpError(404); }, { wait: noWait }),
    { status: 404 },
  );
  assert.equal(calls, 1);

  calls = 0;
  await loadWithRetry(async () => { calls += 1; if (calls === 1) throw httpError(429); }, { wait: noWait });
  assert.equal(calls, 2);
});

test("con tope de reintentos acaba dando el error", async () => {
  let calls = 0;
  await assert.rejects(
    loadWithRetry(async () => { calls += 1; throw new Error("red"); }, { wait: noWait, retries: 2 }),
    /red/,
  );
  assert.equal(calls, 3);
});

test("al salir de la página se corta la espera y no se pide más", async () => {
  const controller = new AbortController();
  let calls = 0;
  const running = loadWithRetry(async () => { calls += 1; throw new Error("red"); }, { signal: controller.signal });
  setTimeout(() => controller.abort(), 5);
  await assert.rejects(running, { name: "AbortError" });
  assert.equal(calls, 1);
});

test("el corazón distingue leyendo, sin sesión y listo", () => {
  assert.equal(likeButtonState({ hydrated: false, authenticated: false, ready: true }), "pending");
  assert.equal(likeButtonState({ hydrated: true, authenticated: false, ready: false }), "signed-out");
  assert.equal(likeButtonState({ hydrated: true, authenticated: true, ready: false }), "pending");
  assert.equal(likeButtonState({ hydrated: true, authenticated: true, ready: true }), "ready");
});
