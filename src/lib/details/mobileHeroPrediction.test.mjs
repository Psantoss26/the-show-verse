import { test } from "node:test";
import assert from "node:assert/strict";
import { detailsMobileHeroTarget, mobileHeroImageUrl, resolveMobileHeroPoster, resolveSeasonHeroPoster } from "./mobileHeroPrediction.js";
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

test("solo fichas del mismo origen: título, temporada o episodio", () => {
  const origin = "https://tsv.test";
  assert.deepEqual(detailsMobileHeroTarget("/details/movie/550", origin), { type: "movie", id: "550" });
  assert.deepEqual(detailsMobileHeroTarget("https://tsv.test/details/tv/1399/", origin), { type: "tv", id: "1399" });
  assert.deepEqual(detailsMobileHeroTarget("/details/tv/1399/season/1", origin), { type: "season", id: "1399", season: "1" });
  assert.deepEqual(detailsMobileHeroTarget("/details/tv/1399/season/0/episode/3", origin), { type: "episode", id: "1399", season: "0", episode: "3" });
  assert.equal(detailsMobileHeroTarget("/details/movie/550/season/1", origin), null);
  assert.equal(detailsMobileHeroTarget("/details/person/31", origin), null);
  assert.equal(detailsMobileHeroTarget("https://otro.test/details/movie/550", origin), null);
});

test("la URL es la w500 que pide la ficha", () => {
  assert.equal(mobileHeroImageUrl("/x.jpg"), "https://image.tmdb.org/t/p/w500/x.jpg");
  assert.equal(mobileHeroImageUrl(null), null);
});

test("temporada: la propia, la más votada, la de la escalera de idioma y la de TMDb", () => {
  const all = { custom: "/mine.jpg", community: "/voted.jpg", ladder: { poster: "/ladder.jpg" }, posterPath: "/tmdb.jpg" };
  assert.equal(resolveSeasonHeroPoster(all), "/mine.jpg");
  assert.equal(resolveSeasonHeroPoster({ ...all, custom: null }), "/voted.jpg");
  assert.equal(resolveSeasonHeroPoster({ ...all, custom: null, community: null }), "/ladder.jpg");
  assert.equal(resolveSeasonHeroPoster({ ...all, custom: null, community: null, ladder: { poster: null } }), "/tmdb.jpg");
});

test("temporada: con una fuente caída o sin póster propio no se adivina", () => {
  assert.equal(resolveSeasonHeroPoster({ community: undefined, ladder: { poster: "/ladder.jpg" } }), null);
  assert.equal(resolveSeasonHeroPoster({ community: null, ladder: undefined, posterPath: "/tmdb.jpg" }), null);
  // Sin póster de temporada la página usa el de la serie, que aquí no se tiene.
  assert.equal(resolveSeasonHeroPoster({ community: null, ladder: { poster: null }, posterPath: null }), null);
});
