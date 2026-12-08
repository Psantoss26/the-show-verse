"use client";

import { useEffect, useState } from "react";

// Duración de `sv-inline-menu-out` en globals.css (+ margen). Si no llega
// `animationend` (pestaña oculta, movimiento reducido), este tope desmonta.
const EXIT_FALLBACK_MS = 180;

// Caja de los desplegables de menú: una sola animación de apertura y cierre,
// por CSS (`.sv-inline-menu`). Al pasar `show` a false sigue montada hasta que
// termina la salida; mismo patrón que FadePresence (el cambio se decide en el
// render, no en un efecto, para no dejar un fotograma de más).
//
// Posición, aspecto y portal los pone quien la usa.
export default function DropdownPresence({ show, className = "", style, children, ...props }) {
  const visible = Boolean(show);
  const [rendered, setRendered] = useState(visible);
  // Hay menús que borran su posición al cerrarse: la salida usa la última.
  const [openStyle, setOpenStyle] = useState(style);

  if (visible && !rendered) setRendered(true);
  if (visible && style !== openStyle) setOpenStyle(style);

  const closing = rendered && !visible;

  useEffect(() => {
    if (!closing) return undefined;
    const timer = window.setTimeout(() => setRendered(false), EXIT_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [closing]);

  if (!rendered) return null;

  return (
    <div
      {...props}
      className={`sv-inline-menu ${closing ? "pointer-events-none " : ""}${className}`}
      style={closing ? openStyle : style}
      data-closing={closing ? "" : undefined}
      // Cerrándose no admite pulsaciones ni foco.
      inert={closing}
      onAnimationEnd={(event) => {
        props.onAnimationEnd?.(event);
        if (closing && event.target === event.currentTarget) setRendered(false);
      }}
    >
      {children}
    </div>
  );
}
