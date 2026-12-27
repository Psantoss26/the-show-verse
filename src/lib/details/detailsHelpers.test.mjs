// Utilidades puras sacadas de DetailsClient: sentimientos de Trakt, temporadas,
// logo del hero, imagen de «Portadas y fondos», vídeos y premios de OMDb.
import test from "node:test";
import assert from "node:assert/strict";

import { formatTraktSentimentList } from "./traktSentiment.js";
import { setContentLocale } from "../language/activeLanguage.js";
import { getSeasonNumber, toRatingNumber } from "./seasonNumbers.js";
import { pickDefaultHeroLogo } from "./heroLogo.js";
import { artworkCardImage } from "./artworkCardImage.js";
import { normalizePlayableVideos } from "./videos.js";
import { normalizeOmdbAwards } from "./awardsText.js";
import { DETAILS_GALLERY_POSTER_SIZES, DETAILS_GALLERY_BACKDROP_SIZES } from "../tmdb/imageSrcSet.js";

test("sentimientos sin repetidos (ignorando tildes y mayúsculas) y con tope", () => {
  const items = [
    { sentiment_es: "Gran actuación" },
    { sentiment_es: "gran  ACTUACIÓN" },
    { sentiment_es: "" },
    { sentiment_es: "Ritmo lento" },
    { sentiment_es: "Final" },
  ];
  assert.deepEqual(formatTraktSentimentList(items), ["Gran actuación", "Ritmo lento", "Final"]);
  assert.deepEqual(formatTraktSentimentList(items, 1), ["Gran actuación"]);
  assert.deepEqual(formatTraktSentimentList(null), []);
});

test("formatTraktSentimentList: en inglés usa el original y, si falta, el español", () => {
  const items = [{ sentiment_es: "Gran reparto", sentiment_en: "Great cast" }, { sentiment_es: "Ritmo lento" }];
  setContentLocale("en-US");
  try {
    assert.deepEqual(formatTraktSentimentList(items), ["Great cast", "Ritmo lento"]);
  } finally {
    setContentLocale(null);
  }
  assert.deepEqual(formatTraktSentimentList(items), ["Gran reparto", "Ritmo lento"]);
});

test("número de temporada de Trakt o TMDb y nota válida", () => {
  assert.equal(getSeasonNumber({ number: 2, season_number: 5 }), 2);
  assert.equal(getSeasonNumber({ season_number: 0 }), 0);
  assert.equal(getSeasonNumber({ seasonNumber: "3" }), 3);
  assert.equal(getSeasonNumber({}), null);
  assert.equal(toRatingNumber("8.1"), 8.1);
  assert.equal(toRatingNumber(0), null);
  assert.equal(toRatingNumber("N/A"), null);
});

test("logo del hero: PNG primero, después el orden de idiomas y los votos", () => {
  const order = ["en", null, "es"];
  const logos = [
    { file_path: "/es.svg", iso_639_1: "es", vote_count: 99 },
    { file_path: "/en.svg", iso_639_1: "en", vote_count: 1 },
    { file_path: "/fr.png", iso_639_1: "fr", vote_count: 0 },
  ];
  assert.equal(pickDefaultHeroLogo(logos, order), "/fr.png");
  assert.equal(pickDefaultHeroLogo(logos.slice(0, 2), order), "/en.svg");
  assert.equal(pickDefaultHeroLogo(logos.slice(0, 2)), "/es.svg", "sin orden decide el voto");
  assert.equal(pickDefaultHeroLogo([], order), null);
});

test("tarjeta de «Portadas y fondos»: mismo src/srcSet/sizes que su precarga", () => {
  const poster = artworkCardImage({ isPoster: true, size: "w500" }, "/p.jpg");
  assert.equal(poster.src, "https://image.tmdb.org/t/p/w500/p.jpg");
  assert.equal(poster.sizes, DETAILS_GALLERY_POSTER_SIZES);
  const logo = artworkCardImage({ isLogoTab: true, size: "w500" }, "/l.png");
  assert.match(logo.srcSet, /w185\/l\.png 185w/);
  const backdrop = artworkCardImage({ size: "w780" }, "/b.jpg");
  assert.equal(backdrop.sizes, DETAILS_GALLERY_BACKDROP_SIZES);
  assert.deepEqual(artworkCardImage({ size: "w780" }, "/b.jpg"), backdrop);
});

test("vídeos reproducibles desde la respuesta de TMDb o una lista", () => {
  const yt = { site: "YouTube", key: "a", type: "Trailer" };
  const raw = { results: [yt, { ...yt }, { site: "Other", key: "b" }] };
  assert.deepEqual(normalizePlayableVideos(raw), [yt]);
  assert.deepEqual(normalizePlayableVideos([yt]), [yt]);
  assert.deepEqual(normalizePlayableVideos(null), []);
});

test("premios de OMDb: «N/A» y vacío son null", () => {
  assert.equal(normalizeOmdbAwards(" Won 3 Oscars. "), "Won 3 Oscars.");
  assert.equal(normalizeOmdbAwards("N/A"), null);
  assert.equal(normalizeOmdbAwards(undefined), null);
});
