import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const navbarPath = new URL("../../components/navigation/Navbar.jsx", import.meta.url);

test("el navbar móvil deja el asistente en el menú y ya no enlaza Recomendaciones", async () => {
  const navbar = await readFile(navbarPath, "utf8");

  const mobileNavbar = navbar.slice(
    navbar.indexOf("{/* ---------------- Mobile ---------------- */}"),
    navbar.indexOf("{/* ===================== BOTTOM BAR (MÓVIL)"),
  );

  assert.match(
    mobileNavbar,
    /aria-label=\{t\("open_menu", "Abrir menú"\)\}[\s\S]*?<Menu className="h-6 w-6"/,
  );
  assert.match(
    mobileNavbar,
    /aria-controls="mobile-navigation-drawer"[\s\S]*?aria-haspopup="dialog"/,
  );
  assert.doesNotMatch(navbar, /href="\/recommendations"/);
  assert.doesNotMatch(mobileNavbar, /WatchNextAssistant/);
  // El asistente es una página: el menú lateral la enlaza.
  assert.match(navbar, /href="\/assistant"[\s\S]*?<span>\{t\("nav_assistant"\)\}<\/span>/);
});

test("atrás con el menú lateral o la búsqueda móvil abiertos los cierra, sin cambiar de página", async () => {
  const navbar = await readFile(navbarPath, "utf8");
  const guard = navbar.match(/useModalGuard\(\{([\s\S]*?)\}\);/)?.[1] ?? "";

  assert.match(guard, /open: overlayOpen/);
  assert.match(guard, /closeOnBack: true/);
  assert.match(guard, /onClose: closeOverlays/);
  assert.match(
    navbar,
    /const closeOverlays = [\s\S]*?setMobileMenuOpen\(false\);[\s\S]*?setShowMobileSearch\(false\);/,
  );
});
