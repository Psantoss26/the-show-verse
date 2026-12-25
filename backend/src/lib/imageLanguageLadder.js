// Escalera de idioma del arte de las tarjetas:
//
//     inglés → español → idioma original del título → sin idioma (textless)
//
// Copia de src/lib/tmdb/imageLanguageLadder.js (el backend no puede importar
// del frontend); src/lib/tmdb/imageLanguageLadder.test.mjs comprueba que las
// dos coinciden.

const BASE_LANGUAGES = ['en', 'es'];

export function normalizeImageLanguage(value) {
  const language = String(value || '').toLowerCase().split('-')[0];
  return !language || language === 'xx' ? null : language;
}

function ladderLanguages(originalLanguage) {
  const original = normalizeImageLanguage(originalLanguage);
  return original && !BASE_LANGUAGES.includes(original)
    ? [...BASE_LANGUAGES, original]
    : BASE_LANGUAGES;
}

// `artLanguage`: idioma de portadas que eligió el usuario; sin él, el orden de
// siempre. null es el escalón sin idioma.
function ladderOrder(originalLanguage, artLanguage) {
  const languages = ladderLanguages(originalLanguage);
  const original = languages.slice(BASE_LANGUAGES.length);
  if (artLanguage === 'es') return ['es', 'en', ...original, null];
  if (artLanguage === 'en') return ['en', ...original, null, 'es'];
  return [...languages, null];
}

export function imageLanguageTiers(list, { originalLanguage, artLanguage } = {}) {
  const valid = (Array.isArray(list) ? list : []).filter((image) => image?.file_path);
  return ladderOrder(originalLanguage, artLanguage).map((language) =>
    valid.filter((image) => normalizeImageLanguage(image.iso_639_1) === language),
  );
}

// País de una imagen en español: 0 España, 1 sin país, 2 otro país. TMDb guarda
// el idioma ("es") y el país ("ES", "MX") por separado. El resto de idiomas
// siempre da 0: su orden no depende del país.
export function spainImageRank(image) {
  if (normalizeImageLanguage(image?.iso_639_1) !== 'es') return 0;
  const country = String(
    image.iso_3166_1 || String(image.iso_639_1).split('-')[1] || '',
  ).toUpperCase();
  if (country === 'ES') return 0;
  return country ? 2 : 1;
}

// De las imágenes en español deja solo las del mejor país disponible (España →
// sin país → otros); las de otros idiomas quedan igual.
export function preferSpainImages(list) {
  const images = Array.isArray(list) ? list : [];
  const spanish = images.filter((image) => normalizeImageLanguage(image?.iso_639_1) === 'es');
  const best = Math.min(...spanish.map(spainImageRank));
  return images.filter((image) => !spanish.includes(image) || spainImageRank(image) === best);
}

export function pickByLanguageLadder(list, pickFromTier, options) {
  for (const tier of imageLanguageTiers(list, options)) {
    if (!tier.length) continue;
    // Si el selector descarta todas las de España, valen las demás del idioma.
    const picked = pickFromTier(preferSpainImages(tier)) || pickFromTier(tier);
    if (picked) return picked;
  }
  return null;
}

export function tmdbImageLanguages(originalLanguage) {
  const original = normalizeImageLanguage(originalLanguage);
  const extra = original && !BASE_LANGUAGES.includes(original) ? `,${original}` : '';
  return `en,en-US,es,es-ES${extra},null`;
}
