"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "@/lib/navigation/usePathname";

import {
  computePinnedShieldClip,
  computePinnedShieldHeight,
} from "@/lib/ui/pinnedBarsShield";

// Cuánto tarda en asentarse el `top` de las cabeceras de grupo (180 ms).
const SETTLE_MS = 250;

/**
 * Capa invisible que recoge el puntero mientras hay una barra fijada arriba
 * (`data-sv-pinned-bar`: menú, cabecera de grupo o menú de secciones), para que
 * lo que pasa por detrás no tenga hover ni clic en los huecos.
 *
 * `z-[29]`: por encima del contenido y por debajo del navbar (40), de las barras
 * (30-70) y de la navegación lateral (30). Al ser `fixed` sin desplazamiento
 * propio, la rueda y el dedo sobre ella siguen moviendo la página.
 */
export default function PinnedBarsShield() {
  const shieldRef = useRef(null);
  const pathname = usePathname();

  useEffect(() => {
    const shield = shieldRef.current;
    if (!shield) return undefined;

    let frame = 0;
    let timer = 0;
    let appliedHeight = 0;
    let appliedClip = "";

    const measure = () => {
      frame = 0;
      const bars = [];
      for (const bar of document.querySelectorAll("[data-sv-pinned-bar]")) {
        // Ocultas (pantalla conservada, otro tamaño) no miden nada.
        if (!bar.offsetHeight) continue;
        const style = window.getComputedStyle(bar);
        if (style.position !== "sticky") continue;
        const { top, bottom, left, right } = bar.getBoundingClientRect();
        bars.push({ top, bottom, left, right, stickyTop: Number.parseFloat(style.top) });
      }
      const height = computePinnedShieldHeight(bars, window.scrollY);
      const clip = computePinnedShieldClip(bars, shield.clientWidth, height);
      if (height !== appliedHeight) {
        appliedHeight = height;
        shield.style.height = `${height}px`;
      }
      if (clip !== appliedClip) {
        appliedClip = clip;
        shield.style.clipPath = clip;
      }
    };

    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(measure);
    };

    // El scroll no siempre acaba con las barras quietas: se repite al asentarse.
    const scheduleAndSettle = () => {
      schedule();
      window.clearTimeout(timer);
      timer = window.setTimeout(schedule, SETTLE_MS);
    };

    const options = { capture: true, passive: true };

    // Sin ratón no hay hover que tapar: el escudo solo cuenta para el próximo
    // toque, así que se mide con la página quieta. En cada fotograma del
    // desplazamiento obligaba a recalcular estilos y maquetación a mitad.
    if (!window.matchMedia("(any-hover: hover) and (any-pointer: fine)").matches) {
      const settle = () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(schedule, SETTLE_MS);
      };
      const events = ["scroll", "resize", "click"];
      for (const name of events) window.addEventListener(name, settle, options);
      settle();
      return () => {
        for (const name of events) window.removeEventListener(name, settle, options);
        window.cancelAnimationFrame(frame);
        window.clearTimeout(timer);
      };
    }

    // `pointermove` cubre los cambios sin scroll (otra agrupación, filtros).
    window.addEventListener("scroll", scheduleAndSettle, options);
    window.addEventListener("resize", scheduleAndSettle, options);
    window.addEventListener("pointermove", schedule, options);
    scheduleAndSettle();

    return () => {
      window.removeEventListener("scroll", scheduleAndSettle, options);
      window.removeEventListener("resize", scheduleAndSettle, options);
      window.removeEventListener("pointermove", schedule, options);
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [pathname]);

  return (
    <div
      ref={shieldRef}
      aria-hidden="true"
      data-sv-pinned-shield
      className="fixed inset-x-0 top-0 z-[29] h-0"
    />
  );
}
