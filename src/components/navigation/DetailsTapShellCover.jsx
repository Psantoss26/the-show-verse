"use client";

import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import EpisodeStillStack, { useEpisodeStillStackLoad } from "@/components/details/EpisodeStillStack";
import {
  DETAILS_MOBILE_COVER_PROPS,
  MobileHeroCover,
  SEASON_MOBILE_COVER_PROPS,
} from "@/components/details/MobileDetailsHero";
import { DETAILS_TAP_SHELL_POSTER_IN_MS } from "@/lib/navigation/detailsTapShell";

// La portada de la ficha dentro de la capa instantánea (lib/navigation/
// detailsTapShell): la MISMA cabecera que pinta DetailsClient en el móvil
// (MobileHeroCover con DETAILS_MOBILE_COVER_PROPS: sobrebarrido, reflejo
// difuminado, prolongación del borde, velo de contraste ya medido y la franja
// de la barra de notificaciones de la app), en su sitio exacto
// (`--mobile-cover-top` / `--mobile-cover-h` recordados de la última ficha con
// esta pantalla). Así, al llegar la ficha, su portada está justo debajo y la
// capa solo se funde: nada se mueve ni cambia de tamaño. Temporada y episodio
// van igual, con las props de SU cabecera.

// Las bandas del episodio, como las monta EpisodeDetailsClient (ya decodificadas
// por la predicción).
function EpisodeCover({ stills }) {
  const load = useEpisodeStillStackLoad(stills);
  return (
    <MobileHeroCover
      detached
      src={null}
      lowSrc={null}
      ready={load.ready}
      animate={false}
      collage={<EpisodeStillStack load={load} />}
      topEdge={{ src: load.sources[0], height: `calc(var(--mobile-cover-h) / ${load.sources.length})` }}
    />
  );
}

export default function DetailsTapShellCover({ cover }) {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    // Opacidad 0 de base y el fundido con `fill: both`: un fotograma en el que
    // la animación aún no se aplica pinta la capa oscura, no la portada entera
    // (medido en la app: 0 → 1 → 0,09, un destello del póster).
    node.style.opacity = "0";
    const fadeIn = node.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: DETAILS_TAP_SHELL_POSTER_IN_MS,
      easing: "ease-out",
      fill: "both",
    });
    return () => fadeIn.cancel();
  }, []);

  return createPortal(
    <div
      ref={ref}
      className="absolute inset-0"
      style={{
        "--mobile-cover-top": `${cover.top}px`,
        "--mobile-cover-h": `${cover.height}px`,
      }}
    >
      {cover.kind === "episode" ? (
        <EpisodeCover stills={cover.stills} />
      ) : (
        <MobileHeroCover
          detached
          src={cover.src}
          lowSrc={cover.lowSrc}
          ready
          animate={false}
          collage={null}
          {...(cover.kind === "season" ? SEASON_MOBILE_COVER_PROPS : DETAILS_MOBILE_COVER_PROPS)}
        />
      )}
    </div>,
    cover.node,
  );
}
