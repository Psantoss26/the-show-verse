import test from "node:test";
import assert from "node:assert/strict";
import { applyPersonalOrder, createPersonalOrderLoader, decideOrder, recommendationListKey } from "./personalOrder.js";

const recs = [{ id: 1, media_type: "movie" }, { id: 2 }, { id: 3, media_type: "movie" }];

test("applyPersonalOrder reordena sin perder ni añadir títulos", () => {
  const out = applyPersonalOrder(recs, ["movie:3", "movie:99", "movie:1"], "movie");
  assert.deepEqual(out.map((r) => r.id), [3, 1, 2]);
});

test("sin orden personal devuelve la misma lista", () => {
  assert.equal(applyPersonalOrder(recs, null, "movie"), recs);
  assert.equal(applyPersonalOrder(recs, [], "movie"), recs);
});

test("el orden se pide una vez por cuenta y lista", async () => {
  const calls = [];
  const load = createPersonalOrderLoader(async (url, init) => {
    calls.push(JSON.parse(init.body));
    return { ok: true, json: async () => ({ order: ["movie:3"] }) };
  });
  assert.deepEqual(await load("ana", "movie", recs), ["movie:3"]);
  await load("ana", "movie", recs);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], { type: "movie", keys: ["movie:1", "movie:2", "movie:3"] });
  await load("luis", "movie", recs);
  assert.equal(calls.length, 2);
});

test("un fallo o un perfil sin preparar no se recuerda", async () => {
  let calls = 0;
  const load = createPersonalOrderLoader(async () => {
    calls += 1;
    if (calls === 1) throw new Error("red");
    return { ok: true, json: async () => ({ order: calls === 2 ? null : ["movie:2"] }) };
  });
  assert.equal(await load("ana", "movie", recs), null);
  assert.equal(await load("ana", "movie", recs), null);
  assert.deepEqual(await load("ana", "movie", recs), ["movie:2"]);
});

test("la clave de lista depende del contenido, no del objeto", () => {
  const copy = recs.map((rec) => ({ ...rec }));
  assert.equal(recommendationListKey(copy, "movie"), recommendationListKey(recs, "movie"));
  assert.notEqual(recommendationListKey([...recs].reverse(), "movie"), recommendationListKey(recs, "movie"));
  assert.equal(recommendationListKey(undefined, "movie"), "");
});

test("no se decide el orden mientras falte la sesión o la respuesta", () => {
  assert.equal(decideOrder({ count: 3, hydrated: false, accountId: null, known: null }), null);
  assert.equal(decideOrder({ count: 3, hydrated: true, accountId: "ana", known: null }), null);
});

test("el orden queda decidido sin sesión, con lo ya sabido o sin nada que ordenar", () => {
  assert.deepEqual(decideOrder({ count: 3, hydrated: true, accountId: null, known: null }), { order: null });
  assert.deepEqual(decideOrder({ count: 3, hydrated: true, accountId: "ana", known: ["movie:3"] }), { order: ["movie:3"] });
  assert.deepEqual(decideOrder({ count: 1, hydrated: false, accountId: null, known: null }), { order: null });
});
