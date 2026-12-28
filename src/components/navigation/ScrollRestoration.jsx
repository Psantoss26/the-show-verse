"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { usePathname } from "@/lib/navigation/usePathname";
import {
  notifyPushNavigation,
  syncHistoryPage,
  wasInPagePopState,
} from "@/lib/hooks/useIsHistoryNavigation";
import { installPageImageRetention } from "@/lib/images/retainPageImages";
import { isOverlayOpen } from "@/components/navigation/OverlayRouteHost";
import { isCleanBackEntry } from "@/lib/navigation/backGestureCapture";

const STORAGE_PREFIX = "showverse:scroll-position:";
const HISTORY_NAVIGATION_MARKER_KEY = "showverse:pending-history-navigation";
const RESTORATION_COMPLETE_KEY = "showverse:scroll-restoration-complete";
const RESTORATION_COMPLETE_EVENT = "showverse:scroll-restoration-complete";
// En rutas dinámicas pesadas, el cambio de pathname puede llegar varios
// segundos después del `popstate`. Mantenemos la navegación marcada como
// historial durante ese tiempo para no tratar la vuelta como un push y mandar
// el documento al inicio.
const HISTORY_NAVIGATION_WINDOW_MS = 30_000;
// Ventana máxima durante la cual reaplicamos la posición guardada mientras el
// layout «se pone al día». En las páginas con contenido asíncrono (p. ej. el
// dashboard: "Continuar viendo" y "Para ti" aparecen tras hidratar la sesión,
// las filas perezosas se montan, las imágenes cargan…) la altura del documento
// crece DESPUÉS del primer frame; un único scrollTo se quedaría corto/recortado.
const RESTORE_MAX_MS = 5000;
// Nº de frames consecutivos en el objetivo (con la altura ya alcanzada) que
// consideramos «estable» para dar la restauración por terminada.
const RESTORE_STABLE_FRAMES = 3;
const POSITION_TOLERANCE_PX = 2;
// Espera tras el último evento de scroll antes de guardar la posición.
const SCROLL_SAVE_DELAY_MS = 120;
const PREVIEW_PARAM = "preview";

function getCurrentRouteKey() {
  return `${window.location.pathname}${window.location.search}` || "/";
}

// La posición se guarda por PÁGINA, sin `?preview=`. La ficha rápida
// (DetailModalProvider) añade ese parámetro con `pushState` sin cambiar de
// página, así que el scroll se va guardando como `/favorites`; pero al ir a la
// ficha completa desde el drawer y volver con Atrás, la URL de destino es
// `/favorites?preview=movie-1`. Con la clave literal no se encontraba nada y la
// página aparecía arriba del todo en vez de donde se había dejado.
function getStorageKey(routeKey) {
  const [pathAndSearch] = String(routeKey || "/").split("#");
  const [path, search = ""] = pathAndSearch.split("?");
  const params = new URLSearchParams(search);
  params.delete(PREVIEW_PARAM);
  const qs = params.toString();
  return `${STORAGE_PREFIX}${path || "/"}${qs ? `?${qs}` : ""}`;
}

function markHistoryNavigation() {
  try {
    window.sessionStorage.setItem(
      HISTORY_NAVIGATION_MARKER_KEY,
      JSON.stringify({ route: getCurrentRouteKey(), at: Date.now() }),
    );
  } catch {
    // Session storage may be unavailable in private browsing.
  }
}

function clearHistoryNavigationMarker() {
  try {
    window.sessionStorage.removeItem(HISTORY_NAVIGATION_MARKER_KEY);
  } catch {
    // Session storage may be unavailable in private browsing.
  }
}

function clearRestorationComplete() {
  try {
    window.sessionStorage.removeItem(RESTORATION_COMPLETE_KEY);
  } catch {
    // Session storage may be unavailable in private browsing.
  }
}

function markRestorationComplete(route) {
  const detail = { route, at: Date.now() };
  try {
    window.sessionStorage.setItem(
      RESTORATION_COMPLETE_KEY,
      JSON.stringify(detail),
    );
  } catch {
    // Session storage may be unavailable in private browsing.
  }
  window.dispatchEvent(new CustomEvent(RESTORATION_COMPLETE_EVENT, { detail }));
}

function documentScrollHeight() {
  return Math.max(
    document.documentElement.scrollHeight,
    document.body?.scrollHeight || 0,
  );
}

function maxScrollTop() {
  return Math.max(0, documentScrollHeight() - window.innerHeight);
}

function readScrollPosition(pathname) {
  try {
    const raw = window.sessionStorage.getItem(getStorageKey(pathname));
    if (!raw) return null;

    const parsed = JSON.parse(raw);
    const x = Number(parsed?.x);
    const y = Number(parsed?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;

    const h = Number(parsed?.h);
    return {
      x: Math.max(0, x),
      y: Math.max(0, y),
      // Altura del documento cuando se guardó la posición. Sirve para saber
      // cuándo el layout ha recuperado su estado y la `y` vuelve a ser válida.
      h: Number.isFinite(h) && h > 0 ? h : 0,
    };
  } catch {
    return null;
  }
}

function saveScrollPosition(pathname) {
  if (!pathname) return;

  try {
    window.sessionStorage.setItem(
      getStorageKey(pathname),
      JSON.stringify({
        x: window.scrollX,
        y: window.scrollY,
        h: documentScrollHeight(),
        savedAt: Date.now(),
      }),
    );
  } catch {
    // Session storage may be unavailable in private browsing.
  }
}

function scrollToPageStart() {
  // "instant" (no "auto"): con `html { scroll-behavior: smooth }` global, un
  // `behavior: "auto"` heredaría el smooth del CSS y ANIMARÍA el salto al top.
  // La restauración debe ser instantánea y limpia.
  window.scrollTo({ top: 0, left: 0, behavior: "instant" });
}

// MODO «VUELTA ATRÁS» (`data-history-restore` en <html>, ver globals.css):
// desde el `popstate` hasta que la página se asienta, sin transiciones ni
// animaciones de entrada, para que la página aparezca ya en su estado final
// en vez de reanimar cada pieza. Se retira al asentarse la restauración, con
// una navegación nueva o, como mucho, a los HISTORY_RESTORE_MAX_MS.
const HISTORY_RESTORE_ATTR = "data-history-restore";
const HISTORY_RESTORE_MAX_MS = 1200;
// Mínimo, aunque el scroll se asiente antes: lo que llega justo después (datos
// de la ficha rápida reabierta, botones que cambian de tamaño al recibirlos)
// también aparece en su estado final, sin transición.
const HISTORY_RESTORE_MIN_MS = 700;
let historyRestoreTimer = 0;
let historyRestoreStartedAt = 0;

function endHistoryRestore() {
  if (typeof document === "undefined") return;
  window.clearTimeout(historyRestoreTimer);
  historyRestoreTimer = 0;
  document.documentElement.removeAttribute(HISTORY_RESTORE_ATTR);
}

function beginHistoryRestore() {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute(HISTORY_RESTORE_ATTR, "");
  historyRestoreStartedAt = window.performance.now();
  window.clearTimeout(historyRestoreTimer);
  historyRestoreTimer = window.setTimeout(endHistoryRestore, HISTORY_RESTORE_MAX_MS);
}

// Al asentarse la página: dos fotogramas después (el primero la pinta ya en su
// estado final) y nunca antes del mínimo desde la vuelta.
function endHistoryRestoreSoon() {
  if (!document.documentElement.hasAttribute(HISTORY_RESTORE_ATTR)) return;
  const remaining = HISTORY_RESTORE_MIN_MS - (window.performance.now() - historyRestoreStartedAt);
  const finish = () => window.requestAnimationFrame(() => window.requestAnimationFrame(endHistoryRestore));
  if (remaining > 0) {
    window.clearTimeout(historyRestoreTimer);
    historyRestoreTimer = window.setTimeout(finish, remaining);
  } else {
    finish();
  }
}

export default function ScrollRestoration() {
  const pathname = usePathname() || "/";
  const currentRouteKeyRef = useRef(null);
  const navigationModeRef = useRef("push");
  const historyNavigationUntilRef = useRef(0);
  const saveTimerRef = useRef(0);
  // Limpieza de la restauración en curso (cancela el bucle de rAF + listeners).
  const restoreCleanupRef = useRef(null);
  // Mientras restauramos hacemos scroll programático: NO debemos guardar esas
  // posiciones intermedias (machacarían la posición correcta que restauramos).
  const isRestoringRef = useRef(false);

  // Al volver atrás, las imágenes de la página deben seguir en la caché de
  // memoria para pintarse en el primer fotograma (ver retainPageImages.js).
  useEffect(() => {
    installPageImageRetention();
  }, []);

  useEffect(() => {
    if (!("scrollRestoration" in window.history)) return undefined;

    const previousScrollRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";

    return () => {
      window.history.scrollRestoration = previousScrollRestoration;
    };
  }, []);

  useEffect(() => {
    currentRouteKeyRef.current = getCurrentRouteKey();
  }, [pathname]);

  useEffect(() => {
    // Al PARAR el scroll, no en cada fotograma: leer la altura del documento
    // fuerza el diseño y `sessionStorage` escribe a disco, y en una tablet
    // sumaban tirones de hasta 235 ms. Lo que no puede esperar (navegar, volver
    // atrás, cerrar) ya guarda por su cuenta en el momento.
    const scheduleSave = () => {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = 0;
        if (isRestoringRef.current) return;
        saveScrollPosition(currentRouteKeyRef.current);
      }, SCROLL_SAVE_DELAY_MS);
    };

    const originalPushState = window.history.pushState;
    const originalReplaceState = window.history.replaceState;

    window.history.pushState = function pushState(...args) {
      saveScrollPosition(currentRouteKeyRef.current);
      clearHistoryNavigationMarker();
      // Además del marcador, se cancela la VENTANA temporal de
      // `useIsHistoryNavigation`. Sin esto, durante los 10 s siguientes a un
      // `popstate` cualquier página a la que se entrara por un enlace (p. ej.
      // Favoritos desde el desplegable del navbar) se pintaba estática, sin su
      // animación de entrada, como si se estuviera volviendo a ella.
      notifyPushNavigation();
      clearRestorationComplete();
      endHistoryRestore();
      navigationModeRef.current = "push";
      // Tras un empuje, un `replaceState` ya no es el de Next al volver: la
      // vista previa móvil (MobileTitlePeek) empuja su entrada y va a la ficha
      // con `router.replace`, que se tomaba por vuelta atrás si se había
      // vuelto hacía menos de 30 s (la ficha restauraba un scroll viejo).
      historyNavigationUntilRef.current = 0;
      // Desde la entrada de captura limpia (lib/navigation/backGestureCapture)
      // la navegación la SUSTITUYE: el historial queda página → destino.
      const url = args[2];
      const result =
        url != null && url !== "" && isCleanBackEntry()
          ? originalReplaceState.apply(this, args)
          : originalPushState.apply(this, args);
      syncHistoryPage();
      return result;
    };

    window.history.replaceState = function replaceState(...args) {
      saveScrollPosition(currentRouteKeyRef.current);
      if (window.performance.now() <= historyNavigationUntilRef.current) {
        navigationModeRef.current = "history";
      } else {
        navigationModeRef.current = "push";
      }
      const result = originalReplaceState.apply(this, args);
      syncHistoryPage();
      return result;
    };

    const handlePopState = () => {
      saveScrollPosition(currentRouteKeyRef.current);
      // Cerrar (o retroceder dentro de) la ficha rápida solo cambia `?preview=`:
      // la página no se va a ningún sitio, así que ni marcador de vuelta ni
      // restauración de scroll. Con ellos, lo que montara después en esta
      // página se pintaba estático, sin su animación de entrada.
      if (wasInPagePopState()) return;
      // `popstate` ya se ejecuta con la URL de DESTINO. Persistimos esa ruta
      // para que la página que monte después sepa con certeza que debe usar su
      // snapshot cacheado, aunque el commit del App Router llegue tarde.
      markHistoryNavigation();
      clearRestorationComplete();
      // Volver de una ficha a la página que sigue viva debajo (OverlayRouteHost):
      // no se monta nada de nuevo, así que no hace falta el modo «vuelta atrás».
      // Ponerlo y quitarlo recalculaba el estilo de todo el documento justo
      // cuando la página reaparece (el hover iba a tirones un par de segundos).
      if (!(isOverlayOpen() && !window.location.pathname.startsWith("/details"))) {
        beginHistoryRestore();
      }
      navigationModeRef.current = "history";
      historyNavigationUntilRef.current =
        window.performance.now() + HISTORY_NAVIGATION_WINDOW_MS;
    };

    const handlePageHide = () => {
      saveScrollPosition(currentRouteKeyRef.current);
    };

    window.addEventListener("scroll", scheduleSave, { passive: true });
    window.addEventListener("popstate", handlePopState);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("beforeunload", handlePageHide);

    return () => {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = 0;

      if (!isRestoringRef.current) {
        saveScrollPosition(currentRouteKeyRef.current);
      }
      window.history.pushState = originalPushState;
      window.history.replaceState = originalReplaceState;
      window.removeEventListener("scroll", scheduleSave);
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("beforeunload", handlePageHide);
    };
  }, []);

  useLayoutEffect(() => {
    const routeKey = getCurrentRouteKey();
    if (currentRouteKeyRef.current === routeKey) return undefined;

    // Un guardado pendiente era de la página anterior, que ya se guardó al salir.
    window.clearTimeout(saveTimerRef.current);
    currentRouteKeyRef.current = routeKey;
    const mode = navigationModeRef.current;
    navigationModeRef.current = "push";

    // Cancelar cualquier restauración anterior aún en curso.
    if (restoreCleanupRef.current) {
      restoreCleanupRef.current();
      restoreCleanupRef.current = null;
    }

    if (window.location.hash) return undefined;

    if (mode !== "history") {
      // Navegación nueva (push): arriba del todo.
      window.requestAnimationFrame(scrollToPageStart);
      return undefined;
    }

    const savedPosition = readScrollPosition(routeKey);
    if (!savedPosition) {
      window.requestAnimationFrame(scrollToPageStart);
      endHistoryRestoreSoon();
      return undefined;
    }

    // Restauración RESILIENTE: reaplicamos la posición guardada en cada frame
    // hasta que (a) el layout ha recuperado su altura (el contenido asíncrono —
    // "Continuar viendo", "Para ti", filas perezosas, imágenes — ya se montó) y
    // (b) estamos sobre el objetivo y se mantiene estable. Así no nos quedamos
    // «lejos del punto exacto» cuando el documento crece tras el primer frame.
    isRestoringRef.current = true;
    const startedAt = window.performance.now();
    let rafId = 0;
    let stableFrames = 0;
    let interrupted = false;

    // RESERVA DE ALTURA para una restauración INSTANTÁNEA (sin el "salto").
    // Problema: al restaurar (antes del primer paint) el contenido asíncrono/
    // perezoso aún no tiene la altura guardada, así que `scrollTo(savedY)` se
    // RECORTA cerca del top y el bucle lo baja después → el parpadeo/movimiento
    // visible que se ve en muchas páginas al volver.
    // Solución: un spacer invisible al final del <body> rellena el documento hasta
    // la altura guardada, de modo que `savedY` ya es una posición válida en el
    // PRIMER frame. El spacer se ENCOGE conforme el contenido real crece y se
    // retira al alcanzarlo (o al interrumpir/agotar el tiempo).
    let spacer = null;
    // Ajusta el spacer para que el documento mida al menos `savedPosition.h` y
    // devuelve la altura del contenido REAL (lo que hay por ENCIMA del spacer).
    const reserveHeight = () => {
      if (!(savedPosition.h > 0)) return documentScrollHeight();
      if (!spacer) {
        spacer = document.createElement("div");
        spacer.setAttribute("aria-hidden", "true");
        spacer.style.cssText =
          "width:1px;height:0;margin:0;padding:0;border:0;flex:0 0 auto;visibility:hidden;pointer-events:none;";
        // El relleno debe pertenecer al lienzo visual persistente de la app, no
        // al final de <body>. Si se añade a body, al volver a una posición
        // profunda puede quedar visible como una franja sin el fondo de la ruta
        // mientras React recompone la página destino.
        const restorationRoot = document.querySelector(
          "[data-scroll-restoration-root]",
        );
        (restorationRoot || document.body).appendChild(spacer);
      }
      // Altura del contenido REAL: la del documento sin el spacer. No vale su
      // `offsetTop`: deja fuera lo que va DESPUÉS del contenedor (pie, hueco de
      // la barra inferior), que `savedPosition.h` sí incluye, y la restauración
      // no se daba nunca por asentada: seguía los 5 s midiendo el layout en cada
      // fotograma (el hover iba a tirones al volver).
      const spacerHeight = spacer.offsetHeight;
      const contentHeight = documentScrollHeight() - spacerHeight;
      const nextHeight = `${Math.max(0, savedPosition.h - contentHeight)}px`;
      // Reescribirlo sin cambios invalidaría el layout en cada fotograma.
      if (spacer.style.height !== nextHeight) spacer.style.height = nextHeight;
      return contentHeight;
    };
    const removeSpacer = () => {
      if (spacer && spacer.parentNode) spacer.parentNode.removeChild(spacer);
      spacer = null;
    };

    // Reserva ANTES del scroll síncrono: así `savedY` no se recorta y la página se
    // pinta ya EXACTAMENTE en la posición guardada desde el primer frame.
    reserveHeight();

    // Posicionamiento SÍNCRONO inmediato, dentro del layout effect (ANTES del
    // primer paint): la página se pinta ya en la posición guardada — o lo más
    // cerca que permita la altura disponible en este instante — en lugar de
    // pintarse en el top y saltar después desde el rAF. Es lo que elimina el
    // "salto al inicio". El bucle de rAF de abajo solo AFINA la posición
    // mientras el contenido asíncrono crece; ya no es quien la fija por primera
    // vez. `behavior: "instant"` para no heredar el smooth global del CSS.
    window.scrollTo({
      top: Math.min(savedPosition.y, maxScrollTop()),
      left: savedPosition.x,
      behavior: "instant",
    });

    const onUserIntent = () => {
      // Si el usuario hace scroll/teclea durante la restauración, respetamos su
      // intención y dejamos de reposicionar.
      interrupted = true;
    };

    const cleanup = ({ restored = false } = {}) => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = 0;
      removeSpacer();
      window.removeEventListener("wheel", onUserIntent);
      window.removeEventListener("touchstart", onUserIntent);
      window.removeEventListener("keydown", onUserIntent);
      isRestoringRef.current = false;
      restoreCleanupRef.current = null;
      if (restored) markRestorationComplete(routeKey);
      endHistoryRestoreSoon();
    };

    window.addEventListener("wheel", onUserIntent, { passive: true });
    window.addEventListener("touchstart", onUserIntent, { passive: true });
    window.addEventListener("keydown", onUserIntent);

    const step = () => {
      if (interrupted) {
        cleanup({ restored: true });
        return;
      }

      // Re-reserva y mide el contenido REAL (por encima del spacer). El spacer se
      // encoge conforme el contenido crece; cuando lo alcanza, mide 0 y se retira.
      const contentHeight = reserveHeight();
      const clampedTarget = Math.min(savedPosition.y, maxScrollTop());
      window.scrollTo({
        top: clampedTarget,
        left: savedPosition.x,
        // "instant": nunca smooth. Cada reaplicación mientras el layout crece es
        // un ajuste seco (imperceptible a 60fps), no una animación suave que se
        // reinicia en cada frame (origen del tirón/salto).
        behavior: "instant",
      });

      // ¿El layout ha alcanzado el estado de cuando se guardó? Si conocemos la
      // altura guardada, EXIGIMOS que el documento la recupere: es la señal de
      // que el contenido asíncrono de ARRIBA (p. ej. "Continuar viendo") ya se
      // montó y la `y` guardada vuelve a apuntar al mismo contenido. (No vale
      // con que el documento «dé para llegar» a la `y`: el relleno de abajo lo
      // cumple desde el primer frame y nos asentaríamos demasiado pronto, antes
      // de que apareciera el contenido superior → nos quedaríamos arriba.)
      const heightCaughtUp =
        savedPosition.h > 0
          ? contentHeight >= savedPosition.h - POSITION_TOLERANCE_PX
          : maxScrollTop() >= savedPosition.y - POSITION_TOLERANCE_PX;
      const atTarget =
        Math.abs(window.scrollY - clampedTarget) <= POSITION_TOLERANCE_PX;

      if (heightCaughtUp && atTarget) {
        stableFrames += 1;
        if (stableFrames >= RESTORE_STABLE_FRAMES) {
          cleanup({ restored: true });
          return;
        }
      } else {
        stableFrames = 0;
      }

      if (window.performance.now() - startedAt < RESTORE_MAX_MS) {
        rafId = window.requestAnimationFrame(step);
      } else {
        cleanup({ restored: true });
      }
    };

    rafId = window.requestAnimationFrame(step);
    restoreCleanupRef.current = cleanup;

    return () => {
      cleanup();
    };
  }, [pathname]);

  return null;
}
