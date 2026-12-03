import { test } from "node:test";
import assert from "node:assert/strict";
import { detailsMobileHeroTarget, mobileHeroImageUrl, resolveMobileHeroPoster } from "./mobileHeroPrediction.js";
import { pickMobileHeroPosterPath } from "./tmdbImages.js";

const details = {
  poster_path: "/main-es.jpg",
  images: {
    posters: [
      { file_path: "/main-es.jpg", iso_639_1: "es", width: 2000, height: 3000 },
      { file_path: "/en.jpg", iso_639_1: "en", width: 2000, height: 3000 },
      { file_path: "/textless-a.jpg", iso_639_1: null, width: 1000, height: 1500 },
      { file_path: "/textless-b.jpg", iso_639_1: null, width: 2000, height: 3000 },
    ],
  },
};

test("la selección propia manda, luego la más votada, luego la automática del SSR", () => {
  assert.equal(resolveMobileHeroPoster({ selected: "/mine.jpg", community: { mobilePoster: "/voted.jpg" }, details }), "/mine.jpg");
  assert.equal(resolveMobileHeroPoster({ selected: null, community: { mobilePoster: "/voted.jpg" }, details }), "/voted.jpg");
  // La misma que precarga MobilePosterPreload (y que elige la ficha).
  const auto = resolveMobileHeroPoster({ selected: null, community: {}, details });
  assert.equal(auto, "/textless-b.jpg");
  assert.equal(auto, pickMobileHeroPosterPath({ posterPath: details.poster_path, posters: details.images.posters }));
});

test("la más votada de otra capa no cuenta para la cabecera móvil", () => {
  assert.equal(resolveMobileHeroPoster({ selected: null, community: { poster: "/card.jpg" }, details }), "/textless-b.jpg");
});

test("si una fuente falla no se adivina", () => {
  assert.equal(resolveMobileHeroPoster({ selected: undefined, community: {}, details }), null);
  assert.equal(resolveMobileHeroPoster({ selected: null, community: undefined, details }), null);
  assert.equal(resolveMobileHeroPoster({ selected: null, community: {}, details: null }), null);
  // Con la selección propia no hacen falta los detalles.
  assert.equal(resolveMobileHeroPoster({ selected: "/mine.jpg", community: {}, details: null }), "/mine.jpg");
});

test("solo fichas de película o serie del mismo origen", () => {
  const origin = "https://tsv.test";
  assert.deepEqual(detailsMobileHeroTarget("/details/movie/550", origin), { type: "movie", id: "550" });
  assert.deepEqual(detailsMobileHeroTarget("https://tsv.test/details/tv/1399/", origin), { type: "tv", id: "1399" });
  assert.equal(detailsMobileHeroTarget("/details/tv/1399/season/1", origin), null);
  assert.equal(detailsMobileHeroTarget("/details/person/31", origin), null);
  assert.equal(detailsMobileHeroTarget("https://otro.test/details/movie/550", origin), null);
});

test("la URL es la w500 que pide la ficha", () => {
  assert.equal(mobileHeroImageUrl("/x.jpg"), "https://image.tmdb.org/t/p/w500/x.jpg");
  assert.equal(mobileHeroImageUrl(null), null);
});
