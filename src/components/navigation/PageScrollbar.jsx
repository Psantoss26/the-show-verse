"use client";

import { useEffect, useRef } from "react";
import { getDragScrollTop, getThumbGeometry } from "@/lib/ui/floatingScrollbar";

// Barra de scroll FLOTANTE de la página, solo con ratón. La nativa de <html> se
// oculta en globals.css, así que no reserva hueco ni pinta fondo. Solo la
// píldora recibe el ratón: no hay pista que tape clics.
//
// No escribe nada en <html> al desplazar (recalcularía el documento entero):
// solo el alto y el `transform` de su propio elemento.
export default function PageScrollbar() {
  const ref = useRef(null);

  useEffect(() => {
    const thumb = ref.current;
    const root = document.documentElement;
    let frame = 0;
    let drag = null;
    let size = 0;

    const measure = () => ({
      scrollTop: window.scrollY,
      scrollHeight: root.scrollHeight,
      viewport: root.clientHeight,
    });

    const paint = () => {
      frame = 0;
      const geometry = getThumbGeometry(measure());
      thumb.hidden = !geometry;
      if (!geometry) return;
      if (geometry.size !== size) {
        size = geometry.size;
        thumb.style.height = `${size}px`;
      }
      thumb.style.transform = `translateY(${geometry.offset}px)`;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };

    const onPointerDown = (event) => {
      if (event.button !== 0) return;
      // Sin esto, arrastrar selecciona el texto de la página.
      event.preventDefault();
      thumb.setPointerCapture(event.pointerId);
      thumb.dataset.dragging = "";
      drag = { y: event.clientY, startScrollTop: window.scrollY };
    };
    const onPointerMove = (event) => {
      if (!drag) return;
      const { scrollHeight, viewport } = measure();
      window.scrollTo({
        top: getDragScrollTop({
          startScrollTop: drag.startScrollTop,
          delta: event.clientY - drag.y,
          scrollHeight,
          viewport,
        }),
        behavior: "instant",
      });
    };
    const onPointerEnd = () => {
      drag = null;
      delete thumb.dataset.dragging;
    };

    const observer = new ResizeObserver(schedule);
    observer.observe(root);
    observer.observe(document.body);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    thumb.addEventListener("pointerdown", onPointerDown);
    thumb.addEventListener("pointermove", onPointerMove);
    thumb.addEventListener("lostpointercapture", onPointerEnd);
    schedule();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      thumb.removeEventListener("pointerdown", onPointerDown);
      thumb.removeEventListener("pointermove", onPointerMove);
      thumb.removeEventListener("lostpointercapture", onPointerEnd);
    };
  }, []);

  return <div ref={ref} className="sv-page-scrollbar" aria-hidden="true" hidden />;
}
