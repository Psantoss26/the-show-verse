"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "@/lib/navigation/usePathname";
import {
  getDragScrollTop,
  getGlideStep,
  getSettleDelay,
  getThumbGeometry,
} from "@/lib/ui/floatingScrollbar";

// Barra de scroll FLOTANTE de la página, solo con ratón. La nativa de <html> se
// oculta en globals.css, así que no reserva hueco ni pinta fondo. Solo la
// píldora recibe el ratón: no hay pista que tape clics.
//
// La posición va ligada al scroll con `ScrollTimeline`, así que se mueve al
// ritmo del compositor aunque el hilo principal esté ocupado (sin soporte, un
// `transform` por fotograma). Al cargar o navegar sigue oculta (`data-settling`)
// hasta que la página deja de crecer.
//
// No escribe nada en <html> al desplazar (recalcularía el documento entero):
// solo en su propio elemento.
export default function PageScrollbar() {
  const ref = useRef(null);
  const restartRef = useRef(null);
  const pathname = usePathname();

  useEffect(() => {
    const thumb = ref.current;
    const root = document.documentElement;
    let frame = 0;
    let drag = null;
    let glide = null;
    let size = 0;
    let travel = -1;
    let startedAt = 0;
    let changedAt = 0;
    let timer = 0;
    let animation = null;
    const timeline = window.ScrollTimeline
      ? new window.ScrollTimeline({ source: document.scrollingElement, axis: "block" })
      : null;

    const measure = () => ({
      scrollTop: window.scrollY,
      scrollHeight: root.scrollHeight,
      viewport: root.clientHeight,
    });

    const settle = ({ scrollHeight, viewport }) => {
      clearTimeout(timer);
      if (!("settling" in thumb.dataset)) return;
      const now = performance.now();
      const delay = getSettleDelay({ now, startedAt, changedAt, scrollHeight, viewport });
      // Al vencer se vuelve a medir: la página puede haber crecido sin avisar.
      if (delay) timer = setTimeout(schedule, delay);
      else delete thumb.dataset.settling;
    };

    const move = (geometry) => {
      if (!timeline) {
        thumb.style.transform = `translateY(${geometry.offset}px)`;
        return;
      }
      if (geometry.travel === travel) return;
      travel = geometry.travel;
      const keyframes = [{ transform: "translateY(0px)" }, { transform: `translateY(${travel}px)` }];
      if (animation) animation.effect.setKeyframes(keyframes);
      else animation = thumb.animate(keyframes, { timeline, fill: "both" });
    };

    const paint = () => {
      frame = 0;
      const metrics = measure();
      const geometry = getThumbGeometry(metrics);
      thumb.hidden = !geometry;
      const nextSize = geometry?.size ?? 0;
      if (nextSize !== size) {
        size = nextSize;
        changedAt = performance.now();
        thumb.style.height = `${size}px`;
      }
      if (geometry) move(geometry);
      settle(metrics);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    // Deslizando con `ScrollTimeline` no hay nada que recalcular por fotograma.
    const onScroll = () => {
      if (!glide || !timeline) schedule();
    };
    const restart = () => {
      stopGlide();
      startedAt = changedAt = performance.now();
      thumb.dataset.settling = "";
      schedule();
    };
    restartRef.current = restart;

    const stopGlide = () => {
      if (!glide) return;
      cancelAnimationFrame(glide.frame);
      glide = null;
      schedule();
    };
    const step = (time) => {
      const elapsed = Math.max(0, time - glide.time);
      glide.time = time;
      glide.current = getGlideStep({ current: glide.current, target: glide.target, elapsed });
      window.scrollTo({ top: glide.current, behavior: "instant" });
      // Soltado y en destino: se acabó. Si no, sigue esperando al ratón.
      if (!drag && glide.current === glide.target) stopGlide();
      else glide.frame = requestAnimationFrame(step);
    };

    const onPointerDown = (event) => {
      if (event.button !== 0) return;
      // Sin esto, arrastrar selecciona el texto de la página.
      event.preventDefault();
      thumb.setPointerCapture(event.pointerId);
      thumb.dataset.dragging = "";
      stopGlide();
      // Las medidas se fijan al empezar: si la página crece a mitad del
      // arrastre, no salta de sitio.
      drag = { y: event.clientY, ...measure() };
    };
    const onPointerMove = (event) => {
      if (!drag) return;
      const target = getDragScrollTop({
        startScrollTop: drag.scrollTop,
        delta: event.clientY - drag.y,
        scrollHeight: drag.scrollHeight,
        viewport: drag.viewport,
      });
      if (glide) {
        glide.target = target;
        return;
      }
      const time = performance.now();
      glide = { current: window.scrollY, target, time, frame: requestAnimationFrame(step) };
    };
    const onPointerEnd = () => {
      drag = null;
      delete thumb.dataset.dragging;
    };

    const observer = new ResizeObserver(schedule);
    observer.observe(root);
    observer.observe(document.body);
    window.addEventListener("scroll", onScroll, { passive: true });
    // La rueda o el teclado mandan sobre lo que quede de deslizamiento.
    window.addEventListener("wheel", stopGlide, { passive: true });
    window.addEventListener("keydown", stopGlide);
    window.addEventListener("resize", schedule);
    thumb.addEventListener("pointerdown", onPointerDown);
    thumb.addEventListener("pointermove", onPointerMove);
    thumb.addEventListener("lostpointercapture", onPointerEnd);

    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(glide?.frame);
      clearTimeout(timer);
      animation?.cancel();
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("wheel", stopGlide);
      window.removeEventListener("keydown", stopGlide);
      window.removeEventListener("resize", schedule);
      thumb.removeEventListener("pointerdown", onPointerDown);
      thumb.removeEventListener("pointermove", onPointerMove);
      thumb.removeEventListener("lostpointercapture", onPointerEnd);
    };
  }, []);

  // También en el primer montaje: va después del efecto que define `restart`.
  useEffect(() => {
    restartRef.current?.();
  }, [pathname]);

  return <div ref={ref} className="sv-page-scrollbar" aria-hidden="true" hidden />;
}
