"use client";

// /src/components/dashboard/DetailModalProvider.jsx
// Contexto + provider de la "ficha rápida estilo Netflix".
// Expone `useDetailModal()` -> { openDetailModal, closeDetailModal }.
//
// Sincroniza la URL con la History API (SIN navegación de Next.js, para no
// re-renderizar la página): al abrir se hace `pushState` con `?preview=<token>`,
// de modo que el enlace es compartible / deep-linkable.
//
// NAVEGACIÓN EN PILA (stack): permite profundizar de una ficha a otra (p. ej. de
// una serie a un episodio suyo) apilando niveles. Cada `pushState` es un nivel:
//   - Abrir desde cerrado / desde una página  -> primer nivel (pushState).
//   - `openDetailModal(item, { drill:true })`  -> APILA un nivel encima (pushState);
//     Atrás del navegador vuelve al nivel anterior (p. ej. a la serie).
//   - `openDetailModal(item)` con ficha abierta -> REEMPLAZA el nivel actual
//     (replaceState); es el "cambio de título" al mismo nivel (fundido cruzado).
//   - Atrás (popstate) hace POP de un nivel; al vaciarse, se cierra.
//   - Cerrar por UI (X/Esc) deshace de golpe las entradas que empujamos
//     (`history.go(-owned)`), ignorando el popstate resultante con un guard.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AnimatePresence } from "framer-motion";
import { SHEET_ENTER, SHEET_EXIT } from "@/lib/ui/sectionSheetMotion";
import {
  flipDrawerContent,
  stopDrawerContentFlip,
  shiftWithPanel,
  syncTransitionsWithPanel,
} from "@/lib/ui/drawerContentFlip";

import { useRouter } from "@/lib/offline/useOfflineRouter";
import { isServerReachable } from "@/lib/offline/client";

import { getMediaTypeForItem } from "@/lib/dashboard/media";
import { dashboardDetailHref } from "@/lib/dashboard/detailHref";
import SubrouteDetailsPanel from "@/components/dashboard/SubrouteDetailsPanel";
import { detailPreviewFromHref, panelDetailsHref } from "@/lib/navigation/detailPreview";
import { createSubrouteLinkIntent } from "@/lib/navigation/subroutePrefetch";
import {
  clearUserDetailsSequence,
  saveUserDetailsSequence,
} from "@/lib/navigation/userDetailsSequence";
import DetailModal from "@/components/dashboard/DetailModal";
import { useAuth } from "@/context/AuthContext";
import { readDetailOpen, withDetailOpen } from "@/lib/ui/detailOpenPreferences";
import useModalGuard from "@/hooks/useModalGuard";
import { useIsMobile, useMediaQuery } from "@/lib/hooks/useMediaQuery";
import { isInsidePageModal } from "@/lib/ui/pageModal";
import { setForeignBackLayer, wasModalHistoryPop } from "@/lib/navigation/modalBackEntry";
import { DETAIL_PANEL_OPEN_EVENT } from "@/lib/ui/detailPanelEvent";

const DetailModalContext = createContext({
  openDetailModal: null,
  closeDetailModal: () => {},
});

export function useDetailModal() {
  return useContext(DetailModalContext);
}

// ANCHO QUE EL DRAWER DERECHO OCUPA EN PANTALLA, publicado como variable CSS
// en una regla propia para las piezas del navbar que la leen.
//
// Es la única forma de que lo sepa el NAVBAR. La barra vive en el layout raíz,
// por ENCIMA de este provider —que monta cada página por su cuenta—, así que no
// hay contexto que pueda llegar hasta ella. Y aunque lo hubiera, no interesa:
// durante el arrastre del tirador esto cambia en cada fotograma, y una variable
// CSS se escribe en el mismo frame que el panel, sin re-renderizar la barra ni
// una sola vez.
//
// Ausente (no 0) cuando no hay drawer: así cada consumidor decide su propio
// valor por defecto con `var(--x, 0px)` y nadie tiene que limpiar nada.
const DRAWER_INSET_VAR = "--sv-detail-drawer-inset";

// Último valor publicado. Durante el arrastre esto se llama en CADA fotograma y
// el tirador devuelve fracciones de píxel: sin este filtro se reescribía una
// propiedad personalizada de <html> sesenta veces por segundo para, la mitad de
// las veces, dejar el mismo píxel. Cada escritura invalida el estilo de todo lo
// que dependa de la variable.
let publishedDrawerInset = null;

// NUNCA EN <html>.
//
// Cambiar CUALQUIER cosa del `style` de la raíz —aunque sea una variable que
// nadie lee— recalcula el estilo de TODO el documento, porque las propiedades
// personalizadas se heredan. Medido en la APK de la tablet (SM-X920) con
// Favoritos abierto (~14.000 elementos): ~115 ms por escritura, y al abrir y al
// cerrar el panel caía en el fotograma del toque. La variable solo la leen tres
// piezas del navbar, así que vive en una regla CSS propia con su selector
// (`drawerInsetRule`): cambiarla recalcula esas piezas, ~5 ms. La regla
// alcanza también a las piezas que se monten después.
//
// ARRASTRANDO se escribe directamente en esas piezas —el mismo valor, en el
// propio elemento que la consume, ~1 ms por fotograma—, y en la regla una sola
// vez al soltar.
const DRAWER_INSET_CONSUMERS =
  ".sv-navbar-right-shift, .sv-navbar-bottom-shift, .sv-navbar-touch-shift";
let dragInsetTargets = null;
let insetRule = null;

function drawerInsetRule() {
  if (insetRule?.parentStyleSheet?.ownerNode?.isConnected) return insetRule;
  const style = document.createElement("style");
  style.setAttribute("data-sv-drawer-inset", "");
  style.textContent = `${DRAWER_INSET_CONSUMERS} {}`;
  document.head.append(style);
  insetRule = style.sheet.cssRules[0];
  return insetRule;
}

// Con un panel lateral abierto la píldora de scroll de la página se oculta. Va en
// una segunda regla de la misma hoja, por el mismo motivo: solo recalcula la
// píldora. Al cerrar vuelve cuando el panel ya ha salido, para no pintarse
// encima mientras se desliza.
let scrollbarTimer = 0;

function setDrawerScrollbarHidden(hidden) {
  window.clearTimeout(scrollbarTimer);
  const { parentStyleSheet: sheet } = drawerInsetRule();
  if (!sheet.cssRules[1]) sheet.insertRule(".sv-page-scrollbar {}", 1);
  const { style } = sheet.cssRules[1];
  if (hidden) style.setProperty("display", "none", "important");
  else scrollbarTimer = window.setTimeout(() => style.removeProperty("display"), SHEET_EXIT.duration);
}

// Propiedades con las que esas piezas siguen el hueco (ver globals.css).
const DRAWER_INSET_TRANSITIONS = ["transform"];

// AL ABRIR O CERRAR el navbar se aparta (o vuelve) con el reloj del panel, no
// con la transición de 320 ms de su CSS: al cerrar volvía a su sitio antes de
// que el panel terminara de salir, y la página —que sí lo sigue— iba detrás.
function syncDrawerInsetWithPanel(opening) {
  syncTransitionsWithPanel(
    Array.from(document.querySelectorAll(DRAWER_INSET_CONSUMERS)),
    DRAWER_INSET_TRANSITIONS,
    opening ? SHEET_ENTER : SHEET_EXIT,
  );
}

// La barra táctil no transiciona su margen: salta a su sitio y sus grupos viajan
// (ver `shiftWithPanel`). El recorrido repite el tope de `.sv-navbar-touch-shift`
// en globals.css; calcularlo evita forzar el diseño para leerlo.
function shiftTouchBarWithPanel(inset, opening) {
  const margin = Math.min(inset, Math.max(0, window.innerWidth - 256));
  const pieces = [];
  for (const row of document.querySelectorAll(".sv-navbar-touch-shift")) {
    pieces.push(
      { el: row.querySelector(".sv-topbar-end"), share: 1 },
      { el: row.querySelector(".sv-topbar-logo"), share: 0.5, rest: ["-50%", "-50%"] },
    );
  }
  shiftWithPanel(pieces, opening ? margin : -margin, opening ? SHEET_ENTER : SHEET_EXIT);
}

function isDrawerResizing() {
  return document.documentElement.hasAttribute("data-sv-drawer-resizing");
}

function releaseDragInsetTargets() {
  if (!dragInsetTargets) return;
  for (const el of dragInsetTargets) el.style.removeProperty(DRAWER_INSET_VAR);
  dragInsetTargets = null;
}

function publishDrawerInset(width) {
  if (typeof document === "undefined") return;
  if (width == null) {
    releaseDragInsetTargets();
    if (publishedDrawerInset === null) return;
    const previous = publishedDrawerInset;
    publishedDrawerInset = null;
    drawerInsetRule().style.removeProperty(DRAWER_INSET_VAR);
    setDrawerScrollbarHidden(false);
    syncDrawerInsetWithPanel(false);
    shiftTouchBarWithPanel(previous, false);
    return;
  }
  const next = Math.max(0, Math.round(width));
  const value = `${next}px`;

  if (isDrawerResizing()) {
    // Se buscan una vez por gesto: el navbar no se monta ni desmonta mientras.
    if (!dragInsetTargets) {
      dragInsetTargets = Array.from(
        document.querySelectorAll(DRAWER_INSET_CONSUMERS),
      );
    }
    for (const el of dragInsetTargets) el.style.setProperty(DRAWER_INSET_VAR, value);
    return;
  }

  // Fin del gesto (o cambio fuera de él): el valor vuelve a vivir en la regla y
  // las copias locales se retiran para que no se queden desfasadas.
  releaseDragInsetTargets();
  if (next === publishedDrawerInset) return;
  const opening = publishedDrawerInset === null;
  publishedDrawerInset = next;
  drawerInsetRule().style.setProperty(DRAWER_INSET_VAR, value);
  if (opening) {
    setDrawerScrollbarHidden(true);
    syncDrawerInsetWithPanel(true);
    shiftTouchBarWithPanel(next, true);
  }
}

// REORGANIZACIÓN DE LA PÁGINA AL CAMBIAR EL MARGEN SIN MOVIMIENTO (cambio de
// vista o de ancho con el panel ya abierto).
//
// Mientras el margen cambia, las transiciones CSS de cada tarjeta se apagan
// (ver `[data-sv-drawer-reflow]` en globals.css): con ellas, cada tarjeta
// animaba por su cuenta su salto de tamaño y posición y la rejilla "daba
// tumbos" hasta asentarse. La marca dura lo que dure el movimiento.
//
// AL ABRIR Y AL CERRAR NO SE PONE. Es un atributo en <html> con una regla para
// todos los descendientes de la página: ponerlo y quitarlo recalculaba el
// documento entero dos veces (~115 ms cada una en la APK de la tablet), una en
// el toque y otra justo al acabar de entrar el panel. Medido en Favoritos,
// Pendientes e Historial, en ese tramo solo se disparaban dos transiciones, y
// las dos las cambia JS después de que el panel cambie el tamaño de la página:
// el zoom en reposo de las tarjetas (HoverExpandCard) y el relleno del
// buscador de la barra (usePageToolbarSearchFit). Ahora cada una salta a su
// valor nuevo sin transición (`skipTransitionOnce`).
const DRAWER_REFLOW_ATTR = "data-sv-drawer-reflow";
const DRAWER_REFLOW_MS = 360;
let drawerReflowTimer = 0;

function markDrawerReflow(ms = DRAWER_REFLOW_MS) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.setAttribute(DRAWER_REFLOW_ATTR, "");
  window.clearTimeout(drawerReflowTimer);
  drawerReflowTimer = window.setTimeout(() => {
    root.removeAttribute(DRAWER_REFLOW_ATTR);
  }, ms);
}

// EL CONTENIDO SE MUEVE CON EL PANEL.
//
// Al abrir o cerrar el drawer acoplado el margen cambia UNA vez (la rejilla se
// coloca en su sitio definitivo) y cada pieza visible viaja con `transform`
// desde donde estaba hasta donde queda, con la duración, la curva y el
// `startTime` de la entrada/salida del panel (ver `flipDrawerContent`).
//
// Antes el margen se ponía o quitaba entero en el primer fotograma: al cerrar,
// la página recuperaba su ancho con el panel aún encima. Luego se animó el
// propio `margin-right`, y la rejilla se reorganizaba en cada fotograma: las
// tarjetas cambiaban de tamaño a saltos y el contenido parpadeaba.
//
// `alongside`: otra escritura que debe caer en el MISMO recálculo que el margen
// (el hueco del navbar). Lo que se escriba antes de que el FLIP tome sus
// primeras medidas lo paga esa medición, y lo que se escriba después, la
// segunda; escrito dentro de `mutate`, una sola.
function applyContentMargin(el, value, motion = null, alongside = null) {
  if (!el) {
    alongside?.();
    return;
  }
  // Mismo valor (el panel vuelve a informar de su ancho mientras entra): no se
  // toca, y el movimiento en curso sigue.
  if (el.style.marginRight === value) {
    alongside?.();
    return;
  }
  if (!motion) {
    alongside?.();
    stopDrawerContentFlip();
    el.style.marginRight = value;
    // El arrastre del tirador ya tiene su propio modo (`data-sv-drawer-resizing`).
    if (!isDrawerResizing()) markDrawerReflow();
    return;
  }
  flipDrawerContent(el, () => {
    alongside?.();
    el.style.marginRight = value;
  }, motion);
}

const DRAWER_VIEW_STORAGE_KEY = "showverse:detailModalView";
const CONTENT_VIEW_STORAGE_KEY = "showverse:detailModalContentView";
// Los DASHBOARDS (Inicio, Películas, Series) guardan sus preferencias aparte: que
// acoples el panel en Inicio no debe cambiar cómo se abre en Favoritos, ni al
// revés. Solo ellos pueden además elegir entre modal centrado y lateral.
const DASHBOARD_STORAGE_PREFIX = "showverse:dashboard:";
const DASHBOARD_PLACEMENT_STORAGE_KEY = "showverse:dashboard:detailModalPlacement";
const USER_PAGES_PLACEMENT_STORAGE_KEY = "showverse:detailModalPlacement";
const PREVIEW_PARAM = "preview";
const PREVIEW_RE = /^(movie|tv)-(\d+)$/;
const SEASON_RE = /^season-(\d+)-(\d+)$/;
const EPISODE_RE = /^ep-(\d+)-(\d+)-(\d+)$/;
const PERSON_RE = /^person-(\d+)$/;

// Identidad de un item para la URL `?preview=` y para el `key` del modal (cada
// nivel debe tener su propio key para que AnimatePresence anime el cambio).
function previewToken(item) {
  if (!item) return "";
  if (item.media_type === "person") return `person-${item.id}`;
  if (item.media_type === "season") return `season-${item.showId ?? item.id}-${item.seasonNumber}`;
  if (item.media_type === "episode") {
    const showId = item.showId ?? item.id;
    return `ep-${showId}-${item.seasonNumber}-${item.episodeNumber}`;
  }
  return `${getMediaTypeForItem(item)}-${item.id}`;
}

/* ------------------------- helpers de URL (window) ------------------------- */
function buildPreviewUrl(item) {
  const { pathname, search, hash } = window.location;
  const params = new URLSearchParams(search);
  params.set(PREVIEW_PARAM, previewToken(item));
  const qs = params.toString();
  return `${pathname}${qs ? `?${qs}` : ""}${hash || ""}`;
}

function stripPreviewParam() {
  const { pathname, search, hash } = window.location;
  const params = new URLSearchParams(search);
  if (!params.has(PREVIEW_PARAM)) return;
  params.delete(PREVIEW_PARAM);
  const qs = params.toString();
  window.history.replaceState(
    {},
    "",
    `${pathname}${qs ? `?${qs}` : ""}${hash || ""}`,
  );
}

function readPreviewFromLocation() {
  if (typeof window === "undefined") return null;
  const value = new URLSearchParams(window.location.search).get(PREVIEW_PARAM);
  if (!value) return null;

  const person = PERSON_RE.exec(value);
  if (person) return { media_type: "person", id: Number(person[1]) };

  const season = SEASON_RE.exec(value);
  if (season) return { media_type: "season", id: Number(season[1]), showId: Number(season[1]), seasonNumber: Number(season[2]) };

  const ep = EPISODE_RE.exec(value);
  if (ep) {
    const showId = Number(ep[1]);
    const seasonNumber = Number(ep[2]);
    const episodeNumber = Number(ep[3]);
    if (![showId, seasonNumber, episodeNumber].every(Number.isFinite)) {
      return null;
    }
    return {
      media_type: "episode",
      id: showId,
      showId,
      seasonNumber,
      episodeNumber,
    };
  }

  const match = PREVIEW_RE.exec(value);
  if (!match) return null;
  const id = Number(match[2]);
  if (!Number.isFinite(id)) return null;
  return { id, media_type: match[1] };
}

export default function DetailModalProvider({
  children,
  placement = "center",
  // Dashboards: el usuario elige entre modal CENTRADO (`placement`, por
  // defecto) y panel LATERAL, con los mismos controles que las páginas de
  // usuario cuando está en lateral.
  placementSwitchable = false,
}) {
  const router = useRouter();
  // En MÓVIL, por defecto NO se abre el modal de preview: se navega a la ficha
  // completa (DetailsClient / EpisodeDetails). La preview lateral es solo de
  // escritorio, también para las páginas de usuario y Configuración.
  const isMobile = useIsMobile();
  // PREFERENCIA DE APERTURA (Ajustes → «Al abrir un título»), por ámbito:
  // dashboards o páginas de usuario (lib/ui/detailOpenPreferences). Es el punto
  // de partida; los controles del panel la cambian también. Sin preferencia
  // guardada se usa lo de antes: la elección del navegador o el valor por
  // defecto de la página.
  const { preferences, updatePreference, authenticated } = useAuth();
  const openScope = placementSwitchable ? "dashboard" : "userPages";
  const uiSettings = preferences?.uiSettings;
  const savedOpen = useMemo(() => readDetailOpen(uiSettings, openScope), [uiSettings, openScope]);
  const persistOpen = useCallback((patch) => {
    if (!authenticated || !isServerReachable()) return;
    try {
      updatePreference({ uiSettings: withDetailOpen(uiSettings, openScope, patch) });
    } catch {
      // La elección sigue en el navegador (localStorage) aunque no se guarde.
    }
  }, [authenticated, updatePreference, uiSettings, openScope]);
  const placementStorageKey = placementSwitchable
    ? DASHBOARD_PLACEMENT_STORAGE_KEY
    : USER_PAGES_PLACEMENT_STORAGE_KEY;
  // En móvil el drawer derecho no aplica: si se abre el modal, es centrado.
  const [userPlacement, setUserPlacement] = useState(null);
  const requestedPlacement = savedOpen.placement || userPlacement || placement;
  const effectivePlacement =
    requestedPlacement === "right" && !isMobile ? "right" : "center";
  const drawerViewKey = placementSwitchable
    ? `${DASHBOARD_STORAGE_PREFIX}detailModalView`
    : DRAWER_VIEW_STORAGE_KEY;
  const contentViewKey = placementSwitchable
    ? `${DASHBOARD_STORAGE_PREFIX}detailModalContentView`
    : CONTENT_VIEW_STORAGE_KEY;

  const [drawerView, setDrawerView] = useState("overlay");
  const [contentView, setContentView] = useState(null);
  const isTablet = useMediaQuery(
    "(min-width: 768px) and (max-width: 1023px), (min-width: 768px) and (hover: none), (min-width: 768px) and (pointer: coarse)",
  );
  const preferredContentView = savedOpen.contentView ?? contentView ?? (isTablet ? "mobile" : "modal");
  const activeDrawerView = savedOpen.drawerView ?? drawerView;
  const contentRef = useRef(null);
  const drawerWidthRef = useRef(null);
  // ¿Había ficha abierta en el último commit? Lo actualiza el efecto del margen.
  const wasOpenRef = useRef(false);

  useEffect(() => {
    try {
      const storedContentView = window.localStorage.getItem(contentViewKey);
      if (storedContentView === "mobile" || storedContentView === "modal") {
        setContentView(storedContentView);
      }
      if (window.localStorage.getItem(drawerViewKey) === "docked") {
        setDrawerView("docked");
      }
      const storedPlacement = window.localStorage.getItem(placementStorageKey);
      if (storedPlacement === "right" || storedPlacement === "center") {
        setUserPlacement(storedPlacement);
      }
    } catch {
      // La vista sigue funcionando cuando el almacenamiento no está disponible.
    }
  }, [contentViewKey, drawerViewKey, placementStorageKey]);

  const changeDrawerView = useCallback((view) => {
    if (view !== "overlay" && view !== "docked") return;
    setDrawerView(view);
    persistOpen({ drawerView: view });
    try {
      window.localStorage.setItem(drawerViewKey, view);
    } catch {
      // Conserva la elección durante esta sesión.
    }
  }, [drawerViewKey, persistOpen]);

  const changeContentView = useCallback((view) => {
    if (view !== "mobile" && view !== "modal") return;
    setContentView(view);
    persistOpen({ contentView: view });
    try {
      window.localStorage.setItem(contentViewKey, view);
    } catch {
      // Conserva la elección en memoria si el almacenamiento no está disponible.
    }
  }, [contentViewKey, persistOpen]);

  const changePlacement = useCallback((next) => {
    if (next !== "right" && next !== "center") return;
    setUserPlacement(next);
    persistOpen({ placement: next });
    try {
      window.localStorage.setItem(placementStorageKey, next);
    } catch {
      // Conserva la elección durante esta sesión.
    }
  }, [placementStorageKey, persistOpen]);

  // Pila de niveles abiertos. El item activo es el de arriba.
  const [stack, setStack] = useState([]);
  // Abierta desde un modal de la página: el panel sube por ENCIMA de él. Se
  // decide al abrir desde cerrado y no se limpia al cerrar, para que la
  // animación de salida siga por encima del modal.
  const [overModal, setOverModal] = useState(false);
  const activeItem = stack.length > 0 ? stack[stack.length - 1] : null;

  // TEMPORADAS Y PERSONAS solo existen como página completa o como panel
  // lateral en vista teléfono (decisión de producto): ignoran la colocación
  // centrada y la vista «modal», y el panel no ofrece cambiarlas.
  const phoneOnlyPanel = activeItem?.media_type === "season" || activeItem?.media_type === "person";
  const panelPlacement = phoneOnlyPanel && !isMobile ? "right" : effectivePlacement;
  const effectiveContentView = phoneOnlyPanel ? "mobile" : preferredContentView;
  // Personas (desde el Reparto de la vista teléfono): su página real en el
  // mismo panel con iframe que temporadas y episodios.
  const usesSubroutePanel = activeItem?.media_type === "season" || activeItem?.media_type === "person" ||
    (activeItem?.media_type === "episode" && panelPlacement === "right" && effectiveContentView === "mobile");
  const ActiveDetailPanel = usesSubroutePanel ? SubrouteDetailsPanel : DetailModal;
  const docked =
    activeItem != null && panelPlacement === "right" && activeDrawerView === "docked";

  // Una propiedad NO heredada evita recalcular el estilo de todas las tarjetas
  // en cada movimiento. El panel y este margen se escriben en el mismo frame.
  const updateDrawerWidth = useCallback((width) => {
    drawerWidthRef.current = width;
    // EL PANEL QUE SE ESTÁ CERRANDO YA NO MANDA.
    //
    // Al cerrar, `activeItem` pasa a null y el cierre retira el hueco, pero el
    // panel sigue MONTADO mientras dura su animación de salida (AnimatePresence)
    // y vuelve a informar de su ancho —basta con que cambie la identidad de esta
    // misma función—. Esa notificación tardía volvía a publicar el hueco justo
    // después de haberlo retirado, así que el navbar se quedaba apartado hacia un
    // panel que ya no existe y solo volvía a su sitio en el siguiente render,
    // deslizándose con su transición de 320 ms: eso es el parpadeo al cerrar.
    // Se nota sobre todo en TABLET, que es donde la ficha se abre como drawer y
    // por tanto donde el hueco llega a publicarse.
    if (activeItem == null || panelPlacement !== "right") return;
    // El margen del contenido solo aplica ACOPLADO; la variable se publica
    // siempre, porque el navbar tiene que apartarse en los dos modos: el panel
    // tapa el borde derecho igual esté acoplado o superpuesto.
    if (!docked || !contentRef.current) {
      publishDrawerInset(width);
      return;
    }

    // ACOPLADO Y ARRASTRANDO: el margen SIGUE al tirador en directo, y la
    // página se reorganiza mientras se redimensiona, no al soltar.
    //
    // Antes se congelaba durante el gesto para ahorrar trabajo, pero entonces
    // el panel tapaba o destapaba la página y el contenido saltaba de golpe al
    // final. `DetailModal` ya agrupa el arrastre en una escritura por
    // fotograma, así que aquí llega como mucho una vez por frame; y mientras
    // dura el gesto las transiciones del contenido se apagan (ver
    // `[data-detail-page-content]` en globals.css) para que las tarjetas se
    // recoloquen pegadas al tirador en vez de animar cada cambio.
    //
    // AL ABRIR, el primero en llegar aquí es el panel: sus efectos de layout
    // corren antes que los del provider, así que es esta llamada la que pone el
    // margen de la apertura. `wasOpenRef` aún dice "cerrado" en ese commit, y
    // eso la distingue del arrastre o de un cambio de ancho con el panel ya
    // abierto: el margen entra con el panel en vez de saltar de golpe.
    const opening = !wasOpenRef.current && !isDrawerResizing();
    applyContentMargin(
      contentRef.current,
      `${width}px`,
      opening ? SHEET_ENTER : null,
      () => publishDrawerInset(width),
    );
  }, [docked, activeItem, panelPlacement]);

  useEffect(() => () => {
    publishDrawerInset(null);
    window.clearTimeout(drawerReflowTimer);
    document.documentElement.removeAttribute(DRAWER_REFLOW_ATTR);
  }, []);

  // Al ACOPLAR, el panel ya ha informado de su ancho definitivo: sus efectos de
  // layout corren antes que los de este provider en el mismo commit, así que
  // `drawerWidthRef` trae el valor bueno y el margen se escribe UNA vez. Antes
  // se partía de un "50vw" provisional que luego se corregía, y la página se
  // reorganizaba dos veces seguidas.
  //
  // Al CERRAR (`activeItem` pasa a null, así que `docked` también) el margen se
  // retira en este mismo commit, el del fotograma en que el panel empieza a
  // salir: la página recupera su ancho A LA VEZ que el panel se desliza fuera,
  // simétrico a la apertura. Antes se esperaba a `onExitComplete` y el
  // contenido saltaba a su sitio justo después de que el panel desapareciera.
  // La salida es una animación WAAPI de `transform` (ver `DetailModal`), así que
  // la reorganización de la página no la frena.
  //
  // Al abrir o cerrar (no al cambiar de vista con el panel abierto, donde el
  // panel no se mueve) el margen acompaña al panel: misma duración, curva y
  // arranque (ver `applyContentMargin`).
  useLayoutEffect(() => {
    const isOpen = activeItem != null;
    const toggled = isOpen !== wasOpenRef.current;
    wasOpenRef.current = isOpen;
    if (!contentRef.current) return;
    if (docked && drawerWidthRef.current == null) return;
    applyContentMargin(
      contentRef.current,
      docked ? `${drawerWidthRef.current}px` : "",
      toggled ? (isOpen ? SHEET_ENTER : SHEET_EXIT) : null,
      // Al cerrar, el hueco del navbar se retira con el margen (un solo
      // recálculo del documento, ver `applyContentMargin`); el efecto de
      // abajo ya lo encuentra retirado.
      isOpen ? null : () => publishDrawerInset(null),
    );
  }, [docked, activeItem]);

  // Sin drawer no hay variable. Va DESPUÉS del efecto del margen: al cerrar
  // acoplado, el margen ya la ha retirado dentro de su FLIP. `DetailModal` la
  // escribe mientras está montado (vía `updateDrawerWidth`), así que aquí solo
  // hay que retirarla al cerrar
  // —y al desmontar el provider, por si se navega con la ficha abierta—.
  // Con DEPENDENCIAS: antes se ejecutaba en cada render, y cada pasada competía
  // con el panel que aún se está cerrando por quién escribe la variable. El hueco
  // solo depende de si hay ficha abierta y de dónde se coloca, así que basta con
  // reaccionar a esos dos.
  useLayoutEffect(() => {
    if (activeItem != null && panelPlacement === "right") return;
    publishDrawerInset(null);
  }, [activeItem, panelPlacement]);


  // ¿La entrada actual es un CAMBIO (mismo nivel o profundizar) con la ficha ya
  // abierta? Dispara fundido cruzado (en vez de deslizar). Se pasa como `custom`
  // a <AnimatePresence> para que lo lean la tarjeta entrante y la saliente.
  const [switching, setSwitching] = useState(false);

  // Refs para que los listeners globales lean el estado más reciente.
  const stackRef = useRef([]);
  // Nº de entradas de historial que hemos EMPUJADO (pushState) y que aún poseemos.
  const ownedRef = useRef(0);
  // Guard: ignora el popstate que provoca nuestro propio history.go al cerrar.
  const closingRef = useRef(false);

  // La app de Android anima el gesto de atrás como cambio de página salvo que
  // se le avise de que solo cierra una capa. Con las entradas del panel sin
  // avisar, deslizaba la página sobre una foto suya. Un enlace directo no tiene
  // entrada propia: ahí atrás sí cambia de página.
  const syncBackLayer = useCallback(() => {
    setForeignBackLayer(stackRef, stackRef.current.length > 0 && ownedRef.current > 0);
  }, []);

  const commit = useCallback((nextStack) => {
    stackRef.current = nextStack;
    // En el acto, sin esperar al render: atrás puede llegar enseguida.
    syncBackLayer();
    setStack(nextStack);
  }, [syncBackLayer]);

  // La página puede ocultarse con el panel abierto (se navega desde él) y
  // volver después: mientras no está, atrás es de la página que se ve.
  useLayoutEffect(() => {
    syncBackLayer();
    return () => setForeignBackLayer(stackRef, false);
  }, [syncBackLayer]);

  // Abre/profundiza una ficha.
  //   opts.drill = true  -> apila un nivel nuevo (Atrás vuelve al anterior).
  //   sin drill, con ficha abierta -> reemplaza el nivel actual (cambio de título).
  //   sin ficha abierta -> primer nivel.
  //   opts.push = false  -> deep-link: no tocamos el historial (la URL ya existe).
  //   opts.sequence = [href…] -> orden de la sección desde la que se abre
  //     (FeaturedHero): la ficha completa recorre Anterior/Siguiente en ese
  //     orden (flechas en escritorio, deslizar en móvil).
  const openDetailModal = useCallback(
    (item, opts = {}) => {
      if (!item || item.id == null || typeof window === "undefined") return;

      if (Array.isArray(opts.sequence)) {
        saveUserDetailsSequence(opts.sequence, dashboardDetailHref(item));
      } else if (placementSwitchable && opts.push !== false && !opts.drill) {
        // Dashboards: solo el hero tiene secuencia; abrir desde otra fila no
        // debe heredar la de un título del hero abierto antes. (En las páginas
        // de usuario la guarda el clic en la tarjeta, antes de llegar aquí.)
        clearUserDetailsSequence();
      }

      // MÓVIL: se navega siempre a la ficha completa; la preview es de escritorio.
      // También en escritorio si el usuario prefiere abrir directamente la
      // ficha completa (Ajustes → «Al abrir un título»).
      // Una PERSONA solo se abre en panel desde la ficha en vista teléfono del
      // panel lateral; en cualquier otro caso, su página como siempre. Salvo el
      // enlace directo `?preview=person-…` (`push: false`): al montar aún no se
      // ha leído la vista guardada, y el panel también la pinta fuera de la
      // vista teléfono.
      const personOutsidePhoneView =
        item.media_type === "person" &&
        opts.push !== false &&
        !(effectivePlacement === "right" && preferredContentView === "mobile");
      if (isMobile || !isServerReachable() || savedOpen.target === "page" || personOutsidePhoneView) {
        const href = panelDetailsHref(item) || dashboardDetailHref(item);
        // Un enlace con `?preview=` abre el panel ANTES de que lleguen las
        // preferencias; si mandan abrir la ficha completa, este efecto vuelve
        // a correr y navega. El panel ya abierto se cierra: si no, se quedaba
        // abierto en la página, que sigue viva debajo de la ficha
        // (OverlayRouteHost), y reaparecía al volver.
        if (stackRef.current.length > 0) {
          ownedRef.current = 0;
          commit([]);
        }
        if (href) router.push(href);
        return;
      }

      const cur = stackRef.current;

      // Pulsar el MISMO título que ya está abierto no debe hacer nada.
      // Sin esto se entraba por la rama de "cambio de título": `replaceState` +
      // sustituir el nivel por un objeto `item` NUEVO. El `key` no cambia (mismo
      // token, así que el modal no remonta), pero la identidad del objeto sí, y
      // eso re-renderiza el modal, vuelve a disparar sus cargas y activa
      // `switching`. Resultado: un parpadeo para acabar mostrando exactamente lo
      // mismo que ya había.
      //
      // Se compara por `previewToken`, que es la identidad real de un nivel
      // (contempla los episodios: serie+temporada+episodio), no solo `id`.
      // El drill queda fuera a propósito: apilar es una acción explícita con su
      // propia semántica de historial (Atrás vuelve al nivel anterior).
      const active = cur.length > 0 ? cur[cur.length - 1] : null;
      if (active && !opts.drill && previewToken(item) === previewToken(active)) {
        return;
      }

      const url = buildPreviewUrl(item);

      if (opts.push === false) {
        // Deep-link inicial: no empujamos entrada (no la creamos nosotros).
        ownedRef.current = 0;
        setSwitching(false);
        commit([item]);
        return;
      }

      if (opts.drill && cur.length > 0) {
        setSwitching(true);
        window.history.pushState({ detailPreview: true }, "", url);
        ownedRef.current += 1;
        commit([...cur, item]);
      } else if (cur.length > 0) {
        setSwitching(true);
        window.history.replaceState({ detailPreview: true }, "", url);
        commit([...cur.slice(0, -1), item]);
      } else {
        setSwitching(false);
        setOverModal(Boolean(opts.overModal));
        window.history.pushState({ detailPreview: true }, "", url);
        ownedRef.current = 1;
        commit([item]);
      }
    },
    [commit, effectivePlacement, isMobile, placementSwitchable, preferredContentView, router, savedOpen.target],
  );

  const closeDetailModal = useCallback(() => {
    if (stackRef.current.length === 0) return;
    const owned = ownedRef.current;
    ownedRef.current = 0;
    setSwitching(false);
    commit([]);
    if (typeof window === "undefined") return;
    if (owned > 0) {
      // Deshacemos de golpe nuestras entradas; el popstate resultante se ignora.
      closingRef.current = true;
      window.history.go(-owned);
    } else {
      stripPreviewParam();
    }
  }, [commit]);

  // Deep-link: al montar, si la URL ya trae ?preview=..., abrimos la ficha con un
  // item mínimo (el hook de datos completará el resto).
  useEffect(() => {
    const item = readPreviewFromLocation();
    if (item) openDetailModal(item, { push: false });
  }, [openDetailModal]);

  // popstate (Atrás/Adelante): hace POP de un nivel. Al vaciarse, cierra.
  useEffect(() => {
    const onPopState = () => {
      // Atrás que solo cierra un modal abierto encima (lib/navigation/
      // modalBackEntry): no es nuestro.
      if (wasModalHistoryPop()) return;
      if (closingRef.current) {
        // Es el popstate de nuestro propio history.go al cerrar: ignorar.
        closingRef.current = false;
        return;
      }
      const cur = stackRef.current;
      if (cur.length === 0) return;
      const next = cur.slice(0, -1);
      ownedRef.current = Math.max(0, ownedRef.current - 1);
      setSwitching(next.length > 0);
      commit(next);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [commit]);

  // Comportamiento común del modal: cierre con Esc y bloqueo de scroll de fondo.
  // El drawer derecho NO bloquea el scroll: se puede seguir navegando por debajo.
  useModalGuard({
    open: activeItem != null,
    onClose: closeDetailModal,
    lockScroll: panelPlacement !== "right",
  });

  // Apuntar a un enlace de temporada/episodio precarga su panel (ver
  // subroutePrefetch): solo si de verdad se va a abrir en panel.
  const panelOpensRef = useRef(false);
  const panelOpens = !isMobile && savedOpen.target !== "page";
  useLayoutEffect(() => {
    panelOpensRef.current = panelOpens;
  }, [panelOpens]);
  const subrouteIntentRef = useRef(null);
  useEffect(() => {
    const intent = createSubrouteLinkIntent({
      enabled: () => panelOpensRef.current && isServerReachable(),
    });
    subrouteIntentRef.current = intent;
    return () => {
      intent.dispose();
      subrouteIntentRef.current = null;
    };
  }, []);

  const panelOpen = activeItem != null;
  useEffect(() => {
    if (panelOpen) window.dispatchEvent(new Event(DETAIL_PANEL_OPEN_EVENT));
  }, [panelOpen]);

  // El valor del contexto NO incluye el item activo: todas las tarjetas de la
  // página lo consumen (para abrir la ficha) y, con él dentro, abrir o cerrar
  // el panel re-renderizaba cientos de tarjetas justo mientras la rejilla se
  // reorganizaba. Ese re-render disparaba sus animaciones `layout` de
  // framer-motion, cada una con su propio retardo escalonado, y la rejilla
  // "daba tumbos" hasta asentarse.
  const value = useMemo(
    () => ({ openDetailModal, closeDetailModal }),
    [openDetailModal, closeDetailModal],
  );

  return (
    <DetailModalContext.Provider value={value}>
      <div
        ref={contentRef}
        data-detail-page-content=""
        onPointerOverCapture={(event) => subrouteIntentRef.current?.onPointerOver(event)}
        onPointerOutCapture={(event) => subrouteIntentRef.current?.onPointerOut(event)}
        onFocusCapture={(event) => subrouteIntentRef.current?.onFocusIn(event)}
        onClickCapture={(event) => {
          if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          const link = event.target.closest?.("a[href]");
          if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
          // Un control DENTRO del enlace (la papelera del modo borrar de
          // Continuar viendo e Historial, su «¿Quitar?»…) gestiona su propio
          // clic. Esta captura llegaba antes que él y lo anulaba: en los
          // episodios (enlace a la subruta) no se podía borrar nada.
          const control = event.target.closest?.('button, [role="button"], input, select, textarea, label, summary');
          if (control && link.contains(control)) return;
          const item = detailPreviewFromHref(link.href, window.location.origin);
          if (!item || !["season", "episode"].includes(item.media_type)) return;
          event.preventDefault();
          event.stopPropagation();
          openDetailModal(item, { overModal: isInsidePageModal(link) });
        }}
        className="min-w-0 @container/detail-page"
      >
        {children}
      </div>

      {/* Hermano FIJO del contenido (display: contents, no crea caja). Si el
          panel se insertara como hermano directo, el contenido dejaría de ser
          `:last-child` al abrirlo, y reglas como `.sv-trim-end > :last-child >
          :last-child` obligan a Chrome a recalcular TODO su subárbol (~20.000
          elementos en una página de usuario llena: ~90 ms en el clic). */}
      <div className="contents">
        <AnimatePresence custom={switching}>
          {activeItem && (
            <ActiveDetailPanel
              // La colocación forma parte de la identidad: al cambiar de centrado
              // a lateral (o al revés) sale el panel de una forma y entra el de la
              // otra, cada uno con su propia animación de entrada y salida.
              key={`${previewToken(activeItem)}:${panelPlacement}`}
              item={activeItem}
              onClose={closeDetailModal}
              onOpenDetail={openDetailModal}
              placement={panelPlacement}
              onPlacementChange={!isMobile && !phoneOnlyPanel ? changePlacement : undefined}
              drawerView={activeDrawerView}
              contentView={effectiveContentView}
              tabletViewport={isTablet}
              onContentViewChange={phoneOnlyPanel ? undefined : changeContentView}
              onDrawerViewChange={changeDrawerView}
              onDrawerWidthChange={updateDrawerWidth}
              // `custom` de AnimatePresence solo llega al panel que SALE. El que
              // ENTRA usa el `custom` de su propio motion.div, así que hay que
              // pasarle `switching` explícitamente; sin esto, al cambiar de título
              // el panel entrante caía en la rama `else` (deslizar) en vez de hacer
              // el fundido cruzado que corresponde a un cambio con el drawer abierto.
              switching={switching}
              overModal={overModal}
            />
          )}
        </AnimatePresence>
      </div>
    </DetailModalContext.Provider>
  );
}
