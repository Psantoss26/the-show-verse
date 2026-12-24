"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname } from "@/lib/navigation/usePathname";
import { useRouter } from "@/lib/offline/useOfflineRouter";
import {
  getMobileUserPageSwipeDestination,
  isMobileUserPageSwipeRoute,
  MOBILE_USER_PAGE_SWIPE_IGNORE_SELECTOR,
} from "@/lib/navigation/mobileUserPageSwipe";
import {
  getUserDetailsSequence,
  saveUserDetailsSequenceFromLink,
} from "@/lib/navigation/userDetailsSequence";
import {
  getDetailsSubrouteSequence,
  getDetailsSubrouteSnapshot,
  subscribeDetailsSubrouteSequence,
} from "@/lib/navigation/detailsSubrouteSwipe";
import {
  isSubrouteHref,
  navigateSubrouteHolding,
} from "@/lib/navigation/subrouteHoldTransition";
import { isBodyScrollLocked } from "@/hooks/useBodyScrollLock";

function preservesNestedGesture(target) {
  return (
    target instanceof Element &&
    Boolean(target.closest(MOBILE_USER_PAGE_SWIPE_IGNORE_SELECTOR))
  );
}

// Las fichas de temporada y episodio no marcan sus gestos propios: los
// carruseles de reparto (Swiper) y las filas con scroll lateral, como la de
// stats del marcador, también conservan su arrastre.
function preservesSubrouteGesture(target, root) {
  if (preservesNestedGesture(target)) return true;
  for (let node = target; node instanceof Element && node !== root; node = node.parentElement) {
    if (node.classList.contains("swiper")) return true;
    const overflowX = getComputedStyle(node).overflowX;
    if ((overflowX === "auto" || overflowX === "scroll") && node.scrollWidth > node.clientWidth) {
      return true;
    }
  }
  return false;
}

function getSwipeDestination(pathname, direction) {
  const pageDestination = getMobileUserPageSwipeDestination(pathname, direction);
  if (pageDestination) return pageDestination;

  // Temporadas y episodios: la ficha montada publica su anterior/siguiente
  // (los mismos destinos que las flechas de su fila de acciones).
  const subrouteSequence = getDetailsSubrouteSequence(pathname);
  if (subrouteSequence) {
    return direction === "left"
      ? subrouteSequence.next
      : direction === "right"
        ? subrouteSequence.previous
        : null;
  }

  // Las fichas no forman parte del orden fijo del navbar, pero al venir de una
  // página de usuario sí tienen una secuencia persistida con el mismo contrato
  // izquierda = siguiente, derecha = anterior.
  const detailsSequence = getUserDetailsSequence(pathname);
  return direction === "left"
    ? detailsSequence?.next || null
    : direction === "right"
      ? detailsSequence?.previous || null
      : null;
}

function isDetailsInitialHeroVisible() {
  // El de la ficha VISIBLE: las de la pila de pantallas siguen montadas y
  // ocultas antes en el documento.
  const secondaryTrigger = [
    ...document.querySelectorAll("[data-details-mobile-secondary-trigger]"),
  ].find((node) => node.getClientRects().length > 0);
  if (!secondaryTrigger) return false;

  // Es el mismo umbral con el que la cabecera móvil de DetailsClient
  // (details/MobileDetailsHero) abre la barra de stats del marcador y empieza
  // a revelar lo secundario: tras los primeros 16px de scroll y con el
  // centinela (bajo el marcador) por encima del navbar inferior. Hasta
  // entonces la portada sigue siendo la superficie principal; al cruzarlo, el
  // gesto horizontal pertenece a las secciones de contenido. Desde que el
  // marcador se ve con la portada, el centinela ya nace por encima del navbar:
  // sin mirar el scroll, el gesto no funcionaba nunca en la vista inicial.
  return (
    window.scrollY <= 16 ||
    secondaryTrigger.getBoundingClientRect().top > window.innerHeight - 88
  );
}

/**
 * Permite recorrer las vistas personales de la barra inferior sin convertir
 * cada página en un carrusel. Replica la captura táctil del Perfil: se puede
 * empezar en cualquier zona de la pantalla y solo las superficies que tienen
 * un gesto horizontal propio conservan prioridad.
 */
export default function MobileUserPageSwipeNavigation({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const navigatingToRef = useRef(null);
  const pageSwipe = useRef(null);
  // Re-renderiza al publicarse la secuencia de una temporada/episodio para que
  // `hasAdjacentPage` enganche los handlers en cuanto la ficha monta.
  useSyncExternalStore(
    subscribeDetailsSubrouteSequence,
    getDetailsSubrouteSnapshot,
    () => null,
  );
  const hasAdjacentPage = Boolean(
    getSwipeDestination(pathname, "left") ||
      getSwipeDestination(pathname, "right"),
  );

  useEffect(() => {
    navigatingToRef.current = null;
  }, [pathname]);

  const navigate = useCallback(
    (direction) => {
      const destination = getSwipeDestination(pathname, direction);
      if (!destination || navigatingToRef.current) return;

      navigatingToRef.current = destination;
      router.prefetch(destination);
      // Entre temporadas/episodios la ficha actual se queda a la vista hasta
      // que llega la nueva (sin la superficie oscura de carga).
      const opening = getDetailsSubrouteSequence(pathname) && isSubrouteHref(destination)
        ? navigateSubrouteHolding({ href: destination, navigate: router.push })
        : router.push(destination);
      Promise.resolve(opening).then(
        (opened) => {
          if (opened === false) navigatingToRef.current = null;
        },
        () => {
          navigatingToRef.current = null;
        },
      );
    },
    [pathname, router],
  );

  // La navegación entre títulos necesita la lista ordenada de la página desde
  // la que se abrió la ficha. Perfil ya tiene un ámbito propio; las páginas
  // personales del navbar no, así que la capturamos aquí antes de que Link o
  // una preview cambien de ruta.
  const captureDetailsSequence = useCallback(
    (event) => {
      if (!isMobileUserPageSwipeRoute(pathname)) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      saveUserDetailsSequenceFromLink(
        target.closest('a[href^="/details/"]'),
        event.currentTarget,
      );
    },
    [pathname],
  );

  const handleTouchStart = useCallback((event) => {
    // Mismo límite que el Perfil: solo teléfonos. Los layouts de tabletas y
    // escritorio conservan sus propios desplazamientos horizontales.
    //
    // CON UN MODAL DELANTE NO HAY GESTO. Los diálogos de los botones de acción
    // (añadir a lista, puntuar, plataformas, enlaces, banda sonora…) se abren
    // ENCIMA de la ficha, y algunos se pintan dentro de este árbol, así que sus
    // arrastres llegaban hasta aquí: desplazar el contenido del modal, o
    // simplemente errar un toque, cambiaba de título por debajo y dejaba el
    // diálogo sobre una ficha que ya no era la suya. Un arrastre con un modal
    // abierto le pertenece al modal, nunca a la navegación de fondo.
    if (
      window.matchMedia("(min-width: 640px)").matches ||
      event.touches.length !== 1 ||
      isBodyScrollLocked() ||
      (getUserDetailsSequence(pathname) && !isDetailsInitialHeroVisible())
    ) {
      pageSwipe.current = null;
      return;
    }

    pageSwipe.current = {
      x: event.touches[0].clientX,
      y: event.touches[0].clientY,
      preservesNestedGesture: getDetailsSubrouteSequence(pathname)
        ? preservesSubrouteGesture(event.target, event.currentTarget)
        : preservesNestedGesture(event.target),
    };
  }, [pathname]);

  const handleTouchEnd = useCallback(
    (event) => {
      const gesture = pageSwipe.current;
      pageSwipe.current = null;
      if (
        !gesture ||
        gesture.preservesNestedGesture ||
        event.changedTouches.length !== 1 ||
        // El gesto empezó sin modal pero ha abierto uno por el camino (el dedo
        // acabó sobre un botón de acción): tampoco entonces se cambia de título.
        isBodyScrollLocked()
      ) {
        return;
      }

      const deltaX = event.changedTouches[0].clientX - gesture.x;
      const deltaY = event.changedTouches[0].clientY - gesture.y;
      // Umbral y proporción idénticos a Perfil: evita confundir un scroll
      // vertical, pero permite cambiar de sección desde toda la superficie.
      if (Math.abs(deltaX) < 64 || Math.abs(deltaX) <= Math.abs(deltaY) * 1.25) {
        return;
      }

      navigate(deltaX < 0 ? "left" : "right");
    },
    [navigate],
  );

  const swipeHandlers = hasAdjacentPage
    ? {
        onTouchStartCapture: handleTouchStart,
        onTouchEndCapture: handleTouchEnd,
        onTouchCancelCapture: () => {
          pageSwipe.current = null;
        },
      }
    : {};

  return (
    <div
      className="min-h-screen"
      {...swipeHandlers}
      onClickCapture={captureDetailsSequence}
      data-mobile-user-page-swipe
    >
      {children}
    </div>
  );
}
