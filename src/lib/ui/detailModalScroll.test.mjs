import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const css = read("../../app/globals.css").replace(/\/\*[\s\S]*?\*\//g, "");
const modal = read("../../components/dashboard/DetailModal.jsx");
const sectionTitle = read("../../components/details/SectionTitle.jsx");
const liquidButton = read("../../components/ui/LiquidButton.jsx");

const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
  selector: selector.trim(),
  body,
}));

test("desplazar el modal no recalcula los estilos de todo su contenido", () => {
  // La marca se pone y se quita en CADA golpe de rueda: una regla que termine en
  // `*` obliga a recalcular el panel entero al empezar y al parar.
  const scrolling = rules.filter(({ selector }) => /data-drawer-(scrolling|settling)/.test(selector));
  assert.ok(scrolling.length > 0);
  for (const { selector } of scrolling) assert.doesNotMatch(selector, /\*/);
  assert.doesNotMatch(modal, /data-drawer-settling/);
});

test("los brillos en bucle siguen parados durante el scroll", () => {
  const rule = rules.find(({ selector }) =>
    selector === ".sv-drawer-panel[data-drawer-scrolling]:not(.sv-panel-scroll-scope) .sv-liquid-loop");
  assert.match(rule?.body ?? "", /animation-play-state: paused !important/);
  assert.equal(liquidButton.match(/sv-liquid-loop/g)?.length, 2);
});

test("los títulos que pasan bajo el puntero no lanzan transiciones al desplazar", () => {
  const rule = rules.find(({ selector }) =>
    selector === ".sv-drawer-panel[data-drawer-scrolling] .sv-section-title-fx");
  assert.match(rule?.body ?? "", /transition: none !important/);
  // Todo lo que anima el título lleva la marca.
  const animated = sectionTitle.match(/className=\{`[^`]*transition-(?:all|opacity|transform)[^`]*`\}/g) ?? [];
  assert.equal(animated.length, 5);
  for (const className of animated) assert.match(className, /sv-section-title-fx/);
});

test("con ratón, el panel de teléfono se desplaza en el compositor", () => {
  // Con densidad 1, Chrome no compone un contenedor sin fondo opaco: cada paso
  // de la rueda repintaba el panel en el hilo principal.
  assert.match(
    css,
    /@media \(hover: hover\) and \(pointer: fine\) \{\s*\.sv-panel-scroller \{\s*will-change: scroll-position;\s*\}\s*\}/,
  );
  // `transform` o `filter` crearían un contexto nuevo y cambiarían el cristal.
  for (const { selector, body } of rules) {
    if (/sv-modal-scroller|sv-panel-scroller/.test(selector)) {
      assert.doesNotMatch(body, /will-change:(?! scroll-position;)|(?:^|\s)(?:transform|filter):/);
    }
  }
  assert.match(modal, /ref=\{scrollContainerRef\}\s+className=\{`sv-modal-scroller /);
});

test("la cabecera ancha sigue al scroll desde el compositor", () => {
  for (const name of ["art", "shade", "logo"]) {
    assert.match(css, new RegExp(`@keyframes sv-modal-hero-${name} \\{`));
    assert.match(modal, new RegExp(`sv-modal-hero-${name}`));
  }
  assert.match(css, /scroll-timeline: --sv-modal-scroll block/);
  assert.match(css, /animation-timeline: --sv-modal-scroll/);
});
