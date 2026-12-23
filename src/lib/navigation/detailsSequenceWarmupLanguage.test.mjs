import "../testing/registerPathAlias.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";

const { pickSequenceWarmupArtwork } = await import("./detailsSequenceWarmup.js");
const data = {
  images: {
    posters: [
      { file_path: "/en.jpg", iso_639_1: "en" },
      { file_path: "/es.jpg", iso_639_1: "es" },
    ],
  },
};

test("se precarga la portada del idioma elegido", () => {
  assert.equal(pickSequenceWarmupArtwork(data, {}, "es").posters[0], "/es.jpg");
  assert.equal(pickSequenceWarmupArtwork(data, {}).posters[0], "/en.jpg");
});
