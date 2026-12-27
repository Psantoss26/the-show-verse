// Textos de la ficha de una persona que llegan en varios idiomas a la vez
// (biografía de TMDb, nombres de Wikidata). Puro: `lang` es «es» o «en».

/** Biografía en el idioma de la web; si no la hay, la de la respuesta o la española. */
export function personBiography({ translations, base, lang }) {
  const inLanguage = (code) =>
    translations?.translations?.find((item) => item.iso_639_1 === code)?.data?.biography;
  return inLanguage(lang) || base || inLanguage("es") || "";
}

// «mul» es el nombre común a todos los idiomas: muchas entidades (títulos,
// personas) ya no repiten el suyo en inglés.
const WIKIDATA_ORDER = { es: ["es", "en", "mul"], en: ["en", "mul", "es"] };
const wikidataOrder = (lang) => WIKIDATA_ORDER[lang] || WIKIDATA_ORDER.es;

/** Parámetro `languages` de wbgetentities. */
export const wikidataLanguages = (lang) => wikidataOrder(lang).join("|");

/** Nombre de una entidad de Wikidata en el idioma de la web. */
export function wikidataLabel(entity, fallback, lang) {
  const code = wikidataOrder(lang).find((item) => entity?.labels?.[item]?.value);
  return code ? entity.labels[code].value : fallback;
}
