import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { createPosterRevealGroup } from "./posterRevealGroup.js";

function fakeTimers() {
  const timers = new Map();
  let next = 1;
  return {
    setTimer: (fn, ms) => {
      const id = next++;
      timers.set(id, { fn, ms });
      return id;
    },
    clearTimer: (id) => timers.delete(id),
    fire() {
      const pending = [...timers.values()];
      timers.clear();
      pending.forEach(({ fn }) => fn());
    },
    pending: () => [...timers.values()].map(({ ms }) => ms),
  };
}

test("los pósters de la primera pantalla se revelan JUNTOS cuando todos están listos", () => {
  const timers = fakeTimers();
  const group = createPosterRevealGroup({ settleMs: 450, ...timers });
  group.join("a");
  group.join("b");
  group.join("c");
  group.markReady("a");
  assert.equal(group.isReleased(), false, "uno listo no basta");
  group.markReady("b");
  assert.equal(group.isReleased(), false);
  group.markReady("c");
  assert.equal(group.isReleased(), true, "con todos listos se revelan a la vez");
});

test("un póster lento no retiene a los demás más allá del margen", () => {
  const timers = fakeTimers();
  const group = createPosterRevealGroup({ settleMs: 450, ...timers });
  group.join("a");
  group.join("b");
  group.markReady("a");
  assert.deepEqual(timers.pending(), [450], "el margen empieza con el primero listo");
  timers.fire();
  assert.equal(group.isReleased(), true);
});

test("avisa a los suscritos al revelarse y deja de esperar a quien se va", () => {
  const timers = fakeTimers();
  const group = createPosterRevealGroup({ settleMs: 450, ...timers });
  let calls = 0;
  group.subscribe(() => {
    calls += 1;
  });
  group.join("a");
  const leaveB = group.join("b");
  group.markReady("a");
  leaveB();
  assert.equal(group.isReleased(), true, "sin «b» ya están todos listos");
  assert.equal(calls, 1);
  assert.deepEqual(timers.pending(), [], "el margen se cancela al revelarse");
});

test("los que llegan tarde no esperan: el grupo ya se reveló", () => {
  const timers = fakeTimers();
  const group = createPosterRevealGroup({ settleMs: 450, ...timers });
  group.join("a");
  group.markReady("a");
  group.join("late");
  assert.equal(group.isReleased(), true);
});

const listPosterCard = readFileSync(
  new URL("../../components/lists/ListPosterCard.jsx", import.meta.url),
  "utf8",
);
const listDetailsTools = readFileSync(
  new URL("../../components/lists/ListDetailsTools.jsx", import.meta.url),
  "utf8",
);
const collectionDetails = readFileSync(
  new URL("../../components/lists/CollectionDetailsClient.jsx", import.meta.url),
  "utf8",
);
const useCardEntrance = readFileSync(new URL("../../hooks/useCardEntrance.js", import.meta.url), "utf8");

test("la tarjeta de listas espera al grupo de la primera pantalla antes de enseñar su póster", () => {
  assert.match(listPosterCard, /usePosterRevealGate\(/);
  assert.match(listDetailsTools, /PosterRevealGroupContext\.Provider/);
});

test("la colección pinta tarjetas en carga mientras llegan sus películas", () => {
  assert.match(collectionDetails, /loading=\{state\.loading\}/);
  assert.match(collectionDetails, /loadingCount=/);
  // Al tocar la colección en /lists ya se pidió: se reutiliza esa respuesta.
  assert.match(collectionDetails, /waitListDetailsPrefetch\(/);
});

test("la entrada no anima tarjetas fuera de pantalla ni las que relevan a las de carga", () => {
  assert.match(useCardEntrance, /skipOffscreen/);
  assert.match(listDetailsTools, /skipOffscreen/);
  assert.match(listDetailsTools, /placeholdersShown/);
});
