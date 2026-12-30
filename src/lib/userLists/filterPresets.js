// Presets de filtros de las páginas de usuario: una selección completa (tipo,
// orden, agrupación, vista, filtros avanzados…) guardada con un título.
// Lógica pura: se guardan en la cuenta (`saveUiSettings`), una clave por
// página, y cada página dice qué campos tiene y con qué valores válidos.

import { normalizeAdvancedFilters } from "./advancedFilters.js";

export const MAX_FILTER_PRESETS = 20;
export const MAX_PRESET_TITLE_LENGTH = 40;

export const filterPresetsKey = (page) => `filterPresets:${page}`;

const cleanTitle = (title) =>
  String(title ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_PRESET_TITLE_LENGTH).trim();

const isPlainObject = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

export function normalizeFilterPresets(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const presets = [];
  for (const entry of raw) {
    const title = cleanTitle(entry?.title);
    if (typeof entry?.id !== "string" || !entry.id || seen.has(entry.id)) continue;
    if (!title || !isPlainObject(entry.state)) continue;
    seen.add(entry.id);
    presets.push({ id: entry.id, title, state: entry.state });
  }
  return presets.slice(0, MAX_FILTER_PRESETS);
}

function titleError(presets, title, ownId = null) {
  if (!title) return "empty";
  const key = title.toLocaleLowerCase();
  const taken = presets.some(
    (preset) => preset.id !== ownId && preset.title.toLocaleLowerCase() === key,
  );
  return taken ? "duplicate" : null;
}

export function addFilterPreset(presets, { id, title, state }) {
  const clean = cleanTitle(title);
  const error =
    titleError(presets, clean) || (presets.length >= MAX_FILTER_PRESETS ? "full" : null);
  return error
    ? { presets, error }
    : { presets: [...presets, { id, title: clean, state }], error: null };
}

export function renameFilterPreset(presets, id, title) {
  const clean = cleanTitle(title);
  const error = titleError(presets, clean, id);
  return error
    ? { presets, error }
    : {
        presets: presets.map((preset) => (preset.id === id ? { ...preset, title: clean } : preset)),
        error: null,
      };
}

export const updateFilterPreset = (presets, id, state) =>
  presets.map((preset) => (preset.id === id ? { ...preset, state } : preset));

// Cambiar un campo al editar un preset. Lo demás queda como se guardó, y se
// mantiene la regla de las páginas: sin subagrupación si no hay agrupación o
// si repite la misma.
export function editPresetState(state, field, value) {
  const next = { ...state, [field]: value };
  if ("subGroupBy" in next && (next.groupBy === "none" || next.groupBy === next.subGroupBy)) {
    next.subGroupBy = "none";
  }
  return next;
}

export const removeFilterPreset = (presets, id) => presets.filter((preset) => preset.id !== id);

// En los rangos ([mín, máx]) el orden importa; en el resto de listas (géneros,
// plataformas…) solo es el orden en que se marcaron.
const RANGE_KEYS = new Set([
  "userRating", "imdbRating", "tmdbRating", "traktRating", "yearRange", "runtimeRange", "progress",
]);

function canonical(value, key = "") {
  if (Array.isArray(value)) {
    const list = value.map((item) => JSON.stringify(canonical(item)));
    return RANGE_KEYS.has(key) ? list : list.sort();
  }
  if (isPlainObject(value)) {
    return Object.keys(value).sort().map((name) => [name, canonical(value[name], name)]);
  }
  return value ?? null;
}

const fingerprint = (state) => JSON.stringify(canonical(state));

// Se compara lo que el preset PONDRÍA (`resolvePresetState`), no lo que se
// guardó: con una opción retirada, aplicarlo dejaría la marca apagada.
export function findMatchingPreset(presets, state, fields = null) {
  const shape = (value) => fingerprint(fields ? resolvePresetState(value, fields) : value);
  const current = shape(state);
  return presets.find((preset) => shape(preset.state) === current) ?? null;
}

// `fields`: { campo: { fallback, options? } } o { campo: { advanced: true } }.
// Aplicar un preset sustituye TODA la selección: lo que no trae, o ya no es
// válido (una opción retirada), vuelve al valor por defecto.
export function resolvePresetState(state, fields) {
  const source = isPlainObject(state) ? state : {};
  return Object.fromEntries(
    Object.entries(fields).map(([name, field]) => {
      if (field.advanced) return [name, normalizeAdvancedFilters(source[name])];
      const value = source[name];
      const valid = field.options ? field.options.includes(value) : typeof value === "string";
      return [name, valid ? value : field.fallback];
    }),
  );
}
