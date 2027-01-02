"use client";

// src/components/today/TodayStoryViewer.jsx
// Reproductor de historias a pantalla completa (como el de Trakt, y el de
// Instagram): un grupo por título, varios fotogramas por grupo.
//
//   - Avanza solo cada STORY_MS. La barra de progreso se mueve con `transform`
//     escrito en un requestAnimationFrame sobre el nodo, SIN estado de React por
//     fotograma (un setState por fotograma re-renderiza todo el árbol).
//   - Toque en el tercio izquierdo: atrás; en el resto: adelante. Mantener
//     pulsado pausa. Deslizar en horizontal cambia de título; hacia abajo cierra.
//   - Teclado: ← → cambian de fotograma, espacio pausa, Esc cierra.
//   - El cartel es solo la portada: ni el ratón ni el toque abren una vista
//     previa; tocarlo cuenta como cualquier otro toque (atrás o adelante).
//   - El recuadro de quien hizo la acción (su foto y lo que hizo) abre su
//     perfil, y el título de la cabecera, su ficha. La historia no se cierra:
//     atrás vuelve a ella donde estaba, quieta (TodayStoryHost). El resto de gestos (deslizar, arrastrar) también valen sobre él.
//   - Cada fotograma mostrado se marca como visto (seenStories).
//   - Al pasar a otra historia (toque, flechas, teclado, deslizar o el paso
//     automático) lo nuevo entra desde el lado hacia el que se va: el cartel y
//     los fondos si cambia el título, el pie si solo cambia el fotograma
//     (`.sv-story-*` en globals.css). Al abrir no se anima.
//   - IMÁGENES (StoryPictures + lib/today/storyPictures.js): la nueva no entra
//     hasta estar descargada y decodificada; mientras, sigue la anterior. Las
//     de los títulos vecinos se descargan por adelantado y el reloj espera a
//     que el cartel se vea.
//   - ENTRADA Y SALIDA del visor (buildStoryMotion en storyViewerMotion.js,
//     con el hook de los modales de acción): sube con el cartel, la cabecera y
//     el pie escalonados, y al cerrar baja entero, sin encoger, hasta salir de
//     la pantalla. Deslizar hacia abajo es esa misma salida con el dedo; al
//     soltar, sigue desde ahí o vuelve a su sitio.

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Eye, LayoutGrid, Loader2, Pause, Play, Sparkles, X } from "lucide-react";

import { ActivityMarksLine } from "@/components/social/PersonActivity";
import useActionModalMotion from "@/hooks/useActionModalMotion";
import useModalGuard from "@/hooks/useModalGuard";
import { useAppPullToRefreshLock } from "@/lib/android/appBridge";
import { getCardArtworkState } from "@/lib/artworkApi";
import { useCardArtworkState, useOwnCardPostersVersion } from "@/lib/hooks/useOwnCardPoster";
import { relativeTime } from "@/lib/notifications/alerts";
import { firstUnseenIndex } from "@/lib/today/seenStories";
import { storySummaryLines } from "@/lib/today/stories";
import { createPicturePreloader, nearbyMedia, pictureUrls } from "@/lib/today/storyPictures";
import { LIST_ROW_SURFACE, LIST_ROW_SURFACE_HOVER } from "@/lib/ui/listRowSurface";
import {
  buildStoryMotion,
  dragDismissFrame,
  dragGestureKind,
  shouldDismissDrag,
} from "@/lib/today/storyViewerMotion";
import { feedMarks } from "./TodayMarks";
import StoryPictures from "./StoryPictures";
import { AvatarStack, TitleLink, UserAvatar } from "./TodayParts";
import { displayName, episodeLabel, milestoneLabel, profileHref, ratingTen } from "./todayUi";
import { tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

// CIERRE FIABLE EN TÁCTIL. El visor lleva `touch-action: none` (sus gestos
// los lleva él) y algunos navegadores móviles (Firefox, Samsung Internet) no
// generan `click` si el dedo se mueve unos píxeles al tocar: la X no hacía
// nada. Por eso, con dedo o lápiz, la X cierra al LEVANTAR el dedo sobre ella
// (pointerup, que siempre llega: el puntero táctil queda capturado por el
// botón donde empezó) y no espera al clic.
//
// Al cerrar en pointerup el visor desaparece antes del clic, y ese clic (si el
// navegador lo genera) caería en lo que queda debajo: la barra superior, con
// la píldora «Hoy» que vuelve a abrir las historias. Se descarta el siguiente
// clic durante un instante.
const GHOST_CLICK_MS = 700;
const TAP_SLOP_PX = 12;

function swallowNextClick() {
  const swallow = (event) => {
    event.preventDefault();
    event.stopPropagation();
    cleanup();
  };
  const cleanup = () => {
    window.clearTimeout(timer);
    document.removeEventListener("click", swallow, true);
  };
  const timer = window.setTimeout(cleanup, GHOST_CLICK_MS);
  document.addEventListener("click", swallow, true);
}

function closeTapHandlers(onClose) {
  return {
    onPointerUp: (event) => {
      if (event.pointerType === "mouse") return;
      const r = event.currentTarget.getBoundingClientRect();
      const inside =
        event.clientX >= r.left - TAP_SLOP_PX &&
        event.clientX <= r.right + TAP_SLOP_PX &&
        event.clientY >= r.top - TAP_SLOP_PX &&
        event.clientY <= r.bottom + TAP_SLOP_PX;
      if (!inside) return;
      swallowNextClick();
      onClose();
    },
    // Ratón y teclado (Intro, espacio).
    onClick: onClose,
  };
}

export const STORY_MS = 5000;
// Con mala red la historia no se queda parada para siempre esperando el cartel.
const PICTURE_WAIT_MS = 4000;
const HOLD_MS = 220;
const SWIPE_PX = 60;
const SNAP_BACK_MS = 280;
const SNAP_BACK_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";
const REST_TRANSFORM = "translate3d(0px, 0px, 0)";

const artworkType = (media) => (media?.type === "tv" ? "tv" : "movie");

const FOR_YOU_REASON = {
  get new_episode() { return tr("Nuevo episodio"); },
  get watchlist_release() { return tr("Se estrena algo de tu lista"); },
};

// Pie de cada fotograma: el MISMO recuadro que las filas de actividad de
// Social y de la Actividad del perfil (`FilaTitulo` / `TitleActivityRow`):
// fondo `LIST_ROW_SURFACE`, cara de 32 px, el título en negrita y debajo la
// línea de nota e iconos (`ActivityMarksLine`) con cuándo, quién y el
// episodio; la reseña, como cita con filete naranja. El hueco tiene ALTO FIJO
// y todo va recortado a sus líneas, así que el texto, sea corto o una reseña
// larga, nunca cambia el tamaño del cartel de arriba.
const FRAME_BOX = `px-3 py-3 ${LIST_ROW_SURFACE}`;
const FRAME_TITLE = "min-w-0 truncate text-sm font-bold leading-5 text-white sm:text-[15px]";
const FRAME_QUIET = "text-xs font-semibold text-zinc-400";

function FrameBody({ frame, media, onProfileClick }) {
  const { t } = useLanguage();
  const [revealed, setRevealed] = useState(false);

  if (frame.type === "for-you") {
    const { item } = frame;
    const detail = [
      item.milestone ? milestoneLabel(item.milestone) : FOR_YOU_REASON[item.reason] || "",
      item.season != null ? episodeLabel(item) : null,
      item.episodeName || null,
    ].filter(Boolean);
    return (
      <div className={`flex items-center gap-3 ${FRAME_BOX}`}>
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-pink-500/90 text-white">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className={FRAME_TITLE}>{t("Para ti")}</p>
          <p className={`mt-1.5 truncate leading-6 ${FRAME_QUIET}`}>{detail.join(" · ")}</p>
        </div>
      </div>
    );
  }

  if (frame.type === "summary") {
    const { story } = frame;
    // Qué han hecho con el título (storySummaryLines): lo de todas arriba y el
    // resto, el hito y la media debajo, en una línea.
    const { headline, details } = storySummaryLines(story);
    const extra = [
      ...details,
      story.averageRating != null ? t("Media {rating}/10", { rating: ratingTen(story.averageRating) }) : null,
    ].filter(Boolean);
    return (
      <div className={`flex items-center gap-3 ${FRAME_BOX}`}>
        <span className="shrink-0">
          <AvatarStack users={story.users} max={3} size="h-8 w-8" />
        </span>
        <div className="min-w-0 flex-1">
          <p className={FRAME_TITLE}>{headline}</p>
          <p className={`mt-1.5 truncate leading-6 ${FRAME_QUIET}`}>
            {story.milestone ? <span className="text-pink-300">{milestoneLabel(story.milestone)}</span> : null}
            {story.milestone && extra.length ? " · " : ""}
            {extra.join(" · ")}
          </p>
        </div>
      </div>
    );
  }

  // Todo lo que esa persona ha hecho con el título (toPersonEntries): la nota y
  // los iconos de todas sus acciones, el episodio que ha visto (o, si no ha
  // visto ninguno, el que ha puntuado o reseñado) y su última reseña.
  const { user, actions } = frame;
  const review = actions.find((a) => a.kind === "comment" && a.comment);
  const part =
    actions.find((a) => a.kind === "watch" && a.target === "episode") ||
    actions.find((a) => a.target === "episode" || a.target === "season");
  const episode = !part
    ? null
    : part.target === "season"
      ? tr("T{season}", { season: part.season })
      : part.episodeCount > 1
        ? `${part.episodeCount} ep.`
        : tr("T{season}·E{episode}", { season: part.season, episode: part.episode });
  // Todo el recuadro lleva al perfil (el enlace se estira con `after`), salvo
  // el botón de spoilers, que queda por encima.
  const href = profileHref(user);
  const Row = href ? Link : "div";
  const rowProps = href ? { href, prefetch: false, onClick: onProfileClick, "data-story-link": "" } : {};
  return (
    <div className={`relative ${FRAME_BOX} ${href ? LIST_ROW_SURFACE_HOVER : ""}`}>
      <Row
        {...rowProps}
        className={`flex min-w-0 items-center gap-3 ${
          href
            ? "outline-none after:absolute after:inset-0 after:rounded-card focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-pink-400"
            : ""
        }`}
      >
        <UserAvatar user={user} className="h-8 w-8 border border-white/10 bg-zinc-900" />
        <div className="min-w-0 flex-1">
          <p className={FRAME_TITLE}>{media?.title || displayName(user)}</p>
          <ActivityMarksLine marks={feedMarks(actions)} className="mt-1.5">
            <span className="tabular-nums">{relativeTime(frame.latestAt)}</span>
            {" · "}
            <span>{displayName(user)}</span>
            {episode ? <span className="tabular-nums"> · {episode}</span> : null}
            {frame.milestone ? <span className="text-pink-300"> · {milestoneLabel(frame.milestone)}</span> : null}
          </ActivityMarksLine>
        </div>
        {href ? (
          <>
            <span className="sr-only">{t("Ver el perfil de")} {displayName(user)}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500" aria-hidden="true" />
          </>
        ) : null}
      </Row>
      {review ? (
        <figure className="mt-2 border-l-2 border-orange-400/60 pl-3.5">
          <figcaption className="sr-only">{t("Reseña")}</figcaption>
          {review.comment.spoiler && !revealed ? (
            <button
              type="button"
              data-story-control
              onClick={() => setRevealed(true)}
              className="relative z-10 inline-flex items-center gap-1 rounded text-xs font-bold text-zinc-200 transition-colors hover:text-white"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" /> {t("Contiene spoilers · Mostrar")}
            </button>
          ) : (
            <blockquote className="line-clamp-2 text-sm leading-5 text-zinc-200" title={review.comment.body}>
              {review.comment.body}
            </blockquote>
          )}
        </figure>
      ) : null}
    </div>
  );
}

// `leaving`: se ha pulsado un enlace y su página está cargando (la historia
// espera a la vista, en pausa). `suspended`: ya se está en esa página; el visor
// sigue montado pero oculto, para reaparecer al volver sin rehacer nada.
export default function TodayStoryViewer({
  groups,
  startIndex,
  suspended = false,
  leaving = false,
  seen,
  onSeen,
  onClose,
  onLeave,
}) {
  const { t } = useLanguage();
  const open = startIndex != null && groups.length > 0;
  const active = open && !suspended;
  const halted = suspended || leaving;
  const [groupIndex, setGroupIndex] = useState(startIndex ?? 0);
  const [frameIndex, setFrameIndex] = useState(() => firstUnseenIndex(groups[startIndex], seen));
  const [paused, setPaused] = useState(false);
  // Sentido del último paso («forward» | «back»); null al abrir. Se reinicia
  // en el render (no en un efecto): el visor sigue montado mientras está
  // cerrado y, con el efecto, el primer cartel salía con el sentido de la
  // vez anterior y hacía su entrada al abrir.
  const [dir, setDir] = useState(null);
  const [openedFor, setOpenedFor] = useState(startIndex);
  if (openedFor !== startIndex) {
    setOpenedFor(startIndex);
    setDir(null);
  }
  const barRef = useRef(null);
  const elapsedRef = useRef(0);
  const pointerRef = useRef(null);
  // El último gesto fue un deslizamiento: el clic que deje el ratón sobre el
  // enlace al perfil no cuenta.
  const gestureRef = useRef(false);

  const { present, closing, panelRef, backdropRef } = useActionModalMotion(open, { buildMotion: buildStoryMotion });

  // Atrás (gesto de Android, botón de la app) cierra las historias, no la página.
  useModalGuard({ open: active, onClose, closeOnBack: true });
  // En la app, arrastrar hacia abajo cierra el visor; no recarga la página.
  useAppPullToRefreshLock(active);

  // Al abrir, se empieza por el primer fotograma sin ver del grupo elegido.
  useEffect(() => {
    if (startIndex == null) return;
    // Reabierto a mitad de un cierre arrastrando: ya no va levantado.
    panelRef.current?.removeAttribute("data-lifted");
    setGroupIndex(startIndex);
    setFrameIndex(firstUnseenIndex(groups[startIndex], seen));
    setPaused(false);
    // Solo al abrir: `seen` cambia con cada fotograma visto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startIndex]);

  // Durante la salida se sigue pintando la última historia vista.
  const group = present ? groups[groupIndex] : null;
  const frame = group?.frames[frameIndex] || null;
  const media = frame?.media || group?.media || null;
  // Clave del título que se ve: cambia con el grupo y, en «Para ti», con cada
  // fotograma (cada uno es de un título distinto).
  const mediaKey = group ? `${group.key}|${media?.type || ""}:${media?.tmdbId ?? media?.title ?? ""}` : null;

  // Portada elegida en la ficha o, sin ella, la más votada. Mientras no se sabe
  // cuál es, se espera: si no, salía la automática y se cambiaba a la vista.
  const artwork = useCardArtworkState(artworkType(media), media?.tmdbId, "poster", { waitMs: 600 });
  const pictures = pictureUrls(media, artwork.path);
  const posterSrc = artwork.pending ? null : pictures.poster;
  const thumbSrc = artwork.pending ? null : pictures.thumb;

  // Título cuyo cartel ya se ve (o por el que se ha dejado de esperar).
  const [shownKey, setShownKey] = useState(null);
  const pictureReady = mediaKey != null && shownKey === mediaKey;
  useEffect(() => {
    if (mediaKey == null || pictureReady) return undefined;
    const timer = setTimeout(() => setShownKey(mediaKey), PICTURE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [mediaKey, pictureReady]);

  // Con el cartel a la vista, se descargan los de los títulos vecinos. La
  // portada, solo cuando se sabe cuál es (al llegar sus votos cambia la versión).
  const [preload] = useState(() => createPicturePreloader());
  const artworkVersion = useOwnCardPostersVersion();
  useEffect(() => {
    if (!active || !pictureReady) return;
    for (const near of nearbyMedia(groups, groupIndex, frameIndex)) {
      const chosen = near.tmdbId == null ? "" : getCardArtworkState(artworkType(near), near.tmdbId, "poster");
      const { poster, thumb, backdrop, blur } = pictureUrls(near, chosen);
      preload(chosen === null ? [backdrop, blur] : [poster, backdrop, blur, thumb]);
    }
  }, [active, pictureReady, groups, groupIndex, frameIndex, artworkVersion, preload]);

  const goGroup = useCallback(
    (delta) => {
      const next = groupIndex + delta;
      if (next < 0) {
        setFrameIndex(0);
        elapsedRef.current = 0;
        return;
      }
      if (next >= groups.length) {
        onClose();
        return;
      }
      setDir(delta > 0 ? "forward" : "back");
      setGroupIndex(next);
      setFrameIndex(delta > 0 ? firstUnseenIndex(groups[next], seen) : 0);
    },
    [groupIndex, groups, onClose, seen],
  );

  // De historia en historia (toques, teclado, flechas laterales y el paso
  // automático), también dentro del mismo título y sin saltarse las vistas.
  // Al retroceder desde la primera de un título se va a la ÚLTIMA del
  // anterior, no a su primera.
  const goFrame = useCallback(
    (delta) => {
      if (!group) return;
      const next = frameIndex + delta;
      if (next < 0) {
        if (groupIndex <= 0) {
          setFrameIndex(0);
          elapsedRef.current = 0;
          return;
        }
        setDir("back");
        setGroupIndex(groupIndex - 1);
        setFrameIndex(Math.max(0, groups[groupIndex - 1].frames.length - 1));
      } else if (next >= group.frames.length) {
        // Al título siguiente por su PRIMERA historia (goGroup salta a la
        // primera sin ver y se comería las ya vistas).
        if (groupIndex >= groups.length - 1) {
          onClose();
          return;
        }
        setDir("forward");
        setGroupIndex(groupIndex + 1);
        setFrameIndex(0);
      } else {
        setDir(delta > 0 ? "forward" : "back");
        setFrameIndex(next);
      }
    },
    [frameIndex, group, groupIndex, groups, onClose],
  );

  // Visto en cuanto aparece.
  useEffect(() => {
    if (frame) onSeen(frame.key);
  }, [frame, onSeen]);

  // Reloj del fotograma: progreso por rAF, sin estado de React.
  useEffect(() => {
    if (!frame) return undefined;
    elapsedRef.current = 0;
    if (barRef.current) barRef.current.style.transform = "scaleX(0)";
    return undefined;
  }, [frame]);

  useEffect(() => {
    if (!frame || !pictureReady || paused || halted || closing) return undefined;
    let raf = 0;
    let last = performance.now();
    const tick = (now) => {
      elapsedRef.current += now - last;
      last = now;
      const progress = Math.min(1, elapsedRef.current / STORY_MS);
      if (barRef.current) barRef.current.style.transform = `scaleX(${progress})`;
      if (progress >= 1) {
        goFrame(1);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [frame, pictureReady, paused, halted, closing, goFrame]);

  useEffect(() => {
    if (!active) return undefined;
    const onKey = (event) => {
      if (event.key === "ArrowRight") goFrame(1);
      else if (event.key === "ArrowLeft") goFrame(-1);
      else if (event.key === " ") {
        event.preventDefault();
        setPaused((value) => !value);
      } else return;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, goFrame]);

  // ---- Arrastre para cerrar ----------------------------------------------
  // El visor sigue al dedo hacia abajo (transform en línea sobre el panel y
  // opacidad sobre el fondo). Al soltar: o cierra (la salida del hook parte de
  // ahí) o vuelve a su sitio con un muelle corto.
  const applyDrag = (dy) => {
    const f = dragDismissFrame(dy, window.innerHeight);
    if (panelRef.current) {
      panelRef.current.style.transform = f.transform;
      // Levantada, la hoja enseña sus esquinas de arriba redondeadas (móvil).
      panelRef.current.toggleAttribute("data-lifted", f.translateY > 0);
    }
    if (backdropRef.current) backdropRef.current.style.opacity = String(f.backdropOpacity);
  };

  const snapBack = () => {
    const panel = panelRef.current;
    const backdrop = backdropRef.current;
    const fromTransform = panel?.style.transform;
    const fromOpacity = backdrop?.style.opacity;
    if (panel) panel.style.transform = "";
    if (backdrop) backdrop.style.opacity = "";
    if (fromTransform && typeof panel.animate === "function") {
      const back = panel.animate([{ transform: fromTransform }, { transform: REST_TRANSFORM }], {
        duration: SNAP_BACK_MS,
        easing: SNAP_BACK_EASING,
      });
      back.onfinish = () => {
        // Salvo que ya se esté arrastrando otra vez.
        if (!panel.style.transform) panel.removeAttribute("data-lifted");
      };
    } else {
      panel?.removeAttribute("data-lifted");
    }
    if (fromOpacity && typeof backdrop.animate === "function") {
      backdrop.animate([{ opacity: Number(fromOpacity) }, { opacity: 1 }], {
        duration: SNAP_BACK_MS,
        easing: SNAP_BACK_EASING,
      });
    }
  };

  const onPointerDown = (event) => {
    if (closing || event.target.closest("[data-story-control]")) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    // Un segundo dedo no abre otro gesto: dejaría huérfano el temporizador
    // de pausa del primero (y la pausa pegada).
    if (pointerRef.current) return;
    gestureRef.current = false;
    pointerRef.current = {
      link: event.target.closest("[data-story-link]"),
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      at: performance.now(),
      held: false,
      kind: null,
      lastY: event.clientY,
      lastAt: performance.now(),
      velocity: 0,
    };
    const start = pointerRef.current;
    // Sobre un enlace no hay «mantener para pausar»: una pulsación lenta abre.
    if (start.link) return;
    start.timer = setTimeout(() => {
      start.held = true;
      setPaused(true);
    }, HOLD_MS);
  };

  const onPointerMove = (event) => {
    const start = pointerRef.current;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const now = performance.now();
    if (now > start.lastAt) {
      start.velocity = (event.clientY - start.lastY) / (now - start.lastAt);
      start.lastY = event.clientY;
      start.lastAt = now;
    }
    if (!start.kind) {
      start.kind = dragGestureKind(dx, dy);
      if (!start.kind) return;
      // Un gesto (deslizar) no es «mantener para pausar»: antes un
      // deslizamiento lento contaba como pausa y no hacía nada al soltar.
      clearTimeout(start.timer);
      if (start.held) {
        start.held = false;
        setPaused(false);
      }
      if (start.kind === "dismiss") {
        setPaused(true);
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Sin captura (puntero ya liberado): el arrastre sigue igual.
        }
      }
    }
    if (start.kind === "dismiss") applyDrag(dy);
  };

  const onPointerUp = (event) => {
    const start = pointerRef.current;
    if (!start || start.id !== event.pointerId) return;
    pointerRef.current = null;
    clearTimeout(start.timer);
    gestureRef.current = Boolean(start.kind);
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (start.kind === "dismiss") {
      const recent = performance.now() - start.lastAt < 80;
      if (shouldDismissDrag({ dy, velocity: recent ? start.velocity : 0, viewportHeight: window.innerHeight })) {
        onClose();
      } else {
        snapBack();
        setPaused(false);
      }
      return;
    }
    if (start.held) {
      setPaused(false);
      return;
    }
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
      goGroup(dx < 0 ? 1 : -1);
      return;
    }
    // Un gesto vertical u horizontal corto no es un toque.
    if (start.kind) return;
    if (start.link) {
      // Con ratón llega su clic. Con dedo no siempre (ver closeTapHandlers):
      // se abre aquí y se descarta el que pudiera venir después.
      if (event.pointerType !== "mouse" && start.link.isConnected) {
        start.link.click();
        swallowNextClick();
      }
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    goFrame(event.clientX - rect.left < rect.width / 3 ? -1 : 1);
  };

  // Enlace al perfil o a la ficha: la historia no se cierra, espera a la vuelta.
  const onLinkClick = (event) => {
    if (gestureRef.current) {
      gestureRef.current = false;
      event.preventDefault();
      return;
    }
    // Con Ctrl, Cmd o Mayús se abre aparte y la historia sigue.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    onLeave(event);
  };

  const onPointerCancel = (event) => {
    const start = pointerRef.current;
    if (start && start.id !== event.pointerId) return;
    clearTimeout(start?.timer);
    pointerRef.current = null;
    if (start?.kind === "dismiss") snapBack();
    setPaused(false);
  };

  if (!present || !group || !frame || typeof document === "undefined") return null;

  return createPortal(
    <div
      // Oculto con `visibility`, no con `display`: al volver a mostrarlo, las
      // animaciones CSS de sus piezas no se repiten.
      className={`fixed inset-0 z-[220] flex items-center justify-center ${closing ? "pointer-events-none" : ""} ${
        suspended ? "invisible" : ""
      }`}
      inert={suspended}
      role="dialog"
      aria-modal="true"
      aria-label={t("Historias: {value}", { value: media?.title || "" })}
    >
      {/* Fondo: negro y la imagen desenfocada; se funde al entrar y salir. */}
      <div ref={backdropRef} className="absolute inset-0 overflow-hidden bg-black">
        <div className="absolute inset-0 scale-110 blur-2xl brightness-[0.35]">
          <StoryPictures pictureKey={mediaKey} src={pictures.blur} className="bg-black" />
        </div>
      </div>

      {/* Las flechas van pegadas a la tarjeta, no en los bordes de la pantalla. */}
      {/* Tamaño según la pantalla: en ordenador, todo el alto que haya (hasta
          1100 px) y el ancho justo para que el cartel 2:3 lo llene (alto menos
          ~244 px de barras, cabecera y pie, por 2/3, más el margen lateral). */}
      {/* Panel: la hoja que sube al abrir y baja al cerrar (buildStoryMotion).
          `data-story-part` marca las piezas que entran escalonadas. */}
      <div ref={panelRef} className="group/story relative h-full w-full md:h-[min(96vh,1100px)] md:w-[calc((min(96vh,1100px)-244px)*2/3+32px)] md:max-w-[calc(100vw-180px)]">
      {/* Flechas laterales: una historia cada vez, también dentro del mismo
          título (antes saltaban de título). */}
      <button
        type="button"
        data-story-part="side"
        onClick={() => goFrame(-1)}
        className="absolute -left-16 top-1/2 z-10 hidden -translate-y-1/2 rounded-full bg-white/10 p-3 text-white hover:bg-white/20 md:block"
        aria-label={t("Historia anterior")}
      >
        <ChevronLeft className="h-6 w-6" />
      </button>
      <button
        type="button"
        data-story-part="side"
        onClick={() => goFrame(1)}
        className="absolute -right-16 top-1/2 z-10 hidden -translate-y-1/2 rounded-full bg-white/10 p-3 text-white hover:bg-white/20 md:block"
        aria-label={t("Historia siguiente")}
      >
        <ChevronRight className="h-6 w-6" />
      </button>
      <div
        className={`relative flex h-full w-full touch-none select-none flex-col overflow-hidden bg-zinc-950 group-data-[lifted]/story:rounded-t-3xl md:rounded-3xl md:shadow-2xl ${
          closing ? "rounded-t-3xl" : ""
        }`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        // Con ratón, arrastrar el cartel iniciaba el arrastre nativo de la
        // imagen y el navegador cancelaba el puntero (pointercancel).
        onDragStart={(event) => event.preventDefault()}
      >
        <div className="absolute inset-0 brightness-[0.45]">
          <StoryPictures pictureKey={mediaKey} src={pictures.backdrop} className="bg-zinc-950" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-transparent to-black/90" />

        {/* Barras de progreso: una por fotograma del grupo */}
        <div data-story-part="top" className="relative z-10 flex gap-1 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          {group.frames.map((f, i) => (
            <span key={f.key} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/25">
              <span
                ref={i === frameIndex ? barRef : undefined}
                className="block h-full origin-left rounded-full bg-white"
                style={{ transform: i < frameIndex ? "scaleX(1)" : "scaleX(0)" }}
              />
            </span>
          ))}
        </div>

        {/* La cabecera entera es zona de controles: un toque que roza la X o
            el resto de botones no cuenta como «siguiente historia» (antes
            avanzaba y parecía que la X no respondía). */}
        <div data-story-part="top" className="relative z-10 flex items-center gap-3 px-3 pt-3" data-story-control>
          <TitleLink media={media} className="flex min-w-0 flex-1 items-center gap-2.5" data-story-control onClick={onLinkClick}>
            <span className="relative block h-10 w-7 shrink-0">
              <StoryPictures pictureKey={mediaKey} src={thumbSrc} pending={artwork.pending} className="rounded bg-zinc-900" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold text-white">{media?.title}</span>
              <span className="block text-xs text-zinc-400">
                {groupIndex + 1}{" "}{t("de {n}", { n: groups.length })}
              </span>
            </span>
          </TitleLink>
          <button
            type="button"
            data-story-control
            onClick={() => setPaused((value) => !value)}
            className="rounded-full p-2 text-white hover:bg-white/10"
            aria-label={leaving ? t("Abriendo la página") : paused ? t("Reanudar") : t("Pausar")}
          >
            {leaving ? <Loader2 className="h-5 w-5 animate-spin" /> : paused ? <Play className="h-5 w-5 fill-current" /> : <Pause className="h-5 w-5 fill-current" />}
          </button>
          {/* Página completa de Hoy (como el botón de cuadrícula de Trakt):
              cierra las historias y deja ver la vista Actividad de Social. */}
          <Link
            href="/social"
            prefetch={false}
            data-story-control
            onClick={onClose}
            className="rounded-full p-2 text-white hover:bg-white/10"
            aria-label={t("Ver toda la actividad")}
            title={t("Ver toda la actividad")}
          >
            <LayoutGrid className="h-5 w-5" />
          </Link>
          {/* 44 px de diana, el mínimo cómodo para un dedo (antes 36). */}
          <button
            type="button"
            data-story-control
            {...closeTapHandlers(onClose)}
            className="-mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white hover:bg-white/10"
            aria-label={t("Cerrar")}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="relative z-10 flex min-h-0 flex-1 flex-col gap-5 px-4 pb-[max(1.5rem,var(--sv-safe-bottom,0px))] pt-4">
          {/* El hueco del cartel mide lo que sobra entre la cabecera y el pie;
              el cartel se encaja en él SIEMPRE a 2:3 (el ancho es el menor entre
              el ancho del hueco y dos tercios de su alto), así se ve entero y
              nunca recortado. */}
          <div data-story-part="poster" className="flex min-h-0 flex-1 items-center justify-center [container-type:size]">
            <div className="relative aspect-[2/3] w-[min(100cqw,66.6667cqh)]">
              <StoryPictures
                slides
                pictureKey={mediaKey}
                src={posterSrc}
                pending={artwork.pending}
                dir={dir}
                alt={media?.title || ""}
                className="rounded-card bg-zinc-900 shadow-2xl"
                onShown={setShownKey}
              />
            </div>
          </div>
          <div data-story-part="body" className="h-[126px] shrink-0 overflow-hidden">
            {/* Sin animación de entrada (antes fundido + desplazamiento): al
                cambiar de título el recuadro quedaba en blanco un instante y
                parpadeaba. `key` reinicia el estado de la reseña sin parpadeo. */}
            <FrameBody key={frame.key} frame={frame} media={media} onProfileClick={onLinkClick} />
          </div>
        </div>
      </div>
      </div>
    </div>,
    document.body,
  );
}
