"use client";

// src/components/details/sections/TitleRowCard.jsx
// Tarjeta de portada de las filas Recomendaciones y Colección. Con ratón
// (`enableHover`) hace zoom al pasar por encima, pide al vuelo el estado de la
// cuenta y la nota de IMDb, y muestra el indicador de cristal con las marcas
// y las notas. Sin ratón es solo la imagen.

import Link from "next/link";
import RecommendationHoverIndicator from "@/components/details/RecommendationHoverIndicator";

const CARD_CLASS =
  "block relative bg-zinc-900 rounded-card overflow-hidden shadow-md";
const CARD_HOVER_CLASS =
  "block group relative bg-zinc-900 rounded-card overflow-hidden shadow-md lg:hover:shadow-yellow-900/20 transition-all duration-300";

export const TITLE_ROW_IMAGE_CLASS = "w-full h-full object-cover";
export const TITLE_ROW_IMAGE_HOVER_CLASS =
  "w-full h-full object-cover transition-transform duration-500 ease-out sv-crisp-zoom [--sv-zoom:1.1] group-hover:scale-100";

export default function TitleRowCard({
  href,
  ariaLabel,
  enableHover,
  onPrefetch,
  marks,
  tmdbRating,
  imdbRating,
  children,
}) {
  return (
    <Link
      href={href}
      className={enableHover ? CARD_HOVER_CLASS : CARD_CLASS}
      aria-label={ariaLabel}
      onMouseEnter={enableHover ? onPrefetch : undefined}
      onFocus={enableHover ? onPrefetch : undefined}
    >
      <div className="aspect-[2/3] overflow-hidden relative">
        {children}
        {/* Solo con ratón: es cristal (backdrop-filter) y, aunque esté
            invisible, cada tarjeta sería una capa más que recomponer en cada
            fotograma del deslizamiento táctil (tablet). */}
        {enableHover && (
          <RecommendationHoverIndicator
            favorite={marks.favorite}
            watchlist={marks.watchlist}
            userRating={marks.userRating}
            tmdbRating={tmdbRating}
            imdbRating={imdbRating}
          />
        )}
      </div>
    </Link>
  );
}
