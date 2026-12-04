import test from "node:test";
import assert from "node:assert/strict";

import { flipCandidates, flipShifts, playFlip } from "./tabPanelFlip.js";

// Árbol mínimo: solo lo que usan las funciones (children, parentElement).
function node(name, children = [], display = "block") {
  const el = { name, display, children, parentElement: null };
  for (const child of children) child.parentElement = el;
  return el;
}

test("candidatos: hermanos de cada antepasado hasta la raíz, entrando en display:contents", () => {
  const container = node("container");
  const menu = node("menu");
  const contents = node("contents", [menu, container], "contents");
  const scoreA = node("scoreA");
  const scoreB = node("scoreB");
  const scoreWrap = node("scoreWrap", [scoreA, scoreB], "contents");
  const column = node("column", [contents, scoreWrap]);
  const sections = node("sections");
  const page = node("page", [column, sections]);
  const body = node("body", [page]);

  const names = flipCandidates(container, { getDisplay: (el) => el.display, stop: body }).map((el) => el.name);
  assert.deepEqual(names, ["menu", "scoreA", "scoreB", "sections"]);
});

test("solo se anima lo que cambió de sitio, arrancando donde estaba", () => {
  const above = {};
  const below = {};
  const fixed = {};
  const gone = {};
  const before = new Map([[above, 100], [below, 900], [fixed, 0], [gone, 50]]);
  const after = new Map([[above, 100], [below, 958], [fixed, 0]]);
  const shifts = flipShifts(before, after);
  assert.deepEqual([...shifts.entries()], [[below, -58]]);
});

test("lo que queda fuera de pantalla por debajo no se anima", () => {
  const block = {};
  const footer = {};
  const before = new Map([[block, 882], [footer, 3616]]);
  const after = new Map([[block, 825], [footer, 3559]]);
  const shifts = flipShifts(before, after, 931);
  assert.deepEqual([...shifts.entries()], [[block, 57]]);
});

test("el redondeo de subpíxel no anima nada", () => {
  const el = {};
  assert.equal(flipShifts(new Map([[el, 10]]), new Map([[el, 10.3]])).size, 0);
});

test("la animación es `translate` (compositor, sin composite add) y respeta uno propio", () => {
  const calls = [];
  const mk = () => ({ isConnected: true, animate: (keyframes, options) => (calls.push({ keyframes, options }), {}) });
  const free = mk();
  const owned = mk();
  playFlip(new Map([[free, -58], [owned, 12]]), (el) => (el === owned ? "10px 0px" : "none"));
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].keyframes, [{ translate: "0 -58px" }, { translate: "0 0" }]);
  assert.equal(calls[0].options.composite, undefined);
  assert.ok(!calls[0].keyframes.some((k) => "height" in k || "transform" in k));
});
