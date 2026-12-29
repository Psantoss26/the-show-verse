// `srcSet` de las imágenes de TMDb para que se vean con la calidad del
// original: el navegador elige el tamaño según el ancho en CSS × la densidad de
// píxeles de la pantalla, en vez de estirar un w342 fijo.
//
// No se ofrecen w185/w342: TMDb los reescala con mucho suavizado y compresión,
// y mostrados casi a 1:1 se ven borrosos. Los `sizes` de abajo piden además
// ~1,5× el ancho real (más el zoom del hover) para que el navegador siempre
// REDUZCA una imagen mayor, que es lo que da la nitidez del original.
//
// `original` va al final con un ancho nominal: solo se descarga cuando ningún
// tamaño intermedio basta.

const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p";

const WIDTHS = {
  poster: [
    ["w500", 500],
    ["w780", 780],
    ["original", 2000],
  ],
  backdrop: [
    ["w780", 780],
    ["w1280", 1280],
    ["original", 3840],
  ],
};

export function tmdbSrcSet(path, kind = "poster") {
  if (!path) return undefined;
  return (WIDTHS[kind] || WIDTHS.poster)
    .map(([size, width]) => `${TMDB_IMAGE_BASE}/${size}${path} ${width}w`)
    .join(", ");
}

// `srcSet` de los pósters pequeños de las tarjetas de listas, a partir de su URL
// completa. Aquí sí entra w185: con w342 fijo, una pantalla de densidad 1 los
// reducía a un tercio y el texto y las líneas finas salían dentados. Los `sizes`
// de cada tarjeta piden ~1,5× el ancho pintado, así que nunca se ve a 1:1.
const THUMB_WIDTHS = [185, 342, 500];
const TMDB_SIZED_URL = /^(https:\/\/image\.tmdb\.org\/t\/p)\/w\d+(\/.+)$/;

export function tmdbThumbSrcSet(url) {
  const match = TMDB_SIZED_URL.exec(url || "");
  if (!match) return undefined;
  return THUMB_WIDTHS.map((width) => `${match[1]}/w${width}${match[2]} ${width}w`).join(", ");
}

// Carruseles de pósters de la ficha (3/4/5/6 por fila en los breakpoints de
// DetailsArrowCarousel; ~200px de ancho máximo en escritorio), sobremuestreados.
export const DETAILS_POSTER_ROW_SIZES =
  "(min-width: 1280px) 330px, (min-width: 1024px) 30vw, (min-width: 768px) 38vw, 48vw";

// Tarjetas de esas filas que se piden nada más montarse: las de la primera
// vista (hasta 6 enteras y la séptima asomando). Con `loading="lazy"` el
// navegador esperaba a tener la fila casi encima —con red lenta, Recomendaciones
// a 400 px del borde seguía sin pedirse a los 3 s— y al desplazarse se veía la
// tarjeta negra antes que el póster. Prioridad baja: no compiten con la cabecera.
// Las de más a la derecha siguen en diferido (se ven al deslizar la fila).
export const DETAILS_POSTER_ROW_EAGER_COUNT = 7;

export function detailsRowImageLoading(index) {
  return index < DETAILS_POSTER_ROW_EAGER_COUNT
    ? { loading: "eager", fetchPriority: "low" }
    : { loading: "lazy" };
}

// Pósters de la galería de imágenes (7/6/5/4/3 por fila).
export const DETAILS_GALLERY_POSTER_SIZES =
  "(min-width: 1280px) 18vw, (min-width: 1024px) 24vw, (min-width: 768px) 29vw, (min-width: 640px) 36vw, 48vw";

// Fondos de la galería de imágenes (4/3/2 por fila).
export const DETAILS_GALLERY_BACKDROP_SIZES =
  "(min-width: 768px) 38vw, (min-width: 640px) 48vw, 72vw";
