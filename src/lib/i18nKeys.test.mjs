import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { translateKey } from "./i18nKeys.js";

const SRC = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, SRC), "utf8");
const FILES = [
  "components/navigation/Navbar.jsx",
  "components/notifications/AlertsMenu.jsx",
  "app/profile/settings/ProfileSettingsClient.jsx",
  ...readdirSync(new URL("components/settings/", SRC))
    .filter((name) => name.endsWith(".jsx"))
    .map((name) => `components/settings/${name}`),
];

test("cada clave de la barra y de Ajustes tiene texto en inglés", () => {
  const missing = FILES.flatMap((file) =>
    [...read(file).matchAll(/\bt\(\s*["']([a-z]+(?:_[a-z\d]+)*)["']/g)]
      .map(([, key]) => key)
      .filter((key) => translateKey("en", key) === key)
      .map((key) => `${file}: ${key}`),
  );
  assert.deepEqual([...new Set(missing)], []);
});

test("sin inglés elegido se ve el español de siempre", () => {
  assert.equal(translateKey("es", "nav_home"), "Inicio");
  assert.equal(translateKey("en", "nav_home"), "Home");
  assert.equal(translateKey("es", "clave_nueva", "Texto"), "Texto");
});
