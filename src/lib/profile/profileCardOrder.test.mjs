import assert from "node:assert/strict";
import test from "node:test";
import { profileFlipOrderKey, settledFlipOrderKey, uniqueCardKeys } from "./profileCardOrder.js";

const keyOf = (item) => item.id;

test("uniqueCardKeys no depende de la posición: reordenar conserva la clave de cada tarjeta", () => {
  const a = { id: "a" };
  const b = { id: "b" };
  const c = { id: "c" };
  const before = uniqueCardKeys([a, b, c], keyOf);
  const after = uniqueCardKeys([c, a, b], keyOf);
  assert.deepEqual(before, ["a", "b", "c"]);
  assert.deepEqual(after, ["c", "a", "b"]);
});

test("uniqueCardKeys distingue repeticiones (cargas consecutivas) sin chocar", () => {
  const keys = uniqueCardKeys([{ id: "a" }, { id: "b" }, { id: "a" }, { id: "a" }], keyOf);
  assert.deepEqual(keys, ["a", "b", "a#1", "a#2"]);
  assert.equal(new Set(keys).size, keys.length);
});

test("profileFlipOrderKey cambia al reordenar y al mover un título de grupo", () => {
  const flat = profileFlipOrderKey([{ key: "all", items: [{ id: "a" }, { id: "b" }] }], keyOf);
  const reordered = profileFlipOrderKey([{ key: "all", items: [{ id: "b" }, { id: "a" }] }], keyOf);
  assert.notEqual(flat, reordered);

  const grouped = profileFlipOrderKey(
    [
      { key: "2024", items: [{ id: "a" }] },
      { key: "2023", items: [{ id: "b" }] },
    ],
    keyOf,
  );
  const moved = profileFlipOrderKey(
    [
      { key: "2024", items: [] },
      { key: "2023", items: [{ id: "a" }, { id: "b" }] },
    ],
    keyOf,
  );
  assert.notEqual(grouped, moved);
});

test("profileFlipOrderKey incluye los subgrupos", () => {
  const groups = (inner) => [
    { key: "movie", items: [{ id: "a" }, { id: "b" }], subgroups: inner },
  ];
  const one = profileFlipOrderKey(groups([{ key: "x", items: [{ id: "a" }] }, { key: "y", items: [{ id: "b" }] }]), keyOf);
  const two = profileFlipOrderKey(groups([{ key: "x", items: [{ id: "b" }] }, { key: "y", items: [{ id: "a" }] }]), keyOf);
  assert.notEqual(one, two);
});

test("settledFlipOrderKey ignora lo que solo añade al final (cargar más no recoloca)", () => {
  assert.equal(settledFlipOrderKey("all:a,b", "all:a,b,c,d"), "all:a,b");
  assert.equal(settledFlipOrderKey("all:a,b", "all:b,a"), "all:b,a");
  assert.equal(settledFlipOrderKey("", "all:a"), "all:a");
  assert.equal(settledFlipOrderKey("all:a", "all:a"), "all:a");
  assert.equal(settledFlipOrderKey("movie:x=a", "movie:x=a;y=b"), "movie:x=a");
});
