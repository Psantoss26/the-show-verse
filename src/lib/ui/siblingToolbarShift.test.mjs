import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  SLIDE_MS,
  arriveSiblingToolbar,
  departSiblingToolbar,
  siblingShiftKeyframes,
} from "./siblingToolbarShift.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

const HISTORY = 52; // Historial: el selector de la hermana está 52 px a su derecha.
const WATCHING = -52;

// Fila con lo justo de DOM: apunta cada animación que se lanza.
function fakeRow() {
  const piece = (role) => ({
    role,
    hidden: role === "ghost",
    style: { right: "", removeProperty(name) { this[name] = ""; } },
    animations: [],
    animate(frames, options) {
      let finish;
      const animation = {
        frames,
        options,
        startTime: null,
        cancelled: false,
        finished: new Promise((resolve) => { finish = resolve; }),
        cancel() { this.cancelled = true; },
      };
      animation.finish = finish;
      this.animations.push(animation);
      return animation;
    },
  });
  const pieces = { follow: piece("follow"), glass: piece("glass"), button: piece("button"), ghost: piece("ghost") };
  return {
    pieces,
    querySelectorAll: (selector) => {
      const role = selector.match(/data-sibling-shift="([^"]+)"/)[1];
      return pieces[role] ? [pieces[role]] : [];
    },
  };
}
const last = (piece) => piece.animations.at(-1);
const x = (frame) => Number(frame.transform.match(/translate3d\((-?[\d.]+)px/)[1]);

test("llegando a Historial (aparece el calendario): selector desde la derecha, cristal desde el ancho anterior", () => {
  const f = siblingShiftKeyframes(HISTORY, HISTORY, 0);
  assert.equal(f.extend, 52);
  assert.deepEqual(f.follow.map(x), [52, 0]);
  // Capa alargada 52 px: enseña todo (ancho anterior) y acaba recortada al final.
  assert.match(f.glass[0].clipPath, /^inset\(0px 0px 0px 0px/);
  assert.match(f.glass[1].clipPath, /^inset\(0px 52px 0px 0px/);
  assert.deepEqual(f.button.map((k) => k.opacity), [0, 1]);
});

test("llegando a Continuar viendo (se va el calendario): selector desde la izquierda, cristal recortado al anterior", () => {
  const f = siblingShiftKeyframes(WATCHING, WATCHING, 0);
  assert.equal(f.extend, 0);
  assert.deepEqual(f.follow.map(x), [-52, 0]);
  assert.match(f.glass[0].clipPath, /^inset\(0px 52px 0px 0px/);
  assert.match(f.glass[1].clipPath, /^inset\(0px 0px 0px 0px/);
  assert.deepEqual(f.button.map((k) => k.opacity), [1, 0]);
});

test("solo propiedades del compositor (sin width ni margin)", () => {
  const f = siblingShiftKeyframes(HISTORY, HISTORY, 0);
  for (const frames of [f.follow, f.glass, f.button]) {
    for (const frame of frames) {
      for (const prop of Object.keys(frame)) {
        assert.ok(["transform", "opacity", "clipPath"].includes(prop), prop);
      }
    }
  }
});

for (const [name, delta, target] of [
  ["Historial → Continuar viendo", HISTORY, "/continue-watching"],
  ["Continuar viendo → Historial", WATCHING, "/history"],
]) {
  test(`${name}: el selector sale AL TOCAR y la página nueva sigue el mismo movimiento`, () => {
    const flights = new Map();
    const old = fakeRow();
    departSiblingToolbar(old, { flights, groupId: "g", key: target, delta, now: 1000, offset: 0 });
    const out = last(old.pieces.follow);
    assert.deepEqual(out.frames.map(x), [0, delta]);
    assert.equal(out.startTime, 1000);
    // Se queda en el sitio de la página nueva hasta que esta llega.
    assert.equal(out.options.fill, "forwards");
    assert.equal(old.pieces.ghost.hidden, false);

    const next = fakeRow();
    arriveSiblingToolbar(next, { flights, groupId: "g", key: target, delta: -delta, now: 1200 });
    const arrival = last(next.pieces.follow);
    // Mismo recorrido en pantalla (la página nueva está `delta` más allá) y mismo reloj.
    assert.deepEqual(arrival.frames.map((k) => x(k) + delta), out.frames.map(x));
    assert.equal(arrival.startTime, 1000);
    assert.deepEqual(arrival.options.easing, out.options.easing);
    assert.equal(last(next.pieces.glass).startTime, 1000);
  });
}

test("si el movimiento ya acabó al llegar la página, la barra aparece quieta", async () => {
  const flights = new Map();
  departSiblingToolbar(fakeRow(), { flights, groupId: "g", key: "/history", delta: WATCHING, now: 1000, offset: 0 });
  const next = fakeRow();
  await arriveSiblingToolbar(next, { flights, groupId: "g", key: "/history", delta: HISTORY, now: 1000 + SLIDE_MS });
  assert.equal(next.pieces.follow.animations.length, 0);
  assert.equal(flights.size, 0);
});

test("sin toque previo (otra vía de llegada) el relevo se hace entero al montar", () => {
  const next = fakeRow();
  arriveSiblingToolbar(next, { flights: new Map(), groupId: "g", key: "/history", delta: HISTORY, now: 1000 });
  assert.deepEqual(last(next.pieces.follow).frames.map(x), [52, 0]);
  assert.equal(last(next.pieces.follow).startTime, 1000);
});

test("tocar a mitad de una llegada sale de donde está pintado, y la página nueva también", () => {
  const flights = new Map();
  const old = fakeRow();
  departSiblingToolbar(old, { flights, groupId: "g", key: "/history", delta: WATCHING, now: 1000, offset: -20 });
  assert.deepEqual(last(old.pieces.follow).frames.map(x), [-20, -52]);
  const next = fakeRow();
  arriveSiblingToolbar(next, { flights, groupId: "g", key: "/history", delta: HISTORY, now: 1100 });
  assert.deepEqual(last(next.pieces.follow).frames.map(x), [32, 0]);
});

test("navegación cancelada: el selector vuelve a su sitio y no queda nada que retomar", () => {
  const flights = new Map();
  const old = fakeRow();
  const departure = departSiblingToolbar(old, { flights, groupId: "g", key: "/history", delta: WATCHING, now: 1000, offset: 0 });
  departure.revert(6000);
  assert.deepEqual(last(old.pieces.follow).frames.map(x), [-52, 0]);
  assert.equal(flights.size, 0);
});

test("al ocultarse la página vieja se deshace su relevo sin perder el vuelo", () => {
  const flights = new Map();
  const old = fakeRow();
  const departure = departSiblingToolbar(old, { flights, groupId: "g", key: "/continue-watching", delta: HISTORY, now: 1000, offset: 0 });
  assert.equal(old.pieces.glass.style.right, "-52px");
  departure.cancel();
  assert.ok(last(old.pieces.follow).cancelled);
  assert.equal(old.pieces.glass.style.right, "");
  assert.equal(old.pieces.ghost.hidden, true);
  assert.equal(flights.size, 1);
});

test("Historial y Continuar viendo no animan el hueco del calendario con framer", () => {
  for (const path of [
    "../../app/history/HistoryClient.jsx",
    "../../app/continue-watching/ContinueWatchingClient.jsx",
  ]) {
    const src = read(path);
    assert.doesNotMatch(src, /CALENDAR_SLOT_TRANSITION/, path);
    assert.match(src, /onClickCapture=\{onToolbarClickCapture\}/, path);
  }
});

test("la pastilla usa la misma duración y curva que el relevo de la barra", () => {
  const hook = read("../../components/ui/useSlidingSectionIndicator.jsx");
  assert.match(hook, /import \{[^}]*SLIDE_MS[^}]*\} from "@\/lib\/ui\/siblingToolbarShift"/);
  assert.doesNotMatch(hook, /const SLIDE_MS =/);
});
