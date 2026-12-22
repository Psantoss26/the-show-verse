import assert from "node:assert/strict";
import test from "node:test";

import {
  adjustListItemCount,
  getListId,
  isInAnyList,
  listsFromResponse,
  lockedFromPayload,
  membershipFromPayload,
  membershipQuery,
  movieIdFrom,
} from "./userLists.js";

test("id de lista: valor directo u objeto, siempre texto", () => {
  assert.equal(getListId(null), null);
  assert.equal(getListId(undefined), null);
  assert.equal(getListId(12), "12");
  assert.equal(getListId("abc"), "abc");
  assert.equal(getListId({ id: 3 }), "3");
  assert.equal(getListId({ _id: "x" }), "x");
  assert.equal(getListId({ ids: { tmdb: 9 } }), "9");
  assert.equal(getListId({ slug: "mi-lista" }), "mi-lista");
  assert.equal(getListId({ name: "Mi lista" }), "Mi lista");
  assert.equal(getListId({}), null);
  // id 0 cuenta: `??` no lo descarta.
  assert.equal(getListId({ id: 0, name: "n" }), "0");
});

test("listas de la respuesta: siempre un array", () => {
  assert.deepEqual(listsFromResponse(null), []);
  assert.deepEqual(listsFromResponse({ results: "x" }), []);
  const results = [{ id: 1 }];
  assert.equal(listsFromResponse({ results }), results);
});

test("las compartidas conmigo van detrás de las propias", () => {
  assert.deepEqual(
    listsFromResponse({ results: [{ id: 1 }], shared: [{ id: 2 }] }),
    [{ id: 1 }, { id: 2 }],
  );
  assert.deepEqual(listsFromResponse({ shared: [{ id: 2 }] }), [{ id: 2 }]);
  assert.deepEqual(listsFromResponse({ results: [{ id: 1 }], shared: "x" }), [{ id: 1 }]);
});

test("títulos que no puedo quitar porque los añadió otra persona", () => {
  assert.deepEqual(lockedFromPayload({ locked: { 2: true } }), { 2: true });
  assert.deepEqual(lockedFromPayload({}), {});
  assert.deepEqual(lockedFromPayload({ locked: [true] }), {});
  assert.deepEqual(lockedFromPayload(null), {});
});

test("contador de títulos: solo la lista indicada y sin bajar de 0", () => {
  const lists = [
    { id: 1, item_count: 2 },
    { id: 2 },
    { id: 3, item_count: 0 },
  ];
  const added = adjustListItemCount(lists, "2", 1);
  assert.equal(added[1].item_count, 1);
  assert.equal(added[0], lists[0]);

  const removed = adjustListItemCount(lists, "1", -1);
  assert.equal(removed[0].item_count, 1);
  assert.equal(adjustListItemCount(lists, "3", -1)[2].item_count, 0);
  assert.deepEqual(adjustListItemCount(null, "1", 1), []);
});

test("consulta de pertenencia y su respuesta", () => {
  assert.equal(membershipQuery(693134, "movie"), "tmdbId=693134&mediaType=movie");
  assert.deepEqual(membershipFromPayload(null), {});
  assert.deepEqual(membershipFromPayload({ membership: [true] }), {});
  assert.deepEqual(membershipFromPayload({ membership: "x" }), {});
  assert.deepEqual(membershipFromPayload({ membership: { 1: true } }), { 1: true });
});

test("en alguna lista e id de la ruta", () => {
  assert.equal(isInAnyList(null), false);
  assert.equal(isInAnyList({ 1: false }), false);
  assert.equal(isInAnyList({ 1: false, 2: true }), true);
  assert.equal(movieIdFrom("1396"), 1396);
  assert.equal(movieIdFrom("abc"), null);
});
