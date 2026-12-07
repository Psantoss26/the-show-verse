"use client";

// src/components/details/sections/ArtworkRowSwap.jsx
// Fila de «Portadas y fondos» con relevo suave. Al cambiar de tipo de imagen o
// de filtro (`identity`), la fila que se ve se queda hasta que la nueva tiene
// sus primeras imágenes descargadas y decodificadas (`preloadImages`, con el
// mismo `srcset` que la tarjeta: ver `artworkCardImage`); entonces se apaga y
// la nueva entra en cascada, sin esqueletos ni tarjetas en negro. El esqueleto
// solo sale la primera vez, cuando aún no hay ninguna fila que enseñar.
//
// La fila que se ve es estado de ESTE componente y no de la ficha: el relevo
// vuelve a pintar solo la fila (con la ficha entera eran ~70 ms de render en
// mitad de la animación). `render(selection, tab, stale)` pinta la
// fila con la ficha; mientras `stale`, la anterior, sin poder pulsarla (sus
// tarjetas son de otro tipo de imagen).

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  animateArtworkRowHeight,
  artworkImagesReady,
  fadeOutArtworkRow,
  playArtworkRowEntrance,
  preloadArtworkImages,
} from "@/lib/details/artworkRowTransition";

export default function ArtworkRowSwap({
  identity,
  selection,
  tab,
  imagesLoading,
  ready,
  onReady,
  rowRef,
  preloadImages,
  render,
}) {
  const [shown, setShown] = useState(null);
  // Durante la entrada solo se montan las tarjetas que se ven (y unas pocas
  // más): montar las 100-140 de golpe eran ~70 ms de render y estilos en
  // mitad del relevo. El resto, al terminar la entrada.
  const [mountLimit, setMountLimit] = useState(null);
  const entranceRef = useRef(null);
  const latestRef = useRef(null);
  // Va ANTES del efecto de abajo (los efectos corren en orden): ese lee los
  // datos de este render sin depender de ellos.
  useEffect(() => {
    latestRef.current = { identity, selection, tab, ready, shown, onReady, preloadImages };
  });

  // SOLO cuando cambia QUÉ imágenes hay, nunca al elegir una: elegir la
  // reordena (animación FLIP de DetailsClient) con la fila ya a la vista.
  useEffect(() => {
    if (typeof window === "undefined" || imagesLoading) return undefined;
    const latest = latestRef.current;
    const target = { identity: latest.identity, selection: latest.selection, tab: latest.tab };
    const images = latest.preloadImages(target.selection);

    let cancelled = false;
    const commit = async () => {
      const row = rowRef.current;
      const current = latestRef.current;
      // Primera fila (o vuelta atrás con la fila restaurada), o la misma que
      // ya se ve (p. ej. al volver a la pestaña antes del relevo): sin
      // transición.
      if (!current.ready || !row || current.shown?.identity === target.identity) {
        row?.getAnimations?.().forEach((animation) => animation.cancel());
        setMountLimit(null);
        setShown(target);
        if (!current.ready) current.onReady();
        return;
      }
      const fromHeight = row.getBoundingClientRect().height;
      await fadeOutArtworkRow(row);
      if (cancelled) return;
      entranceRef.current = { identity: target.identity, fromHeight };
      setMountLimit(images.length + 4);
      setShown(target);
    };

    if (!images.length || artworkImagesReady(images)) {
      commit();
    } else {
      preloadArtworkImages(images).then(() => {
        if (!cancelled) commit();
      });
    }
    return () => {
      cancelled = true;
    };
  }, [imagesLoading, identity, rowRef]);

  const stale = ready && !!shown && shown.identity !== identity;

  // Si la nueva tarda (red lenta), la anterior se atenúa: la pestaña ya
  // cambió y así se ve que está cargando. Con WAAPI, como el apagado que la
  // sigue, para que una transición CSS no se cruce con él.
  useEffect(() => {
    if (!stale) return undefined;
    const row = rowRef.current;
    if (!row?.animate) return undefined;
    const timer = setTimeout(() => {
      row.animate([{ opacity: 0.55 }], { duration: 260, easing: "ease-out", fill: "forwards" });
    }, 180);
    return () => clearTimeout(timer);
  }, [stale, rowRef]);

  // Entrada de la fila nueva, ya en el DOM y antes de pintarla: cascada de
  // tarjetas y alto animado (póster ↔ apaisada). La entrada cancela antes el
  // apagado de la fila; el alto, después.
  useLayoutEffect(() => {
    const entrance = entranceRef.current;
    if (!entrance || stale || entrance.identity !== shown?.identity) return;
    entranceRef.current = null;
    const row = rowRef.current;
    if (!row) return;
    // Sin `swiper.update()`: Swiper ya se recoloca al montar o al cambiar sus
    // diapositivas, y aquí solo añadiría otro layout forzado de la ficha.
    const toHeight = row.getBoundingClientRect().height;
    playArtworkRowEntrance(row, row.querySelectorAll("[data-artwork-path]"));
    animateArtworkRowHeight(row, entrance.fromHeight, toHeight);
  }, [shown, stale, rowRef]);

  useEffect(() => {
    if (mountLimit == null) return undefined;
    const timer = setTimeout(() => setMountLimit(null), 700);
    return () => clearTimeout(timer);
  }, [mountLimit, shown]);

  return render(
    stale ? shown.selection : selection,
    stale ? shown.tab : tab,
    stale,
    stale ? null : mountLimit,
  );
}
