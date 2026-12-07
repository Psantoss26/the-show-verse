import assert from "node:assert/strict";
import test from "node:test";

import {
  ARTWORK_DESKTOP_TABS,
  ARTWORK_RES_OPTIONS,
  artworkImageAlt,
  artworkLoadingCardsCount,
  artworkResFilterLabel,
  artworkRowBreakpoints,
  artworkSelectKind,
  artworkTabLabel,
  getArtworkSlidesPerView,
  imgResBucket,
  imgResLabel,
} from "./artworkGallery.js";

test("resolución: el lado más largo decide la categoría", () => {
  assert.equal(imgResBucket({ width: 3840, height: 2160 }), "4k");
  assert.equal(imgResBucket({ width: 2000, height: 3000 }), "2k");
  assert.equal(imgResBucket({ width: 1920, height: 1080 }), "1080p");
  assert.equal(imgResBucket({ width: 780, height: 1280 }), "720p");
  assert.equal(imgResBucket({ width: 500, height: 750 }), "sd");
  assert.equal(imgResBucket(null), "sd");
});

test("etiqueta W×H solo con las dos medidas", () => {
  assert.equal(imgResLabel({ width: 1920, height: 1080 }), "1920×1080");
  assert.equal(imgResLabel({ width: "2000", height: "3000" }), "2000×3000");
  assert.equal(imgResLabel({ width: 1920 }), null);
  assert.equal(imgResLabel(undefined), null);
});

test("filtro de resolución: etiqueta de cada opción y 4K por defecto", () => {
  for (const opt of ARTWORK_RES_OPTIONS) {
    assert.equal(artworkResFilterLabel(opt.id), opt.label);
  }
  assert.equal(artworkResFilterLabel("otro"), "4K");
});

test("pestañas de escritorio y sus nombres", () => {
  assert.deepEqual(ARTWORK_DESKTOP_TABS.map(artworkTabLabel), [
    "Portada",
    "Backdrop",
    "Fondo",
    "Logo",
  ]);
});

test("precarga: en pósters, las tarjetas que se ven; en apaisadas, alguna más", () => {
  for (const [width, { slidesPerView }] of Object.entries(artworkRowBreakpoints(true))) {
    assert.equal(getArtworkSlidesPerView(Number(width), true), slidesPerView);
  }
  for (const [width, { slidesPerView }] of Object.entries(artworkRowBreakpoints(false))) {
    assert.ok(getArtworkSlidesPerView(Number(width), false) >= slidesPerView);
  }
  assert.equal(getArtworkSlidesPerView(320, true), 3);
  assert.equal(getArtworkSlidesPerView(1440, false), 6);
  assert.equal(getArtworkSlidesPerView(1100, false), 5);
  assert.equal(getArtworkSlidesPerView(320, false), 4);
});

test("esqueletos: entre 1 y lo que cabe", () => {
  assert.equal(artworkLoadingCardsCount(null, true), 7);
  assert.equal(artworkLoadingCardsCount([], false), 4);
  assert.equal(artworkLoadingCardsCount([1, 2], true), 2);
  assert.equal(artworkLoadingCardsCount(new Array(20), false), 4);
});

test("tipo elegido al pulsar una imagen", () => {
  assert.equal(artworkSelectKind({ tab: "logos", isLogoTab: true }), "logo");
  assert.equal(
    artworkSelectKind({ tab: "posters", isMobilePosterTab: true }),
    "mobilePoster",
  );
  assert.equal(artworkSelectKind({ tab: "posters" }), "poster");
  assert.equal(artworkSelectKind({ tab: "cardPosters" }), "poster");
  assert.equal(artworkSelectKind({ tab: "cardBackdrops" }), "cardBackdrop");
  assert.equal(artworkSelectKind({ tab: "backdrops" }), "preview");
  assert.equal(artworkSelectKind({ tab: "background" }), "background");
});

test("texto alternativo según el tipo de imagen", () => {
  assert.equal(artworkImageAlt({ isPoster: true }, "Dune"), "Portada de Dune");
  assert.equal(
    artworkImageAlt({ isPoster: true, isLocalizedPosterTab: true }, "Dune"),
    "Portada con idioma de Dune",
  );
  assert.equal(
    artworkImageAlt({ isPoster: true, isMobilePosterTab: true }, "Dune"),
    "Portada sin idioma de Dune",
  );
  assert.equal(
    artworkImageAlt({ isPoster: true, isCardPosterTab: true }, "Dune"),
    "Portada de tarjetas de Dune",
  );
  assert.equal(artworkImageAlt({ isLogoTab: true }, "Dune"), "Logo de Dune");
  assert.equal(artworkImageAlt({ isBackdropTab: true }, "Dune"), "Vista previa de Dune");
  assert.equal(artworkImageAlt({}, "Dune"), "Fondo de Dune");
});
