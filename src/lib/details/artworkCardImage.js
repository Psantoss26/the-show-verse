// src/lib/details/artworkCardImage.js
import {
  DETAILS_GALLERY_BACKDROP_SIZES,
  DETAILS_GALLERY_POSTER_SIZES,
  tmdbSrcSet,
} from "../tmdb/imageSrcSet.js";

// `src`, `srcSet` y `sizes` de una tarjeta de «Portadas y fondos». Los usan la
// tarjeta y su precarga: tienen que ser los mismos para que el navegador elija
// el mismo candidato y la tarjeta lo encuentre ya descargado.
export function artworkCardImage({ isPoster, isLogoTab, size }, filePath) {
  return {
    src: `https://image.tmdb.org/t/p/${size}${filePath}`,
    srcSet: isPoster
      ? tmdbSrcSet(filePath, "poster")
      : isLogoTab
        ? `https://image.tmdb.org/t/p/w185${filePath} 185w, https://image.tmdb.org/t/p/w500${filePath} 500w, https://image.tmdb.org/t/p/original${filePath} 1000w`
        : tmdbSrcSet(filePath, "backdrop"),
    sizes: isPoster
      ? DETAILS_GALLERY_POSTER_SIZES
      : isLogoTab
        ? "(max-width: 640px) 50vw, (max-width: 1024px) 30vw, 240px"
        : DETAILS_GALLERY_BACKDROP_SIZES,
  };
}
