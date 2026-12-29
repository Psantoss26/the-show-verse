"use client";

// src/components/details/sections/DetailsCollectionRow.jsx
// Fila «Colección» de la ficha (películas de la saga). El título abre la vista
// lateral con la colección entera; desde ella se abre también su página.

import { SwiperSlide } from "swiper/react";
import { ImageOff, Layers } from "lucide-react";
import CardPosterImage from "@/components/ui/CardPosterImage";
import DetailsArrowCarousel from "@/components/details/DetailsArrowCarousel";
import SectionTitle from "@/components/details/SectionTitle";
import { titleStateKey } from "@/components/social/useViewerTitleStates";
import { titleCardMarks } from "@/lib/details/titleRowCards";
import { usePosterRowSizes } from "@/lib/network/usePosterRowSizes";
import { detailsRowImageLoading } from "@/lib/tmdb/imageSrcSet";
import { DETAILS_ROW_CAROUSEL_PROPS } from "./rowCarousel";
import TitleRowCard, {
  TITLE_ROW_IMAGE_CLASS,
  TITLE_ROW_IMAGE_HOVER_CLASS,
} from "./TitleRowCard";
import { useLanguage } from "@/lib/language/LanguageProvider";

export default function DetailsCollectionRow({
  loading,
  items,
  accountStates,
  viewerStates,
  imdbRatings,
  enableHover,
  onPrefetchAccountState,
  onPrefetchImdbRating,
  onOpen,
}) {
  const { t } = useLanguage();
  const posterSizes = usePosterRowSizes();
  return (
    <section className="mb-10 group/section">
      <SectionTitle title={t("Colección")} icon={Layers} onOpen={onOpen} />

      {loading ? (
        <div className="mt-3 sm:mt-4 text-sm text-zinc-400">
          {t("Cargando colección…")}
        </div>
      ) : items?.length ? (
        <DetailsArrowCarousel {...DETAILS_ROW_CAROUSEL_PROPS} className="pb-8">
          {items.map((m, colIndex) => {
            const marks = titleCardMarks(
              viewerStates[titleStateKey({ tmdbId: m.id, mediaType: "movie" })],
              accountStates[`movie:${m.id}`],
            );
            const prefetch = () => {
              void onPrefetchAccountState(m);
              if (!marks.favorite) void onPrefetchImdbRating(m, "movie");
            };

            return (
              <SwiperSlide key={m.id}>
                <TitleRowCard
                  href={`/details/movie/${m.id}`}
                  ariaLabel={m.title}
                  enableHover={enableHover}
                  onPrefetch={prefetch}
                  marks={marks}
                  tmdbRating={m.vote_average}
                  imdbRating={imdbRatings[`movie:${m.id}`] ?? null}
                >
                  {m.poster_path ? (
                    <CardPosterImage
                      type="movie"
                      id={m.id}
                      path={m.poster_path}
                      sizes={posterSizes}
                      alt={m.title}
                      className={
                        enableHover ? TITLE_ROW_IMAGE_HOVER_CLASS : TITLE_ROW_IMAGE_CLASS
                      }
                      {...detailsRowImageLoading(colIndex)}
                      decoding="async"
                    />
                  ) : m._englishPosterPending ? null : (
                    <div className="w-full h-full bg-neutral-700 flex items-center justify-center text-neutral-500">
                      <ImageOff className="w-10 h-10 opacity-60" />
                    </div>
                  )}
                </TitleRowCard>
              </SwiperSlide>
            );
          })}
        </DetailsArrowCarousel>
      ) : (
        <div className="mt-3 sm:mt-4 text-sm text-zinc-400">
          {t("No hay datos de colección.")}
        </div>
      )}
    </section>
  );
}
