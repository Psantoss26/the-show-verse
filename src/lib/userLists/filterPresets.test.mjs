import assert from "node:assert/strict";
import test from "node:test";

import { createDefaultAdvancedFilters } from "./advancedFilters.js";
import {
  MAX_FILTER_PRESETS,
  addFilterPreset,
  editPresetState,
  filterPresetsKey,
  findMatchingPreset,
  normalizeFilterPresets,
  removeFilterPreset,
  renameFilterPreset,
  resolvePresetState,
  updateFilterPreset,
} from "./filterPresets.js";

const STATE = {
  typeFilter: "movies",
  sortBy: "added-desc",
  advancedFilters: { ...createDefaultAdvancedFilters(), genres: [28, 35] },
};
const one = (extra = {}) => ({ id: "a", title: "Cine", state: STATE, ...extra });

test("cada página guarda en su propia clave", () => {
  assert.equal(filterPresetsKey("favorites"), "filterPresets:favorites");
});

test("lo guardado que no es un preset se descarta", () => {
  assert.deepEqual(normalizeFilterPresets(null), []);
  assert.deepEqual(
    normalizeFilterPresets([null, { id: "x" }, { id: "b", title: "  ", state: {} }, one()]),
    [one()],
  );
});

test("guardar limpia el título y añade el preset al final", () => {
  const { presets, error } = addFilterPreset([one()], { id: "b", title: "  Series   cortas ", state: STATE });
  assert.equal(error, null);
  assert.deepEqual(presets.map((p) => p.title), ["Cine", "Series cortas"]);
});

test("guardar rechaza título vacío, repetido y lista llena", () => {
  assert.equal(addFilterPreset([], { id: "b", title: " ", state: STATE }).error, "empty");
  assert.equal(addFilterPreset([one()], { id: "b", title: "cine", state: STATE }).error, "duplicate");
  const full = Array.from({ length: MAX_FILTER_PRESETS }, (_, i) => one({ id: `p${i}`, title: `P${i}` }));
  assert.equal(addFilterPreset(full, { id: "b", title: "Otro", state: STATE }).error, "full");
});

test("renombrar admite cambiar solo mayúsculas del propio título", () => {
  const list = [one(), one({ id: "b", title: "Series" })];
  assert.equal(renameFilterPreset(list, "a", "CINE").presets[0].title, "CINE");
  assert.equal(renameFilterPreset(list, "a", "series").error, "duplicate");
});

test("actualizar cambia solo la selección y borrar quita solo ese preset", () => {
  const list = [one(), one({ id: "b", title: "Series" })];
  const next = { ...STATE, typeFilter: "shows" };
  const updated = updateFilterPreset(list, "b", next);
  assert.deepEqual(updated, [one(), { id: "b", title: "Series", state: next }]);
  assert.deepEqual(removeFilterPreset(list, "a").map((p) => p.id), ["b"]);
});

test("el preset activo coincide aunque cambie el orden de los géneros o de las claves", () => {
  const { typeFilter, sortBy, advancedFilters } = STATE;
  const current = { advancedFilters: { ...advancedFilters, genres: [35, 28] }, sortBy, typeFilter };
  assert.equal(findMatchingPreset([one()], current)?.id, "a");
  assert.equal(findMatchingPreset([one()], { ...current, sortBy: "title-asc" }), null);
});

test("los rangos sí distinguen el orden", () => {
  const ranged = (yearRange) => ({ advancedFilters: { ...createDefaultAdvancedFilters(), yearRange } });
  assert.equal(findMatchingPreset([one({ state: ranged([1990, 2000]) })], ranged([1990, 2010])), null);
});

test("aplicar sustituye toda la selección: lo que falta o ya no existe vuelve al valor por defecto", () => {
  const fields = {
    typeFilter: { fallback: "all", options: ["all", "movies"] },
    sortBy: { fallback: "added-desc", options: ["added-desc", "title-asc"] },
    advancedFilters: { advanced: true },
  };
  assert.deepEqual(resolvePresetState({ typeFilter: "retirado", sortBy: "title-asc", otro: 1 }, fields), {
    typeFilter: "all",
    sortBy: "title-asc",
    advancedFilters: createDefaultAdvancedFilters(),
  });
});

test("restablecer: lo que no se conserva vuelve a la selección por defecto", () => {
  const fields = {
    typeFilter: { fallback: "all", options: ["all", "movies"] },
    viewMode: { fallback: "compact", options: ["compact", "grid"] },
    advancedFilters: { advanced: true },
  };
  const defaults = { typeFilter: "all", viewMode: "grid", advancedFilters: createDefaultAdvancedFilters() };
  const empty = [{ state: { viewMode: "grid", imageMode: undefined } }];
  assert.deepEqual(resolvePresetState(empty[0].state, fields), defaults);
  assert.ok(findMatchingPreset(empty, defaults, fields));
  assert.equal(findMatchingPreset(empty, { ...defaults, typeFilter: "movies" }, fields), null);
  assert.equal(findMatchingPreset(empty, { ...defaults, advancedFilters: STATE.advancedFilters }, fields), null);
});

test("un preset con valores retirados o incompleto coincide con lo que se aplica", () => {
  const fields = {
    typeFilter: { fallback: "all", options: ["all", "movies"] },
    sortBy: { fallback: "added-desc" },
    advancedFilters: { advanced: true },
  };
  const presets = [{ id: "a", title: "Antiguo", state: { typeFilter: "retirado", sortBy: "title-asc" } }];
  const current = {
    typeFilter: "all",
    sortBy: "title-asc",
    advancedFilters: createDefaultAdvancedFilters(),
  };
  assert.equal(findMatchingPreset(presets, current, fields)?.id, "a");
  assert.equal(findMatchingPreset(presets, { ...current, sortBy: "added-desc" }, fields), null);
});

test("editar cambia solo ese campo y conserva lo demás tal como se guardó", () => {
  const state = { resFilter: "4K", sortBy: "added-desc" };
  assert.deepEqual(editPresetState(state, "sortBy", "title-asc"), { resFilter: "4K", sortBy: "title-asc" });
  assert.deepEqual(state, { resFilter: "4K", sortBy: "added-desc" });
});

test("editar la agrupación quita la subagrupación si sobra o se repite", () => {
  const state = { groupBy: "genre", subGroupBy: "year" };
  assert.equal(editPresetState(state, "groupBy", "none").subGroupBy, "none");
  assert.equal(editPresetState(state, "groupBy", "year").subGroupBy, "none");
  assert.equal(editPresetState(state, "groupBy", "decade").subGroupBy, "year");
  assert.equal(editPresetState(state, "subGroupBy", "genre").subGroupBy, "none");
});

test("editar la agrupación no añade subagrupación en las páginas que no la tienen", () => {
  assert.deepEqual(editPresetState({ groupBy: "month" }, "groupBy", "none"), { groupBy: "none" });
});
