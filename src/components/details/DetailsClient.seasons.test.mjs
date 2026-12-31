import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { getSeasonNumber } from "../../lib/details/seasonNumbers.js";
import { selectVisibleSeasons } from "../../lib/details/episodeRatings.js";

const section = await readFile(new URL("./SeasonsSection.jsx", import.meta.url), "utf8");
// Ejecuta la selección real (useEpisodeRatings) con Trakt pendiente, fallido y resuelto.
const selectSeasons = (data, tSeasons) => selectVisibleSeasons(data?.seasons, tSeasons?.items);
const tmdb = [{ season_number: 0 }, { season_number: 1, poster_path: "/one.jpg" }, { season_number: 2 }];

test("las temporadas de TMDb aparecen antes de que Trakt responda y sobreviven a errores", () => {
  for (const state of [{ loading: false, items: [] }, { loading: true, items: [] }, { error: "Timeout", items: [] }]) {
    assert.deepEqual(selectSeasons({ seasons: tmdb }, state, getSeasonNumber), tmdb.slice(1));
  }
});

test("la respuesta de Trakt no cambia la estructura de temporadas de TMDb", () => {
  assert.deepEqual(selectSeasons({ seasons: tmdb }, { items: [{ number: 1 }] }, getSeasonNumber), tmdb.slice(1));
});

test("Trakt sigue disponible como respaldo cuando faltan temporadas de TMDb", () => {
  const items = [{ number: 0 }, { number: 1 }, { number: 2 }, {}];
  assert.deepEqual(selectSeasons({}, { items }, getSeasonNumber), items.slice(1, 3));
  assert.deepEqual(selectSeasons({}, {}, getSeasonNumber), []);
});

test("la serie con solo 1 temporada muestra recuadro (cards) en vista móvil de detailsclient y en escritorio", () => {
  assert.match(section, /itemsCount === 1\)\s*return "cards"/);
});

test("las series con 2 o 3 temporadas muestran recuadros en escritorio", () => {
  assert.match(section, /!isMobile && \(itemsCount === 2 \|\| itemsCount === 3\)\)\s*return "cards"/);
});

test("en vista móvil con más de 1 temporada se muestra el carrusel de pósters", () => {
  assert.match(section, /if \(isMobile\)\s*return "posters"/);
});

test("en el modal, una temporada sin póster cae al de la serie (`posterPath` en sus datos)", async () => {
  const hook = await readFile(new URL("./useSeasonCardItems.js", import.meta.url), "utf8");
  const modalData = await readFile(new URL("../dashboard/useDetailModalData.js", import.meta.url), "utf8");
  assert.match(modalData, /^\s*posterPath: null,/m);
  assert.match(hook, /const showPosterPath = data\?\.posterPath \|\| item\?\.poster_path \|\| null;/);
  assert.equal(hook.match(/fallbackPosterPath: showPosterPath,/g)?.length, 2);
  assert.doesNotMatch(hook, /data\?\.poster_path/);
});
