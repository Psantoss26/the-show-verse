"use client";

// Reordenación animada (FLIP) de la fila de «Portadas y fondos» al elegir una
// imagen.
//
// La seleccionada pasa a ser la primera y el resto se desplaza un hueco. Sin
// animación, las tarjetas «saltaban» de sitio y la elegida desaparecía de la
// vista si el carrusel estaba desplazado. Al pulsar (`captureArtworkFlip`) se
// fotografía la posición en pantalla de cada tarjeta (First); tras el
// re-render con el nuevo orden (`ordered`), el carrusel vuelve al inicio y se
// mide otra vez (Last). Cada tarjeta arranca desplazada a donde estaba
// (Invert) y se desliza a su sitio (Play). Al medir en coordenadas de
// pantalla, la vuelta al inicio del carrusel queda incluida en el mismo
// movimiento.

import { useCallback, useLayoutEffect, useRef } from "react";

export default function useArtworkRowFlip(ordered) {
  const artworkRowRef = useRef(null);
  const artworkSwiperRef = useRef(null);
  const artworkFlipRef = useRef(null);

  const captureArtworkFlip = useCallback(() => {
    const row = artworkRowRef.current;
    if (!row) return;
    const rects = new Map();
    row.querySelectorAll("[data-artwork-path]").forEach((el) => {
      rects.set(el.dataset.artworkPath, el.getBoundingClientRect());
    });
    artworkFlipRef.current = { rects, at: performance.now() };
  }, []);

  useLayoutEffect(() => {
    const snapshot = artworkFlipRef.current;
    if (!snapshot) return;
    artworkFlipRef.current = null;
    // Un clic que no cambia el orden (p. ej. la imagen ya activa) no debe
    // animar un re-render posterior que no tenga nada que ver.
    if (performance.now() - snapshot.at > 1000) return;

    const swiper = artworkSwiperRef.current;
    if (swiper && !swiper.destroyed) {
      swiper.update?.();
      swiper.slideTo?.(0, 0);
    }

    const row = artworkRowRef.current;
    if (!row) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    row.querySelectorAll("[data-artwork-path]").forEach((el) => {
      const before = snapshot.rects.get(el.dataset.artworkPath);
      if (!before) return;
      const after = el.getBoundingClientRect();
      const dx = before.left - after.left;
      if (Math.abs(dx) < 1) return;
      el.animate(
        [{ transform: `translateX(${dx}px)` }, { transform: "translateX(0)" }],
        { duration: 480, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      );
    });
  }, [ordered]);

  return { artworkRowRef, artworkSwiperRef, captureArtworkFlip };
}
