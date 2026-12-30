"use client";

// src/components/details/sections/DetailsArtworkSection.jsx
// Galería «Portadas y fondos» de la ficha (películas y series): barra de
// pestañas y filtros en escritorio, Restaurar y la fila de imágenes con su
// relevo (ArtworkRowSwap). El estado de los controles llega de
// useArtworkGalleryControls (`controls`); qué imágenes hay y cuál está
// elegida, de la ficha (`selection`). En el móvil la fila del título no tiene
// botones: pestañas, filtros y Restaurar están en la vista lateral que abre
// el título.

import { Swiper, SwiperSlide } from "swiper/react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, ImageIcon, RotateCcw } from "lucide-react";
import MenuCheckMark from "@/components/ui/MenuCheckMark";
import OptimizedImage from "@/components/ui/OptimizedImage";
import DetailsArrowCarousel from "@/components/details/DetailsArrowCarousel";
import SectionTitle from "@/components/details/SectionTitle";
import ArtworkRowSwap from "@/components/details/sections/ArtworkRowSwap";
import { artworkCardImage } from "@/lib/details/artworkCardImage";
import {
  ARTWORK_DESKTOP_TABS,
  ARTWORK_RES_OPTIONS,
  artworkImageAlt,
  artworkLoadingCardsCount,
  artworkResFilterLabel,
  artworkRowBreakpoints,
  artworkSelectKind,
  artworkTabLabel,
  imgResLabel,
} from "@/lib/details/artworkGallery";
import { useLanguage } from "@/lib/language/LanguageProvider";

const GLASS =
  "bg-black/20 bg-gradient-to-br from-white/10 via-white/5 to-black/40 backdrop-blur-[50px]";
const NO_TAP_HIGHLIGHT = { WebkitTapHighlightColor: "transparent" };

export default function DetailsArtworkSection({
  controls,
  activeImagesTab,
  title,
  onOpen,
  error,
  imagesLoading,
  initialized,
  rowIdentity,
  selection,
  rowRef,
  swiperRef,
  preloadImages,
  captureFlip,
  onReset,
  onSelectImage,
}) {
  const { t } = useLanguage();
  const {
    imagesResFilter,
    setImagesResFilter,
    artworkLanguages,
    toggleArtworkLanguage,
    artworkPreloadCount,
    artworkRowReady,
    setArtworkRowReady,
    resMenuOpen,
    setResMenuOpen,
    resMenuRef,
    artworkControlsWrapRef,
    artworkControlsBarRef,
    artworkTabPillRef,
    setArtworkTabsNode,
    selectArtworkTab,
  } = controls;

  return (
    <section className="mb-16 group/section" data-section-overflow ref={artworkControlsWrapRef}>
      {/* Cabecera: título y controles (pestañas y filtros) */}
      <div className="flex items-start justify-between gap-3 w-full">
        <SectionTitle
          title={t("Portadas y fondos")}
          onOpen={onOpen}
          icon={ImageIcon}
          className="!mb-5 sm:!mb-8 !w-auto flex-1 min-w-0 pr-4 sm:pr-6"
        />

        <div className="self-start shrink-0 flex items-center gap-2 sm:gap-3 h-10 md:h-11">
          {/* Escritorio: pestañas y filtros en línea */}
          <div
            ref={artworkControlsBarRef}
            className="relative hidden sm:flex items-center gap-3 flex-wrap justify-end h-10 md:h-11"
          >
            {/* Pestañas de tipo de imagen: Portada, Backdrop (con idioma:
                portada en modo backdrop y tarjetas backdrop), Fondo y Logo. */}
            <div
              ref={setArtworkTabsNode}
              data-flip-id="tabs"
              className={`relative flex isolate transform-gpu items-center rounded-2xl p-1 w-fit h-10 md:h-11 ${GLASS} shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)]`}
            >
              {/* Pastilla de la pestaña activa: se desliza (`placeTabPill`),
                  solo transform y ancho. */}
              <span
                ref={artworkTabPillRef}
                aria-hidden="true"
                className="pointer-events-none absolute left-0 top-1 bottom-1 rounded-xl bg-white/10 shadow-md opacity-0 transition-[transform,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              />
              {ARTWORK_DESKTOP_TABS.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  data-artwork-tab={tab}
                  aria-pressed={activeImagesTab === tab}
                  onClick={() => selectArtworkTab(tab)}
                  className={`relative h-8 md:h-9 px-3 rounded-xl text-xs font-semibold transition-colors duration-300
              ${
                activeImagesTab === tab
                  ? "text-white"
                  : "text-zinc-400 hover:text-white hover:bg-white/5"
              }`}
                  style={NO_TAP_HIGHLIGHT}
                >
                  {artworkTabLabel(tab)}
                </button>
              ))}
            </div>

            {/* Resolución */}
            <div ref={resMenuRef} data-flip-id="res" className="relative">
              <button
                type="button"
                onClick={() => setResMenuOpen((v) => !v)}
                className={`h-10 md:h-11 inline-flex isolate transform-gpu items-center justify-between gap-2 min-w-[150px]
            px-3 rounded-2xl transition-all duration-300
            ${GLASS} shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)]
            text-sm text-zinc-200 hover:bg-black/30`}
                aria-label={t("Resolución")}
                style={NO_TAP_HIGHLIGHT}
              >
                <span className="inline-flex items-center gap-2">
                  <span className="text-[10px] font-extrabold tracking-wider text-zinc-400/90">
                    {t("RES")}
                  </span>
                  <span className="font-semibold">
                    {artworkResFilterLabel(imagesResFilter)}
                  </span>
                </span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform ${resMenuOpen ? "rotate-180" : ""}`}
                />
              </button>

              <AnimatePresence>
                {resMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.98 }}
                    transition={{ duration: 0.14, ease: "easeOut" }}
                    className={`absolute isolate left-0 top-full z-[9999] mt-2 w-full rounded-2xl
                ${GLASS} shadow-[0_30px_80px_-15px_rgba(0,0,0,0.9)] overflow-hidden`}
                  >
                    <div className="py-1">
                      {ARTWORK_RES_OPTIONS.map((opt) => {
                        const active = imagesResFilter === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setImagesResFilter(opt.id);
                              setResMenuOpen(false);
                            }}
                            className={`w-full px-3 py-2 text-left text-sm flex items-center justify-between
                        transition ${active ? "bg-white/10 text-white" : "text-zinc-300 hover:bg-white/5"}`}
                          >
                            <span className="font-semibold">{opt.label}</span>
                            <MenuCheckMark active={active} icon={Check} className="text-emerald-300" />
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Idioma */}
            {activeImagesTab !== "background" && activeImagesTab !== "backdrops" && (
              <div
                data-flip-id="lang"
                className={`flex isolate transform-gpu rounded-2xl p-1 h-10 md:h-11 items-center ${GLASS} shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)]`}
                aria-label={t("Idioma")}
              >
                <button
                  type="button"
                  onClick={() => toggleArtworkLanguage("es")}
                  aria-pressed={artworkLanguages.includes("es")}
                  className={`h-8 md:h-9 px-3 rounded-xl text-xs font-semibold transition-all
                ${artworkLanguages.includes("es") ? "bg-white/10 text-white shadow-md" : "text-zinc-400 hover:text-white hover:bg-white/10"}`}
                  style={NO_TAP_HIGHLIGHT}
                >
                  ES
                </button>
                <button
                  type="button"
                  onClick={() => toggleArtworkLanguage("en")}
                  aria-pressed={artworkLanguages.includes("en")}
                  className={`h-8 md:h-9 px-3 rounded-xl text-xs font-semibold transition-all
                ${artworkLanguages.includes("en") ? "bg-white/10 text-white shadow-md" : "text-zinc-400 hover:text-white hover:bg-white/10"}`}
                  style={NO_TAP_HIGHLIGHT}
                >
                  {t("EN")}
                </button>
              </div>
            )}
          </div>

          {/* Restaurar: solo desde 640px. */}
          <button
            type="button"
            onClick={() => {
              captureFlip();
              onReset();
            }}
            className={`sv-optical hidden sm:inline-flex isolate items-center justify-center w-10 h-10 md:w-11 md:h-11 rounded-2xl
        transition-all ${GLASS} shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)] transform-gpu
        text-red-400 hover:bg-red-500/20 hover:text-red-300 hover:shadow-[0_0_15px_rgba(239,68,68,0.3)]`}
            aria-label={t("Restaurar valores por defecto")}
            style={NO_TAP_HIGHLIGHT}
          >
            <RotateCcw className="w-5 h-5" />
          </button>
        </div>
      </div>

      {!!error && <div className="text-sm text-red-400 mb-3">{t(error)}</div>}

      <ArtworkRowSwap
        identity={rowIdentity}
        selection={selection}
        tab={activeImagesTab}
        imagesLoading={imagesLoading}
        ready={artworkRowReady}
        onReady={() => setArtworkRowReady(true)}
        rowRef={rowRef}
        preloadImages={preloadImages}
        render={(rowSelection, rowImagesTab, rowStale, rowMountLimit) => {
          const { ordered, isPoster, isLogoTab, aspect, activePath } = rowSelection;
          const isBackdropLike = !isPoster;
          const breakpoints = artworkRowBreakpoints(isPoster);
          const loadingCardsCount = artworkLoadingCardsCount(ordered, isPoster);

          const loadingCarousel = (
            <Swiper
              key={`${rowImagesTab}-loading`}
              spaceBetween={12}
              slidesPerView={isBackdropLike ? 2 : 3}
              breakpoints={breakpoints}
              allowTouchMove={false}
              className="pt-3 pb-8"
            >
              {Array.from({ length: loadingCardsCount }).map((_, index) => (
                <SwiperSlide key={`${rowImagesTab}-loading-${index}`} className="h-full pt-1 pb-3">
                  <div
                    className={`w-full overflow-hidden rounded-card bg-zinc-900 shadow-md animate-pulse ${aspect}`}
                    aria-hidden="true"
                  />
                </SwiperSlide>
              ))}
            </Swiper>
          );

          if ((!ordered || ordered.length === 0) && (imagesLoading || !initialized)) {
            return (
              <div className="relative overflow-x-hidden overflow-y-visible">
                {loadingCarousel}
              </div>
            );
          }

          if (!ordered || ordered.length === 0) {
            return (
              <div className="text-sm text-zinc-400">
                {t("No hay imágenes disponibles con los filtros actuales.")}
              </div>
            );
          }

          const selectKind = artworkSelectKind({ ...rowSelection, tab: rowImagesTab });
          const imgAlt = artworkImageAlt(rowSelection, title);
          const visible = rowMountLimit ? ordered.slice(0, rowMountLimit) : ordered;

          return (
            <div
              ref={rowRef}
              aria-busy={rowStale || undefined}
              className={`relative overflow-visible ${rowStale ? "pointer-events-none" : ""}`}
            >
              {!artworkRowReady && loadingCarousel}

              {artworkRowReady && (
                <DetailsArrowCarousel
                  key={rowImagesTab}
                  onSwiper={(swiper) => {
                    swiperRef.current = swiper;
                  }}
                  spaceBetween={12}
                  slidesPerView={isBackdropLike ? 2 : 3}
                  breakpoints={breakpoints}
                  className="pt-3 pb-8"
                  arrowClassName="top-3 bottom-8"
                >
                  {visible.map((img, index) => {
                    const filePath = img?.file_path;
                    if (!filePath) return null;

                    const isActive = activePath === filePath;
                    const resText = imgResLabel(img);
                    const isPriority = index < artworkPreloadCount;
                    const {
                      src: imgSrc,
                      srcSet: imgSrcSet,
                      sizes: imgSizes,
                    } = artworkCardImage(rowSelection, filePath);
                    const select = () => {
                      if (!isActive) captureFlip();
                      onSelectImage(selectKind, filePath);
                    };

                    return (
                      <SwiperSlide
                        key={filePath}
                        data-artwork-path={filePath}
                        className="h-full pt-1 pb-3"
                      >
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={select}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              select();
                            }
                          }}
                          // Solo la tarjeta seleccionada dibuja su borde verde. Las
                          // demás permanecen limpias, incluso al hacer hover.
                          className={`group relative w-full rounded-card overflow-hidden bg-zinc-900 shadow-md cursor-pointer
                        transition-all duration-300 transform-gpu hover:-translate-y-1
                        after:pointer-events-none after:absolute after:inset-0 after:z-30 after:rounded-[inherit] after:content-[''] after:transition-shadow after:duration-300
                        ${
                          isActive
                            ? "shadow-[0_0_12px_rgba(16,185,129,0.35)] after:shadow-[inset_0_0_0_2px_rgba(52,211,153,1)] hover:shadow-[0_0_16px_rgba(16,185,129,0.45)]"
                            : "hover:shadow-yellow-900/20"
                        }`}
                          aria-label={t("Seleccionar")}
                          style={NO_TAP_HIGHLIGHT}
                        >
                          <div
                            className={`relative w-full overflow-hidden ${aspect} ${isLogoTab ? "bg-gradient-to-br from-white/10 via-black/50 to-black/70" : "bg-black/40"}`}
                          >
                            {/* Relleno de los logos en el envoltorio:
                                `sv-crisp-zoom` ignora el `p-4` del padre. */}
                            <div className={`absolute ${isLogoTab ? "inset-4" : "inset-0"}`}>
                              <OptimizedImage
                                src={imgSrc}
                                srcSet={imgSrcSet}
                                sizes={imgSizes}
                                alt={imgAlt}
                                loading={isPriority ? "eager" : "lazy"}
                                fetchPriority={isPriority ? "high" : undefined}
                                decoding="async"
                                className={`w-full h-full ${isLogoTab ? "object-contain" : "object-cover"} transition-transform duration-500 ease-out
                            sv-crisp-zoom [--sv-zoom:1.08] group-hover:scale-100`}
                              />
                            </div>
                            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />
                          </div>

                          {isActive && (
                            <div className="absolute top-2 right-2 w-4 h-4 bg-emerald-400 rounded-full shadow-lg shadow-emerald-500/50 ring-2 ring-white/20" />
                          )}

                          {resText && (
                            <div className="absolute bottom-2.5 left-2.5 opacity-0 group-hover:opacity-100 transition-all duration-300 translate-y-1 group-hover:translate-y-0 z-10 pointer-events-none">
                              <span className="inline-flex items-center gap-1.5 text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-zinc-300">
                                <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 shadow-[0_0_6px_rgba(255,255,255,0.4)]" />
                                {resText}
                              </span>
                            </div>
                          )}
                        </div>
                      </SwiperSlide>
                    );
                  })}
                </DetailsArrowCarousel>
              )}
            </div>
          );
        }}
      />
    </section>
  );
}
