import { tr } from "../language/activeLanguage.js";

// La barra inferior admite hasta seis accesos para conservar sus objetivos táctiles.
// Solo persistimos claves conocidas: así una preferencia antigua o manipulada no
// puede convertir la navegación en enlaces arbitrarios.
export const MOBILE_BOTTOM_NAV_ITEMS = [
  { key: "home", href: "/", labelKey: "nav_home", get fallbackLabel() { return tr("Inicio"); }, tone: "gold" },
  { key: "movies", href: "/movies", labelKey: "nav_movies", get fallbackLabel() { return tr("Películas"); }, tone: "blue" },
  { key: "series", href: "/series", labelKey: "nav_series", get fallbackLabel() { return tr("Series"); }, tone: "purple" },
  { key: "discover", href: "/discover", labelKey: "nav_discover", get fallbackLabel() { return tr("Descubrir"); }, tone: "indigo" },
  { key: "library", href: "/biblioteca", labelKey: "nav_library", get fallbackLabel() { return tr("Biblioteca"); }, tone: "gold" },
  { key: "social", href: "/social", labelKey: "nav_social", get fallbackLabel() { return tr("Social"); }, tone: "pink" },
  { key: "lists", href: "/lists", labelKey: "nav_lists", get fallbackLabel() { return tr("Listas"); }, tone: "purple" },
  { key: "in-progress", href: "/in-progress", labelKey: "nav_in_progress", get fallbackLabel() { return tr("En Progreso"); }, tone: "green" },
  { key: "history", href: "/history", labelKey: "nav_history", get fallbackLabel() { return tr("Historial"); }, tone: "green" },
  { key: "favorites", href: "/favorites", labelKey: "nav_favorites", get fallbackLabel() { return tr("Favoritas"); }, tone: "red" },
  { key: "watchlist", href: "/watchlist", labelKey: "nav_watchlist", get fallbackLabel() { return tr("Pendientes"); }, tone: "blue" },
  { key: "calendar", href: "/calendar", labelKey: "nav_calendar", get fallbackLabel() { return tr("Calendario"); }, tone: "gold" },
  { key: "recap", href: "/recap", labelKey: "nav_recap", get fallbackLabel() { return tr("Recap"); }, tone: "lime" },
];

export const DEFAULT_MOBILE_BOTTOM_NAV = ["social", "lists", "in-progress", "history", "favorites", "watchlist"];
export const MOBILE_BOTTOM_NAV_MAX_ITEMS = DEFAULT_MOBILE_BOTTOM_NAV.length;

const itemByKey = new Map(MOBILE_BOTTOM_NAV_ITEMS.map((item) => [item.key, item]));

// «Hoy» tuvo acceso propio y ahora es la vista por defecto de Social: quien lo
// había puesto en la barra conserva su configuración con Social en su lugar.
const LEGACY_KEYS = { today: "social" };

// Secciones que ya no existen: se quitan de la barra guardada sin tocar el
// resto, en vez de devolver la barra entera a la de por defecto.
const REMOVED_KEYS = new Set(["recommendations"]);

export function sanitizeMobileBottomNav(input) {
  if (!Array.isArray(input)) return DEFAULT_MOBILE_BOTTOM_NAV;

  const value = input.filter((key) => !REMOVED_KEYS.has(key));
  const hadLegacy = value.some((key) => LEGACY_KEYS[key]);
  const mapped = value.map((key) => LEGACY_KEYS[key] || key);
  const keys = [...new Set(mapped.filter((key) => typeof key === "string" && itemByKey.has(key)))];
  // Una clave antigua puede coincidir con una que ya estaba (Hoy + Social):
  // ese duplicado se funde; cualquier otra rareza vuelve a la barra por defecto.
  const expected = hadLegacy ? new Set(mapped).size : value.length;
  return keys.length === expected && keys.length <= MOBILE_BOTTOM_NAV_MAX_ITEMS
    ? keys
    : DEFAULT_MOBILE_BOTTOM_NAV;
}

export function getMobileBottomNavItems(value) {
  return sanitizeMobileBottomNav(value).map((key) => itemByKey.get(key));
}

// BARRA LATERAL DE ESCRITORIO: las mismas secciones que la inferior del móvil,
// en vertical junto al borde izquierdo. Solo va en las páginas a pantalla
// completa (páginas de usuario, fichas, temporadas y episodios). Los dashboards
// ya tienen sus pestañas en la barra superior y su hero ocupa ese borde; el
// acceso y el alta no navegan por secciones, y la ficha del panel lateral
// (`/embed/details/...`) no lleva barras.
const DESKTOP_SIDE_NAV_HIDDEN = [
  /^\/$/,
  /^\/movies\/?$/,
  /^\/series\/?$/,
  /^\/dashboard(?:\/|$)/,
  /^\/login(?:\/|$)/,
  /^\/auth(?:\/|$)/,
  /^\/embed(?:\/|$)/,
  /^\/recap(?:\/|$)/,
];

// PANTALLAS INMERSIVAS: Recap ocupa toda la pantalla como una historia y no
// lleva barra superior, inferior ni lateral.
const APP_NAVIGATION_HIDDEN = [/^\/recap(?:\/|$)/];

export function hidesAppNavigation(pathname) {
  const path = pathname || "/";
  return APP_NAVIGATION_HIDDEN.some((pattern) => pattern.test(path));
}

export function showsDesktopSideNav(pathname) {
  const path = pathname || "/";
  return !DESKTOP_SIDE_NAV_HIDDEN.some((pattern) => pattern.test(path));
}
