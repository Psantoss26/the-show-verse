import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  DEFAULT_MOBILE_BOTTOM_NAV,
  getMobileBottomNavItems,
  sanitizeMobileBottomNav,
} from "../ui/mobileBottomNav.js";

const navbarPath = new URL("../../components/navigation/Navbar.jsx", import.meta.url);

// La barra inferior ya no se escribe enlace a enlace en el Navbar: la eligen
// las preferencias (`getMobileBottomNavItems`) y el Navbar pinta esa lista.
test("la barra inferior móvil muestra Listas en lugar de Recomendaciones", async () => {
  const navbar = await readFile(navbarPath, "utf8");
  const mobileBottomBar = navbar.slice(
    navbar.indexOf("{/* ===================== BOTTOM BAR (MÓVIL)"),
    navbar.indexOf("{/* ===================== DRAWER MENÚ (MÓVIL)"),
  );

  // Listas va en la barra por defecto, con su enlace, tono e icono.
  assert.ok(DEFAULT_MOBILE_BOTTOM_NAV.includes("lists"));
  const lists = getMobileBottomNavItems().find((item) => item.key === "lists");
  assert.deepEqual(
    { href: lists.href, tone: lists.tone, labelKey: lists.labelKey, fallbackLabel: lists.fallbackLabel },
    { href: "/lists", tone: "purple", labelKey: "nav_lists", fallbackLabel: "Listas" },
  );
  assert.match(navbar, /lists: ListVideo,/);
  assert.match(mobileBottomBar, /mobileBottomItems\.map\(/);
  assert.match(mobileBottomBar, /navLinkClassMobileBottom\(item\.href, item\.tone\)/);

  // Recomendaciones ya no existe: ni en la barra ni en una guardada.
  assert.doesNotMatch(mobileBottomBar, /href="\/recommendations"/);
  assert.ok(!getMobileBottomNavItems().some((item) => item.href === "/recommendations"));
  assert.deepEqual(sanitizeMobileBottomNav(["recommendations", "lists"]), ["lists"]);
});
