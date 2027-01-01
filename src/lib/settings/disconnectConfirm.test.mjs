import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const settings = readFileSync(
  new URL("../../app/profile/settings/ProfileSettingsClient.jsx", import.meta.url),
  "utf8",
);
const modal = readFileSync(
  new URL("../../components/details/ListToggleConfirmModal.jsx", import.meta.url),
  "utf8",
);

test("Ajustes no usa los avisos nativos del navegador", () => {
  assert.doesNotMatch(settings, /(?<![\w.])(?:window\.)?(?:confirm|alert|prompt)\(/);
});

test("desconectar Spotify, Plex y la extensión pide confirmación en el modal de la app", () => {
  assert.match(settings, /<ListToggleConfirmModal[\s\S]*?kind="disconnect"/);
  for (const target of ["spotify", "plex", "extension"]) {
    assert.ok(settings.includes(`onClick={() => setDisconnectTarget("${target}")}`), target);
  }
  assert.match(modal, /\n {2}disconnect: \{/);
});

test("desconectar Letterboxd pide confirmación en el modal de la app", () => {
  const card = readFileSync(
    new URL("../../components/settings/LetterboxdConnectionCard.jsx", import.meta.url),
    "utf8",
  );
  assert.match(card, /<ListToggleConfirmModal[\s\S]*?kind="disconnect"/);
  assert.match(card, /onClick=\{\(\) => setConfirmDisconnect\(true\)\}/);
  assert.doesNotMatch(card, /onClick=\{disconnect\}/);
});
