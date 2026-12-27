import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  PEEK_BACKDROP_HIDDEN,
  PEEK_BACKDROP_SHOWN,
  enterPeekBackdrop,
  exitPeekBackdrop,
} from "./peekBackdropMotion.js";

const blurOf = (css) => css.match(/blur\([^)]*\)/)?.[0];

// Elemento de mentira: `computed` son los valores vivos (los de la animación
// mientras no se cancela; los del estilo en línea después).
function fakeElement(computed) {
  const el = {
    calls: [],
    cancelled: 0,
    computed: { ...computed },
    getAnimations: () => [
      {
        cancel() {
          el.cancelled += 1;
          el.computed = { ...PEEK_BACKDROP_SHOWN };
        },
      },
    ],
    animate(frames, options) {
      const animation = { finished: Promise.resolve() };
      el.calls.push({ frames: frames.map((f) => ({ ...f })), options, animation });
      return animation;
    },
  };
  return el;
}

test("el radio del desenfoque es fijo: solo se anima cuánto se ve", () => {
  assert.equal(blurOf(PEEK_BACKDROP_HIDDEN.backdropFilter), "blur(24px)");
  assert.equal(
    blurOf(PEEK_BACKDROP_HIDDEN.backdropFilter),
    blurOf(PEEK_BACKDROP_SHOWN.backdropFilter),
  );
  assert.match(PEEK_BACKDROP_HIDDEN.backdropFilter, /opacity\(0\)/);
  assert.match(PEEK_BACKDROP_SHOWN.backdropFilter, /opacity\(1\)/);
});

test("nunca se anima la propiedad opacity (la WebView apaga el desenfoque)", () => {
  for (const state of [PEEK_BACKDROP_HIDDEN, PEEK_BACKDROP_SHOWN]) {
    assert.ok(!("opacity" in state));
  }
});

// `background-color` no lo mueve el compositor: con el hilo principal ocupado
// pintando la tarjeta, el velo avanzaba a saltos y el fondo parpadeaba.
test("el oscurecido va dentro del filtro: solo se anima backdrop-filter", () => {
  for (const state of [PEEK_BACKDROP_HIDDEN, PEEK_BACKDROP_SHOWN]) {
    assert.deepEqual(Object.keys(state), ["backdropFilter"]);
    assert.match(state.backdropFilter, /^blur\(24px\) brightness\(0\.65\) opacity\([01]\)$/);
  }
});

test("al entrar va de oculto a visible y aplica el inicio desde el primer fotograma", () => {
  const el = fakeElement(PEEK_BACKDROP_SHOWN);
  enterPeekBackdrop(el);
  const [{ frames, options }] = el.calls;
  assert.deepEqual(frames, [PEEK_BACKDROP_HIDDEN, PEEK_BACKDROP_SHOWN]);
  assert.equal(options.duration, 240);
  assert.equal(options.fill, "backwards");
});

test("al salir parte de donde estaba, aunque la entrada no hubiera acabado", () => {
  const halfway = {
    backdropFilter: "blur(24px) brightness(0.65) opacity(0.4)",
  };
  const el = fakeElement(halfway);
  const animation = exitPeekBackdrop(el, false, () => el.computed);
  assert.equal(el.cancelled, 1);
  const [call] = el.calls;
  assert.deepEqual(call.frames, [halfway, PEEK_BACKDROP_HIDDEN]);
  assert.equal(call.options.fill, "both");
  assert.equal(animation, call.animation);
});

test("con movimiento reducido dura la mitad", () => {
  const el = fakeElement(PEEK_BACKDROP_SHOWN);
  enterPeekBackdrop(el, true);
  exitPeekBackdrop(el, true, () => el.computed);
  assert.deepEqual(el.calls.map((c) => c.options.duration), [120, 120]);
});

test("sin la API de animaciones no falla", () => {
  assert.equal(enterPeekBackdrop({}), null);
  assert.equal(exitPeekBackdrop({}), null);
  assert.equal(enterPeekBackdrop(null), null);
});

test("DetailPeekLayout usa este módulo y no framer para el fondo", () => {
  const src = readFileSync(
    new URL("../../components/preview/DetailPeekLayout.jsx", import.meta.url),
    "utf8",
  );
  assert.match(src, /enterPeekBackdrop\(/);
  assert.match(src, /exitPeekBackdrop\(/);
  assert.doesNotMatch(src, /<motion\.|blur\(0px\)/);
});

// Al acabar la entrada, la tarjeta perdía su capa del compositor y la WebView
// de Android pintaba un fotograma con el fondo oscurecido dos veces.
test("la tarjeta conserva su capa al acabar la entrada", () => {
  const src = readFileSync(
    new URL("../../components/preview/DetailPeekLayout.jsx", import.meta.url),
    "utf8",
  );
  const card = src.slice(src.indexOf('data-peek-card=""'));
  const style = card.slice(card.indexOf("style={{"), card.indexOf("onClick="));
  assert.match(style, /backfaceVisibility: "hidden"/);
  assert.doesNotMatch(style, /willChange/);
});

// La portada de la temporada salía clara y su velo la oscurecía ya a la vista.
test("la tarjeta espera a la medida del velo y lo pone sin fundido", () => {
  const read = (path) =>
    readFileSync(new URL(`../../components/${path}`, import.meta.url), "utf8");
  const layout = read("preview/DetailPeekLayout.jsx");
  assert.match(layout, /const shown = \(artReady && contrastReady\) \|\| waitedTooLong;/);
  assert.match(layout, /contrastFade=\{waitedTooLong\}/);
  assert.match(
    read("details/MobileDetailsHero.jsx"),
    /contrastFade \? 'transition-opacity duration-500/,
  );
  assert.match(read("preview/MobileTitlePeek.jsx"), /module\.prewarmSeasonPeek\(/);
});

// Con el fundido a medias al acabar la entrada, la portada desaparecía un
// fotograma en la WebView (solo la primera vez de cada temporada).
test("la portada grande de la vista previa entra sin fundido", () => {
  const read = (path) =>
    readFileSync(new URL(`../../components/${path}`, import.meta.url), "utf8");
  assert.match(read("preview/DetailPeekLayout.jsx"), /highFade=\{false\}/);
  const hero = read("details/MobileDetailsHero.jsx");
  assert.match(hero, /highFade = true/);
  assert.match(hero, /highFade \? 'transition-opacity duration-500/);
});
