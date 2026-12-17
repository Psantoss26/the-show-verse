import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Favoritos, Pendientes y Perfil entran en CSS (compositor): con framer, en
// JS y con el avance limitado a 40 ms por fotograma, la primera visita de la
// sesión iba a cámara lenta en título, cifras, barra y contenido.
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const pages = {
  favoritos: read("../../app/favorites/FavoritesClient.jsx"),
  pendientes: read("../../app/watchlist/WatchlistClient.jsx"),
};
const profile = read("../../app/u/[username]/ProfileClient.jsx");
const css = read("../../app/globals.css");

const between = (src, from, to) => {
  const start = src.indexOf(from);
  assert.ok(start > -1, `falta ${from}`);
  const stop = src.indexOf(to, start);
  assert.ok(stop > start, `falta ${to}`);
  return src.slice(start, stop);
};

for (const [name, src] of Object.entries(pages)) {
  test(`${name}: cabecera y barra entran en CSS, no con framer`, () => {
    assert.doesNotMatch(src, /<motion\.header/);
    const header = between(src, "<header ref={headerRef}", "</header>");
    assert.doesNotMatch(header, /<motion\.|initial=\{/);
    const toolbar = between(src, "{/* Filters */}", "<AdvancedFiltersPanel");
    assert.doesNotMatch(toolbar, /<motion\.|initial=\{/);
    for (const cls of ["header-in", "stats-in", "stat-in", "action-in", "toolbar-in"]) {
      assert.match(src, new RegExp(`sv-section-${cls}`), cls);
    }
    assert.doesNotMatch(src, /"sv-toolbar-rise /);
  });

  test(`${name}: la entrada se retira al terminar y el resto de tarjetas la espera`, () => {
    assert.match(src, /entryAnimationsSettled\(\[headerRef\.current, filtersRef\.current\]\)/);
    const expand = between(src, "const [canExpandRender", "const groupSectionRefs");
    assert.match(expand, /pageEntry/);
  });
}

test("pendientes: los grupos entran en CSS", () => {
  const groups = between(pages.pendientes, "grouped.map((group, groupIndex)", "<GroupDivider");
  assert.doesNotMatch(groups, /<motion\.|initial=\{/);
  assert.match(groups, /sv-section-group-in/);
});

test("perfil: la actividad y las estrellas entran en CSS", () => {
  const activity = between(profile, "function ActivitySidebarPreview", "function buildHalfStarHistogram");
  const stars = between(profile, "function StarRatingHistogram", "sr-only");
  assert.doesNotMatch(activity, /<motion\./);
  assert.doesNotMatch(stars, /<motion\./);
});

test("las entradas nuevas respetan reducir movimiento y la vuelta atrás", () => {
  for (const cls of ["sv-section-group-in", "sv-activity-row-in", "sv-activity-dot-in", "sv-activity-line-in", "sv-star-bar-in"]) {
    const uses = css.match(new RegExp(`\\.${cls}\\b`, "g")) ?? [];
    assert.ok(uses.length >= 3, `${cls}: regla + reduced-motion + data-history-restore (${uses.length})`);
  }
});

test("perfil: la barra de nivel se llena con transform, no con width", () => {
  const fill = between(css, "@keyframes sv-level-bar-fill", ".sv-level-bar {");
  assert.match(fill, /transform:\s*translateX\(-100%\)/);
  assert.doesNotMatch(fill, /width:/);
});
