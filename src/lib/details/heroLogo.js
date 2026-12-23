// src/lib/details/heroLogo.js
// Logo por defecto del hero. `languageOrder` es HERO_LOGO_LANGS
// (@/lib/dashboard/media): se recibe como parámetro para que este módulo no
// arrastre la carga de imágenes del dashboard.

/** Orden de idiomas del logo según las portadas elegidas; sin elección, `defaultOrder`. */
export function heroLogoLanguages(artLanguage, defaultOrder) {
  if (artLanguage === "es") return ["es", "en", null];
  if (artLanguage === "en") return ["en", null, "es"];
  return defaultOrder;
}

// Mismo criterio visual del hero: PNG primero (suele mantener el color original),
// después inglés, sin idioma y español; por último, votos de TMDb.
export function pickDefaultHeroLogo(logos, languageOrder = []) {
  if (!Array.isArray(logos) || logos.length === 0) return null;
  const score = (logo) => {
    const lang = logo?.iso_639_1 ?? null;
    const languageIndex = languageOrder.indexOf(lang);
    const languageScore =
      languageIndex === -1 ? 0 : (languageOrder.length - languageIndex) * 1000;
    const pngScore = /\.png$/i.test(logo?.file_path || "") ? 1_000_000 : 0;
    return pngScore + languageScore + (logo?.vote_count || 0);
  };

  return [...logos].sort((a, b) => score(b) - score(a))[0]?.file_path || null;
}
