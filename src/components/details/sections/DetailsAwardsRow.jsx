"use client";

// src/components/details/sections/DetailsAwardsRow.jsx
// Fila «Premios» de la ficha: primero los ganados y después las nominaciones,
// con una línea entre los dos grupos.

import { SwiperSlide } from "swiper/react";
import { Trophy } from "lucide-react";
import AwardCard from "@/components/details/AwardCard";
import DetailsArrowCarousel from "@/components/details/DetailsArrowCarousel";
import SectionTitle from "@/components/details/SectionTitle";
import { awardStartsNominations } from "@/lib/details/titleRowCards";
import { DETAILS_ROW_CAROUSEL_PROPS } from "./rowCarousel";
import { useLanguage } from "@/lib/language/LanguageProvider";

const NOMINATIONS_DIVIDER_CLASS =
  "relative before:absolute before:-left-2.5 before:top-3 before:bottom-3 before:w-px before:bg-white/10";

export default function DetailsAwardsRow({ items, enableHover, onOpen }) {
  const { t } = useLanguage();
  if (!items?.length) return null;

  return (
    <section className="mb-16 group/section">
      <SectionTitle title={t("Premios")} icon={Trophy} onOpen={onOpen} />

      <DetailsArrowCarousel
        {...DETAILS_ROW_CAROUSEL_PROPS}
        className="pb-8 !overflow-visible"
      >
        {items.map((award, index) => (
          <SwiperSlide key={award.id}>
            <div
              className={
                awardStartsNominations(items, index) ? NOMINATIONS_DIVIDER_CLASS : ""
              }
            >
              <AwardCard item={award} enableHover={enableHover} />
            </div>
          </SwiperSlide>
        ))}
      </DetailsArrowCarousel>
    </section>
  );
}
