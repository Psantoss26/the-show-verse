import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { AUTH_USER_CACHE_KEY } from "../auth/authUserCache.js";
import { EARLY_ENGINE_ROWS_SCRIPT, engineRowsLanguage, engineRowsPath, takeEarlyEngineResponse } from "./earlyEngineRows.js";

function boot({ pathname = "/", user, cookie = "" } = {}) {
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
  vm.runInNewContext(EARLY_ENGINE_ROWS_SCRIPT, { window, document: { cookie }, location: { pathname }, fetch, Date, JSON });
  return { window, calls };
}

test("solo pide en Inicio y con sesión guardada", () => {
  assert.deepEqual(boot({ user: { id: "u1" }, cookie: "showverse_lang=es" }).calls, ["/api/dashboard/home"]);
  assert.deepEqual(boot().calls, []);
  assert.deepEqual(boot({ pathname: "/movies", user: { id: "u1" }, cookie: "showverse_lang=es" }).calls, []);
});

test("la respuesta se entrega una vez, y nunca a otro usuario", (t) => {
  t.after(() => delete globalThis.window);
  globalThis.window = boot({ user: { id: "u1" }, cookie: "showverse_lang=es" }).window;
  assert.equal(takeEarlyEngineResponse("movies", "user:u1"), null);
  assert.ok(takeEarlyEngineResponse("home", "user:u1"));
  assert.equal(takeEarlyEngineResponse("home", "user:u1"), null);

  globalThis.window = boot({ user: { id: "u1" }, cookie: "showverse_lang=es" }).window;
  assert.equal(takeEarlyEngineResponse("home", "user:u2"), null);

  globalThis.window = boot({ user: { id: "u1" }, cookie: "showverse_lang=es" }).window;
  assert.equal(takeEarlyEngineResponse("home", "user:u1", "es", Date.now() + 61_000), null);
});

test("en inglés pide las filas en inglés, y no se entregan a quien las quiere en español", (t) => {
  t.after(() => delete globalThis.window);
  const user = { id: "u1" };
  const cookie = "a=1; showverse_lang=en; b=2";
  assert.deepEqual(boot({ user, cookie }).calls, ["/api/dashboard/home?language=en"]);
  assert.deepEqual(boot({ user, cookie: "" }).calls, ["/api/dashboard/home?language=en"]);
  assert.deepEqual(boot({ user, cookie: "showverse_lang=es" }).calls, ["/api/dashboard/home"]);

  globalThis.window = boot({ user, cookie }).window;
  assert.equal(takeEarlyEngineResponse("home", "user:u1", "es"), null);
  globalThis.window = boot({ user, cookie }).window;
  assert.ok(takeEarlyEngineResponse("home", "user:u1", "en"));
});

test("Inicio, Películas y Series piden las filas en el idioma elegido", () => {
  assert.equal(engineRowsLanguage("en"), "en");
  assert.equal(engineRowsLanguage(undefined), "es");
  for (const surface of ["home", "movies", "series"]) {
    assert.equal(engineRowsPath(surface, "en"), `/api/dashboard/${surface}?language=en`);
    assert.equal(engineRowsPath(surface, "es"), `/api/dashboard/${surface}`);
  }
});
