import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  computePinnedShieldClip,
  computePinnedShieldHeight,
} from "./pinnedBarsShield.js";

const toolbar = { top: 80, bottom: 124, stickyTop: 80 };
const group = { top: 136, bottom: 184, stickyTop: 136 };

test("sin barras fijadas no hay escudo", () => {
  assert.equal(computePinnedShieldHeight([], 500), 0);
  assert.equal(
    computePinnedShieldHeight([{ top: 300, bottom: 344, stickyTop: 80 }], 500),
    0,
  );
});

test("sin haber desplazado no hay nada detrás", () => {
  assert.equal(computePinnedShieldHeight([toolbar], 0), 0);
});

test("llega hasta el borde inferior de la barra fijada más baja", () => {
  assert.equal(computePinnedShieldHeight([toolbar], 500), 124);
  assert.equal(computePinnedShieldHeight([toolbar, group], 500), 184);
});

test("una cabecera que aún no ha llegado a su sitio no cuenta", () => {
  assert.equal(
    computePinnedShieldHeight([toolbar, { ...group, top: 400, bottom: 448 }], 500),
    124,
  );
});

test("ignora las barras ya empujadas fuera y las que no tienen `top`", () => {
  assert.equal(
    computePinnedShieldHeight(
      [
        { top: -90, bottom: -42, stickyTop: 136 },
        { top: 0, bottom: 600, stickyTop: Number.NaN },
      ],
      500,
    ),
    0,
  );
});

test("el escudo deja un hueco por cada barra fijada", () => {
  const bar = (top, bottom, stickyTop) => ({ top, bottom, left: 8, right: 382, stickyTop });
  assert.equal(computePinnedShieldClip([], 390, 0), "");
  assert.equal(
    computePinnedShieldClip([bar(56, 100, 56)], 390, 100),
    'path(evenodd, "M0 0H390V100H0ZM8 56H382V100H8Z")',
  );
  // Una barra aún sin fijar no abre hueco.
  assert.equal(
    computePinnedShieldClip([bar(56, 100, 56), bar(300, 350, 112)], 390, 100),
    'path(evenodd, "M0 0H390V100H0ZM8 56H382V100H8Z")',
  );
});

test("todas las barras fijadas de la app van marcadas", () => {
  const files = [
    "app/biblioteca/BibliotecaClient.jsx",
    "app/calendar/CalendarClient.jsx",
    "app/continue-watching/ContinueWatchingClient.jsx",
    "app/dashboard/[section]/DashboardSectionClient.jsx",
    "app/favorites/FavoritesClient.jsx",
    "app/history/HistoryClient.jsx",
    "app/in-progress/InProgressClient.jsx",
    "app/lists/ListsClient.jsx",
    "app/social/SocialClient.jsx",
    "app/stats/StatsClient.jsx",
    "app/watchlist/WatchlistClient.jsx",
    "components/details/DetailsClient.jsx",
    "components/discover/DiscoverClient.jsx",
    "components/lists/ListDetailsTools.jsx",
    "components/person/ActorDetails.jsx",
  ];
  // Un elemento `sticky` por encima del contenido: barra con z propio.
  const bar = /\bsticky (?:top-\[var\(--sv-page-sticky-top\)\] )?z-(?:30\b|\[[67]0\])/g;
  for (const file of files) {
    const source = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
    const bars = source.match(bar)?.length ?? 0;
    const marks = source.match(/data-sv-pinned-bar/g)?.length ?? 0;
    assert.ok(bars > 0, `${file}: no se encontró su barra`);
    assert.equal(marks, bars, `${file}: ${bars} barras y ${marks} marcas`);
  }
});
