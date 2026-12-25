"use client";

// src/components/details/sections/DetailsVideosRow.jsx
// Fila «Tráiler y vídeos» de la ficha: tráileres, teasers y clips de TMDb
// (useTitleVideos). Al pulsar una tarjeta se abre el reproductor.

import { useEffect, useRef } from "react";
import { SwiperSlide } from "swiper/react";
import { MonitorPlay, Play } from "lucide-react";
import OptimizedImage from "@/components/ui/OptimizedImage";
import DetailsArrowCarousel from "@/components/details/DetailsArrowCarousel";
import SectionTitle from "@/components/details/SectionTitle";
import {
  isTrailerVideo,
  videoCardImage,
  videoPublishedDate,
} from "@/lib/details/videos";
import { useLanguage } from "@/lib/language/LanguageProvider";
import { tr } from "@/lib/language/activeLanguage";
import { observeNearViewport } from "@/lib/ui/nearViewport";

// Punto de «OFICIAL»: late solo cerca de la pantalla. Con todos los vídeos
// latiendo a la vez (hasta 20), la ficha entera se recomponía sin parar aunque
// la fila ni se viera.
function OfficialDot() {
  const ref = useRef(null);
  useEffect(() => observeNearViewport(ref.current), []);
  return (
    <span
      ref={ref}
      className="w-1.5 h-1.5 rounded-full bg-yellow-400 shadow-[0_0_6px_rgba(250,204,21,0.8)] data-[sv-near]:animate-pulse"
    />
  );
}

export default function DetailsVideosRow({
  videos,
  loading,
  resolved,
  error,
  fallbackPath,
  onOpen,
  onPlay,
}) {
  const language = useLanguage();
  const { t } = language;
  return (
    <section className="mt-6 group/section">
      <SectionTitle
        title={t("Tráiler y vídeos")}
        onOpen={onOpen}
        icon={MonitorPlay}
      />

      <div className="rounded-card p-0 mb-10">
        {loading && (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="relative isolate overflow-hidden rounded-card border border-transparent bg-black/20 bg-gradient-to-br from-white/10 via-transparent to-black/40 backdrop-blur-lg shadow-lg transform-gpu animate-pulse sm:border-white/5"
                aria-hidden="true"
              >
                <div className="relative z-10 aspect-video bg-white/5">
                  <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="w-14 h-14 rounded-full bg-yellow-400/10" />
                  </div>
                </div>

                <div className="relative z-10 flex flex-col shrink-0 h-[120px] p-4 w-full">
                  <div className="h-4 w-3/4 rounded bg-white/10" />
                  <div className="mt-3 flex gap-2">
                    <div className="h-5 w-16 rounded-full bg-white/10" />
                    <div className="h-5 w-14 rounded-full bg-white/10" />
                    <div className="h-5 w-10 rounded-full bg-white/10" />
                  </div>
                  <div className="mt-auto flex items-center gap-2">
                    <div className="h-3 w-14 rounded bg-white/10" />
                    <div className="h-3 w-1 rounded-full bg-white/10" />
                    <div className="h-3 w-20 rounded bg-white/10" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {!!error && (
          <div className="text-sm text-red-400">
            {t(error)}
          </div>
        )}

        {resolved &&
          !loading &&
          !error &&
          videos.length === 0 && (
            <div className="text-sm text-zinc-400">
              {t("No hay tráileres o vídeos disponibles en TMDb para este título.")}
            </div>
          )}

        {videos.length > 0 && (
          <DetailsArrowCarousel
            spaceBetween={12}
            slidesPerView={2}
            breakpoints={{
              640: { slidesPerView: 2, spaceBetween: 16 },
              768: { slidesPerView: 3, spaceBetween: 16 },
              1024: { slidesPerView: 4, spaceBetween: 16 },
              1280: { slidesPerView: 4, spaceBetween: 16 },
            }}
            className="pb-2"
          >
            {videos.slice(0, 20).map((v) => {
              const publishedDate = videoPublishedDate(v, language);
              const trailer = isTrailerVideo(v);

              return (
                <SwiperSlide
                  key={`${v.site}:${v.key}`}
                  className="h-full"
                >
                  <button
                    type="button"
                    onClick={() => onPlay(v)}
                    aria-label={v.name || t("Ver vídeo")}
                    className="relative isolate w-full h-full text-left flex flex-col rounded-card overflow-hidden bg-black/20 bg-gradient-to-br from-white/10 via-transparent to-black/40 backdrop-blur-lg shadow-lg transform-gpu transition-all group"
                  >
                    <div className="relative z-10 aspect-video overflow-hidden">
                      <OptimizedImage
                        src={videoCardImage(v, fallbackPath)}
                        alt={v.name || t("Video")}
                        className="w-full h-full object-cover transition-transform duration-500 sv-crisp-zoom group-hover:scale-100 motion-reduce:transition-none"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                      <div className="absolute inset-0 flex items-center justify-center">
                        <div
                          className="w-14 h-14 rounded-full bg-yellow-400/15 flex scale-100 items-center justify-center transition-transform group-hover:scale-105 backdrop-blur-md motion-reduce:transition-none"
                        >
                          <Play className="w-7 h-7 text-yellow-200 translate-x-[1px]" />
                        </div>
                      </div>
                    </div>

                    <div className="relative z-10 flex flex-col shrink-0 h-[120px] p-4 items-start w-full">
                      {/* Titulo arriba (1 linea siempre) */}
                      <div className="w-full min-h-[22px]">
                        <div className="font-bold text-white leading-snug text-sm sm:text-[16px] line-clamp-1 truncate">
                          {v.name || t("Vídeo")}
                        </div>
                      </div>

                      {/* Propiedades debajo, alineadas a la izquierda */}
                      <div className="mt-2 flex items-center gap-3 w-full overflow-hidden">
                        <div className="flex items-center gap-3 flex-nowrap overflow-x-auto no-scrollbar pb-1">
                          {/* Label de Oficial */}
                          {v.official && (
                            <span className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-yellow-400">
                              <OfficialDot />
                              {tr("OFFICIAL")}
                            </span>
                          )}

                          {/* Label de Tipo (Trailer, Teaser, etc) */}
                          {v.type && (
                            <span
                              className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 text-[9px] sm:text-[10px] font-black uppercase tracking-widest ${trailer ? "text-red-300" : "text-sky-300"}`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${trailer ? "bg-red-400 shadow-[0_0_6px_rgba(248,113,113,0.8)]" : "bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.8)]"}`}
                              />
                              {v.type}
                            </span>
                          )}

                          {/* Label de Idioma */}
                          {v.iso_639_1 && (
                            <span className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-zinc-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 shadow-[0_0_6px_rgba(255,255,255,0.4)]" />
                              {v.iso_639_1}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Fuente y fecha abajo, mismo margen izquierdo */}
                      <div className="mt-2 pt-0 text-xs text-zinc-400 flex items-center gap-2">
                        <span className="font-semibold text-zinc-200">
                          {v.site || "—"}
                        </span>
                        {publishedDate && (
                          <>
                            <span className="text-zinc-600">
                              ·
                            </span>
                            <span className="shrink-0">
                              {publishedDate}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>
                </SwiperSlide>
              );
            })}
          </DetailsArrowCarousel>
        )}
      </div>
    </section>
  );
}
