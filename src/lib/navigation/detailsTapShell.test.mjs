import { test } from "node:test";
import assert from "node:assert/strict";
import { isDetailsPath, isPortraitImage, isRecentTouch, rscNavigationTarget, tmdbImagePath } from "./detailsTapShell.js";

const HERE = "https://tsv.test/movies?sort=popular";
const nav = { headers: { RSC: "1", "Next-Router-State-Tree": "%5B%5D" } };

test("una navegación RSC a una ficha da su ruta (la capa sale sin esperar al servidor)", () => {
  const target = rscNavigationTarget("/details/movie/550?_rsc=abc", nav, HERE);
  assert.equal(target, "/details/movie/550");
  assert.equal(isDetailsPath(target), true);
  assert.equal(rscNavigationTarget(new URL("https://tsv.test/details/tv/1399?_rsc=x"), { headers: new Headers({ rsc: "1" }) }, HERE), "/details/tv/1399");
  assert.equal(rscNavigationTarget("/details/person/31?_rsc=1", { headers: [["rsc", "1"]] }, HERE), "/details/person/31");
});

test("precargas, acciones de servidor, peticiones normales y refrescos no cuentan", () => {
  assert.equal(rscNavigationTarget("/details/movie/550?_rsc=a", { headers: { RSC: "1", "Next-Router-Prefetch": "1" } }, HERE), null);
  assert.equal(rscNavigationTarget("/details/movie/550?_rsc=a", { headers: { RSC: "1", "Next-Router-Segment-Prefetch": "/_tree" } }, HERE), null);
  assert.equal(rscNavigationTarget("/details/movie/550", { method: "POST", headers: { RSC: "1", "Next-Action": "x" } }, HERE), null);
  assert.equal(rscNavigationTarget("/api/tmdb/details/movie/550", {}, HERE), null);
  assert.equal(rscNavigationTarget("/movies?_rsc=a", nav, HERE), null);
  assert.equal(rscNavigationTarget("https://otro.test/details/movie/1?_rsc=a", nav, HERE), null);
});

test("otras páginas son navegación, pero no ficha (quitan la capa)", () => {
  const target = rscNavigationTarget("/favorites?_rsc=a", nav, HERE);
  assert.equal(target, "/favorites");
  assert.equal(isDetailsPath(target), false);
});

test("solo tras un toque reciente", () => {
  assert.equal(isRecentTouch(null, 1000), false);
  assert.equal(isRecentTouch(1000, 1100), true);
  assert.equal(isRecentTouch(1000, 3000), false);
});

test("ruta TMDb del póster de la tarjeta, directa o a través de next/image", () => {
  assert.equal(tmdbImagePath("https://image.tmdb.org/t/p/w342/abc.jpg"), "/abc.jpg");
  assert.equal(tmdbImagePath("/_next/image?url=https%3A%2F%2Fimage.tmdb.org%2Ft%2Fp%2Fw185%2Fxyz.webp&w=384&q=75"), "/xyz.webp");
  assert.equal(tmdbImagePath("https://image.tmdb.org/t/p/original/o.png"), "/o.png");
  assert.equal(tmdbImagePath("https://otro.test/poster.jpg"), null);
  assert.equal(tmdbImagePath(""), null);
});

test("solo cuenta como póster una imagen vertical", () => {
  assert.equal(isPortraitImage(342, 513), true);
  assert.equal(isPortraitImage(500, 281), false);
  assert.equal(isPortraitImage(0, 0), false);
});
