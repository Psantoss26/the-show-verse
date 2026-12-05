"use client";

import { useEffect } from "react";
import {
  installTouchScrollGuard,
  uninstallTouchScrollGuard,
} from "@/lib/ui/touchScrollGuard";
import { lockPageScrollStyles } from "@/lib/ui/pageScrollLock";

// Bloqueo del scroll de la página mientras hay un modal abierto.
//
// Bloquea el ELEMENTO RAÍZ (<html>), no el <body>. Es imprescindible: con
// `html, body { overflow-x: clip }` global, el `overflow-y` de <html> computa a
// `auto`, así que el SCROLLER real es <html>, no el body. Poner solo
// `body{overflow:hidden}` NO bloqueaba la página (p. ej. en DetailsClient se
// seguía pudiendo hacer scroll con un modal abierto). Y el body NO debe llevar
// `overflow: hidden`: se volvería contenedor de scroll y lo `sticky` saltaría
// (ver lib/ui/pageScrollLock). También cortamos el
// scroll-chaining/rebote con `overscroll-behavior: none`.
//
// No compensamos el ancho de la scrollbar con padding: <html> lleva
// `scrollbar-gutter: stable` (globals.css), que reserva el hueco siempre, así
// que al ocultar la scrollbar la página no "salta".
//
// Usa un CONTADOR global: el scroll solo se restaura cuando se cierran TODOS los
// modales (un modal puede abrir otro encima; no se debe reactivar antes).
//
// En pantallas TÁCTILES lo anterior no basta: un arrastre sobre algo que no se
// desplaza (o sobre una lista ya en su tope) se encadena hasta la página y
// provoca el «tirar para actualizar» o un clic sintético que cierra el modal.
// Mientras dure el bloqueo se activa además la guardia de `touchScrollGuard`.
//
// Mientras haya alguno abierto, <html> lleva `data-sv-modal-open`: la señal
// para el CSS (p. ej. los avisos emergentes suben al borde superior en móvil,
// porque el velo del modal tapa la barra superior; ver `.sv-toast-stack`).
//
// Uso:  useBodyScrollLock(open)   // se bloquea mientras `active` sea true.

let lockCount = 0;
let restoreStyles = null; // repone html/body al soltar el último bloqueo

/**
 * ¿Hay algún modal abierto ahora mismo?
 *
 * El contador que lleva este módulo es la única señal GLOBAL y fiable que existe:
 * lo incrementa todo diálogo que pasa por `useModalGuard`, sin que cada uno tenga
 * que anunciarse, y sirve igual si el modal se pinta en el árbol o en un portal.
 *
 * Lo consulta el gesto de deslizar entre títulos (MobileUserPageSwipeNavigation):
 * con un modal delante, arrastrar el dedo es interactuar con ÉL —o simplemente
 * desplazar su contenido—, nunca pedir el título siguiente.
 *
 * No incluye los modales declarados con `lockScroll: false`, que a propósito
 * dejan seguir usando la página de debajo.
 */
export function isBodyScrollLocked() {
  return lockCount > 0;
}

export default function useBodyScrollLock(active = true) {
  useEffect(() => {
    if (!active || typeof document === "undefined") return undefined;

    const { body, documentElement: html } = document;

    if (lockCount === 0) {
      // Solo <html> lleva `overflow: hidden` (ver lib/ui/pageScrollLock).
      restoreStyles = lockPageScrollStyles(html, body);
      installTouchScrollGuard();
    }
    lockCount += 1;

    return () => {
      lockCount = Math.max(0, lockCount - 1);
      if (lockCount === 0 && restoreStyles) {
        restoreStyles();
        restoreStyles = null;
        uninstallTouchScrollGuard();
      }
    };
  }, [active]);
}
