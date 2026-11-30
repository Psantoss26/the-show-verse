import assert from "node:assert/strict";
import test from "node:test";
import { reuseCollapsedEntries } from "./reuseCollapsedEntries.js";

const idOf = (item) => item?.id ?? null;
const collapse = (items) => items.map((group) => ({ ...group[0], _group: group }));

test("reutiliza la entrada anterior si su grupo tiene los mismos objetos", () => {
  const a = { id: 1 };
  const b = { id: 2 };
  const c = { id: 3 };
  const first = new Map();
  const [ab, cc] = reuseCollapsedEntries(collapse([[a, b], [c]]), new Map(), first, idOf);

  // Llega la tanda siguiente: se añade una entrada nueva al final.
  const d = { id: 4 };
  const second = new Map();
  const result = reuseCollapsedEntries(collapse([[a, b], [c], [d]]), first, second, idOf);
  assert.equal(result[0], ab);
  assert.equal(result[1], cc);
  assert.equal(result[2]._group[0], d);
  assert.equal(second.size, 3);
});

test("crea una entrada nueva si el grupo cambia o su objeto se sustituye", () => {
  const a = { id: 1 };
  const b = { id: 2 };
  const first = new Map();
  const [single] = reuseCollapsedEntries(collapse([[a]]), new Map(), first, idOf);

  // El grupo crece (otro episodio de la misma serie al lado).
  const [grown] = reuseCollapsedEntries(collapse([[a, b]]), first, new Map(), idOf);
  assert.notEqual(grown, single);

  // Mismo id pero registro refrescado: la tarjeta debe ver el objeto nuevo.
  const fresh = { id: 1, title: "nuevo" };
  const [replaced] = reuseCollapsedEntries(collapse([[fresh]]), first, new Map(), idOf);
  assert.notEqual(replaced, single);
  assert.equal(replaced._group[0], fresh);
});
