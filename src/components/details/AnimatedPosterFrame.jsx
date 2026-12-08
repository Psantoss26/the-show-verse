"use client";


import OptimizedImage from "@/components/ui/OptimizedImage";
import { useCallback, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { ImageOff } from "lucide-react";

// Marca una capa como lista solo cuando la imagen está COMPLETA y decodificada.
// Así nunca se ve la descarga progresiva (el JPEG pintándose a trozos): la capa
// permanece transparente y entra con un fundido de una sola vez.
function markWhenDecoded(img, onReady) {
  if (!img) return;
  const done = () => onReady(img.currentSrc || img.src);
  if (typeof img.decode === "function") img.decode().then(done, done);
  else done();
}

const LAYER_CLASS =
  "absolute inset-0 w-full h-full object-cover transition-opacity duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none";

export default function AnimatedPosterFrame({
  src,
  // Variante ligera opcional (mismo encuadre, menor tamaño). Se pinta primero y
  // la de `src` la cubre en cuanto termina, igual que LOW/HIGH en DetailsClient.
  lowSrc = null,
  alt,
  aspect = "poster",
  className = "",
  imgClassName = "",
  loading = "eager",
  fetchPriority = "high",
  fallbackClassName = "",
  // Contenido opcional superpuesto DENTRO del marco (recortado por las esquinas
  // redondeadas y con la misma inclinación 3D). El overlay controla su propia
  // aparición con `group-hover/still:` (el wrapper expone el grupo `still`).
  // Es SOLO visual (sin eventos): se inclina con la imagen para quedar integrado.
  overlay = null,
  // Capa clicable opcional, FIJA (fuera del marco 3D): no se mueve con la
  // inclinación, por lo que el clic se registra siempre. Aquí van los enlaces /
  // botones (un elemento que se mueve entre mousedown y mouseup no dispara
  // `click`). El botón play va centrado = eje de giro, así coincide con el
  // botón visible del `overlay`.
  hitLayer = null,
}) {
  const wrapRef = useRef(null);
  const tiltRef = useRef(null);
  const rafRef = useRef(0);
  const targetRef = useRef({ rx: 0, ry: 0, s: 1 });
  const stateRef = useRef({ rx: 0, ry: 0, s: 1 });
  const lastInputRef = useRef(0);
  const shouldReduceMotion = useReducedMotion();
  const [enabled, setEnabled] = useState(false);
  // Guardan la URL que terminó de cargar: al cambiar `src` la capa vuelve sola a
  // transparente sin necesidad de un efecto que resetee el estado.
  const [lowReadySrc, setLowReadySrc] = useState(null);
  const [highReadySrc, setHighReadySrc] = useState(null);
  const [failedSrc, setFailedSrc] = useState(null);
  const lowVisible = !!lowSrc && lowReadySrc === lowSrc;
  const highVisible = !!src && highReadySrc === src;
  const highFailed = !!src && failedSrc === src;
  // Imagen ya en caché: puede completar antes de que React enganche `onLoad`.
  const readyRef = (readySrc, setReady, url) => (img) => {
    if (readySrc === url) return;
    if (img?.complete && img.naturalWidth > 0) markWhenDecoded(img, () => setReady(url));
  };

  useEffect(() => {
    if (shouldReduceMotion || typeof window === "undefined") {
      setEnabled(false);
      return;
    }

    const media = window.matchMedia("(hover: hover) and (pointer: fine)");
    const update = () => setEnabled(media.matches);

    update();
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, [shouldReduceMotion]);

  const setTargetFromPointer = useCallback(
    (clientX, clientY) => {
      if (!enabled) return;
      const wrap = wrapRef.current;
      if (!wrap) return;

      const rect = wrap.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const cx = rect.width / 2;
      const cy = rect.height / 2;

      targetRef.current = {
        rx: ((y - cy) / cy) * -10,
        ry: ((x - cx) / cx) * 10,
        s: 1.055,
      };
      lastInputRef.current =
        typeof performance !== "undefined" ? performance.now() : Date.now();
    },
    [enabled],
  );

  const resetTarget = useCallback(() => {
    targetRef.current = { rx: 0, ry: 0, s: 1 };
    lastInputRef.current =
      typeof performance !== "undefined" ? performance.now() : Date.now();
  }, []);

  useEffect(() => {
    if (!enabled) {
      stateRef.current = { rx: 0, ry: 0, s: 1 };
      const el = tiltRef.current;
      if (el) {
        el.style.transform =
          "translateZ(0) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)";
      }
      return;
    }

    const el = tiltRef.current;
    if (!el) return;

    let mounted = true;
    let startedAt = null;
    let previousTime = null;
    const loop = (time) => {
      if (!mounted) return;

      const now =
        time ?? (typeof performance !== "undefined" ? performance.now() : Date.now());
      // ÚNICA animación: flotación 3D continua. No se inclina siguiendo al
      // puntero (eso dejaba la portada "clavada" en un ángulo fijo al parar el
      // ratón). Los clics los recibe la capa FIJA (`hitLayer`, fuera del marco).
      startedAt ??= now;
      const seconds = (now - startedAt) / 1000;
      const delta = previousTime === null ? 0 : Math.min(now - previousTime, 50);
      previousTime = now;
      // Ease into the float without an arbitrary initial angle or a sudden zoom.
      const progress = Math.min(seconds / 0.8, 1);
      const strength = progress * progress * (3 - 2 * progress);
      const target = {
        rx: Math.sin(seconds * 1.05) * 4.8 * strength,
        ry: Math.sin(seconds * 0.9) * 7.2 * strength,
        s: 1 + (1.025 - 1 + Math.sin(seconds * 1.6) * 0.008) * strength,
      };
      const current = stateRef.current;
      const easing = 1 - Math.exp(-delta / 110);
      current.rx += (target.rx - current.rx) * easing;
      current.ry += (target.ry - current.ry) * easing;
      current.s += (target.s - current.s) * easing;

      el.style.transform =
        `translateZ(0) rotateX(${current.rx.toFixed(3)}deg) rotateY(${current.ry.toFixed(3)}deg) ` +
        `scale3d(${current.s.toFixed(4)}, ${current.s.toFixed(4)}, ${current.s.toFixed(4)})`;

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);

    return () => {
      mounted = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    };
  }, [enabled, src]);

  const aspectClass = aspect === "video" ? "aspect-video" : "aspect-[2/3]";

  return (
    <div
      ref={wrapRef}
      onPointerMove={(event) =>
        setTargetFromPointer(event.clientX, event.clientY)
      }
      onPointerLeave={resetTarget}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture?.(event.pointerId);
        setTargetFromPointer(event.clientX, event.clientY);
      }}
      className={`group/still relative ${className}`}
      style={{
        touchAction: "none",
      }}
    >
      {/* Contexto 3D acotado SOLO al marco: así el overlay (hermano de este
          contenedor, fuera del preserve-3d) no entra en el orden 3D y no queda
          tapado por la imagen inclinada. */}
      <div
        className="relative"
        style={{
          perspective: enabled ? 1100 : undefined,
          transformStyle: "preserve-3d",
        }}
      >
        <div
          ref={tiltRef}
          className="relative rounded-card overflow-hidden shadow-2xl shadow-black/80 bg-black/40 will-change-transform"
          style={{
            transformStyle: "preserve-3d",
            backfaceVisibility: "hidden",
            WebkitBackfaceVisibility: "hidden",
            outline: "1px solid transparent",
            isolation: "isolate",
            WebkitMaskImage: "-webkit-radial-gradient(white, black)",
          }}
        >
        {/* Borde premium suavizado en la capa superior para evitar entrecortados */}
        <div className="pointer-events-none absolute inset-0 rounded-card ring-1 ring-white/15 z-30" />
        <div className={`relative bg-neutral-950 overflow-hidden ${aspectClass}`}>
          {src ? (
            <>
              {/* LOW permanece opaca DEBAJO durante el fundido de HIGH: si se
                  retirara al empezar, asomaría el fondo negro en el cruce. */}
              {lowSrc ? (
                <OptimizedImage
                  key={lowSrc}
                  ref={readyRef(lowReadySrc, setLowReadySrc, lowSrc)}
                  src={lowSrc}
                  alt=""
                  aria-hidden="true"
                  className={`${LAYER_CLASS} ${lowVisible ? "opacity-100" : "opacity-0"} ${imgClassName}`}
                  loading={loading}
                  decoding="async"
                  fetchPriority={fetchPriority}
                  onLoad={(event) => markWhenDecoded(event.currentTarget, () => setLowReadySrc(lowSrc))}
                  style={{ transform: "translateZ(0) scale(1.02)" }}
                />
              ) : null}
              {!highFailed ? (
                <OptimizedImage
                  key={src}
                  ref={readyRef(highReadySrc, setHighReadySrc, src)}
                  src={src}
                  alt={alt}
                  className={`${LAYER_CLASS} ${highVisible ? "opacity-100" : "opacity-0"} ${imgClassName}`}
                  loading={loading}
                  decoding="async"
                  // Con variante ligera, LOW resuelve el primer pintado y la
                  // grande no le compite el ancho de banda.
                  fetchPriority={lowSrc ? "auto" : fetchPriority}
                  onLoad={(event) => markWhenDecoded(event.currentTarget, () => setHighReadySrc(src))}
                  onError={() => setFailedSrc(src)}
                  style={{ transform: "translateZ(0) scale(1.02)" }}
                />
              ) : null}
            </>
          ) : null}
          {/* Sin imagen. Una que falla al cargar (p. ej. sin conexión) no
              muestra icono: el marco queda vacío, como en el resto de la app. */}
          {!src ? (
            <div
              className={`absolute inset-0 flex items-center justify-center ${fallbackClassName}`}
            >
              <ImageOff className="w-10 h-10 text-neutral-700" />
            </div>
          ) : null}

          {/* Overlay DENTRO del marco: se inclina con la imagen (integrado). El
              contenedor no captura eventos (así el hover/tilt de la portada sigue
              activo); solo el enlace/botón del overlay reciben clic al hover. El
              marco queda plano y quieto en reposo, por lo que el clic se registra. */}
          {overlay ? (
            <div className="pointer-events-none absolute inset-0 z-20">
              {overlay}
            </div>
          ) : null}
        </div>
      </div>
      </div>

      {/* Capa clicable FIJA (hermana del contexto 3D, fuera del preserve-3d):
          no se inclina ni se mueve, así el clic siempre se registra. El
          contenedor no captura eventos; solo sus hijos (enlaces/botones) los
          reciben, al hover, vía `group-hover/still:`. */}
      {hitLayer ? (
        <div className="pointer-events-none absolute inset-0 z-40">
          {hitLayer}
        </div>
      ) : null}
    </div>
  );
}
