// src/lib/details/heroLogo.js
// Logo por defecto del hero. `languageOrder` es HERO_LOGO_LANGS
// (@/lib/dashboard/media): se recibe como parámetro para que este módulo no
// arrastre la carga de imágenes del dashboard.

import { spainImageRank } from "../tmdb/imageLanguageLadder.js";

/** Orden de idiomas del logo según las portadas elegidas; sin elección, `defaultOrder`. */
export function heroLogoLanguages(artLanguage, defaultOrder) {
  if (artLanguage === "es") return ["es", "en", null];
  if (artLanguage === "en") return ["en", null, "es"];
  return defaultOrder;
}

const isPngLogo = (logo) => /\.png$/i.test(logo?.file_path || "");

// Prioridad: PNG > idioma > país (en español, España primero) > votos.
//
// POR QUÉ EL PNG MANDA SOBRE TODO LO DEMÁS
// Los logos SVG de TMDb suelen ser versiones vectoriales monocromas pensadas
// para recolorear, y muchas traen la letra en NEGRO: sobre los fondos oscuros de
// la app quedan invisibles. Los PNG llevan el arte tal cual (blanco/color) con
// transparencia, así que siempre se ven. Por eso el peso del formato (1e6)
// domina sobre el de idioma (miles): un PNG gana SIEMPRE, aunque el SVG esté en
// mejor idioma o tenga más votos. Si un título solo tiene SVG, todos puntúan 0
// en formato y la elección recae en idioma+votos como antes: nunca nos quedamos
// sin logo.
//
// El comentario que había aquí afirmaba que se prefería el formato, pero el
// scoring NO miraba la extensión: solo idioma y votos. Un SVG con más votos que
// los PNG de su mismo idioma se llevaba la elección. Verificado contra la API:
// ocurre en ~4% de los títulos (2 de 49 barridos; p. ej. los IDs 510 y 769,
// donde el SVG en inglés ganaba por tener 6 y 4 votos).
export function pickBestLogoByLang(logos, languageOrder = ["es", "en", null]) {
  if (!Array.isArray(logos) || logos.length === 0) return null;
  const score = (logo) => {
    const languageIndex = languageOrder.indexOf(logo?.iso_639_1 ?? null);
    const languageScore =
      languageIndex === -1 ? 0 : (languageOrder.length - languageIndex) * 100_000;
    const countryScore = languageIndex === -1 ? 0 : (2 - spainImageRank(logo)) * 10_000;
    const formatScore = isPngLogo(logo) ? 1_000_000 : 0;
    return formatScore + languageScore + countryScore + (logo?.vote_count || 0);
  };
  return [...logos].sort((a, b) => score(b) - score(a))[0] || null;
}

/** Ruta del logo por defecto del hero, o null. */
export function pickDefaultHeroLogo(logos, languageOrder = []) {
  return pickBestLogoByLang(logos, languageOrder)?.file_path || null;
}
