import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const hero = await readFile(new URL("./FeaturedHero.jsx", import.meta.url), "utf8");

const handler = hero.slice(
  hero.indexOf("const handleToggleTrailer"),
  hero.indexOf("const closeTrailerModal"),
);

test("en móvil el botón de tráiler abre el modal y no reproduce en el hero", () => {
  const mobile = handler.indexOf("if (isMobile) {");
  assert.ok(mobile > 0, "falta la rama móvil");
  const branch = handler.slice(mobile, handler.indexOf("return;", mobile));
  assert.match(branch, /setTrailerModalOpen\(true\)/);
  assert.doesNotMatch(branch, /setShowTrailer/);
  // La rama de escritorio (dentro del hero) va después y se mantiene.
  assert.ok(handler.indexOf("setShowTrailer(true)") > mobile);
});

test("el modal es el de la ficha, en un portal que no deja pasar los toques al slide", () => {
  assert.match(hero, /import \{ VideoModal \} from "@\/components\/details\/lazyDetailsModals"/);
  const portal = hero.slice(hero.indexOf("createPortal("), hero.indexOf("document.body", hero.indexOf("createPortal(")));
  assert.match(portal, /onClick=\{stopHeroEvent\}/);
  assert.match(portal, /onPointerDown=\{stopHeroEvent\}/);
  assert.match(portal, /<VideoModal\s+open=\{trailerModalOpen\}\s+onClose=\{closeTrailerModal\}/);
});

test("con el modal abierto el soundtrack no suena", () => {
  assert.equal(hero.match(/!showTrailer &&\s+!trailerModalOpen &&/g)?.length, 2);
});

test("girar la pantalla no cierra el modal ni deja el tráiler del hero en móvil", () => {
  // En horizontal el móvil pasa al layout ancho: el modal abierto sigue montado.
  assert.match(hero, /\{trailer &&\s+\(isMobile \|\| trailerModalOpen\) &&\s+createPortal\(/);
  assert.match(hero, /if \(!isMobile \|\| !showTrailer\) return;\s+setShowTrailer\(false\);/);
});
