"use client";

import { useState } from "react";
import OptimizedImage from "@/components/ui/OptimizedImage";
import useImageLoadReady from "@/lib/hooks/useImageLoadReady";
import { tmdbThumbSrcSet } from "@/lib/tmdb/imageSrcSet";

// Póster que aparece con fundido cuando su imagen YA está descargada y
// decodificada (useImageLoadReady), junto con su marco (`className`: sombra,
// esquinas). Antes los pósters de las tarjetas de listas se montaban a
// opacidad completa: primero se veían los marcos vacíos y luego cada imagen
// saltaba de golpe al llegar, una tras otra (medido en /lists, rejilla, con red
// lenta: cinco saltos por tarjeta en ~1 s).
//
// - Ya en caché al montar (o en menos de 200 ms): sin fundido, como estaba.
// - Si la imagen falla se enseña el marco vacío, no un hueco invisible. Solo
//   entonces lleva fondo: detrás de la imagen asomaba por el suavizado del
//   recorte redondeado y dibujaba un canto oscuro y dentado en los girados.
// - `sizes` (~1,5× el ancho pintado) activa el `srcSet`: el navegador elige el
//   tamaño de TMDb según la densidad de la pantalla.
// - El fundido va en un envoltorio propio para no pisar las transiciones de
//   hover del marco (`transition-all` de PosterStack).
export default function PosterFadeIn({ src, alt, sizes, className = "", imgClassName = "", children }) {
  const { imgRef, onLoad, ready, instant } = useImageLoadReady(src);
  const [failed, setFailed] = useState(false);
  const shown = ready || failed;

  return (
    <div
      data-poster-fade={shown ? "ready" : "loading"}
      className={`h-full w-full ${shown ? "opacity-100" : "opacity-0"} ${
        instant ? "" : "transition-opacity duration-500 ease-out motion-reduce:transition-none"
      }`}
    >
      <div className={`${className} ${failed ? "bg-zinc-900" : ""}`}>
        <OptimizedImage
          ref={imgRef}
          src={src}
          srcSet={sizes ? tmdbThumbSrcSet(src) : undefined}
          sizes={sizes}
          alt={alt}
          loading="lazy"
          onLoad={onLoad}
          onError={() => setFailed(true)}
          className={imgClassName}
        />
        {children}
      </div>
    </div>
  );
}
