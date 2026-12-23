import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { AUTH_USER_CACHE_KEY } from "../auth/authUserCache.js";
import { EARLY_ENGINE_ROWS_SCRIPT, takeEarlyEngineResponse } from "./earlyEngineRows.js";

function boot({ pathname = "/", user } = {}) {
  const calls = [];
  const storage = (value) => ({ getItem: (k) => (k === AUTH_USER_CACHE_KEY ? value : null) });
  const window = {
    localStorage: storage(user ? JSON.stringify({ user }) : null),
    sessionStorage: storage(null),
  };
  const fetch = (url) => {
    calls.push(url);
    return Promise.resolve({ ok: true });
  };
  vm.runInNewContext(EARLY_ENGINE_ROWS_SCRIPT, { window, location: { pathname }, fetch, Date, JSON });
  return { window, calls };
}

test("solo pide en Inicio y con sesión guardada", () => {
  assert.deepEqual(boot({ user: { id: "u1" } }).calls, ["/api/dashboard/home"]);
  assert.deepEqual(boot().calls, []);
  assert.deepEqual(boot({ pathname: "/movies", user: { id: "u1" } }).calls, []);
});

test("la respuesta se entrega una vez, y nunca a otro usuario", (t) => {
  t.after(() => delete globalThis.window);
  globalThis.window = boot({ user: { id: "u1" } }).window;
  assert.equal(takeEarlyEngineResponse("movies", "user:u1"), null);
  assert.ok(takeEarlyEngineResponse("home", "user:u1"));
  assert.equal(takeEarlyEngineResponse("home", "user:u1"), null);

  globalThis.window = boot({ user: { id: "u1" } }).window;
  assert.equal(takeEarlyEngineResponse("home", "user:u2"), null);

  globalThis.window = boot({ user: { id: "u1" } }).window;
  assert.equal(takeEarlyEngineResponse("home", "user:u1", Date.now() + 61_000), null);
});
