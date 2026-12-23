"use client";

// src/components/social/ReviewQuote.jsx
import { useLayoutEffect, useRef, useState } from "react";
import { Eye, EyeOff, ThumbsUp } from "lucide-react";
import { useLanguage } from "@/lib/language/LanguageProvider";

// Reseña dentro de una fila de actividad (modal Actividad de la ficha, Social y
// Actividad del perfil): cita con filete naranja (no otra tarjeta dentro de la
// tarjeta), recortada a 4 líneas con «Leer más» y, si
// tiene spoilers, desenfocada a 2 líneas con el botón debajo, no encima.
const REVIEW_ACTION_CLASS =
  "inline-flex items-center gap-1 rounded text-[11px] font-bold text-zinc-400 transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400";

// Tamaños: «sm» (por defecto) para los modales y filas estrechas; «lg» para
// Actividad del perfil y Social, donde la reseña es lo principal de la fila y a 13 px
// costaba leerla (sube a 15 px con el ancho de la página, como el título).
const SIZES = {
  sm: { text: "text-[13px] leading-5 text-zinc-300", action: "text-[11px]", gap: "pl-3", footer: "mt-1.5" },
  lg: {
    text: "text-sm leading-[22px] @[640px]/detail-page:text-[15px] @[640px]/detail-page:leading-[26px] text-zinc-200",
    action: "text-xs",
    gap: "pl-3.5",
    footer: "mt-2",
  },
  // Igual que «lg», pero crece con la pantalla (Social no está dentro del
  // contenedor detail-page del perfil).
  "lg-screen": {
    text: "text-sm leading-[22px] sm:text-[15px] sm:leading-[26px] text-zinc-200",
    action: "text-xs",
    gap: "pl-3.5",
    footer: "mt-2",
  },
};

const CLAMP = { 2: "line-clamp-2", 3: "line-clamp-3", 4: "line-clamp-4" };

export default function ReviewQuote({ review, className = "mt-3", size = "sm", lines = 4 }) {
  const { t } = useLanguage();
  const sz = SIZES[size] || SIZES.sm;
  const actionClass = REVIEW_ACTION_CLASS.replace("text-[11px]", sz.action);
  const [revealed, setRevealed] = useState(!review.spoiler);
  const [expanded, setExpanded] = useState(false);
  const [clamped, setClamped] = useState(false);
  const textRef = useRef(null);

  // ¿Corta el recorte de 4 líneas? Solo entonces hace falta «Leer más».
  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el || !revealed || expanded) return;
    setClamped(el.scrollHeight - el.clientHeight > 1);
  }, [review.body, revealed, expanded, lines]);

  const clampClass = !revealed ? "line-clamp-2 select-none blur-[5px]" : expanded ? "" : CLAMP[lines] || CLAMP[4];
  const hasFooter = !revealed || review.spoiler || (clamped && !expanded) || expanded || review.likes;

  return (
    <figure className={`${className} border-l-2 border-orange-400/60 ${sz.gap}`}>
      <figcaption className="sr-only">{t("Reseña")}</figcaption>
      <blockquote>
        <p
          ref={textRef}
          className={`whitespace-pre-line ${sz.text} ${clampClass}`}
          aria-hidden={!revealed}
        >
          {review.body}
        </p>
      </blockquote>
      {hasFooter ? (
        <div className={`${sz.footer} flex items-center gap-3`}>
          {!revealed ? (
            <button type="button" onClick={() => setRevealed(true)} className={`${actionClass} text-zinc-200`}>
              <Eye aria-hidden="true" className="h-3.5 w-3.5" />{" "}{t("Contiene spoilers · Mostrar")}
            </button>
          ) : (
            <>
              {clamped || expanded ? (
                <button type="button" onClick={() => setExpanded((v) => !v)} className={actionClass} aria-expanded={expanded}>
                  {expanded ? t("Ver menos") : t("Leer más")}
                </button>
              ) : null}
              {review.spoiler ? (
                <button
                  type="button"
                  onClick={() => {
                    setRevealed(false);
                    setExpanded(false);
                  }}
                  className={actionClass}
                >
                  <EyeOff aria-hidden="true" className="h-3.5 w-3.5" />{" "}{t("Ocultar spoiler")}
                </button>
              ) : null}
            </>
          )}
          {review.likes ? (
            <span className={`ml-auto inline-flex shrink-0 items-center gap-1 ${sz.action} font-bold text-zinc-500`}>
              <ThumbsUp aria-hidden="true" strokeWidth={2.5} className="h-3 w-3" />
              {review.likes}
              <span className="sr-only">{" "}{t("me gusta")}</span>
            </span>
          ) : null}
        </div>
      ) : null}
    </figure>
  );
}
