import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("el buscador móvil aplica el mismo velo difuminado que los modales de ficha", async () => {
  const navbar = await readFile(
    new URL("../../components/navigation/Navbar.jsx", import.meta.url),
    "utf8",
  );
  const mobileSearch = navbar.slice(
    navbar.indexOf("OVERLAY BÚSQUEDA (MÓVIL)"),
    navbar.indexOf("<NetflixSyncListener"),
  );

  // El velo conserva su aspecto (negro al 60 % y blur de 16px = backdrop-blur-lg),
  // pero lo anima el propio blur y no `opacity` (ver mobileSearchMotion.js).
  assert.match(mobileSearch, /fixed inset-0 z-50[\s\S]*?\{\.\.\.MOBILE_SEARCH_VEIL\}/);
  const motion = await readFile(
    new URL("../ui/mobileSearchMotion.js", import.meta.url),
    "utf8",
  );
  assert.match(motion, /blur\(16px\)[\s\S]*?rgba\(0, 0, 0, 0\.6\)/);
  assert.match(mobileSearch, /onClick=\{\(\) => setShowMobileSearch\(false\)\}/);
});
