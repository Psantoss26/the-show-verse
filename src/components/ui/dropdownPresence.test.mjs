import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../../${path}`, import.meta.url), "utf8");

const MENUS = {
  "app/biblioteca/BibliotecaClient.jsx": 1,
  "app/calendar/CalendarClient.jsx": 1,
  "app/history/HistoryClient.jsx": 1,
  "app/lists/ListsClient.jsx": 2,
  "app/continue-watching/ContinueWatchingClient.jsx": 1,
  "app/in-progress/InProgressClient.jsx": 1,
  "app/social/SocialClient.jsx": 1,
  "app/u/[username]/ProfileSection.jsx": 1,
  "app/u/[username]/ProfileTitleRow.jsx": 1,
  "app/lists/[listId]/page.jsx": 1,
  "app/favorites/FavoritesClient.jsx": 1,
  "app/watchlist/WatchlistClient.jsx": 1,
  "app/dashboard/[section]/DashboardSectionClient.jsx": 1,
  "components/discover/DiscoverClient.jsx": 1,
  "components/lists/ListDetailsTools.jsx": 1,
  "components/navigation/Navbar.jsx": 1,
  "components/details/CreditFilterControls.jsx": 1,
};

test("todos los desplegables de menú usan DropdownPresence", async () => {
  for (const [path, count] of Object.entries(MENUS)) {
    const src = await read(path);
    assert.equal(src.match(/<DropdownPresence\b/g)?.length ?? 0, count, path);
    // La receta de framer que estaba copiada en cada archivo.
    assert.doesNotMatch(src, /y: 8, scale: 0\.98/, path);
  }
});

test("el componente mantiene la salida montada y sin pulsaciones", async () => {
  const src = await read("components/ui/DropdownPresence.jsx");
  assert.match(src, /sv-inline-menu/);
  assert.match(src, /data-closing=/);
  assert.match(src, /inert=\{closing\}/);
  assert.match(src, /onAnimationEnd/);
  assert.match(src, /setTimeout/);
});

test("apertura y cierre en CSS, sin opacidad ni transform en la caja", async () => {
  const css = await read("app/globals.css");
  assert.match(css, /\.sv-inline-menu \{\s*animation: sv-inline-menu-in 180ms cubic-bezier\(0\.22, 1, 0\.36, 1\) backwards;/);
  assert.match(css, /\.sv-inline-menu\[data-closing\] \{[^}]*sv-inline-menu-out 130ms cubic-bezier\(0\.4, 0, 1, 1\) forwards;/);
  for (const name of ["sv-inline-menu-in", "sv-inline-menu-out"]) {
    const frames = css.match(new RegExp(`@keyframes ${name} \\{([\\s\\S]*?)\\n\\}`))?.[1];
    assert.ok(frames, name);
    assert.match(frames, /clip-path/);
    assert.doesNotMatch(frames, /opacity|transform/);
  }
  assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\.sv-inline-menu,[\s\S]{0,220}visibility: hidden/);
});
