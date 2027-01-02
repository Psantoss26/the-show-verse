// src/lib/today/storyPictures.js
// Imágenes del visor de historias (TodayStoryViewer): qué se ve mientras llega
// la siguiente y qué se descarga por adelantado.
//
// PILA DE CAPAS. Cada imagen es una capa `{ id, key, src, dir, ready, leaving,
// enter }`. La última es la que toca; espera invisible hasta estar descargada
// y decodificada (`ready`) y, mientras, sigue a la vista la anterior. Las
// funciones devuelven la MISMA pila si no cambia nada.

import { mediaKey } from "./stories.js";

let lastId = 0;

/** Pone encima la imagen `{ key, src, dir }`; descarta las que no llegaron a cargar. */
export function showLayer(layers, { key, src, dir = null }) {
  const same = (layer) => layer.key === key && layer.src === src;
  if (layers.length && same(layers.at(-1))) return layers;
  const loaded = layers.filter((layer) => layer.ready);
  const visible = loaded.at(-1);
  // Se vuelve a la que aún estaba puesta: no hay nada que cargar.
  if (visible && same(visible)) {
    const back = visible.leaving ? { ...visible, leaving: false, enter: "fade" } : visible;
    return [...loaded.slice(0, -1), back];
  }
  lastId += 1;
  return [...loaded, { id: lastId, key, src, dir, ready: false, leaving: false, enter: "none" }];
}

/**
 * La capa `id` ya se puede pintar entera. Entra deslizándose si cambia el
 * título, fundida si es otra portada del mismo, y sin animación si es la
 * primera y ya estaba en caché (`instant`).
 */
export function readyLayer(layers, id, { instant = false } = {}) {
  const index = layers.findIndex((layer) => layer.id === id);
  if (index < 0 || layers[index].ready) return layers;
  const layer = layers[index];
  const previous = layers[index - 1];
  const otherTitle = Boolean(previous) && previous.key !== layer.key;
  let enter = "fade";
  if (!previous && instant) enter = "none";
  else if (otherTitle && layer.dir) enter = "slide";
  return layers.map((item, i) => {
    if (i === index) return { ...item, ready: true, enter };
    return i < index && otherTitle ? { ...item, leaving: true } : item;
  });
}

/** La capa `id` ha terminado de entrar: sobran las de debajo. */
export function settleLayer(layers, id) {
  const index = layers.findIndex((layer) => layer.id === id);
  return index > 0 && layers[index].ready ? layers.slice(index) : layers;
}

/** La nueva tarda: se retira la del título anterior, que ya no es el que se lee. */
export function staleLayers(layers) {
  const top = layers.at(-1);
  if (!top || top.ready) return layers;
  const isStale = (layer) => layer !== top && layer.key !== top.key && !layer.leaving;
  if (!layers.some(isStale)) return layers;
  return layers.map((layer) => (isStale(layer) ? { ...layer, leaving: true } : layer));
}

const frameMedia = (group, index) => group?.frames[index]?.media || group?.media || null;

/**
 * Títulos a los que se puede pasar desde aquí, por orden de probabilidad: los
 * dos siguientes, el anterior y el del grupo al que lleva deslizar.
 */
export function nearbyMedia(groups, groupIndex, frameIndex) {
  const steps = groups.flatMap((group, g) => group.frames.map((_, f) => ({ g, f, media: frameMedia(group, f) })));
  const at = steps.findIndex((step) => step.g === groupIndex && step.f === frameIndex);
  if (at < 0) return [];
  const taken = new Set([mediaKey(steps[at].media)]);
  const take = (medias, max) => {
    const found = [];
    for (const media of medias) {
      if (found.length === max) break;
      if (!media || taken.has(mediaKey(media))) continue;
      taken.add(mediaKey(media));
      found.push(media);
    }
    return found;
  };
  const medias = steps.map((step) => step.media);
  return [
    ...take(medias.slice(at + 1), 2),
    ...take([frameMedia(groups[groupIndex + 1], 0)], 1),
    ...take(medias.slice(0, at).reverse(), 1),
    ...take([frameMedia(groups[groupIndex - 1], 0)], 1),
  ];
}

const tmdb = (path, size) => (path ? `https://image.tmdb.org/t/p/${size}${path}` : null);

/** Direcciones de un título en el visor. `blur` va desenfocada: le basta una pequeña. */
export function pictureUrls(media, chosenPoster = null) {
  const poster = chosenPoster || media?.posterPath;
  return {
    poster: tmdb(poster, "w500"),
    thumb: tmdb(poster, "w92"),
    backdrop: tmdb(media?.backdropPath, "w1280") || tmdb(media?.posterPath, "w780"),
    blur: tmdb(media?.backdropPath, "w300") || tmdb(media?.posterPath, "w185"),
  };
}

const browserImage = () => {
  const image = new Image();
  image.decoding = "async";
  image.fetchPriority = "low";
  return image;
};

/**
 * Precarga direcciones y retiene las últimas `limit` imágenes: sin una
 * referencia viva, el navegador puede soltarlas antes de usarlas.
 */
export function createPicturePreloader({ limit = 24, createImage = browserImage } = {}) {
  const images = new Map();
  return (urls) => {
    for (const url of urls) {
      if (!url) continue;
      const known = images.get(url);
      if (known) {
        images.delete(url);
        images.set(url, known);
        continue;
      }
      const image = createImage();
      image.onerror = () => {
        if (images.get(url) === image) images.delete(url);
      };
      image.src = url;
      images.set(url, image);
      if (images.size > limit) images.delete(images.keys().next().value);
    }
  };
}
