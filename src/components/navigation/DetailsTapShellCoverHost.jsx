"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import {
  getDetailsTapShellCover,
  registerDetailsTapShellCoverPreload,
  subscribeDetailsTapShellCover,
} from "@/lib/navigation/detailsTapShell";

// La portada de la capa instantánea al tocar una tarjeta (ver
// lib/navigation/detailsTapShell): solo se monta mientras la capa la enseña.
// El componente (con la cabecera móvil de la ficha) va en su propio trozo de
// JS: la capa lo pide al apoyar el dedo, antes de saber la portada. Sin
// `lazy`/`Suspense`: la primera vez suspendía y React retiene ~300 ms el
// revelado, así que la portada, ya lista, salía a la vez que la página.
const loadCover = () => import("./DetailsTapShellCover");
if (typeof window !== "undefined") registerDetailsTapShellCoverPreload(loadCover);

const getServerCover = () => null;

export default function DetailsTapShellCoverHost() {
  const cover = useSyncExternalStore(subscribeDetailsTapShellCover, getDetailsTapShellCover, getServerCover);
  const [Cover, setCover] = useState(null);
  const wanted = !!cover;

  useEffect(() => {
    if (!wanted || Cover) return undefined;
    let alive = true;
    // Si el trozo no llega, la capa se queda oscura y se reintenta al siguiente toque.
    loadCover().then((module) => {
      if (alive) setCover(() => module.default);
    }, () => {});
    return () => { alive = false; };
  }, [wanted, Cover]);

  return cover && Cover ? <Cover key={cover.id} cover={cover} /> : null;
}
