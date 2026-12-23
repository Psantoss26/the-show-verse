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

export function pickByLanguageLadder(list, pickFromTier, options) {
  for (const tier of imageLanguageTiers(list, options)) {
    const picked = tier.length ? pickFromTier(tier) : null;
    if (picked) return picked;
  }
  return null;
}

export function tmdbImageLanguages(originalLanguage) {
  const original = normalizeImageLanguage(originalLanguage);
  const extra = original && !BASE_LANGUAGES.includes(original) ? `,${original}` : '';
  return `en,en-US,es,es-ES${extra},null`;
}
