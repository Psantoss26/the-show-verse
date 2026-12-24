import test from "node:test";
import assert from "node:assert/strict";
import { createTranslator } from "./translate.js";

test("sin diccionario devuelve el texto en español", () => {
  assert.equal(createTranslator()("Añadir a favoritos"), "Añadir a favoritos");
});

test("con diccionario traduce y, si falta, deja el español", () => {
  const t = createTranslator({ Cerrar: "Close" });
  assert.equal(t("Cerrar"), "Close");
  assert.equal(t("Guardar"), "Guardar");
  assert.equal(t("constructor"), "constructor");
});

test("rellena las variables en los dos idiomas", () => {
  assert.equal(createTranslator()("{n} votos", { n: 0 }), "0 votos");
  assert.equal(createTranslator({ "{n} de {total}": "{n} of {total}" })("{n} de {total}", { n: 1, total: 3 }), "1 of 3");
  assert.equal(createTranslator()("Hola {nombre}", {}), "Hola {nombre}");
});

test("lo que no está en el diccionario lo resuelve el traductor de fuera", () => {
  const outer = createTranslator({ Listas: "Lists", Ver: "See" });
  const t = createTranslator({ Ver: "Watch" }, outer);
  assert.equal(t("Ver"), "Watch");
  assert.equal(t("Listas"), "Lists");
  assert.equal(t("{n} días", { n: 3 }), "3 días");
});
