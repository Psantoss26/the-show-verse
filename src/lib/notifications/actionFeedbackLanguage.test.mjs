import assert from "node:assert/strict";
import test from "node:test";
import { describeAction, toastText } from "./actionFeedback.js";
import { createTranslator } from "../language/translate.js";

const t = createTranslator({
  "Has puntuado {episode}": "You rated {episode}",
  "Lista creada": "List created",
});

test("el aviso guarda la plantilla y se traduce al pintarse", () => {
  const toast = { text: "Has puntuado S01E03", textKey: "Has puntuado {episode}", textValues: { episode: "S01E03" } };
  assert.equal(toastText(toast, t), "You rated S01E03");
  assert.equal(toastText({ text: "Lista creada" }, t), "List created");
  assert.equal(toastText({}, t), "Aviso");
});

test("un aviso con datos lleva su plantilla para traducirse al pintarse", () => {
  const toast = describeAction({ method: "POST", url: "/api/lists", body: { name: "Terror" } });
  assert.equal(toast.text, "Lista «Terror» creada");
  assert.equal(toastText(toast, createTranslator({ "Lista «{name}» creada": "List “{name}” created" })), "List “Terror” created");
});
