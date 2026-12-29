"use client";

// src/components/details/sections/DetailsRecommendationsRow.jsx
// Fila «Recomendaciones» de la ficha: hasta 30 títulos, con las marcas del
// visitante y de la cuenta y las notas al pasar el ratón.

import { SwiperSlide } from "swiper/react";
import { MonitorPlay } from "lucide-react";
import CardPosterImage from "@/components/ui/CardPosterImage";
import DetailsArrowCarousel from "@/components/details/DetailsArrowCarousel";
import SectionTitle from "@/components/details/SectionTitle";
import { titleStateKey } from "@/components/social/useViewerTitleStates";
import { recommendationMediaType, titleCardMarks } from "@/lib/details/titleRowCards";
import { usePosterRowSizes } from "@/lib/network/usePosterRowSizes";
import { detailsRowImageLoading } from "@/lib/tmdb/imageSrcSet";
import { DETAILS_ROW_CAROUSEL_PROPS } from "./rowCarousel";
import TitleRowCard, {
  TITLE_ROW_IMAGE_CLASS,
  TITLE_ROW_IMAGE_HOVER_CLASS,
} from "./TitleRowCard";
import { useLanguage } from "@/lib/language/LanguageProvider";

const RECOMMENDATIONS_ROW_LIMIT = 30;

export default function DetailsRecommendationsRow({
  items,
  // Orden aún sin decidir (usePersonalOrder): huecos del mismo tamaño.
  pending = false,
  pageType,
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
  if (!items?.length) return null;

  return (
    <section className="mb-16 group/section">
      <SectionTitle title={t("Recomendaciones")} onOpen={onOpen} icon={MonitorPlay} />

      <DetailsArrowCarousel
        {...DETAILS_ROW_CAROUSEL_PROPS}
        className="pb-8 !overflow-visible"
      >
        {items.slice(0, RECOMMENDATIONS_ROW_LIMIT).map((rec, recIndex) => {
          if (pending) {
            return (
              <SwiperSlide key={`pending-${recIndex}`} aria-hidden="true">
                <div className="aspect-[2/3] rounded-card bg-zinc-900 shadow-md" />
              </SwiperSlide>
            );
          }
          const recType = recommendationMediaType(rec, pageType);
          const marks = titleCardMarks(
            viewerStates[titleStateKey({ tmdbId: rec.id, mediaType: recType })],
            accountStates[`${recType}:${rec.id}`],
          );
          const prefetch = () => {
            void onPrefetchAccountState(rec);
            if (!marks.favorite) void onPrefetchImdbRating(rec, recType);
          };

          return (
            <SwiperSlide key={rec.id}>
              <TitleRowCard
                href={`/details/${rec.media_type || pageType}/${rec.id}`}
                enableHover={enableHover}
                onPrefetch={prefetch}
                marks={marks}
                tmdbRating={rec.vote_average}
                imdbRating={imdbRatings[`${recType}:${rec.id}`] ?? null}
              >
                {/* Mientras llega el de la escalera de idioma, solo el fondo
                    de la tarjeta. */}
                {rec._englishPosterPending ? null : (
                  <CardPosterImage
                    type={rec.media_type || pageType}
                    id={rec.id}
                    path={rec.poster_path}
                    placeholder="/placeholder.png"
                    alt={rec.title || rec.name}
                    {...detailsRowImageLoading(recIndex)}
                    decoding="async"
                    sizes={posterSizes}
                    className={
                      enableHover ? TITLE_ROW_IMAGE_HOVER_CLASS : TITLE_ROW_IMAGE_CLASS
                    }
                  />
                )}
              </TitleRowCard>
            </SwiperSlide>
          );
        })}
      </DetailsArrowCarousel>
    </section>
  );
}
