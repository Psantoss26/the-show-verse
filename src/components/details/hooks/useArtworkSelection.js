"use client";

// Imágenes elegidas por el usuario en «Portadas y fondos»: portada (también la
// de las tarjetas de páginas y dashboards), portada de móvil, vista previa,
// fondo con idioma, fondo de la ficha y logo. Cada una se guarda en este
// dispositivo, en la caché de preferencias de AuthContext y en la cuenta, y
// entra en la instantánea de vuelta atrás. Las cargas al entrar (copia local,
// caché y revalidación remota) se quedan en la ficha, que decide su orden con
// el resto del arte; aquí solo se aplican con `applyArtworkSelection`.

import { useEffect, useMemo, useRef, useState } from "react";
import { restoredValue } from "@/lib/details/detailsBackSnapshot";
import {
  forgetCommunityArtwork,
  retractOwnArtworkVotes,
  saveArtworkOverride,
  saveArtworkOverrides,
  writeArtworkPreference,
} from "@/lib/artworkApi";
import {
  ARTWORK_KINDS,
  artworkChanges,
  artworkStorageKeys,
  recordOwnArtworkVotes,
} from "@/lib/details/artworkSelection";

export function useArtworkSelection({ backSnapshot, endpointType, id, cacheArtworkOverrides }) {
  const [selectedPosterPath, setSelectedPosterPath] = useState(() => restoredValue(backSnapshot, "selectedPosterPath", null));
  const [selectedMobilePosterPath, setSelectedMobilePosterPath] = useState(() => restoredValue(backSnapshot, "selectedMobilePosterPath", null));
  const [selectedPreviewBackdropPath, setSelectedPreviewBackdropPath] = useState(() => restoredValue(backSnapshot, "selectedPreviewBackdropPath", null));
  const [selectedCardBackdropPath, setSelectedCardBackdropPath] = useState(() => restoredValue(backSnapshot, "selectedCardBackdropPath", null));
  const [selectedBackgroundPath, setSelectedBackgroundPath] = useState(() => restoredValue(backSnapshot, "selectedBackgroundPath", null));
  const [selectedLogoPath, setSelectedLogoPath] = useState(() => restoredValue(backSnapshot, "selectedLogoPath", null));

  const setters = {
    poster: setSelectedPosterPath,
    mobilePoster: setSelectedMobilePosterPath,
    backdrop: setSelectedPreviewBackdropPath,
    cardBackdrop: setSelectedCardBackdropPath,
    background: setSelectedBackgroundPath,
    logo: setSelectedLogoPath,
  };

  const storageKeys = useMemo(() => artworkStorageKeys(endpointType, id), [endpointType, id]);

  // Sube con cada elección del usuario: una revalidación remota que empezó
  // antes no pisa lo recién elegido.
  const artworkPreferenceRevisionRef = useRef(0);

  // Rutas elegidas en esta visita, por tipo: cada una pudo ser el voto propio
  // que trae la más votada leída al entrar (ver `subscribeCommunityArtwork`).
  const ownArtworkVotesRef = useRef({ key: null, votes: {} });
  useEffect(() => {
    const key = `${endpointType}:${id}`;
    if (ownArtworkVotesRef.current.key !== key) {
      ownArtworkVotesRef.current = { key, votes: {} };
    }
    recordOwnArtworkVotes(ownArtworkVotesRef.current.votes, {
      poster: selectedPosterPath,
      mobilePoster: selectedMobilePosterPath,
      backdrop: selectedPreviewBackdropPath,
      cardBackdrop: selectedCardBackdropPath,
      background: selectedBackgroundPath,
      logo: selectedLogoPath,
    });
  }, [
    endpointType,
    id,
    selectedPosterPath,
    selectedMobilePosterPath,
    selectedPreviewBackdropPath,
    selectedCardBackdropPath,
    selectedBackgroundPath,
    selectedLogoPath,
  ]);

  // Aplica una selección completa que llega de fuera (copia local, caché de
  // preferencias o la cuenta). Con `persist` deja también la copia local al día.
  const applyArtworkSelection = (selection, { persist = true } = {}) => {
    for (const kind of ARTWORK_KINDS) {
      const filePath = selection?.[kind] || null;
      if (persist) writeArtworkPreference(storageKeys[kind], filePath);
      setters[kind](filePath);
    }
  };

  // El usuario elige una imagen: se guarda aquí, en la caché y en la cuenta.
  const selectArtwork = (kind, filePath) => {
    setters[kind](filePath);
    artworkPreferenceRevisionRef.current += 1;
    writeArtworkPreference(storageKeys[kind], filePath);
    cacheArtworkOverrides?.({ type: endpointType, id, changes: [{ kind, filePath }] });
    saveArtworkOverride({ type: endpointType, id, kind, filePath });
  };

  // Vuelve a las imágenes por defecto en todas partes. `beforeRetract` recibe
  // las rutas elegidas en esta visita antes de olvidarlas: la ficha las usa
  // para devolver la portada y el fondo base a las automáticas.
  const resetArtworkSelection = ({ beforeRetract } = {}) => {
    const resetChanges = artworkChanges(null);
    artworkPreferenceRevisionRef.current += 1;
    applyArtworkSelection(null);
    cacheArtworkOverrides?.({ type: endpointType, id, changes: resetChanges });
    const ownVotes = ownArtworkVotesRef.current.votes;
    beforeRetract?.(ownVotes);
    // Sin esto, la más votada leída al entrar (con el voto propio de una
    // visita anterior) volvía a pintar la imagen que se acaba de restablecer.
    retractOwnArtworkVotes({ type: endpointType, id, votes: ownVotes });
    ownArtworkVotesRef.current = { key: `${endpointType}:${id}`, votes: {} };
    saveArtworkOverrides({ type: endpointType, id, changes: resetChanges }).then((saved) => {
      if (saved) forgetCommunityArtwork({ type: endpointType, id });
    });
  };

  return {
    selectedPosterPath,
    selectedMobilePosterPath,
    selectedPreviewBackdropPath,
    selectedCardBackdropPath,
    selectedBackgroundPath,
    selectedLogoPath,
    storageKeys,
    artworkPreferenceRevisionRef,
    applyArtworkSelection,
    selectArtwork,
    resetArtworkSelection,
  };
}
