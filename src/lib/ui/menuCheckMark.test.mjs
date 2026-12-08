import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

const css = read("app/globals.css");
const sheet = read("components/ui/MobileOptionsSheet.jsx");
const mark = read("components/ui/MenuCheckMark.jsx");

// Desplegables de ajustes y filtros de escritorio que se quedan abiertos al
// elegir: la ✓ de la opción elegida aparece y se va con una transición.
const MENUS = [
  "app/biblioteca/BibliotecaClient.jsx",
  "app/calendar/CalendarClient.jsx",
  "app/continue-watching/ContinueWatchingClient.jsx",
  "app/dashboard/[section]/DashboardSectionClient.jsx",
  "app/favorites/FavoritesClient.jsx",
  "app/history/HistoryClient.jsx",
  "app/in-progress/InProgressClient.jsx",
  "app/lists/ListsClient.jsx",
  "app/social/SocialClient.jsx",
  "app/u/[username]/ProfileSection.jsx",
  "app/watchlist/WatchlistClient.jsx",
  "components/discover/DiscoverClient.jsx",
  "components/details/CreditFilterControls.jsx",
  "components/details/sections/DetailsArtworkSection.jsx",
  "components/lists/ListDetailsTools.jsx",
];

test("MenuCheckMark está siempre montada y se enciende por data-on", () => {
  assert.match(mark, /className="sv-menu-check/);
  assert.match(mark, /data-on=\{active \? "true" : "false"\}/);
  assert.match(mark, /aria-hidden="true"/);
});

for (const path of MENUS) {
  test(`${path}: la ✓ de los desplegables es MenuCheckMark, sin montar/desmontar`, () => {
    const src = read(path);
    assert.match(src, /import MenuCheckMark from "@\/components\/ui\/MenuCheckMark"/);
    assert.match(src, /<MenuCheckMark\s+active=/);
    // Montar la ✓ solo en la elegida hacía que apareciera de golpe.
    assert.doesNotMatch(src, /&&\s*<CheckCircle2\b/);
    assert.doesNotMatch(src, /\?\s*<CheckCircle2\b[^>]*\/>\s*:\s*null/);
  });
}

test("SheetOption funde el blanco por una capa y abre el hueco de la ✓", () => {
  assert.match(sheet, /className=\{`sv-sheet-option /);
  assert.match(sheet, /aria-pressed=\{shownActive \? "true" : "false"\}/);
  assert.match(sheet, /className="sv-sheet-option-check"/);
  // Cambiar el degradado por bg-white lo quitaba de golpe.
  assert.doesNotMatch(sheet, /shownActive \? "bg-white/);
  // La ✓ no se monta solo en la elegida.
  assert.doesNotMatch(sheet, /shownActive && !Icon/);
});

test("globals.css anima la ✓, el fondo blanco y el hueco", () => {
  assert.match(css, /\.sv-menu-check\[data-on="true"\],\s*\n\.sv-sheet-option\[aria-pressed="true"\] \.sv-menu-check \{/);
  assert.match(css, /\.sv-sheet-option::before \{[^}]*background: #fff;[^}]*opacity: 0;[^}]*transition: opacity/);
  assert.match(css, /\.sv-sheet-option\[aria-pressed="true"\]::before \{\s*opacity: 1;/);
  assert.match(css, /\.sv-sheet-option-check \{[^}]*grid-template-columns: 0fr;[^}]*transition:[^}]*grid-template-columns/);
  assert.match(css, /\.sv-sheet-option\[aria-pressed="true"\] \.sv-sheet-option-check \{\s*grid-template-columns: 1fr;/);
});
