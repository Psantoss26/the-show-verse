"use client";

import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { DETAILS_MOBILE_COVER_PROPS, MobileHeroCover } from "@/components/details/MobileDetailsHero";
import { DETAILS_TAP_SHELL_POSTER_IN_MS } from "@/lib/navigation/detailsTapShell";

// La portada de la ficha dentro de la capa instantánea (lib/navigation/
// detailsTapShell): la MISMA cabecera que pinta DetailsClient en el móvil
// (MobileHeroCover con DETAILS_MOBILE_COVER_PROPS: sobrebarrido, reflejo
// difuminado, prolongación del borde, velo de contraste ya medido y la franja
// de la barra de notificaciones de la app), en su sitio exacto
// (`--mobile-cover-top` / `--mobile-cover-h` recordados de la última ficha con
// esta pantalla). Así, al llegar la ficha, su portada está justo debajo y la
// capa solo se funde: nada se mueve ni cambia de tamaño.
export default function DetailsTapShellCover({ cover }) {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    node.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: DETAILS_TAP_SHELL_POSTER_IN_MS,
      easing: "ease-out",
    });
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
      <MobileHeroCover
        detached
        lowSrc={cover.src}
        ready
        animate={false}
        collage={null}
        {...DETAILS_MOBILE_COVER_PROPS}
      />
    </div>,
    cover.node,
  );
}
