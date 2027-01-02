"use client";

// src/components/today/StoryPictures.jsx
// Imágenes del visor de historias sin cortes al pasar de una a otra: la nueva
// espera invisible hasta estar descargada y decodificada, y la anterior sigue
// puesta mientras tanto. La lógica, en lib/today/storyPictures.js.

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { ImageOff } from "lucide-react";

import OptimizedImage from "@/components/ui/OptimizedImage";
import useImageLoadReady from "@/lib/hooks/useImageLoadReady";
import { readyLayer, settleLayer, showLayer, staleLayers } from "@/lib/today/storyPictures";

// Si la nueva tarda más, la portada anterior se retira y queda el hueco: su
// título ya no es el que se lee.
const STALE_MS = 400;
// Con holgura sobre la entrada más larga (`.sv-story-fade`, 420 ms): si un
// fotograma se atasca, la animación empieza tarde, y quitar la de debajo antes
// de que acabe se ve como un bajón. Con reloj y no con `animationend`: con
// movimiento reducido no hay animación que termine.
const SETTLE_MS = 700;

const ENTER_CLASS = { none: "", fade: "sv-story-fade", slide: "sv-story-card" };

function Picture({ layer, pending, slides, className, alt, onReady }) {
  const { src, id } = layer;
  const { imgRef, onLoad, ready, instant } = useImageLoadReady(src);
  const [failed, setFailed] = useState(false);
  // Sin imagen, o si falla, la capa es su relleno: no hay nada que esperar.
  const done = src ? ready || failed : !pending;
  useLayoutEffect(() => {
    if (done) onReady(id, { instant: instant || !src });
  }, [done, id, instant, src, onReady]);

  let motion = "opacity-0";
  if (layer.ready) {
    // Solo la portada se retira. Los fondos llenan la pantalla: el nuevo se
    // funde encima del anterior y así no se ve un bajón a negro.
    motion = slides
      ? layer.leaving ? "sv-story-leave" : ENTER_CLASS[layer.enter]
      : layer.enter === "none" ? "" : "sv-story-fade";
  }
  return (
    <span
      className={`absolute inset-0 block overflow-hidden ${className} ${motion}`}
      data-story-dir={layer.dir ?? undefined}
      data-story-picture={layer.ready ? "ready" : "loading"}
    >
      {src && !failed ? (
        <OptimizedImage
          ref={imgRef}
          src={src}
          alt={alt}
          onLoad={onLoad}
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
          loading="eager"
          // Una precargada está completa pero quizá sin decodificar: con `async`
          // entraría vacía y la imagen aparecería a mitad del movimiento.
          decoding="sync"
        />
      ) : slides && !pending ? (
        <span className="flex h-full w-full items-center justify-center text-zinc-700">
          <ImageOff className="h-4 w-4" aria-hidden="true" />
        </span>
      ) : null}
    </span>
  );
}

/**
 * `pictureKey` identifica el título; `pending`, que aún no se sabe qué imagen
 * toca. `slides`: portada (entra de lado y deja un hueco si tarda); sin él, un
 * fondo que solo se funde. `onShown(pictureKey)` avisa cuando ya se ve.
 * El contenedor debe estar posicionado.
 */
export default function StoryPictures({
  pictureKey,
  src,
  dir = null,
  pending = false,
  slides = false,
  className = "",
  alt = "",
  onShown,
}) {
  const [stored, setLayers] = useState([]);
  // En el render, no en un efecto: la pila nunca se pinta con la imagen vieja
  // como si fuera la actual.
  const layers = showLayer(stored, { key: pictureKey, src, dir });
  if (layers !== stored) setLayers(layers);

  const top = layers.at(-1);
  const stacked = layers.length > 1;
  const waiting = !top.ready;

  const onReady = useCallback((id, options) => setLayers((list) => readyLayer(list, id, options)), []);

  useEffect(() => {
    if (!waiting || !stacked) return undefined;
    const timer = setTimeout(() => setLayers(staleLayers), STALE_MS);
    return () => clearTimeout(timer);
  }, [waiting, stacked]);

  useEffect(() => {
    if (waiting || !stacked) return undefined;
    const timer = setTimeout(() => setLayers((list) => settleLayer(list, top.id)), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [waiting, stacked, top.id]);

  useEffect(() => {
    if (!waiting) onShown?.(top.key);
  }, [waiting, top.key, onShown]);

  const empty = waiting && layers.every((layer) => !layer.ready || layer.leaving);
  return (
    <>
      {slides ? (
        <span
          aria-hidden="true"
          className={`absolute inset-0 bg-white/[0.06] transition-opacity duration-300 ${className} ${empty ? "opacity-100" : "opacity-0"}`}
        />
      ) : null}
      {layers.map((layer) => (
        <Picture
          key={layer.id}
          layer={layer}
          pending={pending && layer === top}
          slides={slides}
          className={className}
          alt={layer === top ? alt : ""}
          onReady={onReady}
        />
      ))}
    </>
  );
}
