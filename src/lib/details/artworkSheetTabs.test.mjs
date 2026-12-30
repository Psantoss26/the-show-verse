import assert from "node:assert/strict";
import test from "node:test";

import {
  buildArtworkSheetTabs,
  buildDetailModalArtworkTabs,
  imagesInLanguages,
  sheetTabImages,
  sheetTabLanguage,
} from "./artworkSheetTabs.js";

const posters = [
  { file_path: "/es.jpg", iso_639_1: "es" },
  { file_path: "/neutral-1.jpg", iso_639_1: null },
  { file_path: "/neutral-2.jpg", iso_639_1: null },
];
const backdrops = [
  { file_path: "/main.jpg", iso_639_1: null, from: "main" },
  { file_path: "/texto.jpg", iso_639_1: "en" },
  { file_path: "/limpio.jpg", iso_639_1: null },
];
const logos = [{ file_path: "/logo.png", iso_639_1: "es" }];

test("móvil: Portada (sin idioma por defecto, con las de idioma en el filtro), Tarjetas, Backdrop y Logo", () => {
  const tabs = buildArtworkSheetTabs({
    language: "es",
    mobile: true,
    posters,
    backdrops,
    logos,
    active: { mobilePoster: "/neutral-2.jpg", logo: "/logo.png" },
  });
  assert.deepEqual(tabs.map((tab) => [tab.id, tab.label]), [
    ["posters", "Portada"],
    ["cardPosters", "Tarjetas"],
    ["cardBackdrops", "Backdrop"],
    ["logos", "Logo"],
  ]);
  // Sin idioma (la elegida primero) y después las con idioma; abre filtrada
  // en «Sin idioma».
  assert.deepEqual(tabs[0].images.map((img) => img.file_path), ["/neutral-2.jpg", "/neutral-1.jpg", "/es.jpg"]);
  assert.equal(tabs[0].defaultLanguage, "none");
  assert.equal(tabs[0].activePath, "/neutral-2.jpg");
  assert.equal(tabs[0].kind, "mobilePoster");
});

test("escritorio: Portada, Fondo y Logo (Vista previa se edita en DetailModal)", () => {
  const tabs = buildArtworkSheetTabs({ language: "es", posters, backdrops, logos, active: { background: "/limpio.jpg" } });
  assert.deepEqual(tabs.map((tab) => tab.label), ["Portada", "Backdrop", "Fondo", "Logo"]);
  // Portada: todas, abierta en el idioma activo.
  assert.deepEqual(tabs[0].images.map((img) => img.file_path), ["/es.jpg", "/neutral-1.jpg", "/neutral-2.jpg"]);
  assert.equal(tabs[0].defaultLanguage, "es");
  // Fondo: sin idioma, la elegida primero.
  assert.deepEqual(tabs[2].images.map((img) => img.file_path), ["/limpio.jpg", "/main.jpg"]);
});

test("DetailModal: Vista previa (backdrop sin idioma de la galería) y Logo", () => {
  const tabs = buildDetailModalArtworkTabs({ language: "es", backdrops, logos, active: { logo: "/logo.png" } });
  assert.deepEqual(tabs.map((tab) => [tab.id, tab.label, tab.kind]), [
    ["backdrops", "Vista previa", "backdrop"],
    ["logos", "Logo", "logo"],
  ]);
  // Arte de la galería (no el `main`) y sin texto.
  assert.deepEqual(tabs[0].images.map((img) => img.file_path), ["/limpio.jpg"]);
  assert.equal(tabs[1].activePath, "/logo.png");
});

test("móvil sin portadas neutras: «Portada» abre en el idioma activo; pestañas vacías fuera", () => {
  const tabs = buildArtworkSheetTabs({ language: "es", mobile: true, posters: [posters[0]], backdrops: [], logos: [] });
  // Sin backdrops no hay pestaña «Backdrop».
  assert.deepEqual(tabs.map((tab) => tab.id), ["posters", "cardPosters"]);
  assert.deepEqual(tabs[0].images.map((img) => img.file_path), ["/es.jpg"]);
  assert.equal(tabs[0].defaultLanguage, "es");
});

test("móvil: una portada elegida con idioma va primera y marcada en «Portada»", () => {
  const tabs = buildArtworkSheetTabs({ language: "es", mobile: true, posters, backdrops, logos, active: { mobilePoster: "/es.jpg" } });
  const [portada] = tabs;
  assert.deepEqual(portada.images.map((img) => img.file_path), ["/es.jpg", "/neutral-1.jpg", "/neutral-2.jpg"]);
  assert.equal(portada.kind, "mobilePoster");
  assert.equal(portada.activePath, "/es.jpg");
  assert.equal("injectActive" in portada, false);
  assert.equal(tabs.some((tab) => tab.id === "localizedPosters"), false);
});

test("la elegida aparece aunque el filtro de su pestaña la deje fuera", () => {
  const [preview] = buildDetailModalArtworkTabs({ language: "es", backdrops, logos, active: { preview: "/texto.jpg" } });
  assert.deepEqual(preview.images.map((img) => img.file_path), ["/texto.jpg", "/limpio.jpg"]);
  assert.equal(preview.count, 2);
});

const paths = (images) => images.map((img) => img.file_path);
const inLanguages = (...codes) => codes.map((code) => ({ file_path: `/${code ?? "neutral"}.jpg`, iso_639_1: code }));

test("imagesInLanguages: las de los idiomas marcados; si no hay, inglés, luego otros idiomas y, sin ninguna con idioma, todas", () => {
  const mixed = inLanguages("fr", "en", null, "es", "es-ES");
  assert.deepEqual(paths(imagesInLanguages(mixed, ["es"])), ["/es.jpg", "/es-ES.jpg"]);
  assert.deepEqual(paths(imagesInLanguages(mixed, ["en"])), ["/en.jpg"]);
  assert.deepEqual(paths(imagesInLanguages(mixed, ["es", "en"])), ["/en.jpg", "/es.jpg", "/es-ES.jpg"]);
  assert.deepEqual(paths(imagesInLanguages(inLanguages("en", null, "ja"), ["es"])), ["/en.jpg"]);
  assert.deepEqual(paths(imagesInLanguages(inLanguages("fr", null, "ja"), ["es"])), ["/fr.jpg", "/ja.jpg"]);
  assert.deepEqual(paths(imagesInLanguages(inLanguages(null), ["es"])), ["/neutral.jpg"]);
});

test("imagesInLanguages: sin ningún idioma marcado, las de todos los idiomas", () => {
  assert.deepEqual(paths(imagesInLanguages(inLanguages("fr", "en", null, "es"), [])), ["/fr.jpg", "/en.jpg", "/es.jpg"]);
});

test("las pestañas con idioma traen español e inglés y abren en el idioma activo", () => {
  const mixed = inLanguages("ja", "en", null, "es");
  const both = ["/en.jpg", "/es.jpg"];
  for (const language of ["es", "en"]) {
    const build = (mobile) =>
      Object.fromEntries(
        buildArtworkSheetTabs({ mobile, language, posters: mixed, backdrops: mixed, logos: mixed }).map((tab) => [
          tab.id,
          [paths(tab.images), sheetTabLanguage(tab)],
        ]),
      );
    assert.deepEqual(build(false), {
      posters: [paths(mixed), language],
      cardBackdrops: [both, language],
      background: [["/neutral.jpg"], "all"],
      logos: [both, language],
    });
    assert.deepEqual(build(true), {
      posters: [["/neutral.jpg", ...both], "none"],
      cardPosters: [both, language],
      cardBackdrops: [both, language],
      logos: [both, language],
    });
    const [preview, logo] = buildDetailModalArtworkTabs({ language, backdrops: mixed, logos: mixed });
    assert.deepEqual([paths(preview.images), sheetTabLanguage(preview)], [["/neutral.jpg"], "all"]);
    assert.deepEqual([paths(logo.images), sheetTabLanguage(logo)], [both, language]);
  }
});

test("sin imágenes en el idioma activo se abre en inglés y, si tampoco hay, en «Todos»", () => {
  const opensIn = (...codes) =>
    sheetTabLanguage(
      buildArtworkSheetTabs({ language: "es", logos: inLanguages(...codes) }).find((tab) => tab.id === "logos"),
    );
  assert.equal(opensIn("en", "fr"), "en");
  assert.equal(opensIn("fr", "ja"), "all");
});

test("el filtro de idioma de la vista lateral: el de la pestaña conserva la elegida; los demás, solo los suyos", () => {
  const tab = buildArtworkSheetTabs({
    language: "es",
    logos: inLanguages("es", "en"),
    active: { logo: "/en.jpg" },
  }).find((item) => item.id === "logos");
  assert.equal(sheetTabLanguage(tab), "es");
  assert.deepEqual(paths(sheetTabImages(tab, "es")), ["/en.jpg", "/es.jpg"]);
  assert.deepEqual(paths(sheetTabImages(tab, "en")), ["/en.jpg"]);
  assert.deepEqual(paths(sheetTabImages(tab, "all")), ["/en.jpg", "/es.jpg"]);
});

test("móvil: «Portada» abre en el idioma de la elegida y «Sin idioma» no la mezcla", () => {
  const [portada] = buildArtworkSheetTabs({
    mobile: true,
    language: "es",
    posters: inLanguages("es", "en", null),
    active: { mobilePoster: "/en.jpg" },
  });
  assert.equal(sheetTabLanguage(portada), "en");
  assert.deepEqual(paths(sheetTabImages(portada, "none")), ["/neutral.jpg"]);
});

test("la elegida en otro idioma se sigue enseñando, la primera", () => {
  const mixed = inLanguages("es", "en");
  const tabs = buildArtworkSheetTabs({
    language: "es",
    posters: mixed,
    backdrops: mixed,
    logos: mixed,
    active: { poster: "/en.jpg", cardBackdrop: "/en.jpg", logo: "/en.jpg" },
  });
  for (const id of ["posters", "cardBackdrops", "logos"]) {
    assert.deepEqual(paths(tabs.find((tab) => tab.id === id).images), ["/en.jpg", "/es.jpg"]);
  }
  const [portada] = buildArtworkSheetTabs({
    mobile: true,
    language: "es",
    posters: inLanguages("es", "en", null),
    active: { mobilePoster: "/en.jpg" },
  });
  assert.deepEqual(paths(portada.images), ["/en.jpg", "/neutral.jpg", "/es.jpg"]);
});

test("móvil: «Tarjetas» guarda la portada de escritorio y solo marca la elegida a propósito", () => {
  const card = (active) =>
    buildArtworkSheetTabs({ language: "es", mobile: true, posters, backdrops, logos, active }).find(
      (tab) => tab.id === "cardPosters",
    );

  // Sin elección propia no hay marca, aunque la ficha de escritorio tenga una
  // portada automática.
  const auto = card({ poster: "/neutral-1.jpg", mobilePoster: "/neutral-2.jpg" });
  assert.equal(auto.kind, "poster");
  assert.equal(auto.activePath, null);
  // Solo portadas con idioma, como las de «Portada».
  assert.deepEqual(auto.images.map((img) => img.file_path), ["/es.jpg"]);

  // Una elegida antes sin idioma se sigue enseñando (primera y marcada).
  const chosen = card({ cardPoster: "/neutral-2.jpg", mobilePoster: "/es.jpg" });
  assert.equal(chosen.activePath, "/neutral-2.jpg");
  assert.deepEqual(chosen.images.map((img) => img.file_path), ["/neutral-2.jpg", "/es.jpg"]);
});

test('cada pestaña lleva la imagen del criterio automático (defaultPath)', () => {
  const posters = [{ file_path: '/p1.jpg', iso_639_1: 'en' }, { file_path: '/p2.jpg', iso_639_1: null }]
  const backdrops = [{ file_path: '/b1.jpg', iso_639_1: 'en' }, { file_path: '/b2.jpg', iso_639_1: null }]
  const logos = [{ file_path: '/l1.png', iso_639_1: 'en' }]
  const desktop = buildArtworkSheetTabs({
    language: "es",
    posters,
    backdrops,
    logos,
    defaults: { poster: '/p1.jpg', cardBackdrop: '/b1.jpg', background: '/b2.jpg', logo: '/l1.png' },
  })
  assert.deepEqual(
    desktop.map((tab) => [tab.id, tab.defaultPath]),
    [['posters', '/p1.jpg'], ['cardBackdrops', '/b1.jpg'], ['background', '/b2.jpg'], ['logos', '/l1.png']],
  )
  const mobile = buildArtworkSheetTabs({ language: "es", mobile: true, posters, backdrops, logos, defaults: { mobilePoster: '/p2.jpg', cardPoster: '/p1.jpg' } })
  assert.deepEqual(
    mobile.map((tab) => [tab.id, tab.defaultPath]),
    [['posters', '/p2.jpg'], ['cardPosters', '/p1.jpg'], ['cardBackdrops', null], ['logos', null]],
  )
  const modal = buildDetailModalArtworkTabs({ language: "es", backdrops, logos, defaults: { preview: '/b2.jpg', logo: '/l1.png' } })
  assert.deepEqual(modal.map((tab) => tab.defaultPath), ['/b2.jpg', '/l1.png'])
})
