import { useSyncExternalStore } from "react";

function subscribe(onChange) {
  window.addEventListener("load", onChange, { once: true });
  return () => window.removeEventListener("load", onChange);
}

const isLoaded = () => document.readyState === "complete";
const isLoadedOnServer = () => false;

// true cuando la página ha terminado de cargar (evento `load`). Para dejar para
// después lo que no se ve al llegar. Al navegar dentro de la app ya es true
// desde el primer render, así que ahí no retrasa nada.
export default function usePageLoaded() {
  return useSyncExternalStore(subscribe, isLoaded, isLoadedOnServer);
}
