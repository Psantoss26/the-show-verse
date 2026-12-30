"use client";

// Sección «Temporadas» de la ficha completa (DetailsClient), y también de la
// vista de teléfono (`phoneLayout`) y la vista ancha (`modalLayout`) de
// DetailModal, con dos vistas:
//   - Tarjetas: las tarjetas completas (SeasonCard) en rejilla, como máximo
//     dos filas (6 temporadas) y un botón para ver el resto.
//   - Pósters: solo el póster de cada temporada en fila horizontal, como los
//     carruseles de Reparto y Recomendaciones.
//
// La vista elegida y el desplegado viven AQUÍ y no en DetailsClient: cambiar
// de vista solo re-renderiza esta sección, no la ficha entera. La vista se
// recuerda en el navegador.
//
// Cambio de vista animado (Web Animations API, sin Framer: ver FadePresence):
// las temporadas de la vista actual se apagan, la nueva entra en cascada y lo
// que hay debajo se desliza a su sitio. El selector cambia al momento; la
// vista pintada (`shownView`) cambia al terminar la salida. Con movimiento
// reducido el cambio es directo.
//
// Todo en el compositor, para que vaya fluido en la app de Android:
// - La sección toma su alto nuevo de una vez; lo de debajo se mueve con el
//   FLIP de tabPanelFlip.js. Animar `height` recolocaba y repintaba la ficha
//   entera en cada fotograma.
// - Se funde cada temporada (seasonsViewSwap.js), no el contenedor: con
//   `opacity` en un antepasado, el cristal de las tarjetas se queda sin fondo
//   y sale de la capa de cristal compartida. Sin `filter: blur()`.

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { SwiperSlide } from "swiper/react";
import { ChevronDown, ChevronUp, GalleryHorizontalEnd, Layers, LayoutGrid, Loader2 } from "lucide-react";
import DetailsArrowCarousel from "@/components/details/DetailsArrowCarousel";
import SectionTitle from "@/components/details/SectionTitle";
import SeasonCard, { SeasonPosterCard } from "@/components/details/SeasonCard";
import LiquidGlassOpticalLayers from "@/components/ui/LiquidGlassOpticalLayers";
import { LIQUID_GLASS_CARD } from "@/lib/ui/liquidGlass";
import { detailsRowImageLoading } from "@/lib/tmdb/imageSrcSet";
import {
  SEASON_ITEM_SELECTOR,
  seasonEnterKeyframes,
  seasonExitKeyframes,
  seasonFadeTargets,
} from "@/lib/details/seasonsViewSwap";
import { flipCandidates, flipShifts, playFlip, readTops } from "@/lib/ui/tabPanelFlip";
import { tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

const VIEW_KEY = "showverse:details:seasonsView";
const VIEWS = [
  { id: "cards", get label() { return tr("Tarjetas"); }, icon: LayoutGrid },
  { id: "posters", get label() { return tr("Pósters"); }, icon: GalleryHorizontalEnd },
];
// Dos filas de la rejilla de escritorio (3 columnas).
const COLLAPSED_CARDS = 6;
const MOBILE_QUERY = "(max-width: 640px)";

const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";
const EASE_IN = "cubic-bezier(0.4, 0, 1, 1)";
const EXIT_MS = 160;
const ENTER_MS = 380;
const ENTER_STAGGER_MS = 35;
// Solo escalonan las primeras: las que quedan fuera de la fila o de la
// pantalla entran con la última, sin alargar el cambio.
const ENTER_STAGGER_MAX = 6;

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function subscribeMobile(callback) {
  if (typeof window === "undefined") return () => {};
  const media = window.matchMedia(MOBILE_QUERY);
  if (media.addEventListener) {
    media.addEventListener("change", callback);
    return () => media.removeEventListener("change", callback);
  }
  media.addListener(callback);
  return () => media.removeListener(callback);
}

function getMobileSnapshot() {
  if (typeof window === "undefined") return false;
  return window.matchMedia(MOBILE_QUERY).matches;
}

function readSavedView() {
  try {
    const saved = window.localStorage.getItem(VIEW_KEY);
    return VIEWS.some((view) => view.id === saved) ? saved : null;
  } catch {
    return null;
  }
}

export function computeDefaultSeasonsView(itemsCount, isMobile) {
  // Serie con 1 sola temporada: vista de recuadro ("cards") tanto en móvil como en escritorio.
  if (itemsCount === 1) return "cards";
  // Serie con 2 o 3 temporadas en escritorio: recuadros ("cards") para aprovechar el ancho horizontal.
  if (!isMobile && (itemsCount === 2 || itemsCount === 3)) return "cards";
  // En móvil con más de 1 temporada: por defecto carrusel de pósters ("posters").
  if (isMobile) return "posters";
  // Series de más de 3 temporadas en escritorio: preferencia guardada o pósters por defecto.
  const saved = readSavedView();
  return saved || "posters";
}

export default function SeasonsSection({
  items = [],
  loading = false,
  onOpenAll,
  phoneLayout = false,
  // Vista ancha de DetailModal: cabecera pequeña como el resto de secciones
  // del modal, y columnas y carrusel según el ancho del PANEL (que cambia con
  // el tirador del drawer), no el de la ventana.
  modalLayout = false,
  isMobile: isMobileProp,
}) {
  const { t } = useLanguage();
  const isMobileViewport = useSyncExternalStore(
    subscribeMobile,
    getMobileSnapshot,
    () => false,
  );
  const isMobile = Boolean(phoneLayout || isMobileProp || isMobileViewport);

  const [view, setView] = useState(() =>
    computeDefaultSeasonsView(items.length, isMobile),
  );
  // Vista pintada: va detrás de `view` mientras dura la salida de la anterior.
  const [shownView, setShownView] = useState(view);
  const [swapCount, setSwapCount] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const wrapperRef = useRef(null);
  const contentRef = useRef(null);
  // Cambio en curso: posiciones de partida de lo que hay debajo (para el FLIP),
  // fundidos vivos y desplazamientos vivos (para cortarlos si se vuelve a
  // pulsar antes de que acabe).
  const transitionRef = useRef({ token: 0, topsBefore: null, fades: [], flips: [] });

  const seriesSignature = items.map((s) => s.seasonId ?? s.seasonNumber ?? s.key).join(",");

  // Tras montar o cambiar de serie/viewport:
  // - Si tiene 1 temporada: vista de recuadro ("cards") en móvil y en escritorio.
  // - Si tiene 2 o 3 temporadas en escritorio: recuadros ("cards") para llenar las columnas.
  // - En móvil con más de 1 temporada: pósters en carrusel horizontal ("posters").
  // - Para series de más de 3 temporadas en escritorio: preferencia guardada o "posters".
  useEffect(() => {
    const next = computeDefaultSeasonsView(items.length, isMobile);
    // Vista por defecto (montaje, otra serie, otro viewport): sin animación.
    stopTransition();
    setView(next);
    setShownView(next);
  }, [isMobile, items.length, seriesSignature]);

  // Corta el cambio en curso. Encadenando cambios, los desplazamientos siguen:
  // la medida siguiente incluye su `translate` y el nuevo FLIP arranca desde
  // donde se ve cada cosa.
  function stopTransition({ keepFlips = false } = {}) {
    const current = transitionRef.current;
    current.token += 1;
    current.topsBefore = null;
    current.fades.forEach((animation) => animation.cancel());
    current.fades = [];
    if (!keepFlips) {
      current.flips.forEach((animation) => animation.cancel());
      current.flips = [];
    }
  }

  // Funde las temporadas de la vista pintada. `startOpacity` (salida): la
  // opacidad con que se veía cada pieza al cortar un fundido a medias, para
  // que la salida arranque desde ahí y no salte a 1.
  function fadeItems(content, { enter, startOpacity = null }) {
    const animations = [];
    content.querySelectorAll(SEASON_ITEM_SELECTOR).forEach((item, index) => {
      const targets = seasonFadeTargets(item);
      const isWholeItem = targets.length === 1 && targets[0] === item;
      const keyframes = enter ? seasonEnterKeyframes(isWholeItem) : seasonExitKeyframes(isWholeItem);
      const options = enter
        ? {
            duration: ENTER_MS,
            delay: Math.min(index, ENTER_STAGGER_MAX) * ENTER_STAGGER_MS,
            easing: EASE_OUT,
            fill: "backwards",
          }
        : { duration: EXIT_MS, easing: EASE_IN, fill: "forwards" };
      for (const target of targets) {
        const from = startOpacity?.get(target);
        const frames = from == null ? keyframes : [{ ...keyframes[0], opacity: from }, ...keyframes.slice(1)];
        animations.push(target.animate(frames, options));
      }
    });
    return animations;
  }

  // Entrada de la vista nueva: corre antes de pintar, así que el primer
  // fotograma ya sale con las temporadas ocultas y lo de debajo donde estaba.
  useLayoutEffect(() => {
    const current = transitionRef.current;
    const wrapper = wrapperRef.current;
    const content = contentRef.current;
    const before = current.topsBefore;
    if (!before || !wrapper || !content) return;
    current.topsBefore = null;
    // La salida dejó las temporadas a opacidad 0 (`fill: forwards`), pero ya
    // no están en el DOM; los desplazamientos anteriores ya están medidos.
    current.fades.forEach((animation) => animation.cancel());
    current.flips.forEach((animation) => animation.cancel());

    current.flips = playFlip(flipShifts(before, readTops(before.keys()), window.innerHeight));
    current.fades = fadeItems(content, { enter: true });
    const token = current.token;
    Promise.all(current.fades.map((animation) => animation.finished))
      .then(() => {
        if (transitionRef.current.token === token) transitionRef.current.fades = [];
      })
      .catch(() => {
        // Cancelada por otro cambio: ese limpia.
      });
  }, [shownView, swapCount]);

  const chooseView = (next) => {
    // Ya es la vista elegida (pintada o entrando).
    if (next === view) return;
    setView(next);
    const content = contentRef.current;
    if (!content || !wrapperRef.current || prefersReducedMotion() || typeof content.animate !== "function") {
      stopTransition();
      setShownView(next);
    } else {
      // Salida: las temporadas de la vista actual (o de la que estaba
      // entrando) se apagan en su sitio.
      let startOpacity = null;
      if (transitionRef.current.fades.length) {
        startOpacity = new Map();
        content.querySelectorAll(SEASON_ITEM_SELECTOR).forEach((item) => {
          for (const target of seasonFadeTargets(item)) {
            startOpacity.set(target, Number(getComputedStyle(target).opacity));
          }
        });
      }
      stopTransition({ keepFlips: true });
      const exit = fadeItems(content, { enter: false, startOpacity });
      const current = transitionRef.current;
      current.fades = exit;
      const token = current.token;
      Promise.all(exit.map((animation) => animation.finished))
        .then(() => {
          const wrapper = wrapperRef.current;
          if (transitionRef.current.token !== token || !wrapper) return;
          // Posiciones de partida para el FLIP, con la vista vieja aún puesta.
          transitionRef.current.topsBefore = readTops(flipCandidates(wrapper));
          setShownView(next);
          // Vuelta a la vista que se estaba apagando: no cambia `shownView`,
          // pero la entrada tiene que correr igual.
          setSwapCount((count) => count + 1);
        })
        .catch(() => {
          // Cancelada por otro cambio.
        });
    }
    // Solo guardamos en localStorage para series de más de 3 temporadas en escritorio,
    // garantizando que las series de 1-3 temporadas abran siempre en recuadros en escritorio.
    if (!isMobile && items.length > 3) {
      try {
        window.localStorage.setItem(VIEW_KEY, next);
      } catch {
        // Sin almacenamiento: la vista vale para esta visita.
      }
    }
  };

  const hiddenCount = Math.max(0, items.length - COLLAPSED_CARDS);
  const visibleCards = expanded ? items : items.slice(0, COLLAPSED_CARDS);

  return (
    <section className={`${phoneLayout ? "" : modalLayout ? "@container" : "mb-12"} group/section`}>
      <div className={`flex w-full justify-between gap-3 ${modalLayout ? "mb-4 items-center" : "items-start"} ${phoneLayout ? "flex-wrap" : ""}`}>
        {modalLayout ? (
          <h3 className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
            <Layers className="h-4 w-4" aria-hidden="true" />
            {t("Temporadas")}
          </h3>
        ) : (
          <SectionTitle
            title={t("Temporadas")}
            icon={Layers}
            onOpen={onOpenAll}
            className={`!mb-5 sm:!mb-8 !w-auto flex-1 min-w-0 pr-4 sm:pr-6 ${phoneLayout ? "basis-64 [&>div:last-child]:overflow-hidden" : ""}`}
          />
        )}
        <div
          role="group"
          aria-label={t("Vista de las temporadas")}
          className={`relative isolate flex shrink-0 items-center gap-1 overflow-hidden rounded-full p-1 ${modalLayout ? "" : "self-start"} ${LIQUID_GLASS_CARD}`}
        >
          {/* Sin la elevación de la barra: su sombra de 40 px asomaba como un difuminado bajo esta píldora tan pequeña. */}
          <LiquidGlassOpticalLayers />
          {VIEWS.map((option) => {
            const Icon = option.icon;
            const active = view === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => chooseView(option.id)}
                aria-pressed={active}
                aria-label={t("Vista {value}", { value: option.label.toLowerCase() })}
                title={t("Vista {value}", { value: option.label.toLowerCase() })}
                className={[
                  "sv-optical relative z-10 grid h-9 w-9 place-items-center rounded-full transition-[color,background-color,box-shadow,transform] duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300",
                  active
                    ? "bg-white/[0.16] text-white shadow-[0_6px_18px_-8px_rgba(0,0,0,0.9)]"
                    : phoneLayout
                      ? "text-white/65"
                      : "text-white/65 hover:bg-white/[0.08] hover:text-white",
                ].join(" ")}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </div>

      {loading && items.length === 0 ? (
        <div className="flex justify-center py-10">
          <Loader2 className="animate-spin text-white/50" aria-label={t("Cargando temporadas")} />
        </div>
      ) : (
      // `relative z-[1]`: lo que hay debajo sube o baja con el FLIP y, mientras,
      // las temporadas nuevas se pintan por encima (el menú sticky va en z-30).
      <div ref={wrapperRef} className="relative z-[1]">
      <div ref={contentRef}>
      {shownView === "posters" ? (
        <DetailsArrowCarousel
          spaceBetween={12}
          slidesPerView={3}
          breakpointsBase={phoneLayout || modalLayout ? "container" : "window"}
          // En el modal, sin flechas como el resto de sus carruseles: quedan
          // apretadas contra los bordes del panel.
          showArrows={!phoneLayout && !modalLayout}
          observeParents={!phoneLayout && !modalLayout}
          breakpoints={phoneLayout ? { 480: { slidesPerView: 3, spaceBetween: 14 } } : modalLayout ? {
            460: { slidesPerView: 4, spaceBetween: 12 },
            640: { slidesPerView: 5, spaceBetween: 14 },
            840: { slidesPerView: 6, spaceBetween: 16 },
          } : {
            500: { slidesPerView: 3, spaceBetween: 14 },
            768: { slidesPerView: 4, spaceBetween: 16 },
            1024: { slidesPerView: 5, spaceBetween: 18 },
            1280: { slidesPerView: 6, spaceBetween: 20 },
          }}
          className={phoneLayout ? "pb-2" : modalLayout ? "pb-2 !overflow-visible" : "pb-8 !overflow-visible"}
        >
          {items.map(({ key, ...season }, index) => (
            <SwiperSlide key={key}>
              {/* Vista de teléfono del modal lateral: sin hover, como el
                  resto de secciones (el diseño que se replica es el táctil). */}
              <div data-season-item>
                <SeasonPosterCard
                  {...season}
                  enableHover={!phoneLayout}
                  imageLoading={detailsRowImageLoading(index)}
                />
              </div>
            </SwiperSlide>
          ))}
        </DetailsArrowCarousel>
      ) : (
        <>
          <div className={`grid grid-cols-1 gap-4 ${phoneLayout ? "" : modalLayout ? "@lg:grid-cols-2 @3xl:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-3"}`}>
            {visibleCards.map(({ key, ...season }, index) => (
              <div key={key} data-season-item>
                <SeasonCard
                  {...season}
                  modal={modalLayout}
                  enableHover={!phoneLayout}
                  imageLoading={detailsRowImageLoading(index)}
                />
              </div>
            ))}
          </div>
          {hiddenCount > 0 ? (
            <div data-season-item className="mt-5 flex justify-center">
              <button
                type="button"
                onClick={() => setExpanded((value) => !value)}
                aria-expanded={expanded}
                className={`inline-flex min-h-10 items-center gap-2 rounded-full bg-black/20 bg-gradient-to-br from-white/10 via-white/5 to-black/40 px-5 text-sm font-bold text-zinc-200 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)] backdrop-blur-[50px] transition ${phoneLayout ? "" : "hover:text-white"} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400`}
              >
                {expanded ? (
                  <>
                    {t("Ver menos")}
                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  </>
                ) : (
                  <>{t("Ver {hiddenCount} {value}", { hiddenCount, value: hiddenCount === 1 ? t("temporada más") : t("temporadas más") })}
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
          ) : null}
        </>
      )}
      </div>
      </div>
      )}
    </section>
  );
}
