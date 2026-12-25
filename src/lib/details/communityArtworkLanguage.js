import { normalizeImageLanguage, preferSpainImages } from "../tmdb/imageLanguageLadder.js";

// Imágenes que llevan texto y la lista de TMDb donde se mira su idioma. El
// fondo y la portada móvil van sin texto: su voto vale en cualquier idioma.
const LIST_BY_KIND = { poster: "posters", cardBackdrop: "backdrops", backdrop: "backdrops", logo: "logos" };

/**
 * Imágenes más votadas que se pueden usar por defecto con el idioma de portadas
 * elegido. Los votos ya vienen contados por idioma, pero se puede votar una
 * imagen de otro (y los antiguos cuentan como español sin saber cuál era), así
 * que se comprueba en las listas de TMDb. Sin idioma elegido (`null`) devuelve
 * los votos tal cual.
 */
export function communityArtworkInLanguage(votes, images, artLanguage) {
  if (!votes || !artLanguage) return votes;
  return Object.fromEntries(
    Object.entries(votes).filter(([kind, path]) => {
      const list = LIST_BY_KIND[kind];
      if (!list) return true;
      // `some`: la imagen principal también está en la galería, sin su idioma.
      // En español, una de otro país no vale si el título tiene arte de España.
      return preferSpainImages(images?.[list]).some(
        (item) => item?.file_path === path && normalizeImageLanguage(item.iso_639_1) === artLanguage,
      );
    }),
  );
}
