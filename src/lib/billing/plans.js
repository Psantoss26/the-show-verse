// Catálogo de planes para pintar /planes, Ajustes y los bloqueos Pro.
//
// Es una copia de backend/src/lib/billing/plans.js (precios, límites y
// funciones): si cambias uno, cambia el otro. Los derechos de cada usuario los
// calcula SIEMPRE el backend (/api/billing/me); esto solo describe.

import { msg } from "@/lib/language/translate";
import { activeLocale } from "@/lib/language/activeLanguage";

export const PLAN_ORDER = ["free", "adfree", "pro"];

export const PLANS = {
  free: {
    id: "free",
    name: msg("Gratis"),
    tagline: msg("Todo lo esencial para seguir lo que ves."),
    ads: true,
    limits: { lists: 3, profileFavoritesPerType: 3 },
    prices: { month: 0, year: 0 },
  },
  adfree: {
    id: "adfree",
    name: msg("Sin anuncios"),
    tagline: msg("La misma app, sin interrupciones."),
    ads: false,
    limits: { lists: 3, profileFavoritesPerType: 3 },
    prices: { month: 149, year: 1200 },
  },
  pro: {
    id: "pro",
    name: msg("Pro"),
    tagline: msg("Tus datos convertidos en historias."),
    ads: false,
    limits: { lists: null, profileFavoritesPerType: 5 },
    prices: { month: 349, year: 2900 },
    trialDays: 7,
    highlighted: true,
  },
};

// Funciones exclusivas de Pro: textos de /planes y de las tarjetas de bloqueo.
export const PRO_FEATURES = {
  stats: {
    title: msg("Estadísticas"),
    description: msg("Gráficas de tus horas, géneros, décadas y rachas de visionado."),
  },
  recap: {
    title: msg("Recap anual"),
    description: msg("Tu año en series y películas, listo para compartir."),
  },
  neural: {
    title: msg("Vista neuronal"),
    description: msg("El mapa de conexiones entre todo lo que has visto."),
  },
  plex: {
    title: msg("Sincronización con Plex"),
    description: msg("Lo que ves en tu servidor Plex entra solo en tu historial."),
  },
  unlimitedLists: {
    title: msg("Listas ilimitadas"),
    description: msg("Crea todas las listas que quieras (gratis: hasta 3)."),
  },
  profileShowcase: {
    title: msg("Página de usuario completa"),
    description: msg("Destaca hasta 5 películas y 5 series en tu perfil (gratis: 3 y 3)."),
  },
};

// Lo que pinta cada tarjeta de /planes: solo lo que el plan AÑADE al anterior,
// para que se lean cortas (sobre todo en el móvil). `included: false` marca lo
// que el plan no tiene y conviene decir (los anuncios del plan gratis).
export const PLAN_HIGHLIGHTS = {
  free: {
    intro: null,
    items: [
      { text: msg("Seguimiento, pendientes y calendario") },
      { text: msg("Importar de Trakt, IMDb y Letterboxd") },
      { text: msg("3 listas propias") },
      { text: msg("3 películas y 3 series en tu perfil") },
      { text: msg("Con anuncios"), included: false },
    ],
  },
  adfree: {
    intro: msg("Todo lo de Gratis, y además:"),
    items: [{ text: msg("Sin anuncios en toda la app") }],
  },
  pro: {
    intro: msg("Todo lo de Sin anuncios, y además:"),
    items: [
      { text: msg("Estadísticas de lo que ves") },
      { text: msg("Recap anual para compartir") },
      { text: msg("Vista neuronal") },
      { text: msg("Sincronización con Plex") },
      { text: msg("Listas ilimitadas") },
      { text: msg("5 películas y 5 series en tu perfil") },
    ],
  },
};

// Comparativa completa bajo las tarjetas: qué es cada cosa y qué trae cada
// plan. `values` por plan: true/false o un texto.
export const COMPARISON_ROWS = [
  {
    label: msg("Seguimiento y calendario"),
    description: msg("Marca lo que ves, lleva tus pendientes y mira cuándo sale cada episodio."),
    values: { free: true, adfree: true, pro: true },
  },
  {
    label: msg("Importar tu historial"),
    description: msg("Trae lo que ya tenías en Trakt, IMDb o Letterboxd."),
    values: { free: true, adfree: true, pro: true },
  },
  {
    label: msg("Sin anuncios"),
    description: msg("Ni entre las filas del inicio ni al final de las fichas."),
    values: { free: false, adfree: true, pro: true },
  },
  {
    label: msg("Listas propias"),
    description: msg("Colecciones a tu manera para organizar y compartir títulos."),
    values: { free: "3", adfree: "3", pro: "∞" },
  },
  {
    label: msg("Favoritos en tu perfil"),
    description: msg("Películas y series destacadas en tu página de usuario."),
    values: { free: "3 + 3", adfree: "3 + 3", pro: "5 + 5" },
  },
  ...["stats", "recap", "neural", "plex"].map((id) => ({
    label: PRO_FEATURES[id].title,
    description: PRO_FEATURES[id].description,
    values: { free: false, adfree: false, pro: true },
  })),
];

export const INTERVAL_LABELS = { month: msg("mes"), year: msg("año") };

export function formatPrice(cents, locale = activeLocale()) {
  const maximumFractionDigits = cents % 100 === 0 ? 0 : 2;
  return new Intl.NumberFormat(locale, { style: "currency", currency: "EUR", maximumFractionDigits }).format((cents || 0) / 100);
}

// Precio mensual equivalente del plan anual y ahorro frente a pagar por meses.
export function yearlySavings(plan) {
  const { month, year } = plan.prices;
  if (!month || !year) return null;
  const monthly = Math.round(year / 12);
  const percent = Math.round((1 - year / (month * 12)) * 100);
  return { monthly, percent };
}

export function planName(id) {
  return PLANS[id]?.name || PLANS.free.name;
}

// Derechos con los que se pinta mientras /api/billing/me no ha respondido (o
// sin sesión): todo abierto y sin anuncios, como antes de existir los planes.
// Así nunca aparece un bloqueo por un instante a quien sí tiene acceso.
export const OPEN_ENTITLEMENTS = {
  plan: "pro",
  ads: false,
  features: Object.keys(PRO_FEATURES),
  limits: PLANS.pro.limits,
  billingEnabled: false,
  source: "billing_off",
  graceEndsAt: null,
};
