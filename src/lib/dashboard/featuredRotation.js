// Rotación del FeaturedHero: cuándo pasa al siguiente destacado y qué ocurre
// con el que se está viendo cuando la lista cambia.
//
// Regla: el título en pantalla solo cambia por la espera cumplida A LA VISTA o
// porque lo pida el usuario. Nunca por volver a la app.

import { getMediaKey } from "./featured.js";

// Retraso a partir del cual un aviso no viene de un hilo ocupado, sino de una
// app que el sistema tuvo congelada (Android puede hacerlo sin
// `visibilitychange` previo).
const FROZEN_LAG_MS = 2000;

// Llama a `onAdvance` una vez, tras `delay` ms seguidos con la app a la vista.
// Con `shouldWait()` espera otra vuelta. Devuelve la función que lo detiene.
export function startFeaturedAutoAdvance({ delay, shouldWait, onAdvance }) {
  let timer = null;

  const restart = () => {
    clearTimeout(timer);
    timer = null;
    if (document.hidden) return;
    const due = Date.now() + delay;
    timer = setTimeout(() => {
      timer = null;
      if (Date.now() - due > FROZEN_LAG_MS || shouldWait?.()) restart();
      else onAdvance();
    }, delay);
  };

  document.addEventListener("visibilitychange", restart);
  restart();

  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", restart);
  };
}

const keyOf = (item) => getMediaKey(item, item?.media_type || "movie");

// Adopta `nextList` sin quitar de la pantalla `activeItem`: si sigue en la lista
// se mueve el índice; si ya no está, conserva su sitio y cae el último.
export function keepActiveFeatured(nextList, activeItem, activeIndex) {
  if (!nextList.length) return { list: nextList, index: 0 };
  const activeKey = keyOf(activeItem);
  if (!activeKey) return { list: nextList, index: 0 };

  const found = nextList.findIndex((item) => keyOf(item) === activeKey);
  if (found >= 0) return { list: nextList, index: found };

  const index = Math.min(activeIndex, nextList.length - 1);
  const list = [
    ...nextList.slice(0, index),
    activeItem,
    ...nextList.slice(index, -1),
  ];
  return { list, index };
}
