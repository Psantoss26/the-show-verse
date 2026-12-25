// src/components/details/AnimatedSection.jsx
"use client";

import { motion, useInView, useReducedMotion } from "framer-motion";
import { createContext, useContext, useRef } from "react";

// Ficha recuperada al volver atrás (ver `detailsBackSnapshot`): todo lo que
// cuelga de ella se pinta ya en su estado final, sin entradas animadas, para
// que la ficha aparezca exactamente como se dejó.
const DetailsStaticMotionContext = createContext(false);

export const DetailsStaticMotionProvider = DetailsStaticMotionContext.Provider;

export function useDetailsStaticMotion() {
  return useContext(DetailsStaticMotionContext);
}

// En una ficha estática cuenta igual que "reducir movimiento": estado final
// desde el primer fotograma y transición de duración cero.
function useSkipEntryMotion() {
  const shouldReduceMotion = useReducedMotion();
  const isStatic = useDetailsStaticMotion();
  return shouldReduceMotion || isStatic;
}

function baseTransition(
  delay = 0,
  duration = 0.55,
  shouldReduceMotion = false,
) {
  if (shouldReduceMotion) return { duration: 0 };
  return {
    duration,
    delay,
    ease: [0.22, 1, 0.36, 1],
  };
}

export function AnimatedSection({
  children,
  className = "",
  delay = 0,
  margin = "-100px",
  // Las superficies liquid glass deben pintar su fondo, refracción y contenido
  // en el mismo frame. Esta opción conserva el wrapper y el orden del DOM,
  // pero evita que Framer las monte primero transparentes.
  renderImmediately = false,
}) {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin });
  const shouldReduceMotion = useSkipEntryMotion();

  // `transform` completo y no `y`: framer pasa `transform` y `opacity` al
  // compositor (WAAPI), mientras que `y` lo anima en el hilo principal
  // escribiendo el estilo en cada fotograma. Las secciones entran justo
  // mientras se desplaza la ficha, así que con `y` cada entrada competía con el
  // scroll. Se acaba en `none` (no en `translateY(0px)`): un transform residual
  // haría del envoltorio el bloque contenedor de cualquier `fixed` interior y
  // un contexto de apilamiento.
  const hidden = shouldReduceMotion
    ? { opacity: 1, transform: "none" }
    : { opacity: 0, transform: "translateY(18px)" };
  // framer interpola hasta `translateY(0px)` y lo deja en línea: al acabar se
  // sustituye por `none` (`transitionEnd`).
  const shown = {
    opacity: 1,
    transform: "translateY(0px)",
    transitionEnd: { transform: "none" },
  };

  return (
    <motion.div
      ref={ref}
      // Con cristal ligero (globals.css) la sección se ve desde el principio.
      data-sv-section-entry=""
      initial={renderImmediately ? false : hidden}
      animate={
        renderImmediately
          ? false
          : isInView || shouldReduceMotion
            ? shown
            : hidden
      }
      transition={
        renderImmediately
          ? { duration: 0 }
          : baseTransition(delay, 0.46, shouldReduceMotion)
      }
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function FadeIn({
  children,
  className = "",
  delay = 0,
  duration = 0.6,
  direction = "up",
}) {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-50px" });
  const shouldReduceMotion = useSkipEntryMotion();

  const offsets = {
    up: 'translateY(20px)',
    down: 'translateY(-20px)',
    left: 'translateX(20px)',
    right: 'translateX(-20px)',
  };
  const visible = isInView || shouldReduceMotion;

  // CSS owns the final style too: no JS animation on every frame and no
  // hand-off from WAAPI to inline styles at completion (which could flicker).
  return (
    <div
      ref={ref}
      className={className}
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? 'none' : offsets[direction] || offsets.up,
        transitionProperty: 'opacity, transform',
        transitionDuration: shouldReduceMotion ? '0s' : `${duration}s`,
        transitionDelay: shouldReduceMotion ? '0s' : `${delay}s`,
        transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      {children}
    </div>
  );
}

export function ScaleIn({ children, className = "", delay = 0 }) {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-50px" });
  const shouldReduceMotion = useSkipEntryMotion();

  const initial = shouldReduceMotion
    ? { opacity: 1, scale: 1, y: 0 }
    : { opacity: 0, scale: 0.985, y: 10 };

  return (
    <motion.div
      ref={ref}
      initial={initial}
      animate={
        isInView || shouldReduceMotion
          ? { opacity: 1, scale: 1, y: 0 }
          : initial
      }
      transition={baseTransition(delay, 0.38, shouldReduceMotion)}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerContainer({
  children,
  className = "",
  staggerDelay = 0.1,
}) {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-100px" });
  const shouldReduceMotion = useSkipEntryMotion();

  return (
    <motion.div
      ref={ref}
      initial="hidden"
      animate={isInView || shouldReduceMotion ? "visible" : "hidden"}
      variants={{
        hidden: { opacity: shouldReduceMotion ? 1 : 0 },
        visible: {
          opacity: 1,
          transition: {
            staggerChildren: shouldReduceMotion ? 0 : staggerDelay,
            delayChildren: shouldReduceMotion ? 0 : 0.02,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({ children, className = "" }) {
  const shouldReduceMotion = useSkipEntryMotion();

  return (
    <motion.div
      variants={{
        hidden: shouldReduceMotion
          ? { opacity: 1, y: 0 }
          : { opacity: 0, y: 10 },
        visible: {
          opacity: 1,
          y: 0,
          transition: baseTransition(0, 0.34, shouldReduceMotion),
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function SlideInFromSide({
  children,
  from = "left",
  className = "",
  delay = 0,
}) {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-50px" });
  const shouldReduceMotion = useSkipEntryMotion();

  const initial = shouldReduceMotion
    ? { opacity: 1, x: 0 }
    : from === "left"
      ? { opacity: 0, x: -26 }
      : { opacity: 0, x: 26 };

  return (
    <motion.div
      ref={ref}
      initial={initial}
      animate={isInView || shouldReduceMotion ? { opacity: 1, x: 0 } : initial}
      transition={baseTransition(delay, 0.46, shouldReduceMotion)}
      className={className}
    >
      {children}
    </motion.div>
  );
}
