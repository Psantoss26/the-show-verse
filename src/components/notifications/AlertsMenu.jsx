"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createPortal } from "react-dom";
import useActionModalMotion from "@/hooks/useActionModalMotion";
import useHeldWhileOpen from "@/hooks/useHeldWhileOpen";
import useModalGuard from "@/hooks/useModalGuard";
import {
  Activity,
  Bell,
  BookmarkPlus,
  CheckCircle2,
  Eye,
  Heart,
  ImageOff,
  Layers,
  Loader2,
  MessageSquarePlus,
  MonitorPlay,
  Sparkles,
  Star,
  Trophy,
  UserPlus,
  Users,
  X as XIcon,
} from "lucide-react";
import OptimizedImage from "@/components/ui/OptimizedImage";
import Avatar from "@/components/ui/Avatar";
import { LIQUID_GLASS_PANEL } from "@/lib/ui/liquidGlass";
import { useTranslation } from "@/lib/i18n";
import {
  ALERTS_LOADED_EVENT,
  ALERTS_MENU_EVENT,
  ALERTS_REFRESH_EVENT,
  addDismissed,
  alertHref,
  alertsTimeline,
  alertsDismissedKey,
  alertsLastSeenKey,
  alertsUnreadKey,
  countUnread,
  episodeCode,
  alertPerson,
  normalizeAlerts,
  platformIcon,
  platformLabel,
  relativeTime,
  upcomingRelease,
} from "@/lib/notifications/alerts";
import {
  formatActivityRatingTarget,
  getActivityDetailsHref,
} from "@/lib/profile/activityRatingTarget";
import { profileTabHref } from "@/app/u/[username]/profileRoutes";
import { useAppPullToRefreshLock } from "@/lib/android/appBridge";
import { canScrollInDirection } from "@/lib/ui/touchScrollGuard";

// Icono y tono de cada acción: los MISMOS que la Actividad del perfil, para
// que una acción se reconozca igual en los dos sitios.

const ACTIONS = {
  watched: { Icon: Eye, tone: "text-emerald-400" },
  watchlist: { Icon: BookmarkPlus, tone: "text-sky-400", filled: true },
  favorite: { Icon: Heart, tone: "text-red-400", filled: true },
  rating: { Icon: Star, tone: "text-amber-400", filled: true },
};

// Novedades: lo que ha pasado solo (sincronización, cálculo de series y
// colecciones). Continuar viendo y Completadas usan el icono y el color de su
// sección en el menú de Perfil.
const EVENTS = {
  cw_added: { Icon: MonitorPlay, tone: "text-emerald-400" },
  auto_watched: { Icon: CheckCircle2, tone: "text-emerald-400" },
  season_completed: { Icon: Trophy, tone: "text-amber-400", filled: true },
  show_completed: { Icon: Trophy, tone: "text-amber-400", filled: true },
  collection_next: { Icon: Layers, tone: "text-purple-400" },
  new_follower: { Icon: UserPlus, tone: "text-sky-400" },
  list_invite: { Icon: Users, tone: "text-emerald-400" },
  list_accepted: { Icon: Users, tone: "text-emerald-400" },
};

// Sin volver a pedir las alertas más de una vez en este intervalo por foco o
// navegación. Abrir el desplegable siempre pide datos frescos.
const REFRESH_THROTTLE_MS = 30_000;

// La campana está montada dos veces (barra de escritorio y de móvil) y las dos
// cargan al entrar y al navegar: comparten la petición en curso en vez de pedir
// las alertas cada una (en desarrollo, con el doble efecto, eran 4 a la vez).
const alertsInFlight = new Map();
function fetchAlertsShared(accountId) {
  if (alertsInFlight.has(accountId)) return alertsInFlight.get(accountId);
  const request = fetch("/api/users/notifications", {
    credentials: "include",
    cache: "no-store",
  })
    .then(async (res) => ({ ok: res.ok, json: await res.json().catch(() => ({})) }))
    .finally(() => alertsInFlight.delete(accountId));
  alertsInFlight.set(accountId, request);
  return request;
}

function readStorage(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* sin almacenamiento: las alertas funcionan igual, solo no se recuerdan */
  }
}

// Mismas piezas que el desplegable de secciones de Perfil (Navbar): separador
// entre grupos, fila `rounded-xl px-3 py-2 text-sm` gris que se aclara al pasar
// por encima, e icono de 16px con el color de su sección.
function MenuDivider() {
  return <div className="my-2.5 h-px bg-white/5" />;
}

// Sombra casi imperceptible sobre fondo oscuro que mantiene el texto legible
// cuando la página de detrás es clara (el cristal es translúcido).
const READABLE = "[text-shadow:0_1px_2px_rgba(0,0,0,0.6)]";

function Title({ item }) {
  return <span className="font-bold text-white">{item.title || "Sin título"}</span>;
}

// Frase de cada alerta, con la misma construcción que la Actividad del perfil
// ("Has visto S01E02 de <título>"), en primera persona.
function AlertText({ kind, item }) {
  const code = episodeCode(item);
  if (kind === "reminder") {
    // "Puntúa la temporada 2 de", "Puntúa y reseña la película"… La reseña solo
    // llega de películas y series terminadas.
    if (!item.needsRating) return <>Escribe tu reseña de <Title item={item} /></>;
    const verb = item.needsReview ? "Puntúa y reseña" : "Puntúa";
    return <>{verb} {formatActivityRatingTarget(item)} <Title item={item} /></>;
  }
  if (kind === "event") {
    if (item.type === "cw_added") {
      const platform = platformLabel(item.platform);
      return (
        <>
          {code ? `${code.charAt(0).toUpperCase()}${code.slice(1)}` : ""}<Title item={item} /> se ha añadido a Continuar viendo
          {platform ? ` · ${platform}` : null}
        </>
      );
    }
    if (item.type === "auto_watched") {
      return <>Has terminado {code}<Title item={item} />: pasa de Continuar viendo a visto</>;
    }
    if (item.type === "season_completed") return <>Has completado la temporada {item.season} de <Title item={item} /></>;
    if (item.type === "show_completed") return <>Has completado la serie <Title item={item} /></>;
    if (item.type === "new_follower") {
      return <><span className="font-bold text-white">{alertPerson(item).name}</span> ha empezado a seguirte</>;
    }
    if (item.type === "list_invite" || item.type === "list_accepted") {
      return (
        <>
          <span className="font-bold text-white">{alertPerson(item).name}</span>
          {item.type === "list_invite" ? " te invita a colaborar en la lista " : " ya colabora en tu lista "}
          <span className="font-bold text-white">{item.list?.name}</span>
        </>
      );
    }
    if (item.type === "collection_next") {
      const upcoming = upcomingRelease(item.releaseDate);
      return (
        <>
          {item.afterTitle ? `Después de ${item.afterTitle}, ` : "Siguiente de la saga: "}
          sigue con <Title item={item} />
          {upcoming ? ` · se estrena el ${upcoming}` : null}
        </>
      );
    }
  }
  if (item.type === "rating") {
    return (
      <>
        Has puntuado {formatActivityRatingTarget(item)} <Title item={item} />
        {/* La nota se ve a la izquierda, en lugar del icono (como en Actividad). */}
        {typeof item.rating === "number" ? <span className="sr-only"> · {item.rating}/10</span> : null}
      </>
    );
  }
  if (item.type === "watchlist") return <>Has añadido <Title item={item} /> a Pendientes</>;
  if (item.type === "favorite") return <>Has añadido <Title item={item} /> a Favoritas</>;
  if (item.completedShow) return <>Has completado <Title item={item} /></>;
  return <>Has visto {code}<Title item={item} /></>;
}

function alertIcon(kind, item) {
  if (kind === "reminder") {
    return item.needsRating
      ? { Icon: Star, tone: "text-amber-400", filled: true }
      : { Icon: MessageSquarePlus, tone: "text-orange-400" };
  }
  if (kind === "event") return EVENTS[item.type] || { Icon: Sparkles, tone: "text-zinc-300" };
  return ACTIONS[item.type] || ACTIONS.watched;
}

// Fila con la misma forma que las del desplegable de secciones de Perfil,
// en orden cartel, icono y texto. `isNew` marca lo llegado desde la última apertura.
function AlertRow({ kind, item, isNew, onNavigate, onDismiss }) {
  const href = alertHref(item, getActivityDetailsHref);
  const { Icon, tone, filled } = alertIcon(kind, item);
  const person = kind === "event" ? alertPerson(item) : null;
  const src = item.posterPath ? `https://image.tmdb.org/t/p/w185${item.posterPath}` : null;
  // Con plataforma conocida, su logotipo SUSTITUYE al icono de la alerta en el
  // hueco de la izquierda (no se enseñan los dos, ni el logotipo aparte).
  const platformSrc = kind === "event" && item.platform ? platformIcon(item.platform) : null;
  const platformName = platformSrc ? platformLabel(item.platform) : null;
  const body = (
    <>
      <span className="h-16 w-11 shrink-0 overflow-hidden rounded-lg">
        {person ? (
          // Seguidor o colaborador: su avatar redondo, centrado en el hueco del cartel.
          <span className="flex h-full w-full items-center justify-center">
            <span className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full bg-zinc-800 text-sm font-black text-zinc-200">
              <Avatar src={person.avatarUrl} name={person.name} alt="" width={44} height={44} loading="lazy" />
            </span>
          </span>
        ) : src ? (
          <OptimizedImage src={src} alt="" width={44} height={64} className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-zinc-600">
            <ImageOff className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        )}
      </span>
      {/* Hueco fijo de 32px para que el texto de todas las filas quede alineado. */}
      {platformSrc ? (
        <OptimizedImage
          src={platformSrc}
          alt=""
          title={platformName || undefined}
          width={32}
          height={32}
          className="h-8 w-8 shrink-0 rounded-lg object-contain"
          loading="lazy"
        />
      ) : kind === "action" && item.type === "rating" && typeof item.rating === "number" ? (
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center text-xl font-black leading-none tabular-nums ${tone}`} aria-hidden="true">
          {item.rating}
        </span>
      ) : (
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center ${tone}`} aria-hidden="true">
          <Icon className={`h-5 w-5 ${filled ? "fill-current" : ""}`} />
        </span>
      )}
      <span className={`min-w-0 flex-1 ${READABLE}`}>
        <span className="line-clamp-2 leading-snug">
          <AlertText kind={kind} item={item} />
        </span>
        <span className="mt-1 flex items-center gap-1.5 text-xs text-zinc-400">
          {isNew ? <span className="h-1.5 w-1.5 rounded-full bg-red-500" aria-label="Nueva" /> : null}
          <time dateTime={item.createdAt}>{relativeTime(item.createdAt)}</time>
        </span>
      </span>
    </>
  );
  const rowClass = "flex min-w-0 flex-1 items-center gap-3.5 px-3 py-2.5";

  return (
    <li className="flex items-center rounded-xl text-sm text-zinc-300 transition-colors hover:bg-white/5 hover:text-white">
      {href ? (
        <Link
          href={href}
          prefetch={false}
          role="menuitem"
          onClick={onNavigate}
          className={`${rowClass} rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70`}
        >
          {body}
        </Link>
      ) : (
        <div className={rowClass}>{body}</div>
      )}
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={`Descartar recordatorio: ${item.title || "sin título"}`}
          className="mr-2 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        >
          <XIcon className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      ) : null}
    </li>
  );
}

// Clases del botón de la campana. Las comparten el botón real y el marcador de
// arranque (AlertsMenuBoot), para que el relevo entre los dos no se note.
function alertsButtonClass({ variant }) {
  return variant === "mobile"
    ? "relative grid h-11 w-11 place-items-center rounded-full text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] transition-transform duration-200 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/80"
    : "relative grid h-10 w-10 place-items-center rounded-full text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70";
}

// CONTADOR DE ALERTAS SIN LEER, anclado a la esquina superior derecha de la
// campana (no a la del botón): su borde izquierdo nace 1 px a la derecha del
// centro del icono y crece hacia la derecha con más cifras, así que la campana
// queda casi entera a la vista. Antes iba en la esquina del botón y tapaba
// media campana; con dos cifras crecía hacia la izquierda, encima de ella.
// - Cifra real hasta 99 y luego «99+» (antes «9+» desde 10: con 12 o 150 decía
//   lo mismo).
// - 11 px en negrita 700, el único peso grueso de PT Sans: el `font-black`
//   (900) de antes no existe en la fuente y Chrome lo sintetizaba, más borroso.
// - La campana lleva un hueco recortado con máscara alrededor del extremo
//   izquierdo del contador (como las caras de Actividad): se despegan sin
//   dibujar un aro de color, que sobre el cristal se ve como un círculo oscuro.
const BELL_PX = 24;
const BADGE_PX = 18;
const BADGE_LEFT_PX = BELL_PX / 2 + 1;
const BADGE_TOP_PX = -8;
const BADGE_GAP_PX = 1.5;
const BELL_CUTOUT_MASK = `radial-gradient(circle ${BADGE_PX / 2 + BADGE_GAP_PX}px at ${BADGE_LEFT_PX + BADGE_PX / 2}px ${BADGE_TOP_PX + BADGE_PX / 2}px, transparent 96%, #000 100%)`;

export function formatUnreadCount(count) {
  return count > 99 ? "99+" : String(count);
}

function UnreadBadge({ count }) {
  return (
    <span
      aria-hidden="true"
      className="absolute grid place-items-center rounded-full bg-red-500 px-[5px] text-[11px] font-bold leading-none tabular-nums tracking-[-0.01em] text-white shadow-[0_1px_4px_rgba(0,0,0,0.45)]"
      style={{ left: BADGE_LEFT_PX, top: BADGE_TOP_PX, height: BADGE_PX, minWidth: BADGE_PX }}
    >
      {formatUnreadCount(count)}
    </span>
  );
}

// Campana del botón. En la barra móvil va dentro de `.sv-topbar-icon` (un
// envoltorio HTML, no el <svg>: ver globals.css) para recuperar tamaño al
// compactarse sincronizada con el grupo. El contador va en el mismo envoltorio
// para que la contra-escala no descoloque el hueco recortado de la campana.
function AlertsBellIcon({ variant, unread = 0 }) {
  const mask = unread > 0 ? { WebkitMaskImage: BELL_CUTOUT_MASK, maskImage: BELL_CUTOUT_MASK } : undefined;
  return (
    <span className={`relative ${variant === "mobile" ? "sv-topbar-icon" : "grid"}`}>
      <Bell
        className="h-6 w-6"
        strokeWidth={variant === "mobile" ? 2.2 : 2}
        style={mask}
        aria-hidden="true"
      />
      {unread > 0 ? <UnreadBadge count={unread} /> : null}
    </span>
  );
}

/**
 * La campana YA PINTADA EN EL PRIMER FOTOGRAMA, mientras la sesión arranca.
 *
 * El botón real depende de la cuenta, que no existe hasta que AuthContext
 * hidrata: sin esto, la campana aparecía unas décimas después que Buscar y el
 * perfil. Este marcador es idéntico y sale con el HTML del servidor; solo se
 * muestra si el dispositivo tiene una sesión guardada (`html[data-avatar-boot]`,
 * que marca AvatarBootScript antes de hidratar, igual que el avatar), porque
 * sin sesión ahí no habrá campana.
 */
export function AlertsMenuBoot({ variant = "desktop", heroNavMode = false }) {
  return (
    <div className="alerts-boot relative" aria-hidden="true" data-nav-tap="alerts">
      <span className={alertsButtonClass({ variant, heroNavMode })}>
        <AlertsBellIcon variant={variant} />
      </span>
    </div>
  );
}

/**
 * Botón de alertas del navbar con su desplegable. Mismo cristal, radio y
 * mecánica de portal que los desplegables de búsqueda y de perfil.
 *
 * `variant` solo cambia el tamaño del botón para que case con los controles
 * de cada barra (escritorio: 40px como Buscar; móvil: 44px como Menú).
 */
export default function AlertsMenu({
  account,
  variant = "desktop",
  heroNavMode = false,
  alignRef = null,
}) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const accountId = account?.id || null;
  const panelId = useId();

  const [open, setOpen] = useState(false);
  const [alerts, setAlerts] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [lastSeenAt, setLastSeenAt] = useState(null);
  // Último contador conocido: el globo sale con la campana, sin esperar a que
  // termine la petición de alertas.
  const [cachedUnread, setCachedUnread] = useState(0);
  // Última apertura ANTERIOR a la actual: marca qué filas son nuevas mientras el
  // panel está abierto, aunque abrirlo ya las haya dado por leídas.
  const [seenBeforeOpen, setSeenBeforeOpen] = useState(null);
  const [position, setPosition] = useState(null);
  const [portalReady, setPortalReady] = useState(false);

  const wrapperRef = useRef(null);
  const buttonRef = useRef(null);
  // ENTRADA Y SALIDA del desplegable: la misma que los modales de los botones
  // de acción de las fichas (useActionModalMotion). Nace de la campana, crece
  // hasta su sitio y al cerrar vuelve a ella. Solo transform + opacity en el
  // PROPIO panel: la opacidad en un ANCESTRO del cristal lo aplanaría. Al
  // cerrar, `position` vuelve a null: la salida usa la última que tuvo.
  const panelMotion = useActionModalMotion(open && position != null, { anchor: "below" });
  const panelRef = panelMotion.panelRef;
  const shownPosition = useHeldWhileOpen({ position }, open).position;
  const lastFetchAtRef = useRef(0);
  const requestRef = useRef(0);

  useEffect(() => setPortalReady(true), []);

  useEffect(() => {
    if (!accountId) return;
    // Primera vez en este navegador: se parte de AHORA. Si no, todo el historial
    // previo de la cuenta aparecería de golpe como "nuevo".
    let seen = readStorage(alertsLastSeenKey(accountId), null);
    if (!seen) {
      seen = new Date().toISOString();
      writeStorage(alertsLastSeenKey(accountId), seen);
    }
    setLastSeenAt(seen);
    setCachedUnread(Number(readStorage(alertsUnreadKey(accountId), 0)) || 0);
  }, [accountId]);

  const load = useCallback(async () => {
    if (!accountId) return;
    const request = ++requestRef.current;
    lastFetchAtRef.current = Date.now();
    setLoading(true);
    try {
      const { ok, json } = await fetchAlertsShared(accountId);
      if (request !== requestRef.current) return;
      if (!ok) {
        // Un fallo conserva lo que ya hubiera en vez de vaciar el panel.
        setError("No se pudieron cargar las alertas.");
        return;
      }
      const dismissed = new Set(readStorage(alertsDismissedKey(accountId), []));
      const next = normalizeAlerts(json, dismissed);
      setAlerts(next);
      setError("");
      // Las ventanas emergentes (InAppNotifications) enseñan lo que acaba de llegar.
      window.dispatchEvent(new CustomEvent(ALERTS_LOADED_EVENT, { detail: { accountId, alerts: next } }));
    } catch {
      if (request === requestRef.current) setError("No se pudieron cargar las alertas.");
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, [accountId]);

  // Refresco discreto: al entrar, al navegar y al volver a la pestaña (con
  // límite de frecuencia). Así el aviso de un visto automático llega aunque
  // la reproducción haya ocurrido en otro dispositivo.
  const refreshIfStale = useCallback(() => {
    if (Date.now() - lastFetchAtRef.current >= REFRESH_THROTTLE_MS) load();
  }, [load]);

  useEffect(() => {
    if (!accountId) {
      setAlerts(null);
      return;
    }
    load();
  }, [accountId, load]);

  useEffect(() => {
    refreshIfStale();
    setOpen(false);
  }, [pathname, refreshIfStale]);

  // Petición de refresco inmediato (llega un push, o el sondeo de las ventanas
  // emergentes). La campana está montada dos veces (barra de escritorio y de
  // móvil): responde solo la que se ve, para no pedir las alertas dos veces.
  useEffect(() => {
    const onRefresh = () => {
      if (wrapperRef.current?.getClientRects().length) load();
    };
    window.addEventListener(ALERTS_REFRESH_EVENT, onRefresh);
    return () => window.removeEventListener(ALERTS_REFRESH_EVENT, onRefresh);
  }, [load]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshIfStale();
    };
    window.addEventListener("focus", refreshIfStale);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", refreshIfStale);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refreshIfStale]);

  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    const now = new Date().toISOString();
    setSeenBeforeOpen(lastSeenAt);
    setLastSeenAt(now);
    if (accountId) writeStorage(alertsLastSeenKey(accountId), now);
    setOpen(true);
    load();
  };

  const close = useCallback(() => setOpen(false), []);

  // Atrás (gesto de Android, botón de la APK) cierra el desplegable y no cambia
  // de página, igual que los modales de la ficha; el panel sigue al dedo
  // (useActionModalMotion lo marca para modalBackGesture).
  useModalGuard({
    open,
    onClose: close,
    closeOnBack: true,
    closeOnEsc: false,
    lockScroll: false,
  });

  // Con el desplegable abierto se ocultan las ventanas emergentes
  // (InAppNotifications); al cerrarlo (o desmontarse abierto) vuelven a entrar.
  useEffect(() => {
    if (!open) return undefined;
    const announce = (value) =>
      window.dispatchEvent(new CustomEvent(ALERTS_MENU_EVENT, { detail: { open: value } }));
    announce(true);
    return () => announce(false);
  }, [open]);

  // Cierre al pulsar fuera y con Escape, como el desplegable de Perfil. El panel
  // va por portal, así que se comprueban los dos refs.
  useEffect(() => {
    if (!open) return undefined;
    const outside = (event) => {
      if (wrapperRef.current?.contains(event.target)) return;
      if (panelRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    const escape = (event) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open, panelRef]);

  // GESTOS TÁCTILES DENTRO DEL PANEL: son del panel, nunca de la página.
  //
  // En móvil y tablet, arrastrar hacia abajo sobre el desplegable (con la lista
  // arriba del todo, o sobre algo que no se desplaza) se encadenaba a la página
  // y disparaba el «tirar para actualizar»: se recargaba la web en vez de
  // desplazar las alertas. Dos frentes:
  //   - Navegador: un `touchmove` dentro del panel solo sigue si hay algo en el
  //     panel que pueda desplazarse en esa dirección (mismo criterio que la
  //     guardia de los modales, `touchScrollGuard`); si no, se cancela.
  //   - App de Android: su "deslizar para recargar" es nativo y no ve el scroll
  //     del panel, así que se le pide que lo desactive mientras esté abierto.
  const panelReady = open && position != null;
  useAppPullToRefreshLock(open);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panelReady || !panel) return undefined;
    let last = null;
    const onStart = (event) => {
      const touch = event.touches[0];
      last = event.touches.length === 1 && touch ? { x: touch.clientX, y: touch.clientY } : null;
    };
    const onMove = (event) => {
      if (event.touches.length !== 1 || !last || !event.cancelable) return;
      const touch = event.touches[0];
      const dx = touch.clientX - last.x;
      const dy = touch.clientY - last.y;
      last = { x: touch.clientX, y: touch.clientY };
      if (!dx && !dy) return;
      for (let el = event.target instanceof Element ? event.target : null; el; el = el.parentElement) {
        if (canScrollInDirection(el, dx, dy, window.getComputedStyle(el))) return;
        if (el === panel) break;
      }
      event.preventDefault();
    };
    panel.addEventListener("touchstart", onStart, { passive: true });
    // `passive: false`: sin eso `preventDefault()` se ignora.
    panel.addEventListener("touchmove", onMove, { passive: false });
    return () => {
      panel.removeEventListener("touchstart", onStart);
      panel.removeEventListener("touchmove", onMove);
    };
  }, [panelReady, panelRef]);

  // Posición: bajo la barra (con el mismo aire que el menú de Perfil) y con el
  // borde derecho alineado al ancla de perfil o al botón, sin salirse de la pantalla.
  useLayoutEffect(() => {
    if (!open || !wrapperRef.current) {
      setPosition(null);
      return undefined;
    }
    let frameId = 0;
    const update = () => {
      frameId = 0;
      const rect = wrapperRef.current?.getBoundingClientRect();
      if (!rect) return;
      const alignEl = alignRef?.current || wrapperRef.current;
      const alignRect = alignEl?.getBoundingClientRect() || rect;
      const padding = 16;
      const width = Math.min(420, window.innerWidth - padding * 2);
      const rightAnchor = alignRect.right;
      const left = Math.min(
        window.innerWidth - width - padding,
        Math.max(padding, rightAnchor - width),
      );
      // Mismo aire respecto a la barra que el desplegable de Perfil.
      const top = (alignRect || rect).bottom + 20;
      // MÓVIL: el panel baja hasta la barra inferior, con el mismo aire que
      // deja arriba respecto a la superior en vez de cortarse a una altura
      // fija. Se mide la barra real (cambia de alto en tablet y respeta la
      // zona segura); si no está, se llega al borde de la pantalla.
      let maxHeight;
      if (variant === "mobile") {
        const bottomNav = document.querySelector("nav.sv-navbar-bottom-shift");
        const navRect = bottomNav?.getBoundingClientRect();
        const floor =
          navRect && navRect.height > 0
            ? Math.min(navRect.top, window.innerHeight)
            : window.innerHeight - padding;
        maxHeight = Math.max(160, Math.round(floor - 12 - top));
      }
      // Origen de la animación: el centro de la campana, en coordenadas del panel.
      const bellRect = buttonRef.current?.getBoundingClientRect() || rect;
      const originX = Math.round(bellRect.left + bellRect.width / 2 - left);
      const transformOrigin = `${originX}px ${Math.round(bellRect.bottom - top)}px`;
      const next = { top, left, width, maxHeight, transformOrigin };
      setPosition((current) =>
        current &&
        current.top === top &&
        current.left === left &&
        current.width === width &&
        current.maxHeight === maxHeight &&
        current.transformOrigin === transformOrigin
          ? current
          : next,
      );
    };
    const schedule = () => {
      if (!frameId) frameId = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
    };
  }, [open, alignRef, variant]);

  const computedUnread = alerts && lastSeenAt ? countUnread(alerts, lastSeenAt) : null;
  useEffect(() => {
    if (!accountId || computedUnread == null) return;
    writeStorage(alertsUnreadKey(accountId), computedUnread);
  }, [accountId, computedUnread]);

  const dismiss = (id) => {
    if (!accountId) return;
    const next = addDismissed(readStorage(alertsDismissedKey(accountId), []), id);
    writeStorage(alertsDismissedKey(accountId), next);
    setAlerts((current) =>
      current ? { ...current, reminders: current.reminders.filter((item) => item.id !== id) } : current,
    );
  };

  if (!accountId) return null;

  const unread = alerts ? countUnread(alerts, lastSeenAt) : open ? 0 : cachedUnread;
  const isNew = (item) =>
    new Date(item.createdAt).getTime() > new Date(seenBeforeOpen || 0).getTime();
  const total = alerts
    ? alerts.reminders.length + alerts.events.length + alerts.actions.length
    : 0;
  const label = t("nav_alerts", "Alertas");
  const activityHref = account?.username ? profileTabHref(account.username, "activity") : null;

  const buttonClass = alertsButtonClass({ variant, open, heroNavMode });

  return (
    <div ref={wrapperRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        data-nav-tap="alerts"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-haspopup="menu"
        aria-label={unread > 0 ? `${label} (${unread} nuevas)` : label}
        title={label}
        className={buttonClass}
      >
        <AlertsBellIcon variant={variant} unread={unread} />
      </button>

      {portalReady &&
        createPortal(
          panelMotion.present && shownPosition ? (
              <div
                ref={panelRef}
                id={panelId}
                role="menu"
                aria-label={label}
                // La animación escala desde el centro del panel (la geometría
                // de useActionModalMotion lo da por hecho): sin el
                // transform-origin en la campana que calcula la posición.
                style={{ ...shownPosition, transformOrigin: "50% 50%" }}
                // MISMO CRISTAL, FORMA Y RELLENO que el desplegable de secciones
                // de Perfil (Navbar): LIQUID_GLASS_PANEL, rounded-2xl y p-2.
                className={`fixed z-[99999] flex flex-col overflow-hidden rounded-2xl p-2 text-white ${LIQUID_GLASS_PANEL}${
                  panelMotion.closing ? " pointer-events-none" : ""
                }`}
              >
                <div className="flex min-h-0 flex-col">
                  <div
                    className={`min-h-0 overflow-y-auto overscroll-contain no-scrollbar ${
                      variant === "mobile" ? "" : "max-h-[65vh]"
                    }`}
                  >
                    {!alerts ? (
                      <div className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-zinc-300 ${READABLE}`}>
                        {loading ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-zinc-400" aria-hidden="true" />
                        ) : (
                          <Bell className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
                        )}
                        <span>{error || "Cargando alertas…"}</span>
                      </div>
                    ) : total === 0 ? (
                      <div className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-zinc-300 ${READABLE}`}>
                        <Bell className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
                        <span>{error || "No tienes alertas."}</span>
                      </div>
                    ) : (
                      // UNA sola lista por fecha: lo más reciente, sea del tipo que
                      // sea, siempre arriba. Cada fila conserva su icono y texto.
                      <ul role="group" aria-label={label} className="space-y-1">
                        {alertsTimeline(alerts).map(({ kind, item }) => (
                          <AlertRow
                            key={item.id}
                            kind={kind}
                            item={item}
                            isNew={isNew(item)}
                            onNavigate={close}
                            onDismiss={kind === "reminder" ? () => dismiss(item.id) : undefined}
                          />
                        ))}
                      </ul>
                    )}
                  </div>

                  {activityHref ? (
                    <>
                      <MenuDivider />
                      <Link
                        href={activityHref}
                        prefetch={false}
                        role="menuitem"
                        onClick={close}
                        className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-zinc-300 transition-colors hover:bg-white/5 hover:text-white"
                      >
                        <Activity className="h-4 w-4 shrink-0 text-emerald-400" />
                        <span className={`truncate ${READABLE}`}>Ver toda tu actividad</span>
                      </Link>
                    </>
                  ) : null}
                </div>
              </div>
            ) : null,
          document.body,
        )}
    </div>
  );
}
