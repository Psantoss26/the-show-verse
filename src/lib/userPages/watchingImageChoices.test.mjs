import assert from "node:assert/strict";
import test from "node:test";
import {
  WATCHING_IMAGE_CHOICES_KEY,
  createWatchingImageChoices,
} from "./watchingImageChoices.js";

const DAY = 24 * 60 * 60 * 1000;

function fakeStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
}

function setup({ storage = fakeStorage(), now = () => 1000 } = {}) {
  const pending = [];
  const open = () =>
    createWatchingImageChoices({
      read: (key) => storage.getItem(key),
      write: (key, value) => storage.setItem(key, value),
      schedule: (fn) => pending.push(fn),
      now,
    });
  const flush = () => pending.splice(0).forEach((fn) => fn());
  return { open, flush, pending, storage };
}

test("la imagen elegida se sabe al momento en la visita siguiente", () => {
  const { open, flush } = setup();
  open().set("poster", "movie:603", "/matrix.jpg");
  flush();
  const next = open();
  assert.equal(next.get("poster", "movie:603"), "/matrix.jpg");
  assert.equal(next.get("backdrop", "movie:603"), null);
});

test("caduca a los 7 días", () => {
  let time = 1000;
  const { open, flush } = setup({ now: () => time });
  open().set("poster", "tv:1", "/a.jpg");
  flush();
  time += 7 * DAY - 1;
  assert.equal(open().get("poster", "tv:1"), "/a.jpg");
  time += 2;
  assert.equal(open().get("poster", "tv:1"), null);
});

test("una elección vacía no se guarda: un fallo puntual no fija la tarjeta", () => {
  const { open, pending } = setup();
  const choices = open();
  choices.set("poster", "tv:1", null);
  assert.equal(choices.get("poster", "tv:1"), null);
  assert.equal(pending.length, 0);
});

test("varias elecciones seguidas se escriben una vez, sin las caducadas", () => {
  const storage = fakeStorage({
    [WATCHING_IMAGE_CHOICES_KEY]: JSON.stringify({ "poster:tv:9": { path: "/old.jpg", t: 0 } }),
  });
  const { open, flush, pending } = setup({ storage, now: () => 8 * DAY });
  const choices = open();
  choices.set("poster", "tv:1", "/a.jpg");
  choices.set("poster", "tv:2", "/b.jpg");
  assert.equal(pending.length, 1);
  flush();
  const saved = JSON.parse(storage.getItem(WATCHING_IMAGE_CHOICES_KEY));
  assert.deepEqual(Object.keys(saved), ["poster:tv:1", "poster:tv:2"]);
});

test("un almacenamiento roto o bloqueado se trata como vacío", () => {
  const broken = fakeStorage({ [WATCHING_IMAGE_CHOICES_KEY]: "{no-json" });
  assert.equal(setup({ storage: broken }).open().get("poster", "tv:1"), null);
  const blocked = createWatchingImageChoices({
    read: () => { throw new Error("bloqueado"); },
    write: () => {},
    schedule: () => {},
  });
  assert.equal(blocked.get("poster", "tv:1"), null);
});
