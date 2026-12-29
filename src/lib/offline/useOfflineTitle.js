"use client";
import { useEffect } from "react";
import { afterVisibleImages, isMobileData } from "../network/mobileData.js";
import { isServerReachable, workerMessage } from "./client.js";

export function useOfflineTitle(type, id, data) {
  const ready = Boolean(data?.id || data?.detailsResolved);
  const seasons = JSON.stringify((data?.seasons || []).map((season) => season.season_number));
  useEffect(() => {
    if (!ready || !id || !["movie", "tv"].includes(type) || !("serviceWorker" in navigator)) return;
    let cancelWait;
    const send = () => {
      if (!isServerReachable() || !navigator.serviceWorker.controller) return;
      // Start immediately; the worker finishes even when this view unmounts.
      void workerMessage({ type: "OFFLINE_PREPARE_TITLE", mediaType: type, id, seasons: JSON.parse(seasons) });
    };
    // Con datos móviles, la copia de la ficha (documento, comentarios, listas y
    // todas las temporadas) espera a las imágenes en pantalla.
    const save = () => {
      cancelWait?.();
      cancelWait = null;
      if (isMobileData()) cancelWait = afterVisibleImages(send);
      else send();
    };
    save();
    navigator.serviceWorker.addEventListener("controllerchange", save);
    return () => {
      cancelWait?.();
      navigator.serviceWorker.removeEventListener("controllerchange", save);
    };
  }, [type, id, ready, seasons]);
}
