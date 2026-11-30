export const PROFILE_TAB_IDS = Object.freeze([
  "profile",
  "level",
  "statistics",
  "neuronal",
  "activity",
  "watched",
  "reviews",
  "favorites",
  "watchlist",
  "ratings",
  "lists",
  "social",
]);

export const PROFILE_SECTION_IDS = new Set(PROFILE_TAB_IDS.filter((section) => section !== "profile"));

// La vista neuronal tiene ruta propia pero no pestaña: se abre desde su recuadro
// del lateral del resumen, y mientras se ve el menú marca «Perfil».
export function profileMenuTab(section) {
  return section === "neuronal" ? "profile" : section;
}

// Pestañas del menú, en orden (también el que recorre el deslizamiento en móvil).
export const PROFILE_MENU_IDS = Object.freeze(
  PROFILE_TAB_IDS.filter((section) => profileMenuTab(section) === section),
);

export function profileTabHref(username, section = "profile", basePath = null) {
  const base = basePath || `/u/${encodeURIComponent(String(username || "").trim())}`;
  return section === "profile" ? base : `${base}/${section}`;
}
