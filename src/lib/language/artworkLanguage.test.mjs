import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  artworkChangeLanguage,
  artworkEntryForLanguage,
  artworkLanguage,
  artworkLanguageQuery,
  localArtworkKey,
  withArtworkLanguage,
  setArtworkLanguageForTests,
} from "./artworkLanguage.js";

afterEach(() => setArtworkLanguageForTests(null));

const entry = {
  poster: "/es.jpg",
  logo: "/es.png",
  background: "/comun.jpg",
  mobilePoster: "/movil.jpg",
  langs: { en: { poster: "/en.jpg" } },
};

test("en español vale lo elegido en español y lo común, sin el bloque de idiomas", () => {
  assert.deepEqual(artworkEntryForLanguage("movie", entry, "es"), {
    poster: "/es.jpg",
    logo: "/es.png",
    background: "/comun.jpg",
    mobilePoster: "/movil.jpg",
  });
});

test("en inglés las imágenes con texto salen solo de lo elegido en inglés", () => {
  assert.deepEqual(artworkEntryForLanguage("tv", entry, "en"), {
    poster: "/en.jpg",
    background: "/comun.jpg",
    mobilePoster: "/movil.jpg",
  });
});

test("en una colección el fondo también lleva idioma, y en una temporada solo el póster", () => {
  assert.deepEqual(artworkEntryForLanguage("collection", { background: "/es.jpg" }, "en"), {});
  assert.deepEqual(artworkEntryForLanguage("season", { poster: "/es.jpg", logo: "/x.png" }, "en"), { logo: "/x.png" });
});

test("una entrada ausente o rota es una entrada vacía", () => {
  for (const value of [null, undefined, "x", { langs: "x" }]) {
    assert.deepEqual(artworkEntryForLanguage("movie", value, "en"), {});
  }
});

test("«show» cuenta como serie", () => {
  assert.equal(artworkChangeLanguage({ type: "show", kind: "logo", language: "en" }), "en");
  assert.equal(artworkChangeLanguage({ type: "tv", kind: "background", language: "en" }), "any");
  assert.equal(artworkChangeLanguage({ type: "tv", kind: "poster", language: "en-US" }), "en");
  assert.equal(artworkChangeLanguage({ type: "tv", kind: "poster" }), "es");
});

test("la copia local y la consulta solo cambian fuera del español", () => {
  assert.equal(artworkLanguage(), "es");
  assert.equal(localArtworkKey("movie", 5, "poster"), "showverse:movie:5:poster");
  assert.equal(artworkLanguageQuery(), "");

  setArtworkLanguageForTests("en");
  assert.equal(artworkLanguage(), "en");
  assert.equal(localArtworkKey("movie", 5, "poster"), "showverse:movie:5:poster:en");
  assert.equal(localArtworkKey("show", 5, "logo"), "showverse:tv:5:logo:en");
  assert.equal(localArtworkKey("movie", 5, "background"), "showverse:movie:5:background");
  assert.equal(artworkLanguageQuery(), "art=en");
});

test("la tabla es la misma que la del servidor", async () => {
  const server = await import("../../../backend/src/lib/artworkLanguage.js");
  for (const type of ["movie", "tv", "season", "collection", "person"]) {
    for (const kind of ["poster", "cardBackdrop", "logo", "background", "backdrop", "mobilePoster"]) {
      const change = { type, kind, language: "en" };
      assert.equal(artworkChangeLanguage(change), server.artworkChangeLanguage(change), `${type}/${kind}`);
    }
  }
});

test("withArtworkLanguage añade el idioma a la dirección, y en español no la toca", () => {
  assert.equal(withArtworkLanguage("/x/artwork", "en"), "/x/artwork?art=en");
  assert.equal(withArtworkLanguage("/x/artwork?ids=1,2", "en-US"), "/x/artwork?ids=1,2&art=en");
  assert.equal(withArtworkLanguage("/x/artwork", "es"), "/x/artwork");
  assert.equal(withArtworkLanguage("/x/artwork", null), "/x/artwork");
  assert.equal(withArtworkLanguage("/x/artwork", "fr&x=1"), "/x/artwork");
});
