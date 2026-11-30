import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const profile = read("../../app/u/[username]/ProfileClient.jsx");
const css = read("../../app/globals.css");

test("la columna lateral del Perfil entra sin moverse: solo fundido", () => {
  const aside = profile.match(/<aside className=\{`[^`]*`\}>/)[0];
  assert.match(aside, /enter\("sv-profile-aside-in"\)/);
  assert.doesNotMatch(aside, /sv-section-aside-in/);
  assert.match(css, /\.sv-profile-aside-in \{\s*animation: sv-section-fade-in [^;]*backwards;\s*\}/);
  const fade = css.match(/@keyframes sv-section-fade-in \{[\s\S]*?\n\}/)[0];
  assert.doesNotMatch(fade, /transform|translate|scale/);
});

test("al volver atrás y con «Reducir movimiento» aparece ya puesta", () => {
  // Una vez en la lista de vuelta atrás y otra en la de movimiento reducido,
  // además de su propia regla.
  assert.equal(css.match(/\.sv-profile-aside-in\b/g).length, 3);
});
