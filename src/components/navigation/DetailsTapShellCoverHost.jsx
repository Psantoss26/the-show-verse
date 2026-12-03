"use client";

import { Suspense, lazy, useSyncExternalStore } from "react";
import {
  getDetailsTapShellCover,
  registerDetailsTapShellCoverPreload,
  subscribeDetailsTapShellCover,
} from "@/lib/navigation/detailsTapShell";

// La portada de la capa instantánea al tocar una tarjeta (ver
// lib/navigation/detailsTapShell): solo se monta mientras la capa la enseña.
// El componente (con la cabecera móvil de la ficha) va en su propio trozo de
// JS: la capa lo pide al apoyar el dedo, antes de saber la portada.
const loadCover = () => import("./DetailsTapShellCover");
const DetailsTapShellCover = lazy(loadCover);
if (typeof window !== "undefined") registerDetailsTapShellCoverPreload(loadCover);

const getServerCover = () => null;

export default function DetailsTapShellCoverHost() {
  const cover = useSyncExternalStore(subscribeDetailsTapShellCover, getDetailsTapShellCover, getServerCover);
  if (!cover) return null;
  return (
    <Suspense fallback={null}>
      <DetailsTapShellCover key={cover.id} cover={cover} />
    </Suspense>
  );
}
