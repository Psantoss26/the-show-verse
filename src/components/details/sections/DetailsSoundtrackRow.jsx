"use client";

// src/components/details/sections/DetailsSoundtrackRow.jsx
// Fila «Soundtrack y música» de la ficha: pistas de Spotify, iTunes o Deezer
// (useSoundtrack). Al pulsar una se abre el reproductor del soundtrack.

import { SwiperSlide } from "swiper/react";
import { Music2 } from "lucide-react";
import OptimizedImage from "@/components/ui/OptimizedImage";
import DetailsArrowCarousel from "@/components/details/DetailsArrowCarousel";
import SectionTitle from "@/components/details/SectionTitle";
import { getSoundtrackSourceBadge } from "@/lib/details/soundtrackSource";
import { useLanguage } from "@/lib/language/LanguageProvider";

export default function DetailsSoundtrackRow({
  tracks,
  loading,
  resolved,
  error,
  spotifySearchUrl,
  onOpen,
  onPlay,
}) {
  const { t } = useLanguage();
  return (
    <section className="mt-2 mb-10 group/section">
      <SectionTitle
        title={t("Soundtrack y música")}
        onOpen={onOpen}
        icon={Music2}
      />

      {loading && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {Array.from({ length: 5 }).map((_, index) => (
            <div
              key={index}
              className="relative isolate overflow-hidden rounded-card border border-transparent bg-black/20 bg-gradient-to-br from-white/10 via-transparent to-black/40 backdrop-blur-lg shadow-lg transform-gpu animate-pulse sm:border-white/5"
              aria-hidden="true"
            >
              <div className="relative z-10 aspect-square bg-white/5">
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="w-14 h-14 rounded-full bg-yellow-400/10" />
                </div>
              </div>
              <div className="relative z-10 flex flex-col shrink-0 h-[144px] p-4 w-full">
                <div className="h-4 w-3/4 rounded bg-white/10" />
                <div className="mt-2 h-3 w-1/2 rounded bg-white/10" />
                <div className="mt-3 h-3 w-1/3 rounded bg-white/10" />
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading &&
        resolved &&
        tracks.length === 0 && (
          // Sin borde en reposo, igual que las tarjetas de pista
          // de al lado. Sin anillo de hover: no es interactivo.
          <div className="relative isolate overflow-hidden rounded-card bg-black/20 bg-gradient-to-br from-white/10 via-transparent to-black/40 backdrop-blur-lg shadow-lg transform-gpu p-5 text-sm text-zinc-400">
            <div className="relative z-10">
              {t(error) ||
                t("No se encontraron canciones de Spotify para este título.")}
              {spotifySearchUrl && (
                <a
                  href={spotifySearchUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="ml-2 font-bold text-yellow-300 hover:text-yellow-200"
                >
                  {t("Buscar en Spotify")}
                </a>
              )}
            </div>
          </div>
        )}

      {tracks.length > 0 && (
        <DetailsArrowCarousel
          spaceBetween={12}
          slidesPerView={2}
          breakpoints={{
            640: { slidesPerView: 2, spaceBetween: 16 },
            768: { slidesPerView: 3, spaceBetween: 16 },
            1024: { slidesPerView: 4, spaceBetween: 16 },
            1280: { slidesPerView: 5, spaceBetween: 16 },
          }}
          className="pb-2"
        >
          {tracks.map((track) => {
            const sourceBadge = getSoundtrackSourceBadge(
              track.source,
            );

            return (
              <SwiperSlide
                key={track.id}
                className="h-full"
              >
                <button
                  type="button"
                  onClick={() => onPlay(track.id)}
                  aria-label={
                    track.trackName || t("Reproducir música")
                  }
                  className="relative isolate w-full h-full text-left flex flex-col rounded-card overflow-hidden bg-black/20 bg-gradient-to-br from-white/10 via-transparent to-black/40 backdrop-blur-lg shadow-lg transform-gpu transition-all group"
                >
                  <div className="relative z-10 aspect-square overflow-hidden bg-black/40">
                    {/* Fondo desenfocado para rellenar los bordes de la portada
                        cuadrada. En táctil no va: las carátulas son cuadradas
                        y lo tapan, y era un desenfoque por tarjeta. */}
                    <OptimizedImage
                      src={
                        track.artworkUrl ||
                        "/placeholder.png"
                      }
                      alt=""
                      loading="lazy"
                      decoding="async"
                      fetchPriority="low"
                      className="absolute inset-0 w-full h-full object-cover opacity-30 blur-xl transform-gpu scale-110 pointer-coarse:hidden"
                      aria-hidden="true"
                    />
                    {/* Portada completa sin recortes */}
                    <OptimizedImage
                      src={
                        track.artworkUrl ||
                        "/placeholder.png"
                      }
                      alt=""
                      loading="lazy"
                      decoding="async"
                      fetchPriority="low"
                      className="absolute inset-0 w-full h-full object-contain transition-transform duration-500 sv-crisp-zoom group-hover:scale-100 drop-shadow-2xl motion-reduce:transition-none"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent pointer-events-none" />
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="w-14 h-14 rounded-full bg-yellow-400/15 flex scale-100 items-center justify-center transition-transform group-hover:scale-105 backdrop-blur-md motion-reduce:transition-none">
                        <Music2 className="w-7 h-7 text-yellow-200" />
                      </div>
                    </div>
                  </div>

                  <div className="relative z-10 flex flex-col shrink-0 h-[144px] p-4 items-start w-full overflow-hidden">
                    <div className="w-full h-[40px] sm:h-[44px] mb-1">
                      <div
                        className="font-bold text-white leading-snug text-sm sm:text-[16px] line-clamp-2"
                        title={track.trackName}
                      >
                        {track.trackName}
                      </div>
                    </div>

                    <div className="w-full">
                      <div
                        className="truncate text-xs font-medium text-zinc-400"
                        title={track.artistName}
                      >
                        {track.artistName}
                      </div>
                    </div>

                    <div className="mt-2 flex items-center gap-3 w-full overflow-hidden pb-1">
                      <span
                        className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 text-[9px] sm:text-[10px] font-black uppercase tracking-widest ${sourceBadge.textClass}`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${sourceBadge.dotClass}`}
                        />
                        {sourceBadge.label}
                      </span>
                    </div>

                    <div className="mt-2 pt-0 text-xs text-zinc-400 flex items-center gap-2 w-full overflow-hidden">
                      <span
                        className="font-semibold text-zinc-200 truncate"
                        title={
                          track.collectionName ||
                          t("Soundtrack")
                        }
                      >
                        {track.collectionName ||
                          t("Soundtrack")}
                      </span>
                    </div>
                  </div>
                </button>
              </SwiperSlide>
            );
          })}
        </DetailsArrowCarousel>
      )}
    </section>
  );
}
