import assert from "node:assert/strict";
import test from "node:test";
import { clearLanguageCaches } from "./languageStorage.js";

function fakeStorage(keys) {
  const store = new Map(keys.map((key) => [key, "1"]));
  return {
    get length() { return store.size; },
    key: (i) => [...store.keys()][i] ?? null,
    removeItem: (key) => store.delete(key),
    keys: () => [...store.keys()],
  };
}

test("borra lo que lleva títulos o portadas y conserva sesión, ajustes y pendientes de enviar", () => {
  const keep = [
    "showverse:auth:user:v1",
    "showverse:offline:mutationQueue:v1",
    "showverse:pending-list-additions:v2",
    "showverse:favorites:sortBy:v2",
    "showverse:favorites:watch-history:v1",
    "showverse:profile:view-mode:v2:u1",
    "showverse:trakt:rewatchRuns:1",
    "showverse:sw:disabled",
    "otra-app",
  ];
  const drop = [
    "showverse:movie:1:artwork",
    "showverse:dashboard:home",
    "showverse:favorites:items:v3",
    "showverse:favorites:image-choices:v8",
    "showverse:continue-watching:image-choices:v1",
    "showverse:showverse:in-progress:v6",
    "showverse:titleNames:v1",
    "showverse:profile:snapshot:v3:u1",
    "showverse:offline:prepared:u1",
  ];
  const storage = fakeStorage(drop.flatMap((key, i) => [key, keep[i]]).concat(keep.at(-1)));
  clearLanguageCaches([storage]);
  assert.deepEqual(storage.keys().sort(), [...keep].sort());
});
