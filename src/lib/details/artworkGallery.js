import { activeLanguage, tr } from "../language/activeLanguage.js";

// src/lib/details/artworkGallery.js
// Cálculos puros de la galería «Portadas y fondos» de la ficha. El estado de
// sus controles vive en useArtworkGalleryControls y la sección en
// src/components/details/sections/DetailsArtworkSection.jsx.

// Pestañas de la barra de escritorio, en orden. «Vista previa» (el backdrop
// de DetailModal) se edita desde el botón Editar del propio DetailModal.
export const ARTWORK_DESKTOP_TABS = ["posters", "cardBackdrops", "background", "logos"];

// En el resto de la app «Fondo» se traduce como «Backdrop», pero aquí convive
// con la pestaña «Backdrop» y en inglés hay que distinguirlos.
export const artworkBackgroundLabel = () =>
  activeLanguage().tmdb === "en-US" ? "Background" : "Fondo";

const ARTWORK_TAB_LABELS = {
  get posters() { return tr("Portada"); },
  cardBackdrops: "Backdrop",
  get background() { return artworkBackgroundLabel(); },
  logos: "Logo",
};

export function artworkTabLabel(tab) {
  return ARTWORK_TAB_LABELS[tab] || "Logo";
}

// Opciones del menú de resolución.
export const ARTWORK_RES_OPTIONS = [
  { id: "all", get label() { return tr("Todas"); } },
  { id: "720p", label: "720p" },
  { id: "1080p", label: "1080p" },
  { id: "2k", get label() { return tr("2K"); } },
  { id: "4k", label: "4K" },
];

// Texto del botón de resolución; un filtro desconocido se lee como 4K.
export function artworkResFilterLabel(filter) {
  return ARTWORK_RES_OPTIONS.find((opt) => opt.id === filter)?.label || "4K";
}

// Lado más largo de una imagen (ancho o alto).
function imgLongSide(img) {
  return Math.max(Number(img?.width || 0), Number(img?.height || 0));
}

// Categoría de resolución de una imagen: 4k, 2k, 1080p, 720p o sd.
export function imgResBucket(img) {
  const long = imgLongSide(img);
  if (long >= 3840) return "4k";
  if (long >= 2560) return "2k";
  if (long >= 1920) return "1080p";
  if (long >= 1280) return "720p";
  return "sd";
}

// Dimensiones «W×H» para la tarjeta; null si faltan.
export function imgResLabel(img) {
  const w = Number(img?.width || 0);
  const h = Number(img?.height || 0);
  return w > 0 && h > 0 ? `${w}×${h}` : null;
}

// Tarjetas que se precargan con prioridad según el ancho de la ventana y el
// tipo de imagen. En pósters son las que se ven (artworkRowBreakpoints); en
// las apaisadas, alguna más.
export function getArtworkSlidesPerView(width, isPoster) {
  if (isPoster) {
    if (width >= 1280) return 7;
    if (width >= 1024) return 6;
    if (width >= 768) return 5;
    if (width >= 640) return 4;
    return 3;
  }
  if (width >= 1280) return 6;
  if (width >= 1024) return 5;
  return 4;
}

// Puntos de corte del carrusel: pósters más estrechos que las imágenes
// apaisadas (vista previa, fondo y logos: 2 en móvil y 4 en escritorio).
export function artworkRowBreakpoints(isPoster) {
  return isPoster
    ? {
        500: { slidesPerView: 3, spaceBetween: 14 },
        640: { slidesPerView: 4, spaceBetween: 14 },
        768: { slidesPerView: 5, spaceBetween: 16 },
        1024: { slidesPerView: 6, spaceBetween: 18 },
        1280: { slidesPerView: 7, spaceBetween: 18 },
      }
    : {
        0: { slidesPerView: 2, spaceBetween: 12 },
        640: { slidesPerView: 3, spaceBetween: 14 },
        768: { slidesPerView: 4, spaceBetween: 16 },
        1024: { slidesPerView: 4, spaceBetween: 18 },
        1280: { slidesPerView: 4, spaceBetween: 20 },
      };
}

// Esqueletos de la fila mientras carga: tantos como imágenes, entre 1 y lo
// que cabe (7 pósters o 4 apaisadas).
export function artworkLoadingCardsCount(ordered, isPoster) {
  const max = isPoster ? 7 : 4;
  return Math.max(1, Math.min(ordered?.length || max, max));
}

// Qué se elige al pulsar una imagen de la fila: el mismo tipo que usa la
// vista lateral de la sección (`images.onSelect`).
export function artworkSelectKind({ tab, isLogoTab, isMobilePosterTab }) {
  if (isLogoTab) return "logo";
  if (isMobilePosterTab) return "mobilePoster";
  if (tab === "posters" || tab === "cardPosters") return "poster";
  if (tab === "cardBackdrops") return "cardBackdrop";
  if (tab === "backdrops") return "preview";
  return "background";
}

// Texto alternativo de cada tarjeta.
export function artworkImageAlt(selection, title) {
  const {
    isPoster,
    isLocalizedPosterTab,
    isMobilePosterTab,
    isCardPosterTab,
    isLogoTab,
    isBackdropTab,
  } = selection || {};
  if (isPoster) {
    const kind = isLocalizedPosterTab
      ? tr("Portada con idioma")
      : isMobilePosterTab
        ? tr("Portada sin idioma")
        : isCardPosterTab
          ? tr("Portada de tarjetas")
          : tr("Portada");
    return tr("{kind} de {title}", { kind, title });
  }
  if (isLogoTab) return tr("Logo de {title}", { title });
  if (isBackdropTab) return tr("Vista previa de {title}", { title });
  return tr("Fondo de {title}", { title });
}
