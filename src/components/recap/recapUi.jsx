"use client";

// Piezas visuales de "Tu año en The Show Verse": tipografía enorme, cifras que
// cuentan, pósters y formas decorativas. Ninguna usa backdrop-filter: las
// pantallas entran con opacidad y un cristal dentro se vería plano.

import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { Star } from "lucide-react";

import { backgroundArt, formatDecimal, formatNumber, tmdbImg } from "@/lib/recap/recapModel";
import styles from "./recap.module.css";
import { useLanguage } from "@/lib/language/LanguageProvider";

export const ANTON = { fontFamily: "var(--font-anton), var(--font-pt-sans), sans-serif" };
export const EASE_OUT = [0.22, 1, 0.36, 1];

// Las entradas animan `transform` como cadena, no `y`: así framer las manda a
// WAAPI y van en el compositor. Con `y` iban en JS y, como coinciden con el
// cambio de pantalla (que monta la pantalla nueva entera), daban tirones.

/** Entrada básica: sube y aparece, con retraso. */
export function Reveal({ delay = 0, y = 26, className = "", children, as = "div", ...props }) {
  const reduce = useReducedMotion();
  const Component = motion[as] || motion.div;
  return (
    <Component
      initial={reduce ? { opacity: 0 } : { opacity: 0, transform: `translateY(${y}px)` }}
      animate={reduce ? { opacity: 1 } : { opacity: 1, transform: "translateY(0px)" }}
      transition={{ duration: reduce ? 0.2 : 0.75, delay: reduce ? 0 : delay, ease: EASE_OUT }}
      className={className}
      {...props}
    >
      {children}
    </Component>
  );
}

/**
 * Titular que entra palabra a palabra desde detrás de una máscara, como en
 * Wrapped. El texto completo queda en el árbol accesible una sola vez.
 */
export function WordsReveal({ text, delay = 0, stagger = 0.07, className = "", style, as: Tag = "h2" }) {
  const reduce = useReducedMotion();
  const words = String(text || "").split(/\s+/).filter(Boolean);
  return (
    <Tag className={className} style={style} aria-label={text}>
      {words.map((word, index) => (
        <span key={`${word}-${index}`} aria-hidden="true" className="-mt-[0.18em] inline-block overflow-hidden pb-[0.06em] pt-[0.18em] align-bottom">
          <motion.span
            className="inline-block"
            initial={reduce ? { opacity: 0 } : { transform: "translateY(105%)" }}
            animate={reduce ? { opacity: 1 } : { transform: "translateY(0%)" }}
            transition={{ duration: reduce ? 0.2 : 0.8, delay: reduce ? 0 : delay + index * stagger, ease: EASE_OUT }}
          >
            {word}
          </motion.span>
          {index < words.length - 1 ? " " : null}
        </span>
      ))}
    </Tag>
  );
}

/**
 * Cifra que cuenta desde 0 (ease-out exponencial). El número se escribe en el
 * DOM en cada fotograma, sin re-renderizar React: con setState por fotograma
 * la pantalla entera se renderizaba 60 veces por segundo justo mientras
 * entraba, y el cambio de pantalla y las entradas daban tirones.
 */
export function CountUp({ value, duration = 1.8, delay = 0.2, decimals = 0, className = "", style }) {
  useLanguage();
  const reduce = useReducedMotion();
  const target = Number(value) || 0;
  const format = (n) => (decimals > 0 ? formatDecimal(n, decimals) : formatNumber(n));
  const textRef = useRef(null);
  const frame = useRef(0);

  useEffect(() => {
    const node = textRef.current;
    if (!node) return undefined;
    const write = (n) => {
      const next = decimals > 0 ? formatDecimal(n, decimals) : formatNumber(n);
      // Se toca el nodo de texto que creó React (no textContent, que lo
      // sustituiría y dejaría a React con uno suelto).
      const text = node.firstChild;
      if (text && text.nodeValue !== next) text.nodeValue = next;
      else if (!text) node.textContent = next;
    };
    if (reduce) {
      write(target);
      return undefined;
    }
    write(0);
    let start = 0;
    const tick = (now) => {
      if (!start) start = now + delay * 1000;
      const t = Math.min(1, Math.max(0, (now - start) / (duration * 1000)));
      const eased = t === 1 ? 1 : 1 - 2 ** (-10 * t);
      write(target * eased);
      if (t < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [target, duration, delay, reduce, decimals]);

  const final = format(target);
  return (
    <span className={`tabular-nums ${className}`} style={style}>
      {/* El texto inicial lo pone React una vez; luego lo lleva el efecto. */}
      <span ref={textRef} aria-hidden="true" suppressHydrationWarning>{reduce ? final : format(0)}</span>
      <span className="sr-only">{final}</span>
    </span>
  );
}

/** Rótulo pequeño sobre los titulares. */
export function Kicker({ children, color, className = "" }) {
  return (
    <Reveal delay={0.05} y={12} className={`flex items-center gap-2 text-[clamp(10px,3.1cqw,13px)] font-bold uppercase tracking-[0.22em] ${className}`}>
      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: color || "currentColor" }} />
      <span>{children}</span>
    </Reveal>
  );
}

/** Tamaño de fuente para que un texto Anton quepa según su longitud. */
export function fitDisplaySize(text, { max = 22, min = 9, base = 7 } = {}) {
  const length = String(text || "").length || 1;
  return `${Math.max(min, Math.min(max, (base * 14) / Math.max(length, 4)))}cqw`;
}

export function Poster({ path, title, className = "", size = "w342", rounded = "rounded-[10px]", priority = false, style }) {
  const { t } = useLanguage();
  const src = tmdbImg(path, size);
  return (
    <div
      className={`relative aspect-[2/3] overflow-hidden bg-white/10 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.65)] ${rounded} ${className}`}
      style={style}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={title ? t("Póster de {title}", { title }) : ""}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          draggable={false}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <div className="absolute inset-0 flex items-end bg-gradient-to-br from-white/25 to-white/5 p-2">
          <span className="line-clamp-3 text-[11px] font-bold leading-tight">{title}</span>
        </div>
      )}
    </div>
  );
}

/**
 * Foto de persona en RETRATO 2:3 (el formato de las fotos de perfil de TMDb),
 * con esquinas apenas redondeadas: se ve la foto completa, sin recorte circular.
 */
export function PersonPhoto({ path, name, className = "", size = "w185" }) {
  const { t } = useLanguage();
  const src = tmdbImg(path, size);
  const initials = String(name || "?")
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join("");
  return (
    <div className={`relative aspect-[2/3] overflow-hidden rounded-[8px] bg-white/15 shadow-[0_14px_30px_-12px_rgba(0,0,0,0.7)] ${className}`}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={name ? t("Foto de {name}", { name }) : ""} loading="lazy" decoding="async" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center text-lg font-bold">{initials}</span>
      )}
    </div>
  );
}

/**
 * Fondo de película/serie a sangre con Ken Burns y degradado de lectura.
 * Siempre arte SIN idioma (backgroundArt): el póster textless llena el marco
 * vertical; en pantallas grandes se pide el original para que no se vea borroso.
 */
export function BackdropFill({ card, tint = "#050505" }) {
  const art = backgroundArt(card);
  if (!art) return null;
  const small = tmdbImg(art.path, art.kind === "poster" ? "w780" : "w1280");
  const large = tmdbImg(art.path, "original");
  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={small}
        srcSet={`${small} ${art.kind === "poster" ? 780 : 1280}w, ${large} 2000w`}
        sizes="(min-width: 640px) 60vh, 100vw"
        alt=""
        className={`absolute inset-0 h-full w-full object-cover ${art.kind === "poster" ? "object-[50%_30%]" : ""} ${styles.kenBurns}`}
        draggable={false}
      />
      <div
        className="absolute inset-0"
        style={{
          background: `linear-gradient(180deg, ${tint}cc 0%, ${tint}26 26%, ${tint}40 48%, ${tint}e6 72%, ${tint} 100%)`,
        }}
      />
    </div>
  );
}

// Frase de avance de la serie y la película del año: lo que tarda en irse.
const TEASER_MS = 1900;
export const TEASER_FADE = 0.6;

/** `true` mientras se lee la frase de avance (nunca con movimiento reducido). */
export function useTeaser() {
  const reduce = useReducedMotion();
  const [teasing, setTeasing] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setTeasing(false), TEASER_MS);
    return () => clearTimeout(timer);
  }, []);
  return teasing && !reduce;
}

export function Stars({ value, className = "" }) {
  useLanguage();
  const score = Number(value) || 0;
  return (
    <span className={`inline-flex items-center gap-1 font-bold ${className}`}>
      <Star aria-hidden="true" className="h-[1em] w-[1em] fill-current" />
      <span>{formatDecimal(score, score % 1 ? 1 : 0)}</span>
    </span>
  );
}

export function Grain() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className={styles.grain} />
    </div>
  );
}

export function Equalizer({ playing }) {
  return (
    <span aria-hidden="true" className={`${styles.eq} ${playing ? "" : styles.eqPaused}`}>
      <span />
      <span />
      <span />
    </span>
  );
}

export { styles as recapStyles };
