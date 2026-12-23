"use client";

// src/components/social/PersonActivity.jsx
// Cómo se firma la actividad de una persona: en una línea su nombre y su @ (en
// Hoy, solo «@usuario») y en otra la nota (número ámbar, sin estrella) y los
// iconos de lo que ha hecho, con cuándo. Lo comparten el modal Actividad de la
// ficha (FollowingActivity) y Hoy (TodayFeed y TodayParts). Dentro de un grupo
// `group/link`, el @ y el texto se aclaran al pasar el cursor.

import { BookmarkPlus, CheckCircle2, Eye, Heart, ListPlus, MessageSquareText, Play, Repeat, ThumbsUp } from "lucide-react";
import { useLanguage } from "@/lib/language/LanguageProvider";

// Mismo lenguaje de iconos que la actividad del perfil (ProfileSection
// ActivityRow) y que el menú: visto = ojo verde, en progreso = play, terminada
// = check, volver a ver = flechas en bucle sin color (gris), pendiente = marcador azul, favorito = corazón rojo relleno,
// reseña = bocadillo naranja, lista = violeta, me gusta = corazón rosa relleno
// (pulgar en las reseñas) y la nota como número ámbar, sin estrella.
const MARKS = {
  watched: { icon: Eye, tone: "text-emerald-400" },
  watching: { icon: Play, tone: "text-emerald-400", fill: true },
  completed: { icon: CheckCircle2, tone: "text-emerald-400" },
  rewatch: { icon: Repeat, tone: "text-zinc-400" },
  watchlist: { icon: BookmarkPlus, tone: "text-sky-400" },
  favorite: { icon: Heart, tone: "text-red-500", fill: true },
  review: { icon: MessageSquareText, tone: "text-orange-400" },
  list: { icon: ListPlus, tone: "text-violet-400" },
  like: { icon: Heart, tone: "text-pink-400", fill: true },
  like_review: { icon: ThumbsUp, tone: "text-pink-400", fill: true },
};

const QUIET_TEXT = "text-xs font-semibold text-zinc-500 transition-colors group-hover/link:text-zinc-400";

/** Icono de una marca. `size` en clases de Tailwind para el icono. */
function MarkIcon({ mark, iconClassName = "h-4 w-4", ratingClassName = "text-base" }) {
  if (mark.id === "rating") {
    return (
      <span className={`font-black leading-none tabular-nums text-amber-400 ${ratingClassName}`} aria-hidden="true">
        {mark.value}
      </span>
    );
  }
  const def = MARKS[mark.id] || MARKS.watched;
  const Icon = def.icon;
  return <Icon aria-hidden="true" strokeWidth={2.5} className={`shrink-0 ${iconClassName} ${def.tone} ${def.fill ? "fill-current" : ""}`} />;
}

/**
 * Primera línea: el nombre entero (si no cabe, se corta el @). Con
 * `usernameOnly` (Hoy) solo va «@usuario», atenuado para que no se confunda con
 * el título, y se corta para dejar sitio al «+N».
 */
export function PersonNameLine({ user, extra = 0, usernameOnly = false, className = "" }) {
  const { t } = useLanguage();
  const atOnly = usernameOnly && Boolean(user?.username);
  const name = atOnly ? null : user?.displayName || user?.username || t("Alguien");
  const handle = user?.username;
  return (
    <span className={`flex min-w-0 items-baseline gap-1.5 ${className}`}>
      {name ? (
        <span className={`min-w-0 truncate text-sm font-black leading-tight text-white ${handle && !usernameOnly ? "max-w-full shrink-0" : ""}`}>
          {name}
        </span>
      ) : null}
      {handle ? <span className={`min-w-0 truncate ${QUIET_TEXT}`}>@{handle}</span> : null}
      {extra > 0 ? <span className={`shrink-0 ${QUIET_TEXT}`}>+{extra}</span> : null}
    </span>
  );
}

/**
 * Segunda línea: nota e iconos de lo que ha hecho, y detrás `children` (cuándo).
 * Con `wrap` (carteles estrechos de Hoy) el texto que no cabe entero baja a
 * otra línea en vez de cortarse. `childrenClassName` se aplica a todo el tramo
 * del texto, punto de separación incluido: sirve para ocultarlo entero en los
 * anchos en los que no tiene nada que mostrar.
 */
export function ActivityMarksLine({ marks, children, wrap = false, className = "", childrenClassName = "" }) {
  return (
    <span className={`flex min-w-0 items-center overflow-hidden ${wrap ? "min-h-6 flex-wrap gap-x-2" : "h-6 gap-2"} ${className}`}>
      {marks.length ? (
        <span className={`flex shrink-0 items-center ${wrap ? "gap-1.5 sm:gap-2" : "gap-2"} [filter:drop-shadow(0_1px_1px_rgba(0,0,0,0.65))]`} aria-hidden="true">
          {marks.map((mark) => (
            <span key={mark.id} title={mark.label} className="flex h-6 items-center justify-center">
              <MarkIcon mark={mark} iconClassName="h-[18px] w-[18px]" ratingClassName="text-lg" />
            </span>
          ))}
        </span>
      ) : null}
      {children ? (
        <span className={`min-w-0 truncate ${QUIET_TEXT} ${childrenClassName}`}>
          {marks.length && !wrap ? "· " : ""}
          {children}
        </span>
      ) : null}
    </span>
  );
}
