"use client";

import { useState } from "react";
import {
  PEEK_HANDOFF_PART_ATTR,
  PEEK_HANDOFF_PENDING_ATTR,
} from "@/lib/navigation/peekHandoff";
import ProgressiveHeroLogo from "./ProgressiveHeroLogo";

// MÓVIL: logo (o título) al pie de la portada, a MOBILE_HERO_FIT_GAP_PX de
// los botones. Entra con una animación CSS (`sv-mobile-logo-reveal`):
// opacidad y transform los anima el compositor aunque el hilo principal esté
// ocupado con la carga. Antes la llevaba framer con `y`/`scale` sueltos, que
// no pasan a WAAPI y se calculaban fotograma a fotograma en el hilo principal
// (medido con CPU x4: saltos de 33-83 ms). Espera a que el logo esté
// decodificado; el estado vive aquí para no re-renderizar la ficha entera a
// mitad de la entrada.
//
// Es pieza del relevo desde la vista previa (`PEEK_HANDOFF_PART_ATTR`): hasta
// estar decodificado, pendiente, para que la vista previa lo espere.
export default function MobileHeroLogoReveal({ path, title, showTitle, animate }) {
  const [readyPath, setReadyPath] = useState(null);
  const [failedPath, setFailedPath] = useState(null);
  const failed = Boolean(path) && failedPath === path;
  const ready = !path || failed || readyPath === path;
  return (
    <div
      {...{ [PEEK_HANDOFF_PART_ATTR]: "logo" }}
      {...(ready ? null : { [PEEK_HANDOFF_PENDING_ATTR]: "" })}
      className={`pointer-events-none absolute inset-x-0 bottom-0 z-[16] flex items-end justify-center px-4 pt-4 pb-2 sm:p-4 ${
        ready ? (animate ? "sv-mobile-logo-reveal" : "") : "opacity-0"
      }`}
    >
      {path && !failed ? (
        <ProgressiveHeroLogo
          path={path}
          title={title}
          onReady={setReadyPath}
          onFailed={setFailedPath}
        />
      ) : showTitle || failed ? (
        <h2 className="relative z-10 max-w-[90%] text-center text-2xl font-black leading-tight text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]">
          {title}
        </h2>
      ) : null}
    </div>
  );
}
