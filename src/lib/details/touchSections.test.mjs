import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { measureWithSectionsRevealed, observeDetailsSections, SECTION_SETTLE_MS } from "./touchSections.js";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("las secciones se revelan solo mientras se mide, también si falla", () => {
  const classes = new Set();
  const container = {
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
  };
  const el = { closest: () => container };

  assert.equal(measureWithSectionsRevealed(el, () => classes.size), 1);
  assert.equal(classes.size, 0);
  assert.throws(() =>
    measureWithSectionsRevealed(el, () => {
      throw new Error("x");
    }),
  );
  assert.equal(classes.size, 0);
  assert.equal(measureWithSectionsRevealed({ closest: () => null }, () => 7), 7);
});

test("una sección asentada se vuelve a medir si le llega contenido", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let now = 0;
  t.mock.method(performance, "now", () => now);
  const advance = (ms) => {
    now += ms;
    t.mock.timers.tick(ms);
  };
  let notify;
  globalThis.window = {
    matchMedia: () => ({ matches: true }),
    setTimeout: (...args) => setTimeout(...args),
    clearTimeout: (id) => clearTimeout(id),
  };
  globalThis.MutationObserver = class {
    constructor(callback) {
      notify = callback;
    }
    observe() {}
    disconnect() {}
  };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.MutationObserver;
  });

  const classes = new Set();
  const section = {
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
    },
  };
  const stop = observeDetailsSections({ getElementsByClassName: () => [section] });
  const settle = () => {
    advance(100);
    advance(SECTION_SETTLE_MS);
  };

  settle();
  assert.equal(classes.size, 1);
  notify([{ target: { closest: () => section } }]);
  assert.equal(classes.size, 0);
  settle();
  assert.equal(classes.size, 1);
  stop();
});

test("contención táctil: recuerda el alto y no recorta sombras ni menús", async () => {
  const css = await read("../../app/globals.css");
  const start = css.indexOf("SECCIONES DE LAS FICHAS EN TÁCTIL");
  assert.ok(start > 0);
  const block = css.slice(start, start + 2600);
  assert.match(block, /@supports \(overflow-clip-margin: 48px\)/);
  assert.match(block, /contain-intrinsic-size: auto none auto \d+px;/);
  assert.match(block, /:not\(\[data-section-overflow\]\)/);

  // Contener también la sección exterior anidaría dos saltos: la interior no
  // llegaría a recordar su alto real, y en escritorio cortaría las sombras.
  assert.doesNotMatch(css, /\.sv-details-sections\s*>\s*section/);

  // El desplegable de portadas se sale de su sección: no puede recortarse.
  const artwork = await read("../../components/details/sections/DetailsArtworkSection.jsx");
  assert.match(artwork, /<section[^>]*data-section-overflow/);
});

test("todas las fichas usan la contención y miden revelando", async () => {
  for (const file of [
    "details/DetailsClient.jsx",
    "details/SeasonDetailsClient.jsx",
    "details/EpisodeDetailsClient.jsx",
    "person/ActorDetails.jsx",
  ]) {
    const source = await read(`../../components/${file}`);
    assert.match(source, /ref=\{observeDetailsSections\}/, file);
    assert.match(source, /sv-details-sections/, file);
  }
  for (const file of ["details/hooks/useSectionNavigation.js", "person/ActorDetails.jsx"]) {
    assert.match(await read(`../../components/${file}`), /measureWithSectionsRevealed\(\s*el,/, file);
  }
});

test("persona: los filtros en hoja esperan a la hidratación", async () => {
  // El servidor pinta la versión de escritorio. Leer el ancho en el primer
  // render dejaba `data-section-overflow` puesto en móvil: React no corrige
  // atributos al hidratar y la sección se quedaba sin contención.
  const actor = await read("../../components/person/ActorDetails.jsx");
  assert.match(actor, /const sheetMode = useMediaQuery\([^)]*\)"\) && hydrationReady;/);
  assert.match(actor, /const hydrationReady = useHydrationReady\(\);/);
});
