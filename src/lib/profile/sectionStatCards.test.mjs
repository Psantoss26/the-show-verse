import assert from "node:assert/strict";
import test from "node:test";
import { setActiveLanguage } from "../language/activeLanguage.js";
import { SPANISH } from "../language/spanish.js";
import { formatStars, profileSectionStatCards } from "./sectionStatCards.js";

const data = {
  sections: { activity: 40, watched: 30, reviews: 4, favorites: 12, watchlist: 9, ratings: 21 },
  stats: { episodes: 512 },
  highlights: { activityThisMonth: 17, reviewLikes: 6, favoritesAverage: 8.5, watchlistThisMonth: 2, ratingsAverage: 7 },
};

const pairs = (tab, input = data) =>
  profileSectionStatCards(tab, input)?.map((card) => [card.label, card.value]);

test("cada sección: número de elementos y su dato", () => {
  assert.deepEqual(pairs("activity"), [["Actividades", 40], ["Este mes", 17]]);
  assert.deepEqual(pairs("watched"), [["Títulos", 30], ["Episodios", 512]]);
  assert.deepEqual(pairs("reviews"), [["Reseñas", 4], ["Me gusta", 6]]);
  assert.deepEqual(pairs("favorites"), [["Favoritos", 12], ["Nota media", "8,5"]]);
  assert.deepEqual(pairs("watchlist"), [["Pendientes", 9], ["Este mes", 2]]);
  assert.deepEqual(pairs("ratings"), [["Puntuaciones", 21], ["Nota media", "7,0"]]);
});

test("las demás pestañas conservan Películas y Series", () => {
  for (const tab of ["profile", "level", "statistics", "neuronal", "lists", "social"]) {
    assert.equal(profileSectionStatCards(tab, data), null);
  }
});

test("sin el dato (servidor anterior o sin notas) se pinta un guion", () => {
  assert.deepEqual(pairs("ratings", { sections: {} }), [["Puntuaciones", 0], ["Nota media", "—"]]);
  assert.deepEqual(pairs("reviews", {}), [["Reseñas", 0], ["Me gusta", "—"]]);
});

test("las medias estrellas llevan coma en español y punto en inglés", () => {
  assert.deepEqual([2.5, 4].map(formatStars), ["2,5", "4"]);
  setActiveLanguage({ ...SPANISH, lang: "en", tmdb: "en-US" });
  assert.deepEqual([2.5, 4].map(formatStars), ["2.5", "4"]);
  setActiveLanguage(SPANISH);
});
