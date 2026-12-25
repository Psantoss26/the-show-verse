import assert from "node:assert/strict";
import test from "node:test";

import { communityArtworkInLanguage } from "./communityArtworkLanguage.js";

const images = {
  posters: [{ file_path: "/es.jpg", iso_639_1: "es" }, { file_path: "/en.jpg", iso_639_1: "en" }],
  backdrops: [{ file_path: "/b-en.jpg", iso_639_1: "en" }],
  logos: [{ file_path: "/l-es.png", iso_639_1: "es" }],
};

test("sin idioma de portadas elegido, la más votada no cambia", () => {
  const votes = { poster: "/en.jpg" };
  assert.equal(communityArtworkInLanguage(votes, images, null), votes);
});

test("con idioma elegido solo quedan las más votadas en ese idioma", () => {
  const votes = { poster: "/en.jpg", cardBackdrop: "/b-en.jpg", backdrop: "/b-en.jpg", logo: "/l-es.png" };
  assert.deepEqual(communityArtworkInLanguage(votes, images, "es"), { logo: "/l-es.png" });
  assert.deepEqual(communityArtworkInLanguage(votes, images, "en"), {
    poster: "/en.jpg", cardBackdrop: "/b-en.jpg", backdrop: "/b-en.jpg",
  });
});

test("las imágenes sin texto por diseño (fondo y portada móvil) se conservan", () => {
  const votes = { background: "/x.jpg", mobilePoster: "/y.jpg" };
  assert.deepEqual(communityArtworkInLanguage(votes, images, "es"), votes);
});

test("sin votos no falla", () => {
  assert.equal(communityArtworkInLanguage(null, images, "es"), null);
});

test("la imagen principal sin idioma no tapa a su copia con idioma", () => {
  const images = { posters: [{ file_path: "/p.jpg", from: "main" }, { file_path: "/p.jpg", iso_639_1: "es" }] };
  assert.deepEqual(communityArtworkInLanguage({ poster: "/p.jpg" }, images, "es"), { poster: "/p.jpg" });
});

test("en español, la más votada de otro país cede si hay una de España", () => {
  const mx = { file_path: "/mx.jpg", iso_639_1: "es", iso_3166_1: "MX" };
  const spain = { file_path: "/spain.jpg", iso_639_1: "es", iso_3166_1: "ES" };
  assert.deepEqual(communityArtworkInLanguage({ poster: "/mx.jpg" }, { posters: [mx, spain] }, "es"), {});
  assert.deepEqual(communityArtworkInLanguage({ poster: "/spain.jpg" }, { posters: [mx, spain] }, "es"), { poster: "/spain.jpg" });
  assert.deepEqual(communityArtworkInLanguage({ poster: "/mx.jpg" }, { posters: [mx] }, "es"), { poster: "/mx.jpg" });
});
