"use client";

// Lectura de un almacén de `createValueStore` desde React. Solo re-renderiza
// el componente que lo lee, no quien lo escribe: así abrir un modal de la
// ficha pinta el modal sin volver a renderizar la página entera.

import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

export function useStoreValue(store, fallback = undefined) {
  return useSyncExternalStore(
    store ? store.subscribe : noopSubscribe,
    store ? store.get : () => fallback,
    store ? store.get : () => fallback,
  );
}

// Lo mismo como componente, para envolver un modal dentro de un JSX grande:
// `<StoreValue store={s}>{(open) => <Modal open={open} />}</StoreValue>`.
export function StoreValue({ store, children }) {
  return children(useStoreValue(store));
}
