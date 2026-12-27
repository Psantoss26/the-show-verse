"use client";

// src/components/today/TodayNavbarEntry.jsx
//
// Píldora «Hoy» del navbar, como la de Trakt (trakt-lite, TodayNavbarEntry):
//   - Escritorio: píldora de cristal líquido (la de la casa) con las caras de
//     hasta 3 personas con historias, «Hoy» y un contador con las sin ver.
//     Mientras quede alguna, un brillo recorre el borde sin parar
//     (sv-today-shine en globals.css; en pantallas táctiles, una vez por minuto).
//   - Móvil: un círculo con dos carteles inclinados y el contador en la esquina.
// Abre el reproductor en la primera historia sin ver SOBRE LA PÁGINA ACTUAL,
// sin navegar: antes era un enlace a /social?story=… y el toque no daba señales
// hasta que el servidor respondía con esa página. El visor ya está cargado
// (TodayStoryHost, en el layout) y los datos ya están aquí: no espera a la red.
// Sin historias no se pinta.
//
// Los datos son los de la vista «Hoy» (Siguiendo, hoy), con la petición
// compartida de todayFeedClient: la barra está montada dos veces y la página
// también los usa. Al arrancar sale con la última respuesta guardada en el
// dispositivo (lastTodayFeed) mientras llega la nueva.

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "@/lib/navigation/usePathname";

import OptimizedImage from "@/components/ui/OptimizedImage";
import LiquidGlassOpticalLayers from "@/components/ui/LiquidGlassOpticalLayers";
import Avatar from "@/components/ui/Avatar";
import { useLanguage } from "@/lib/language/LanguageProvider";
import { LIQUID_GLASS_BAR } from "@/lib/ui/liquidGlass";
import { layoutCount } from "@/lib/ui/countGlyphs";
import { startPeriodicShine } from "@/lib/ui/periodicShine";
import { readLastToday, writeLastToday } from "@/lib/today/lastTodayFeed";
import { SEEN_STORIES_EVENT, hasUnseenFrames, readSeenStories } from "@/lib/today/seenStories";
import { prepareActions, toStoryGroups, toTitleStories } from "@/lib/today/stories";
import { openStories } from "@/lib/today/storySessions";
import { fetchTodayFeed, peekTodayFeed } from "@/lib/today/todayFeedClient";
import { displayName, tmdbImage } from "./todayUi";

const MAX_FACES = 3;
const MAX_POSTERS = 2;

function useTodayGroups(accountId) {
  const enabled = Boolean(accountId);
  const pathname = usePathname();
  const [data, setData] = useState(() => peekTodayFeed("following", "today"));
  const [seen, setSeen] = useState({});

  // Al entrar y al navegar, salvo que la copia compartida sea reciente.
  useEffect(() => {
    if (!enabled) return undefined;
    const fresh = peekTodayFeed("following", "today");
    if (fresh) {
      setData(fresh);
      writeLastToday(accountId, fresh);
      return undefined;
    }
    // Lo guardado de la última vez, mientras llega lo nuevo.
    const saved = readLastToday(accountId);
    if (saved) setData((current) => current || saved);
    let vigente = true;
    fetchTodayFeed("following", "today")
      .then((json) => {
        writeLastToday(accountId, json);
        if (vigente) setData(json);
      })
      .catch(() => {
        /* sin datos la píldora no se pinta; la próxima navegación lo reintenta */
      });
    return () => {
      vigente = false;
    };
  }, [enabled, accountId, pathname]);

  useEffect(() => {
    if (!enabled) return undefined;
    const sync = () => setSeen(readSeenStories());
    sync();
    window.addEventListener(SEEN_STORIES_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SEEN_STORIES_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [enabled]);

  return useMemo(() => {
    if (!enabled || !data) return null;
    const stories = toTitleStories(prepareActions(data.actions));
    const groups = toStoryGroups(stories, data.forYou || []);
    if (!groups.length) return null;
    const unseen = groups.filter((group) => hasUnseenFrames(group, seen));
    const faces = [];
    for (const story of stories) {
      for (const user of story.users) {
        if (faces.length < MAX_FACES && !faces.some((f) => f.id === user.id)) faces.push(user);
      }
    }
    const posters = [];
    for (const group of groups) {
      const media = group.frames[0]?.media || group.media;
      if (posters.length < MAX_POSTERS && media?.posterPath && !posters.some((p) => p.posterPath === media.posterPath)) {
        posters.push(media);
      }
    }
    const target = unseen[0] || groups[0];
    return { unseen: unseen.length, faces, posters, groups, start: groups.indexOf(target) };
  }, [enabled, data, seen]);
}

// Brillo del borde: un degradado cónico recortado al anillo de la píldora. Solo
// mientras queda algo sin ver; sin animación con reduced-motion. `loop`: con
// ratón gira sin parar; en táctil manda periodicShine (una pasada por minuto).
function Shine({ loop = false }) {
  const ref = useRef(null);
  useEffect(() => startPeriodicShine(ref.current), []);
  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-loop={loop ? "" : undefined}
      className={`sv-today-shine pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] ${
        loop ? "p-[1.5px]" : "p-px"
      }`}
    />
  );
}

// Brillo del hover: una capa con el color de fondo, sin `filter` ni opacidad
// sobre la píldora (ver `pillSurface`).
function HoverSheen() {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 rounded-[inherit] bg-transparent transition-colors duration-200 group-hover:bg-white/[0.08] group-active:bg-white/20"
    />
  );
}

// Contador de historias sin ver: el rosa de la sección Social, con un aro fino
// para que se despegue del cristal sin dibujar un contorno.
//
// La cifra es un trazado, no texto: Chrome coloca el texto en píxel de
// dispositivo y nunca quedaba centrado a todas las escalas (ver countGlyphs).
// El número ya lo dice el `aria-label` del botón.
function Badge({ count, height = 20, paddingX, className = "" }) {
  if (!count) return null;
  const { width, scale, y, glyphs } = layoutCount(count, { height, paddingX });
  return (
    <span
      aria-hidden="true"
      style={{ width, height }}
      className={`block shrink-0 rounded-full bg-pink-500 text-white shadow-[0_2px_8px_-2px_rgba(236,72,153,0.7)] ${className}`}
    >
      <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} fill="currentColor" className="block">
        {glyphs.map((glyph, index) => (
          <path key={index} d={glyph.d} transform={`translate(${glyph.x} ${y}) scale(${scale})`} />
        ))}
      </svg>
    </span>
  );
}

// Caras «recortadas», como el AvatarStack «cutout» de Trakt: en vez de un aro
// del color del fondo (que sobre el cristal se ve como un círculo oscuro), cada
// cara recorta con una máscara el hueco donde se monta la siguiente.
const FACE_PX = 30;
const FACE_OVERLAP_PX = 10;
const FACE_GAP_PX = 2;
const FACE_CUTOUT_MASK = `radial-gradient(circle ${FACE_PX / 2 + FACE_GAP_PX}px at calc(100% + ${FACE_PX / 2 - FACE_OVERLAP_PX}px) 50%, transparent 98%, #000 100%)`;

function Faces({ users }) {
  useLanguage();
  return (
    <span className="flex items-center" style={{ gap: 0 }}>
      {users.map((user, index) => {
        const last = index === users.length - 1;
        return (
          <span
            key={user.id}
            className="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-zinc-600 to-zinc-800 text-xs font-bold text-white"
            style={{
              width: FACE_PX,
              height: FACE_PX,
              marginLeft: index ? -FACE_OVERLAP_PX : 0,
              WebkitMaskImage: last ? undefined : FACE_CUTOUT_MASK,
              maskImage: last ? undefined : FACE_CUTOUT_MASK,
            }}
          >
            <Avatar src={user.avatarUrl} name={displayName(user)} alt="" />
          </span>
        );
      })}
    </span>
  );
}

export default function TodayNavbarEntry({ account, variant = "desktop" }) {
  const entry = useTodayGroups(account?.id);
  if (!entry) return null;
  return <TodayPill entry={entry} variant={variant} onOpen={() => openStories(entry.groups, entry.start)} />;
}

function TodayPill({ entry, variant, onOpen }) {
  const { t } = useLanguage();
  const label = entry.unseen
    ? t(entry.unseen === 1 ? "Actividad: {n} historia sin ver" : "Actividad: {n} historias sin ver", { n: entry.unseen })
    : t("Actividad: historias de la gente que sigues");
  // El cristal de la casa (LIQUID_GLASS_BAR + capas ópticas), el mismo de las
  // flechas y los menús de cristal: relieve sin contorno dibujado.
  //
  // HOVER SIN `filter`. Antes era `hover:brightness-110`: un filtro sobre un
  // elemento con cristal dentro del navbar obligaba a recomponer sus capas, y
  // en algunos equipos el borde difuminado que el cristal del navbar deja
  // debajo de la barra (`.sv-topbar-glass-soft`) pasaba a desenfocar la parte
  // de arriba de la barra fijada de Social. Ahora se ilumina con una capa
  // propia (`HoverSheen`) que solo cambia su color de fondo.
  const pillSurface = `sv-activity-pill group ${LIQUID_GLASS_BAR}`;

  if (variant === "mobile") {
    return (
      <button
        type="button"
        onClick={onOpen}
        aria-haspopup="dialog"
        aria-label={label}
        // Diana mayor que el círculo (la barra lo encoge al compactarse).
        className={`relative grid h-10 w-10 shrink-0 cursor-pointer touch-manipulation place-items-center rounded-full text-white after:absolute after:-inset-1 after:content-[''] ${pillSurface}`}
      >
        <LiquidGlassOpticalLayers />
        <HoverSheen />
        {entry.unseen ? <Shine /> : null}
        {entry.posters.map((media, index) => (
          <span
            key={media.posterPath}
            className={`absolute h-5 w-3.5 overflow-hidden rounded-[3px] shadow-md ${
              entry.posters.length === 1
                ? ""
                : index === 0
                  ? "-translate-x-1.5 -rotate-[10deg]"
                  : "translate-x-1.5 rotate-[10deg]"
            }`}
          >
            <OptimizedImage src={tmdbImage(media.posterPath, "w92")} alt="" className="h-full w-full object-cover" />
          </span>
        ))}
        <Badge count={entry.unseen} height={18} paddingX={4} className="absolute -right-1.5 -top-1.5" />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={label}
      className={`relative inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-full text-sm text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/70 ${
        entry.faces.length ? "pl-[5px]" : "pl-3.5"
      } ${entry.unseen ? "pr-2.5" : "pr-3.5"} ${pillSurface}`}
    >
      <LiquidGlassOpticalLayers />
      <HoverSheen />
      {entry.unseen ? <Shine loop /> : null}
      {entry.faces.length ? (
        <span className="relative">
          <Faces users={entry.faces} />
        </span>
      ) : null}
      <span className="relative font-bold [text-shadow:0_1px_3px_rgba(0,0,0,0.6)]">{t("Actividad")}</span>
      <Badge count={entry.unseen} className="relative" />
    </button>
  );
}
