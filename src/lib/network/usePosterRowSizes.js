"use client";

import { useState } from "react";
import { useHydrationReady } from "@/lib/hooks/useHydrationReady";
import { DETAILS_POSTER_ROW_SIZES } from "@/lib/tmdb/imageSrcSet";
import { isSlowNetwork } from "./mobileData";

// Ancho real de la tarjeta, sin el sobremuestreo ×1,5: en un móvil elige w500
// en vez de w780, que sigue teniendo más píxeles de los que se pintan.
const SLOW_SIZES = "(min-width: 768px) 25vw, 32vw";

// `sizes` de las filas de portadas de la ficha. Se decide una vez por montaje:
// cambiarlo con la red volvería a descargar portadas ya puestas.
export function usePosterRowSizes() {
  const hydrated = useHydrationReady();
  const [slow] = useState(() => isSlowNetwork());
  return hydrated && slow ? SLOW_SIZES : DETAILS_POSTER_ROW_SIZES;
}
