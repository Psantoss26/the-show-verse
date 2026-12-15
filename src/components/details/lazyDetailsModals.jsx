"use client";

// Modales y vistas laterales de la ficha (DetailsClient) en carga diferida.
// Ninguno se ve al abrir la página, así que salen del JS inicial de
// /details/[type]/[id]: cada uno es un chunk aparte que se pide en reposo
// (preloadDetailsModals) y se monta, cerrado, en cuanto llega (o al abrirlo si
// aún no había llegado). Montarlo al abrir hacía que la primera apertura pasara
// por Suspense: el modal aparecía ~0,4 s tarde y su animación de entrada se
// perdía en el atasco del montaje. Montado de antemano, abrirlo es un cambio
// de props como en las siguientes aperturas.
import dynamic from "next/dynamic";
import { ensurePressTracker } from "@/hooks/useActionModalMotion";
import { runPreloadQueue } from "@/lib/ui/preloadQueue";
import { useState, useSyncExternalStore } from "react";

// Chunks ya descargados (por la precarga): sus componentes se montan cerrados.
const loadedChunks = new Set();
const chunkListeners = new Set();
const subscribeChunks = (listener) => {
  chunkListeners.add(listener);
  return () => chunkListeners.delete(listener);
};
const markChunkLoaded = (key) => {
  if (loadedChunks.has(key)) return;
  loadedChunks.add(key);
  for (const listener of chunkListeners) listener();
};
const useChunkLoaded = (key) =>
  useSyncExternalStore(subscribeChunks, () => loadedChunks.has(key), () => false);

// En el orden en que se precargan: primero los que más se abren.
const CHUNKS = {
  traktEpisodesWatched: () => import("@/components/trakt/TraktEpisodesWatchedModal"),
  traktWatched: () => import("@/components/trakt/TraktWatchedModal"),
  sectionSheets: () => import("./sectionSheet/DetailsSectionSheets"),
  episodeRatings: () => import("./EpisodeRatingsModal"),
  addToList: () => import("./AddToListModal"),
  externalLinks: () => import("./ExternalLinksModal"),
  video: () => import("./VideoModal"),
  soundtrack: () => import("./SoundtrackModal"),
  traktComment: () => import("./TraktCommentModal"),
};

function mountWhenLoaded(key) {
  const Lazy = dynamic(CHUNKS[key], { ssr: false });
  function MountWhenLoaded(props) {
    const loaded = useChunkLoaded(key);
    const [mounted, setMounted] = useState(false);
    if ((props.open || loaded) && !mounted) setMounted(true);
    return mounted || props.open || loaded ? <Lazy {...props} /> : null;
  }
  return MountWhenLoaded;
}

export const VideoModal = mountWhenLoaded("video");
export const SoundtrackModal = mountWhenLoaded("soundtrack");
export const EpisodeRatingsModal = mountWhenLoaded("episodeRatings");
export const TraktCommentModal = mountWhenLoaded("traktComment");
export const ExternalLinksModal = mountWhenLoaded("externalLinks");
export const AddToListModal = mountWhenLoaded("addToList");
export const TraktWatchedModal = mountWhenLoaded("traktWatched");
export const TraktEpisodesWatchedModal = mountWhenLoaded("traktEpisodesWatched");

const SectionSheets = dynamic(CHUNKS.sectionSheets, { ssr: false });
const subscribeNone = () => () => {};
const getNull = () => null;

/**
 * Vistas laterales de sección: se suscribe él mismo al store, así abrir una no
 * vuelve a pintar la ficha, y no monta el módulo hasta que llega su chunk o se
 * abre la primera.
 */
export const DetailsSectionSheets = function DetailsSectionSheets({ store, data }) {
  const openId = useSyncExternalStore(store?.subscribe ?? subscribeNone, store?.get ?? getNull, getNull);
  const loaded = useChunkLoaded("sectionSheets");
  const [mounted, setMounted] = useState(false);
  if ((openId || loaded) && !mounted) setMounted(true);
  return mounted || openId || loaded ? <SectionSheets store={store} data={data} /> : null;
};

const PRELOADS = Object.entries(CHUNKS).map(([key, load]) => () =>
  load().then(() => markChunkLoaded(key)),
);

let preloaded = false;

/**
 * Pide los chunks a partir del primer rato de reposo, para que abrir un modal no
 * espere a la red ni a montarse y su animación de entrada salga desde el botón.
 * Seguidos y de dos en dos: esperando reposo entre uno y otro, los últimos
 * tardaban muchos segundos; todos juntos, el que se pulsa compite por la red
 * con los demás y llega más tarde (runPreloadQueue).
 */
export function preloadDetailsModals() {
  if (preloaded || typeof window === "undefined") return () => {};
  preloaded = true;
  // El botón pulsado es el origen de la animación: su rastreador debe existir
  // antes del primer clic, no cuando monte el primer modal.
  ensurePressTracker();
  let handle = null;
  const idle = window.requestIdleCallback
    ? (cb) => window.requestIdleCallback(cb, { timeout: 4000 })
    : (cb) => window.setTimeout(cb, 1500);
  const cancelIdle = window.cancelIdleCallback ?? window.clearTimeout;
  handle = idle(() => {
    handle = null;
    runPreloadQueue(PRELOADS).then((failed) => {
      // Sin red: la próxima ficha lo vuelve a intentar.
      if (failed) preloaded = false;
    });
  });
  return () => {
    if (handle == null) return;
    cancelIdle(handle);
    // Se desmonta antes de pedirlos: los pedirá la próxima ficha.
    preloaded = false;
  };
}
