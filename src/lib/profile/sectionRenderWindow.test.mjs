import assert from "node:assert/strict";
import test from "node:test";
import {
  PROFILE_RENDER_MIN,
  initialProfileRenderLimit,
  nextProfileRenderLimit,
  windowProfileGroups,
} from "./sectionRenderWindow.js";

const items = (prefix, n) => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}` }));

test("initialProfileRenderLimit pinta lo que entra animado y todo al volver atrás", () => {
  assert.equal(initialProfileRenderLimit({ isBackNav: false, entranceCount: 20.2 }), 21);
  assert.equal(initialProfileRenderLimit({ isBackNav: false, entranceCount: 3 }), PROFILE_RENDER_MIN);
  assert.equal(initialProfileRenderLimit({ isBackNav: false, entranceCount: undefined }), PROFILE_RENDER_MIN);
  assert.equal(initialProfileRenderLimit({ isBackNav: true, entranceCount: 20 }), Infinity);
});

test("nextProfileRenderLimit amplía la ventana", () => {
  assert.equal(nextProfileRenderLimit(12, 24), 36);
  assert.equal(nextProfileRenderLimit(12, 0), 13);
});

test("windowProfileGroups recorta en orden entre grupos y quita los vacíos", () => {
  const groups = [
    { key: "a", items: items("a", 3) },
    { key: "b", items: items("b", 4) },
    { key: "c", items: items("c", 2) },
  ];
  const { groups: visible, hidden } = windowProfileGroups(groups, 5);
  assert.deepEqual(visible.map((g) => [g.key, g.items.length]), [["a", 3], ["b", 2]]);
  assert.equal(hidden, 4);
  assert.equal(visible[0], groups[0], "un grupo completo conserva su identidad");
});

test("windowProfileGroups recorta subgrupos", () => {
  const groups = [
    { key: "m1", subgroups: [{ key: "s1", items: items("x", 2) }, { key: "s2", items: items("y", 3) }] },
    { key: "m2", subgroups: [{ key: "s3", items: items("z", 2) }] },
  ];
  const { groups: visible, hidden } = windowProfileGroups(groups, 3);
  assert.equal(visible.length, 1);
  assert.deepEqual(visible[0].subgroups.map((s) => [s.key, s.items.length]), [["s1", 2], ["s2", 1]]);
  assert.equal(hidden, 4);
});

test("windowProfileGroups sin límite devuelve los mismos grupos", () => {
  const groups = [{ key: "a", items: items("a", 3) }];
  const { groups: visible, hidden } = windowProfileGroups(groups, Infinity);
  assert.equal(visible[0], groups[0]);
  assert.equal(hidden, 0);
  assert.deepEqual(windowProfileGroups(null, 5), { groups: [], hidden: 0 });
});
