import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { languageRewritePath, visiblePathname } from "./pageRewrite.js";

test("Inicio en inglés se sirve desde su versión estática", () => {
  assert.equal(languageRewritePath("/", "en"), "/i18n/en");
  assert.equal(languageRewritePath("/", "es"), null);
  assert.equal(languageRewritePath("/", undefined), "/i18n/en");
  assert.equal(languageRewritePath("/movies", "en"), "/i18n/en/movies");
  assert.equal(languageRewritePath("/series", "en"), "/i18n/en/series");
  assert.equal(languageRewritePath("/history", "en"), null);
});

test("la ruta interna vuelve a la dirección que ve el usuario", () => {
  assert.equal(visiblePathname("/i18n/en"), "/");
  assert.equal(visiblePathname("/i18n/en/movies"), "/movies");
  assert.equal(visiblePathname("/i18n/enemigo"), "/i18n/enemigo");
  assert.equal(visiblePathname("/history"), "/history");
  assert.equal(visiblePathname(null), null);
});

test("lo que se pinta fuera de la ficha usa la ruta visible, no la interna", () => {
  // Con la de Next, Inicio en inglés se prerenderiza como /i18n/en y no hidrata (React #418).
  const root = new URL("../../", import.meta.url);
  const direct = readdirSync(root, { recursive: true })
    .filter((file) => /\.jsx?$/.test(file) && !/^(components|lib)\/details\//.test(file))
    .filter((file) => /import \{[^}]*\busePathname\b[^}]*\} from ["']next\/navigation["']/.test(readFileSync(new URL(file, root), "utf8")));
  assert.deepEqual(direct, ["lib/navigation/usePathname.js"]);
});
