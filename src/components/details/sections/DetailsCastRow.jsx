"use client";

// src/components/details/sections/DetailsCastRow.jsx
// Fila «Reparto Principal» de la ficha: los 20 primeros del reparto, cada uno
// enlazado a su página de persona.

import Link from "next/link";
import { SwiperSlide } from "swiper/react";
import { Users } from "lucide-react";
import OptimizedImage from "@/components/ui/OptimizedImage";
import DetailsArrowCarousel from "@/components/details/DetailsArrowCarousel";
import SectionTitle from "@/components/details/SectionTitle";
import { detailsRowImageLoading } from "@/lib/tmdb/imageSrcSet";
import { DETAILS_ROW_CAROUSEL_PROPS } from "./rowCarousel";
import { useLanguage } from "@/lib/language/LanguageProvider";

const CAST_ROW_LIMIT = 20;

export default function DetailsCastRow({ cast, onOpen }) {
  const { t } = useLanguage();
  if (!cast?.length) return null;

  return (
    <section className="mb-16 group/section">
      <SectionTitle title={t("Reparto Principal")} icon={Users} onOpen={onOpen} />
      <DetailsArrowCarousel
        {...DETAILS_ROW_CAROUSEL_PROPS}
        className="pb-8 !overflow-visible"
      >
        {cast.slice(0, CAST_ROW_LIMIT).map((actor, actorIndex) => (
          <SwiperSlide key={actor.id}>
            <Link
              href={`/details/person/${actor.id}`}
              className="block group relative bg-zinc-900 rounded-card overflow-hidden shadow-md lg:hover:shadow-yellow-900/20 transition-all duration-300"
            >
              <div className="aspect-[2/3] overflow-hidden relative">
                {actor.profile_path ? (
                  <OptimizedImage
                    src={`https://image.tmdb.org/t/p/w342${actor.profile_path}`}
                    alt={actor.name}
                    {...detailsRowImageLoading(actorIndex)}
                    className="w-full h-full object-cover transition-transform duration-500 ease-out sv-crisp-zoom [--sv-zoom:1.1] group-hover:scale-100 grayscale-[15%] group-hover:grayscale-0"
                  />
                ) : (
                  <div className="w-full h-full bg-neutral-800 flex items-center justify-center text-neutral-500 transition-colors duration-500 group-hover:bg-neutral-700">
                    <Users size={40} />
                  </div>
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/10 to-transparent opacity-80 transition-opacity duration-500 group-hover:opacity-100" />

                <div className="absolute bottom-0 left-0 right-0 p-3 pb-4 transition-transform duration-500 ease-out translate-y-2 group-hover:translate-y-0">
                  <p className="text-white font-extrabold text-xs sm:text-sm leading-tight line-clamp-1 drop-shadow-sm">
                    {actor.name}
                  </p>
                  <p className="mt-0.5 text-zinc-300 group-hover:text-yellow-400 text-[10px] sm:text-xs font-semibold leading-tight line-clamp-1 transition-colors duration-300 drop-shadow-sm">
                    {actor.character}
                  </p>
                </div>
              </div>
            </Link>
          </SwiperSlide>
        ))}
      </DetailsArrowCarousel>
    </section>
  );
}
