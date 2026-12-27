import assert from "node:assert/strict";
import test from "node:test";

import {
  TITLE_PEEK_ATTR,
  exceedsPeekMoveTolerance,
  isControlInsideLink,
  titlePeekAttrs,
  titlePeekEpisodeAttrs,
  titlePeekItemFromAttr,
  titlePeekItemFromHref,
  titlePeekSeasonAttrs,
} from "./titlePeek.mjs";

test("reconoce los enlaces a fichas de películas, series y episodios", () => {
  assert.deepEqual(titlePeekItemFromHref("/details/movie/603"), {
    id: 603,
    media_type: "movie",
    detailsHref: "/details/movie/603",
  });
  assert.deepEqual(titlePeekItemFromHref("/details/tv/1399/?from=home"), {
    id: 1399,
    media_type: "tv",
    detailsHref: "/details/tv/1399/",
  });
  assert.deepEqual(titlePeekItemFromHref("/details/tv/1399/season/1/episode/2"), {
    media_type: "episode",
    id: 1399,
    showId: 1399,
    seasonNumber: 1,
    episodeNumber: 2,
    detailsHref: "/details/tv/1399/season/1/episode/2",
  });
});

test("ignora personas, temporadas, otras webs y enlaces rotos", () => {
  assert.equal(titlePeekItemFromHref("/details/person/287"), null);
  assert.equal(titlePeekItemFromHref("/details/tv/1399/season/1"), null);
  assert.equal(titlePeekItemFromHref("/details/movie/abc"), null);
  assert.equal(titlePeekItemFromHref("/details/movie/0"), null);
  assert.equal(
    titlePeekItemFromHref("https://example.com/details/movie/603"),
    null,
  );
  assert.equal(titlePeekItemFromHref(""), null);
  assert.equal(titlePeekItemFromHref(null), null);
});

test("lee y escribe el atributo de las tarjetas sin enlace", () => {
  assert.deepEqual(titlePeekAttrs({ id: 603, media_type: "movie" }), {
    "data-sv-peek": "movie:603",
  });
  assert.deepEqual(titlePeekAttrs({ id: 1399, first_air_date: "2011-04-17" }), {
    "data-sv-peek": "tv:1399",
  });
  assert.deepEqual(titlePeekAttrs({ id: 1399 }, "tv"), {
    "data-sv-peek": "tv:1399",
  });
  assert.deepEqual(titlePeekAttrs({}), {});

  assert.deepEqual(titlePeekItemFromAttr("movie:603"), {
    id: 603,
    media_type: "movie",
  });
  assert.equal(titlePeekItemFromAttr("tv:1399:1:2")?.media_type, "episode");
  assert.equal(titlePeekItemFromAttr("person:287"), null);
  assert.equal(titlePeekItemFromAttr("movie:"), null);
});

test("los episodios sin enlace llevan su propio atributo", () => {
  const attrs = titlePeekEpisodeAttrs(1399, 1, 2);
  assert.deepEqual(attrs, { "data-sv-peek": "tv:1399:1:2" });
  assert.deepEqual(titlePeekItemFromAttr(attrs["data-sv-peek"]), {
    media_type: "episode",
    id: 1399,
    showId: 1399,
    seasonNumber: 1,
    episodeNumber: 2,
    detailsHref: "/details/tv/1399/season/1/episode/2",
  });
  assert.deepEqual(titlePeekEpisodeAttrs(1399, 0, 3)["data-sv-peek"], "tv:1399:0:3");
  assert.deepEqual(titlePeekEpisodeAttrs(1399, null, 2), {});
  assert.deepEqual(titlePeekEpisodeAttrs(1399, 1, 0), {});
  assert.deepEqual(titlePeekEpisodeAttrs(null, 1, 2), {});
});

test("las temporadas solo se reconocen por el atributo", () => {
  assert.deepEqual(titlePeekSeasonAttrs(1399, 0), {
    "data-sv-peek": "season:1399:0",
  });
  assert.deepEqual(titlePeekSeasonAttrs(null, 1), {});
  assert.deepEqual(titlePeekItemFromAttr("season:1399:2"), {
    media_type: "season",
    id: 1399,
    showId: 1399,
    seasonNumber: 2,
    detailsHref: "/details/tv/1399/season/2",
  });
  assert.equal(titlePeekItemFromAttr("season:1399"), null);
  assert.equal(titlePeekItemFromAttr("season:1399:-1"), null);
  assert.equal(titlePeekItemFromAttr("season:abc:1"), null);
});

test("un desplazamiento de más de 10 px cancela la pulsación larga", () => {
  const start = { x: 100, y: 100 };
  assert.equal(exceedsPeekMoveTolerance(start, { x: 106, y: 106 }), false);
  assert.equal(exceedsPeekMoveTolerance(start, { x: 100, y: 112 }), true);
});

// Nodo mínimo: `closest` sube por `parent` comparando con una lista de
// coincidencias; `contains` recorre los descendientes por `parent`.
function fakeNode(name, parent = null, matches = false) {
  const node = {
    name,
    parent,
    closest: (_selector) => {
      for (let n = node; n; n = n.parent) if (n.matches) return n;
      return null;
    },
    contains: (other) => {
      for (let n = other; n; n = n.parent) if (n === node) return true;
      return false;
    },
  };
  node.matches = matches;
  return node;
}

test("isControlInsideLink: botón dentro del enlace (papelera)", () => {
  const link = fakeNode("a");
  const button = fakeNode("button", link, true);
  const icon = fakeNode("svg", button);
  assert.equal(isControlInsideLink(icon, link), true);
  assert.equal(isControlInsideLink(button, link), true);
});

test("isControlInsideLink: el resto de la tarjeta sigue siendo el título", () => {
  const link = fakeNode("a");
  const img = fakeNode("img", fakeNode("div", link));
  assert.equal(isControlInsideLink(img, link), false);
});

test("isControlInsideLink: un enlace dentro de un botón no cuenta", () => {
  const button = fakeNode("button", null, true);
  const link = fakeNode("a", button);
  const img = fakeNode("img", link);
  assert.equal(isControlInsideLink(img, link), false);
  assert.equal(isControlInsideLink(img, null), false);
});

test("una temporada lleva a su vista previa la portada que ya enseña la tarjeta", () => {
  const attrs = titlePeekSeasonAttrs(1396, 2, "/e3oGYpoTUhOFK0BJfloru5ZmGV.jpg");
  assert.deepEqual(attrs, { [TITLE_PEEK_ATTR]: "season:1396:2:/e3oGYpoTUhOFK0BJfloru5ZmGV.jpg" });
  const item = titlePeekItemFromAttr(attrs[TITLE_PEEK_ATTR]);
  assert.equal(item.seasonNumber, 2);
  assert.equal(item.posterPath, "/e3oGYpoTUhOFK0BJfloru5ZmGV.jpg");
});

test("una temporada sin portada, o con una ruta que no es de TMDb, no lleva ninguna", () => {
  assert.deepEqual(titlePeekSeasonAttrs(1396, 2, null), { [TITLE_PEEK_ATTR]: "season:1396:2" });
  assert.deepEqual(titlePeekSeasonAttrs(1396, 2, "https://otra.web/a.jpg"), { [TITLE_PEEK_ATTR]: "season:1396:2" });
  assert.equal("posterPath" in titlePeekItemFromAttr("season:1396:2"), false);
  assert.equal("posterPath" in titlePeekItemFromAttr("season:1396:2://otra.web/a.jpg"), false);
});
