"use client";

// Modales y vistas laterales de la ficha (DetailsClient) en carga diferida.
// Ninguno se ve al abrir la página, así que salen del JS inicial de
// /details/[type]/[id]: cada uno es un chunk aparte que se pide en reposo
// (preloadDetailsModals) y se monta la primera vez que se abre. Desde entonces
// queda montado para que su animación de salida y la de las siguientes
// aperturas sean las de siempre.
import dynamic from "next/dynamic";
import { useState, useSyncExternalStore } from "react";

function mountOnFirstOpen(Lazy) {
  function MountOnFirstOpen(props) {
    const [mounted, setMounted] = useState(false);
    if (props.open && !mounted) setMounted(true);
    return mounted || props.open ? <Lazy {...props} /> : null;
  }
  return MountOnFirstOpen;
}

export const VideoModal = mountOnFirstOpen(
  dynamic(() => import("./VideoModal"), { ssr: false }),
);
export const SoundtrackModal = mountOnFirstOpen(
  dynamic(() => import("./SoundtrackModal"), { ssr: false }),
);
export const EpisodeRatingsModal = mountOnFirstOpen(
  dynamic(() => import("./EpisodeRatingsModal"), { ssr: false }),
);
export const TraktCommentModal = mountOnFirstOpen(
  dynamic(() => import("./TraktCommentModal"), { ssr: false }),
);
export const ExternalLinksModal = mountOnFirstOpen(
  dynamic(() => import("./ExternalLinksModal"), { ssr: false }),
);
export const AddToListModal = mountOnFirstOpen(
  dynamic(() => import("./AddToListModal"), { ssr: false }),
);
export const TraktWatchedModal = mountOnFirstOpen(
  dynamic(() => import("@/components/trakt/TraktWatchedModal"), { ssr: false }),
);
export const TraktEpisodesWatchedModal = mountOnFirstOpen(
  dynamic(() => import("@/components/trakt/TraktEpisodesWatchedModal"), { ssr: false }),
);

const SectionSheets = dynamic(() => import("./sectionSheet/DetailsSectionSheets"), { ssr: false });
const subscribeNone = () => () => {};
const getNull = () => null;

/**
 * Vistas laterales de sección: se suscribe él mismo al store, así abrir una no
 * vuelve a pintar la ficha, y no monta el módulo hasta la primera apertura.
 */
export const DetailsSectionSheets = function DetailsSectionSheets({ store, data }) {
  const openId = useSyncExternalStore(store?.subscribe ?? subscribeNone, store?.get ?? getNull, getNull);
  const [mounted, setMounted] = useState(false);
  if (openId && !mounted) setMounted(true);
  return mounted || openId ? <SectionSheets store={store} data={data} /> : null;
};

const PRELOADS = [
  () => import("./VideoModal"),
  () => import("./SoundtrackModal"),
  () => import("./EpisodeRatingsModal"),
  () => import("./TraktCommentModal"),
  () => import("./ExternalLinksModal"),
  () => import("./AddToListModal"),
  () => import("@/components/trakt/TraktWatchedModal"),
  () => import("@/components/trakt/TraktEpisodesWatchedModal"),
  () => import("./sectionSheet/DetailsSectionSheets"),
];

let preloaded = false;

/**
 * Pide los chunks en reposo, de uno en uno, para que abrir un modal no espere
 * a la red y su animación de entrada salga desde el botón como antes.
 */
export function preloadDetailsModals() {
  if (preloaded || typeof window === "undefined") return () => {};
  preloaded = true;
  let cancelled = false;
  let handle = null;
  const idle = window.requestIdleCallback
    ? (cb) => window.requestIdleCallback(cb, { timeout: 4000 })
    : (cb) => window.setTimeout(cb, 1500);
  const cancelIdle = window.cancelIdleCallback ?? window.clearTimeout;
  const next = (i) => {
    if (cancelled || i >= PRELOADS.length) return;
    handle = idle(() => {
      handle = null;
      PRELOADS[i]().catch(() => {}).finally(() => next(i + 1));
    });
  };
  next(0);
  return () => {
    cancelled = true;
    if (handle != null) cancelIdle(handle);
    // Si se desmonta antes de acabar, la próxima ficha retoma la precarga.
    preloaded = false;
  };
}
