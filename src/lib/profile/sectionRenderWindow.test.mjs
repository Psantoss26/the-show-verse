import assert from "node:assert/strict";
import test from "node:test";
import {
  PROFILE_RENDER_MIN,
  alignedProfilePageLimit,
  initialProfileRenderLimit,
  nextProfileRenderLimit,
  profileSectionNeedsAllItems,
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

test("profileSectionNeedsAllItems carga todo al agrupar o buscar", () => {
  assert.equal(profileSectionNeedsAllItems({ menuEnabled: true, query: "", group: "none" }), false);
  assert.equal(profileSectionNeedsAllItems({ menuEnabled: true, query: "", group: "year" }), true);
  assert.equal(profileSectionNeedsAllItems({ menuEnabled: true, query: " dune ", group: "none" }), true);
  assert.equal(profileSectionNeedsAllItems({ menuEnabled: false, query: "x", group: "year" }), false);
  assert.equal(profileSectionNeedsAllItems({ menuEnabled: true }), false);
});

test("windowProfileGroups conserva el total del subgrupo aunque lo recorte", () => {
  const groups = [{ key: "a", subgroups: [{ key: "a1", items: items("x", 5) }] }];
  const { groups: visible } = windowProfileGroups(groups, 2);
  assert.equal(visible[0].subgroups[0].items.length, 2);
  assert.equal(visible[0].subgroups[0].count, 5);
});

test("alignedProfilePageLimit: la página siguiente termina en fila completa", () => {
  // 64 tarjetas en 8 columnas: 56 dejan 120 (15 filas), sin petición extra de 4.
  assert.equal(alignedProfilePageLimit({ loaded: 64, columns: 8, pageSize: 60 }), 56);
  // 60 en 8 columnas: 60 más dejan 120, que ya es fila completa.
  assert.equal(alignedProfilePageLimit({ loaded: 60, columns: 8, pageSize: 60 }), 60);
  // 50 en 7 columnas: 55 dejan 105 (15 filas).
  assert.equal(alignedProfilePageLimit({ loaded: 50, columns: 7, pageSize: 60 }), 55);
  // Ya alineada con el tamaño de página: no cambia.
  assert.equal(alignedProfilePageLimit({ loaded: 60, columns: 6, pageSize: 60 }), 60);
  // Sin cuadrícula (lista, móvil sin columnas) o columnas inválidas: tamaño de página.
  assert.equal(alignedProfilePageLimit({ loaded: 37, columns: 0, pageSize: 60 }), 60);
  assert.equal(alignedProfilePageLimit({ loaded: 37, columns: NaN, pageSize: 60 }), 60);
  // Nunca menos de una fila: con columnas mayores que la página, la página entera.
  assert.equal(alignedProfilePageLimit({ loaded: 3, columns: 80, pageSize: 60 }), 60);
});
