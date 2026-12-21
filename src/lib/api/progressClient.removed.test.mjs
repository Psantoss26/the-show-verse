// Quitar o completar una entrada de «Continuar viendo» avisa a la página
// montada y la borra de su caché; si el servidor falla, no se toca nada.
import assert from "node:assert/strict";
import test from "node:test";

import {
  CONTINUE_WATCHING_CACHE_KEY,
  completeLocalProgress,
  dismissLocalProgress,
} from "./progressClient.js";

function setup(ok) {
  const store = new Map([
    [CONTINUE_WATCHING_CACHE_KEY, JSON.stringify({ ts: 1, items: [{ progressId: "a" }, { progressId: "b" }] })],
  ]);
  const events = [];
  globalThis.window = {
    localStorage: {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, v),
      removeItem: (k) => store.delete(k),
    },
    dispatchEvent: (event) => events.push(event),
  };
  globalThis.fetch = async () => ({ ok, json: async () => ({ item: { id: "h" } }) });
  const cached = () => JSON.parse(store.get(CONTINUE_WATCHING_CACHE_KEY)).items.map((i) => i.progressId);
  return { events, cached };
}

for (const [name, action] of [["quitar", dismissLocalProgress], ["completar", completeLocalProgress]]) {
  test(`${name}: avisa con el id y poda la caché`, async () => {
    const { events, cached } = setup(true);
    assert.ok(await action("a"));
    assert.equal(events.length, 1);
    assert.equal(events[0].type, "showverse:list-changed");
    assert.deepEqual(events[0].detail, { listTypes: ["continue-watching"], added: false, progressId: "a" });
    assert.deepEqual(cached(), ["b"]);
  });

  test(`${name}: si el servidor falla, la entrada se queda`, async () => {
    const { events, cached } = setup(false);
    assert.ok(!(await action("a")));
    assert.equal(events.length, 0);
    assert.deepEqual(cached(), ["a", "b"]);
  });
}
