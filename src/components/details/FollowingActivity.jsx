"use client";

// Actividad de tus amigos en la ficha de un título: qué han hecho con él las
// cuentas que sigues. Dos piezas que comparten la misma petición:
//   - FollowingActivityAvatars (escritorio): avatares con su marca (nota,
//     viéndola, pendiente…) a la derecha de la fila de stats del marcador.
//   - FollowingActivityModal: una fila por persona (progreso, nota, favorito,
//     pendiente, reseña y listas), con el mismo diseño que el modal de
//     plataformas. Lo abren los avatares (escritorio) y el botón Actividad de
//     la fila Plataformas · Actividad · Enlaces · Compartir (teléfono).
// Si no hay sesión o nadie de los que sigues ha tocado el título, no se pinta
// nada: ninguna deja hueco vacío.

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import useActionModalMotion from "@/hooks/useActionModalMotion";
import { createPortal } from "react-dom";
import {
  BookmarkPlus,
  CheckCircle2,
  ChevronRight,
  Eye,
  EyeOff,
  Heart,
  ListPlus,
  ListVideo,
  MessageSquareText,
  Play,
  ThumbsUp,
  X,
  UsersRound,
} from "lucide-react";
import ModalTitleIcon from "@/components/details/ModalTitleIcon";
import { shownActivityTile } from "@/lib/details/tilesLayoutFlip";

import Avatar from "@/components/ui/Avatar";
import useModalGuard from "@/hooks/useModalGuard";
import { LIQUID_GLASS_MODAL_HEADER, LIQUID_GLASS_PANEL } from "@/lib/ui/liquidGlass";
import {
  activityMarks,
  episodeLabel,
  primaryMark,
  readStoredFollowing,
  relativeTime,
  summarySentence,
  writeStoredFollowing,
} from "@/lib/details/followingActivity";

// ─────────────────────────────────────────────
// Datos (una petición por título, compartida por la franja y la sección)
// ─────────────────────────────────────────────

const TTL_MS = 60 * 1000;
const cache = new Map(); // "tv:123" → { at, data } | { promise }

function fetchFollowing(type, id) {
  const key = `${type}:${id}`;
  const entry = cache.get(key);
  if (entry?.data && Date.now() - entry.at < TTL_MS) return Promise.resolve(entry.data);
  if (entry?.promise) return entry.promise;
  const promise = fetch(`/api/community/${type}/${id}/following`, { cache: "no-store", credentials: "include" })
    .then((res) => (res.ok ? res.json() : null))
    .catch(() => null)
    .then((data) => {
      if (data) {
        cache.set(key, { at: Date.now(), data });
        writeStoredFollowing(browserStorage(), key, data);
      } else cache.delete(key);
      return data;
    });
  cache.set(key, { promise });
  return promise;
}

function browserStorage() {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

// Tope de espera de `resolved`: si la petición no contesta, los bloques salen
// sin Actividad (y entra después si llega), en vez de quedarse ocultos.
const RESOLVE_TIMEOUT_MS = 4000;

// ¿Llevaba bloque Actividad el último título resuelto? Mientras el siguiente no
// sabe si lo lleva, sus bloques salen como los de este (ver `activityTile`).
let lastActivityTile = false;

/**
 * Actividad de tus seguidos con un título (null mientras carga o si no hay
 * sesión).
 *
 * `pending`: la sesión aún no se sabe (AuthContext sin hidratar; el token es
 * httpOnly, así que la ficha no lo ve en el primer render). Mientras tanto vale
 * la copia guardada de la última visita: al recargar, el botón Actividad sale a
 * la vez que Enlaces y Compartir y no aparece después, cuando llegan la sesión
 * y la petición. La copia se lee en un efecto de layout (antes de pintar la
 * ficha hidratada) y no en el estado inicial, que el servidor no puede saber.
 *
 * `resolved`: ya se sabe si hay actividad (aunque sea ninguna). La primera vez
 * que se abre un título en el navegador no hay copia guardada, y hasta que
 * contesta la petición no se sabe si va el bloque Actividad: los bloques
 * (Plataformas, Actividad, Enlaces, Compartir) esperan a esto para nacer ya con
 * su distribución final (rejilla 2×2 con cuatro) en vez de pasar de tres a
 * cuatro.
 */
export function useFollowingActivityState(type, id, { enabled = true, pending = false } = {}) {
  const key = `${type}:${id}`;
  const valid = Boolean(id) && (type === "movie" || type === "tv");
  // `known`: ya se sabe si hay actividad para `key` (caché, copia guardada,
  // respuesta o tope de espera), aunque sea «nadie».
  const [state, setState] = useState(() => {
    const cached = cache.get(key)?.data || null;
    return { key, data: cached, known: Boolean(cached) };
  });
  useIsomorphicLayoutEffect(() => {
    if (!valid) return;
    const cached = cache.get(key)?.data;
    if (cached) {
      setState((prev) => (prev.key === key && prev.known ? prev : { key, data: cached, known: true }));
      return;
    }
    const stored = readStoredFollowing(browserStorage(), key);
    setState((prev) => {
      if (prev.key === key && prev.known) return prev;
      return stored ? { key, data: stored, known: true } : { key, data: null, known: false };
    });
  }, [valid, key]);
  useEffect(() => {
    if (!enabled || !valid) return undefined;
    let active = true;
    const timer = setTimeout(() => {
      if (active) setState((prev) => (prev.key === key && !prev.known ? { ...prev, known: true } : prev));
    }, RESOLVE_TIMEOUT_MS);
    fetchFollowing(type, id).then((data) => {
      if (active) setState({ key, data, known: true });
    });
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [enabled, valid, type, id, key]);
  const current = state.key === key;
  // Al cambiar de título no se enseña la actividad del anterior.
  const data = (enabled || pending) && current ? state.data : null;
  // Sin sesión (ni por saber) no hay actividad que esperar.
  const resolved = !valid || (!enabled && !pending) || (current && state.known);
  const hasActivity = hasFollowingActivity(data);
  // `activityTile`: si pintar el bloque Actividad. Hasta saberlo se conservan
  // los bloques del título anterior (nada desaparece ni se recoloca al pulsar
  // otro título); al saberlo, `<TilesLayoutFlip>` anima el cambio si lo hay.
  const activityTile = shownActivityTile({ resolved, hasActivity, previous: lastActivityTile });
  useEffect(() => {
    if (valid && resolved) lastActivityTile = hasActivity;
  }, [valid, resolved, hasActivity]);
  return { data, resolved, activityTile };
}

export function useFollowingActivity(type, id, options) {
  return useFollowingActivityState(type, id, options).data;
}

export function hasFollowingActivity(data) {
  return Boolean(data?.items?.length);
}

// ─────────────────────────────────────────────
// Piezas
// ─────────────────────────────────────────────

// Mismo lenguaje de iconos que la actividad del perfil (ProfileSection
// ActivityRow) y que el menú: visto = ojo verde, en progreso = play, terminada
// = check, pendiente = marcador azul, favorito = corazón rojo relleno,
// reseña = bocadillo naranja, lista = violeta y la nota como número ámbar, sin estrella.
const MARKS = {
  watched: { icon: Eye, tone: "text-emerald-400" },
  watching: { icon: Play, tone: "text-emerald-400", fill: true },
  completed: { icon: CheckCircle2, tone: "text-emerald-400" },
  watchlist: { icon: BookmarkPlus, tone: "text-sky-400" },
  favorite: { icon: Heart, tone: "text-red-500", fill: true },
  review: { icon: MessageSquareText, tone: "text-orange-400" },
  list: { icon: ListPlus, tone: "text-violet-400" },
};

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

function PersonAvatar({ user, className = "h-8 w-8" }) {
  return (
    <span className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-zinc-700 text-xs font-bold text-white ${className}`}>
      <Avatar src={user?.avatarUrl} name={user?.displayName || user?.username} loading="lazy" />
    </span>
  );
}

/**
 * Escritorio: avatares de tus seguidos a la derecha de la fila de stats del
 * marcador, cada uno con su marca (la nota; si no, "viéndola" en series; si no,
 * pendiente…). Sin texto: el detalle está en la sección, a un clic.
 */
export function FollowingActivityAvatars({ data, mediaType, onOpen, compact = false }) {
  if (!hasFollowingActivity(data)) return null;
  const shown = data.items.slice(0, 5);
  const extra = data.items.length - shown.length;
  const avatarCount = shown.length + (extra > 0 ? 1 : 0);
  const describe = (item) => {
    const mark = primaryMark(item, mediaType);
    return `${item.user.displayName}${mark ? `, ${mark.label.toLowerCase()}` : ""}`;
  };
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Tus amigos. ${shown.map(describe).join(". ")}${extra > 0 ? `. Y ${extra} más` : ""}. Ver su actividad`}
      className={`group flex items-center rounded-full p-0.5 transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400/70 ${compact ? "w-full min-w-0" : "gap-2.5"}`}
    >
      <span
        className={compact ? "ml-auto grid w-full min-w-0 items-center" : "flex items-center gap-2.5"}
        style={compact ? {
          gridTemplateColumns: avatarCount > 1 ? `repeat(${avatarCount - 1}, minmax(0, 1fr)) 38px` : "38px",
          // Cada foto añade solo 18px: el solapamiento se mantiene también
          // cuando sobra ancho y aumenta si el hueco disponible se estrecha.
          maxWidth: `${38 + (avatarCount - 1) * 18}px`,
        } : undefined}
        aria-hidden="true"
      >
        {shown.map((item) => (
          // Solo la foto (38px, lo mismo que las insignias de la fila), sin la
          // marca de lo que hizo cada uno encima: el botón abre el modal con
          // esa información detallada. La etiqueta del botón la sigue
          // describiendo para lectores de pantalla.
          <span key={item.user.username} className="relative block h-[38px] w-[38px] shrink-0" title={describe(item)}>
            <PersonAvatar user={item.user} className="h-full w-full" />
          </span>
        ))}
        {extra > 0 ? (
          <span className="inline-flex h-[38px] min-w-[38px] items-center justify-center rounded-full bg-white/10 px-1.5 text-xs font-bold text-white">
            +{extra}
          </span>
        ) : null}
      </span>
    </button>
  );
}

// Reseña dentro de la fila de la persona: cita con filete naranja (no otra
// tarjeta dentro de la tarjeta), recortada a 4 líneas con «Leer más» y, si
// tiene spoilers, desenfocada a 2 líneas con el botón debajo, no encima.
const REVIEW_ACTION_CLASS =
  "inline-flex items-center gap-1 rounded text-[11px] font-bold text-zinc-400 transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400";

function ReviewQuote({ review }) {
  const [revealed, setRevealed] = useState(!review.spoiler);
  const [expanded, setExpanded] = useState(false);
  const [clamped, setClamped] = useState(false);
  const textRef = useRef(null);

  // ¿Corta el recorte de 4 líneas? Solo entonces hace falta «Leer más».
  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el || !revealed || expanded) return;
    setClamped(el.scrollHeight - el.clientHeight > 1);
  }, [review.body, revealed, expanded]);

  const clampClass = !revealed ? "line-clamp-2 select-none blur-[5px]" : expanded ? "" : "line-clamp-4";
  const hasFooter = !revealed || review.spoiler || (clamped && !expanded) || expanded || review.likes;

  return (
    <figure className="mt-3 border-l-2 border-orange-400/60 pl-3">
      <figcaption className="sr-only">Reseña</figcaption>
      <blockquote>
        <p
          ref={textRef}
          className={`whitespace-pre-line text-[13px] leading-5 text-zinc-300 ${clampClass}`}
          aria-hidden={!revealed}
        >
          {review.body}
        </p>
      </blockquote>
      {hasFooter ? (
        <div className="mt-1.5 flex items-center gap-3">
          {!revealed ? (
            <button type="button" onClick={() => setRevealed(true)} className={`${REVIEW_ACTION_CLASS} text-zinc-200`}>
              <Eye aria-hidden="true" className="h-3.5 w-3.5" /> Contiene spoilers · Mostrar
            </button>
          ) : (
            <>
              {clamped || expanded ? (
                <button type="button" onClick={() => setExpanded((v) => !v)} className={REVIEW_ACTION_CLASS} aria-expanded={expanded}>
                  {expanded ? "Ver menos" : "Leer más"}
                </button>
              ) : null}
              {review.spoiler ? (
                <button
                  type="button"
                  onClick={() => {
                    setRevealed(false);
                    setExpanded(false);
                  }}
                  className={REVIEW_ACTION_CLASS}
                >
                  <EyeOff aria-hidden="true" className="h-3.5 w-3.5" /> Ocultar spoiler
                </button>
              ) : null}
            </>
          )}
          {review.likes ? (
            <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-[11px] font-bold text-zinc-500">
              <ThumbsUp aria-hidden="true" strokeWidth={2.5} className="h-3 w-3" />
              {review.likes}
              <span className="sr-only"> me gusta</span>
            </span>
          ) : null}
        </div>
      ) : null}
    </figure>
  );
}

// Una persona en el modal: misma fila que un registro de la actividad del
// perfil (ProfileSection ActivityRow): foto; en una línea el nombre y su @, y
// en otra la nota y los iconos de lo que ha hecho con el título (sin texto: lo
// dicen el tooltip y la etiqueta del enlace) con cuándo; y la flecha al perfil.
function PersonRow({ item, mediaType, onNavigate }) {
  const when = item.lastActivityApprox ? null : relativeTime(item.lastActivityAt);
  const w = item.watched;
  const marks = activityMarks(item, mediaType);
  const marksLabel = marks.map((mark) => mark.label).join(", ");
  return (
    <li className="rounded-card bg-white/[0.03] p-4 transition-colors duration-300 hover:bg-white/[0.05]">
      <Link
        href={`/u/${encodeURIComponent(item.user.username)}`}
        onClick={onNavigate}
        aria-label={`Ver el perfil de ${item.user.displayName}${marksLabel ? `. ${marksLabel}` : ""}`}
        className="group/link flex w-full items-center gap-3 rounded-xl text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-yellow-400"
      >
        <PersonAvatar user={item.user} className="h-12 w-12 transition duration-300 group-hover/link:scale-105" />
        <span className="min-w-0 flex-1">
          {/* Primera línea: el nombre entero (si no cabe, se corta el @). */}
          <span className="flex min-w-0 items-baseline gap-1.5">
            <span className="min-w-0 shrink-0 truncate text-sm font-black leading-tight text-white" style={{ maxWidth: "100%" }}>
              {item.user.displayName}
            </span>
            <span className="min-w-0 truncate text-xs font-semibold text-zinc-500 transition-colors group-hover/link:text-zinc-400">
              @{item.user.username}
            </span>
          </span>
          {/* Segunda línea: nota e iconos de lo que ha hecho, y cuándo. */}
          <span className="mt-1.5 flex h-6 items-center gap-2 overflow-hidden">
            {marks.length ? (
              <span className="flex shrink-0 items-center gap-2 [filter:drop-shadow(0_1px_1px_rgba(0,0,0,0.65))]" aria-hidden="true">
                {marks.map((mark) => (
                  <span key={mark.id} title={mark.label} className="flex h-6 items-center justify-center">
                    <MarkIcon mark={mark} iconClassName="h-[18px] w-[18px]" ratingClassName="text-lg" />
                  </span>
                ))}
              </span>
            ) : null}
            {when ? (
              <span className="min-w-0 truncate text-xs font-semibold text-zinc-500 transition-colors group-hover/link:text-zinc-400">
                {marks.length ? "· " : ""}
                {when}
              </span>
            ) : null}
          </span>
        </span>
        <ChevronRight
          aria-hidden="true"
          className="h-4 w-4 shrink-0 text-zinc-500 transition duration-300 group-hover/link:translate-x-0.5 group-hover/link:text-white"
        />
      </Link>

      {mediaType === "tv" && w?.episodes ? (
        <div className="mt-3">
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span className="font-bold text-zinc-200">
              {w.aired ? `${w.episodes} de ${w.aired} episodios` : `${w.episodes} episodios`}
            </span>
            <span className="text-zinc-400">
              {episodeLabel(w.lastEpisode) ? `Último: ${episodeLabel(w.lastEpisode)}` : null}
            </span>
          </div>
          {w.progressPct != null ? (
            <div
              className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10"
              role="progressbar"
              aria-valuenow={w.progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Progreso de ${item.user.displayName}: ${w.progressPct}%`}
            >
              <div
                className={`h-full rounded-full ${w.completed ? "bg-emerald-400" : "bg-sky-400"}`}
                style={{ width: `${Math.max(3, w.progressPct)}%` }}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {item.review ? <ReviewQuote review={item.review} /> : null}

      {item.lists?.length ? (
        <p className="mt-3 flex items-center gap-1.5 truncate text-xs text-zinc-400">
          <ListVideo aria-hidden="true" strokeWidth={2.5} className="h-3.5 w-3.5 shrink-0 text-violet-400" />
          <span className="truncate">{item.lists.map((list) => `«${list.name}»`).join(", ")}</span>
        </p>
      ) : null}
    </li>
  );
}

/**
 * Teléfono: la actividad de tus amigos en un modal con el diseño del de
 * plataformas (ExternalLinksModal): mismo velo, cristal, cabecera y filas.
 */
export function FollowingActivityModal({ open, onClose, data, mediaType }) {
  const [portalReady, setPortalReady] = useState(false);
  useModalGuard({ open, onClose, closeOnBack: true });
  useEffect(() => setPortalReady(true), []);
  const actionMotion = useActionModalMotion(open);
  if (!actionMotion.present || !portalReady || !hasFollowingActivity(data)) return null;

  return createPortal(
    <div
      data-detail-modal-layer=""
      className={`fixed inset-0 z-[10000] flex items-center justify-center p-4${actionMotion.closing ? " pointer-events-none" : ""}`}
      aria-modal="true"
      role="dialog"
      aria-labelledby="following-activity-title"
    >
      <div
        ref={actionMotion.backdropRef}
        className="absolute inset-0 bg-black/60 backdrop-blur-lg"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={actionMotion.panelRef}
        className={`relative flex sv-modal-max-h w-full max-w-[440px] flex-col overflow-hidden rounded-[2rem] ${LIQUID_GLASS_PANEL}`}
      >
        <div className={`flex w-full shrink-0 items-center justify-between ${LIQUID_GLASS_MODAL_HEADER} p-6 sm:px-8 sm:pb-6 sm:pt-8`}>
          <div className="flex min-w-0 items-center gap-3">
            <ModalTitleIcon icon={UsersRound} tone="neutral" />
            <div className="min-w-0">
              <h2
                id="following-activity-title"
                className="bg-gradient-to-r from-white to-zinc-400 bg-clip-text text-xl font-black text-transparent"
              >
                Actividad de amigos
              </h2>
              <p className="mt-1 text-xs font-medium uppercase tracking-wide text-zinc-500">
                {summarySentence(data)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/5 text-white/70 shadow-sm transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-yellow-400"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="sv-modal-scroll-fade no-scrollbar flex-1 overflow-y-auto p-6 pb-8 sm:px-8">
          <ul className="space-y-2">
            {data.items.map((item) => (
              <PersonRow key={item.user.username} item={item} mediaType={mediaType} onNavigate={onClose} />
            ))}
          </ul>
        </div>
      </div>
    </div>,
    document.body,
  );
}
