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

const CHUNKS = {
  video: () => import("./VideoModal"),
  soundtrack: () => import("./SoundtrackModal"),
  episodeRatings: () => import("./EpisodeRatingsModal"),
  traktComment: () => import("./TraktCommentModal"),
  externalLinks: () => import("./ExternalLinksModal"),
  addToList: () => import("./AddToListModal"),
  traktWatched: () => import("@/components/trakt/TraktWatchedModal"),
  traktEpisodesWatched: () => import("@/components/trakt/TraktEpisodesWatchedModal"),
  sectionSheets: () => import("./sectionSheet/DetailsSectionSheets"),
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
 * Pide los chunks en reposo, de uno en uno, para que abrir un modal no espere
 * a la red ni a montarse y su animación de entrada salga desde el botón.
 */
export function preloadDetailsModals() {
  if (preloaded || typeof window === "undefined") return () => {};
  preloaded = true;
  // El botón pulsado es el origen de la animación: su rastreador debe existir
  // antes del primer clic, no cuando monte el primer modal.
  ensurePressTracker();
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
