// src/components/ui/CenteredGlyph.jsx
"use client";

import { useCenteredGlyphOffset } from "@/hooks/useCenteredGlyphOffset";

/**
 * Cifra de un botón de acción (veces vista, progreso con "%", puntuación) con
 * la TINTA centrada en los dos ejes, también mientras el botón escala.
 *
 * Va en dos piezas a propósito: el giro que evita el ajuste al píxel, en una
 * capa que llena el botón, y el desplazamiento, en el texto de dentro. Con las
 * dos cosas en el texto, Chrome redondeaba al píxel entero el sitio donde lo
 * deja flexbox (613,39 → 613) antes de girarlo, y la cifra se pintaba hasta
 * medio píxel fuera del centro aunque la medida fuera buena. La fracción
 * vertical va también en la capa, porque la línea base se redondea siempre.
 *
 * El padre debe estar posicionado y ser el área donde se centra. `text` es lo
 * que se mide; `children` permite pintarlo en varios trozos.
 */
export default function CenteredGlyph({ text, className = "", children }) {
  const { ref, style, layerStyle } = useCenteredGlyphOffset(text);
  return (
    <span
      className="absolute inset-0 flex items-center justify-center"
      style={layerStyle}
    >
      <span ref={ref} style={style} className={className}>
        {children ?? text}
      </span>
    </span>
  );
}
