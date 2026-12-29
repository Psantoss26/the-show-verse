// src/components/details/PosterStack.jsx
'use client'

import PosterFadeIn from "@/components/details/PosterFadeIn";
import { useState } from 'react'
import { useLanguage } from "@/lib/language/LanguageProvider";

// 1,5× los 112 px que mide cada póster (`w-28`); cubre también el zoom del hover.
const POSTER_STACK_SIZES = '170px'

export default function PosterStack({
    posters = [],
    alt = "Poster",
    preventNavigation = true,
    // false: pila fija, sin abanico al pasar el ratón (sección Listas del Perfil).
    interactive = true,
}) {
  const { t } = useLanguage();
    const [hovered, setHovered] = useState(null)

    const imgs = posters.slice(0, 5)

    const POSTER_W = 96
    const STEP = 35
    const HOVER_GAP = 60

    const totalWidth = imgs.length > 0
        ? POSTER_W + (imgs.length - 1) * STEP + (hovered !== null ? HOVER_GAP : 0)
        : POSTER_W

    return (
        <div
            className="relative flex h-full w-full items-end justify-center transition-all duration-300 pb-3"
            style={{ width: totalWidth }}
            onMouseLeave={() => setHovered(null)}
        >
            {imgs.map((src, idx) => {
                const isAfterHover = hovered !== null && idx > hovered
                const leftPosition = idx * STEP + (isAfterHover ? HOVER_GAP : 0)

                const isHover = hovered === idx
                const isAnyoneHovered = hovered !== null

                const rotation = isHover ? 0 : (idx - (imgs.length - 1) / 2) * 5

                return (
                    <div
                        key={`${src}-${idx}`}
                        className="absolute transition-all duration-500 cubic-bezier(0.25, 0.2, 0.25, 0.2)"
                        style={{
                            left: 0,
                            transform: `translateX(${leftPosition}px) rotate(${rotation}deg)`,
                            zIndex: isHover ? 50 : idx,
                            transformOrigin: 'bottom center',
                            bottom: isHover ? 4 : 0,
                        }}
                        onMouseEnter={interactive ? () => setHovered(idx) : undefined}
                        onClick={(e) => {
                            if (!preventNavigation || !interactive) return
                            e.preventDefault()
                            setHovered(h => (h === idx ? null : idx))
                        }}
                    >
                        {/* Cada póster entra con fundido al tener su imagen lista
                            (PosterFadeIn), no de golpe sobre un marco vacío. */}
                        <PosterFadeIn
                            src={src}
                            sizes={POSTER_STACK_SIZES}
                            alt={t("{alt}: título {n}", { alt, n: idx + 1 })}
                            imgClassName="h-full w-full object-cover"
                            className={`
                relative h-40 w-28 overflow-hidden rounded-card shadow-2xl transition-all duration-300
                ${isHover
                                    ? 'scale-110 shadow-[0_0_30px_rgba(99,102,241,0.5)]'
                                    : 'scale-100 shadow-black/60'
                                }
                ${isAnyoneHovered && !isHover ? 'brightness-[0.4] blur-[0.5px]' : 'brightness-100'}
              `}
                        >
                            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-60" />
                        </PosterFadeIn>
                    </div>
                )
            })}
        </div>
    )
}
