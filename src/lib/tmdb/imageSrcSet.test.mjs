import assert from "node:assert/strict";
import test from "node:test";

import { tmdbThumbSrcSet } from "./imageSrcSet.js";

test("tmdbThumbSrcSet: ofrece tamaños de miniatura a partir de la URL", () => {
  assert.equal(
    tmdbThumbSrcSet("https://image.tmdb.org/t/p/w342/abc.jpg"),
    "https://image.tmdb.org/t/p/w185/abc.jpg 185w, https://image.tmdb.org/t/p/w342/abc.jpg 342w, https://image.tmdb.org/t/p/w500/abc.jpg 500w",
  );
});

test("tmdbThumbSrcSet: sin srcSet si la imagen no es de TMDb", () => {
  assert.equal(tmdbThumbSrcSet("https://trakt.tv/images/poster.jpg"), undefined);
  assert.equal(tmdbThumbSrcSet("/logo.png"), undefined);
  assert.equal(tmdbThumbSrcSet(null), undefined);
});
