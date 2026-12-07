"use client";

// /src/hooks/useClientReady.js
// true en cuanto el componente puede tocar el DOM (portales, window). Sustituye
// al patrón `useState(false)` + `useEffect(() => setX(true), [])`: ese patrón
// pinta el componente vacío en su primer render y lo repite en otra tarea, así
// que un modal o panel que se monta al abrirse aparecía un render más tarde
// (70-100 ms con la CPU del móvil). Con useSyncExternalStore el primer render
// ya devuelve true en el cliente; solo al hidratar HTML del servidor da false
// y React lo corrige en cuanto termina la hidratación.
import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const getClient = () => true;
const getServer = () => false;

export default function useClientReady() {
  return useSyncExternalStore(subscribe, getClient, getServer);
}
