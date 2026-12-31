"use client";

import { useState } from "react";
import Link from "next/link";
import OptimizedImage from "@/components/ui/OptimizedImage";
import { BookmarkPlus, Eye, Heart, ImageOff } from "lucide-react";
import { LIQUID_GLASS_HOVER_PILL_CLIP, LIQUID_GLASS_PANEL } from "@/lib/ui/liquidGlass";
import usePreviewOpen from "@/components/preview/usePreviewOpen";
import { resolvePosterViewerState } from "./posterViewerState.mjs";
import Stars from "./Stars";
import HoverExpandCard, {
  HOVER_OVERLAY_SHOW,
  HoverExpandZoom,
} from "@/components/ui/HoverExpandCard";
import useOwnCardPoster from "@/lib/hooks/useOwnCardPoster";
import ActivityBackdropImage from "./ActivityBackdropImage";

function tmdbPoster(path, size = "w342") {
  return path ? `https://image.tmdb.org/t/p/${size}${path}` : null;
}

function mediaTypeOf(item) {
  const type = item?.mediaType ?? item?.media_type;
  return type === "tv" || type === "show" || type === "episode" ? "tv" : "movie";
}

function detailsHref(item) {
  const mediaType = mediaTypeOf(item);
  const season = Number(item?.season ?? item?.seasonNumber ?? item?.season_number);
  const episode = Number(item?.episode ?? item?.episodeNumber ?? item?.episode_number);
  if (
    mediaType === "tv" &&
    Number.isInteger(season) && season >= 0 &&
    Number.isInteger(episode) && episode >= 0
  ) {
    return `/details/tv/${item?.tmdbId || item?.id}/season/${season}/episode/${episode}`;
  }
  return `/details/${mediaType}/${item?.tmdbId || item?.id}`;
}

function episodePreviewOf(item, mediaType) {
  if (mediaType !== "tv") return undefined;
  const seasonNumber = Number(item?.season ?? item?.seasonNumber ?? item?.season_number);
  const episodeNumber = Number(item?.episode ?? item?.episodeNumber ?? item?.episode_number);
  if (!Number.isInteger(seasonNumber) || seasonNumber < 0 || !Number.isInteger(episodeNumber) || episodeNumber < 0) return undefined;
  return {
    showId: item?.tmdbId || item?.id,
    seasonNumber,
    episodeNumber,
    showName: item?.title || item?.name || null,
  };
}

function clampScore(score) {
  const num = Number(score);
  return Number.isNaN(num) ? null : Math.max(0, Math.min(10, num));
}

// Tamaños de la píldora de estado (favorito o pendiente, visto y nota propia)
// según la variante de la tarjeta.
export function posterIndicatorClasses({ compactIndicator = false, indicatorSize = "default", fixedIndicator = false }) {
  const useProfileIndicatorSize = indicatorSize === "profile";
  const useCompactSize = Boolean(compactIndicator);
  const useResponsiveFixedSize = Boolean(fixedIndicator) && !compactIndicator;
  const indicatorItemClassName = useCompactSize
    ? "h-6 w-7 sm:h-6.5 sm:w-7.5"
    : useResponsiveFixedSize
      ? useProfileIndicatorSize
        ? "h-6 w-7 sm:h-6.5 sm:w-7.5 lg:h-8 lg:w-9"
        : "h-6 w-7 sm:h-6.5 sm:w-7.5 lg:h-9 lg:w-10"
    : useProfileIndicatorSize
      ? "h-8 w-9"
      : "h-9 w-10";
  const indicatorIconClassName = useCompactSize
    ? "h-3.5 w-3.5 sm:h-4 sm:w-4"
    : useResponsiveFixedSize
      ? useProfileIndicatorSize
        ? "h-3.5 w-3.5 sm:h-4 sm:w-4 lg:h-[1.125rem] lg:w-[1.125rem]"
        : "h-3.5 w-3.5 sm:h-4 sm:w-4 lg:h-5 lg:w-5"
    : useProfileIndicatorSize
      ? "h-[1.125rem] w-[1.125rem]"
      : "h-5 w-5";
  const indicatorRatingClassName = useCompactSize
    ? "h-6 w-7 text-xs sm:h-6.5 sm:w-7.5 sm:text-sm font-black"
    : useResponsiveFixedSize
      ? useProfileIndicatorSize
        ? "h-6 w-7 text-xs font-black sm:h-6.5 sm:w-7.5 sm:text-sm lg:h-8 lg:w-9 lg:text-lg"
        : "h-6 w-7 text-xs font-black sm:h-6.5 sm:w-7.5 sm:text-sm lg:h-9 lg:w-10 lg:text-xl"
    : useProfileIndicatorSize
      ? "h-8 w-9 text-lg"
      : "h-9 w-10 text-xl";

  return {
    itemClassName: indicatorItemClassName,
    iconClassName: indicatorIconClassName,
    ratingClassName: indicatorRatingClassName,
  };
}

// La píldora de cristal que sube al señalar una tarjeta: posición, cristal y
// animación. La comparten los indicadores de estado (`PosterViewerIndicator`) y
// los del Calendario (tipo y fecha). Sin `hoverExpand`, la tarjeta debe ser
// `group/card`; con él, va en un overlay de HoverExpandCard.
export function PosterIndicatorPill({
  compactIndicator = false,
  indicatorSize = "default",
  hoverExpand = false,
  children,
}) {
  return (
    <div
      className={`pointer-events-none absolute ${
        compactIndicator ? "bottom-1.5 px-1 sm:px-1.5" : indicatorSize === "profile" ? "bottom-1.5 px-1.5" : "bottom-2 px-1.5"
      } left-1/2 z-20 hidden -translate-x-1/2 scale-95 opacity-0 items-center overflow-hidden rounded-full ${LIQUID_GLASS_PANEL} text-white ${LIQUID_GLASS_HOVER_PILL_CLIP} transition-[opacity,translate,scale] duration-[var(--sv-collapse-ms,360ms)] ease-[var(--sv-collapse-ease,cubic-bezier(0.4,0,0.2,1))] motion-reduce:transition-none lg:flex ${hoverExpand ? HOVER_OVERLAY_SHOW : "lg:group-hover/card:duration-[360ms] lg:group-hover/card:ease-[cubic-bezier(0.22,1,0.36,1)] lg:group-hover/card:scale-100 lg:group-hover/card:opacity-100"} lg:group-focus-visible/card:scale-100 lg:group-focus-visible/card:opacity-100 will-change-transform transform-gpu`}
      aria-hidden="true"
    >
      {children}
    </div>
  );
}

// Píldora de cristal de las tarjetas de Favoritos del Perfil: aparece al pasar
// el ratón (sube y crece en 360 ms) con favorito/pendiente, visto y nota propia.
// La usan también las tarjetas de títulos de ActorDetails.
export function PosterViewerIndicator({
  favorite = false,
  watchlist = false,
  watched = false,
  userRating = null,
  compactIndicator = false,
  indicatorSize = "default",
  fixedIndicator = false,
  hoverExpand = false,
}) {
  const hasUserRating = userRating != null && Number(userRating) > 0;
  const hasCollectionIndicator = favorite || watchlist;
  if (!hasCollectionIndicator && !watched && !hasUserRating) return null;
  const {
    itemClassName: indicatorItemClassName,
    iconClassName: indicatorIconClassName,
    ratingClassName: indicatorRatingClassName,
  } = posterIndicatorClasses({ compactIndicator, indicatorSize, fixedIndicator });

  return (
    <PosterIndicatorPill
      compactIndicator={compactIndicator}
      indicatorSize={indicatorSize}
      hoverExpand={hoverExpand}
    >
      {hasCollectionIndicator && (
        <span className={`flex ${indicatorItemClassName} shrink-0 items-center justify-center ${favorite ? "text-red-400" : "text-sky-400"}`}>
          {favorite ? (
            <Heart className={`${indicatorIconClassName} fill-current`} />
          ) : (
            <BookmarkPlus className={`${indicatorIconClassName} fill-current`} />
          )}
        </span>
      )}
      {watched && (
        <span className={`flex ${indicatorItemClassName} shrink-0 items-center justify-center text-emerald-400`}>
          <Eye className={indicatorIconClassName} />
        </span>
      )}
      {hasUserRating && (
        <span className={`flex ${indicatorRatingClassName} shrink-0 items-center justify-center font-black leading-none text-amber-300`}>
          <span className="tabular-nums leading-none">{userRating}</span>
        </span>
      )}
    </PosterIndicatorPill>
  );
}

export default function PosterTile({ item, showStars = false, viewerState, starIconClassName, compactIndicator = false, indicatorSize = "default", hoverExpand = false, cornerOverlay = null, fixedIndicator = false, showFixedIndicator = true, sheen = false, backdrop = false, backdropSizes, onClick }) {
  const [failed, setFailed] = useState(false);
  const previewClick = usePreviewOpen();
  const mediaType = mediaTypeOf(item);
  // Portada elegida en la ficha del título (no en temporadas sueltas, que
  // tienen la suya).
  const rawType = item?.mediaType ?? item?.media_type ?? item?.type;
  const ownPoster = useOwnCardPoster(
    mediaType,
    rawType === "season" ? null : item?.tmdbId || item?.id,
  );
  const src = tmdbPoster(ownPoster || item?.posterPath || item?.poster_path);
  const title = item?.title || item?.name || "";

  const { favorite, watchlist, watched, userRating } =
    resolvePosterViewerState({
      item,
      viewerState,
      showStars,
      fixedIndicator,
    });

  const tmdbScore = clampScore(item?.vote_average ?? item?.voteAverage ?? item?.tmdbScore ?? item?.tmdb_rating ?? item?.rating);
  const imdbScore = clampScore(item?.imdbScore ?? item?.imdb_score ?? item?.imdbRating ?? item?.imdb_rating ?? item?._imdb?.rating);

  const hasUserRating = userRating != null && Number(userRating) > 0;
  const hasCollectionIndicator = favorite || watchlist;
  const hasViewerIndicators = hasCollectionIndicator || watched || hasUserRating;
  const {
    itemClassName: indicatorItemClassName,
    iconClassName: indicatorIconClassName,
    ratingClassName: indicatorRatingClassName,
  } = posterIndicatorClasses({ compactIndicator, indicatorSize, fixedIndicator });

  // Con `hoverExpand` va en `fixedOverlay` de HoverExpandCard, fuera de la
  // tarjeta: dentro heredaba su escala y crecía al cerrarse.
  const viewerIndicator = hasViewerIndicators ? (
    <PosterViewerIndicator
      favorite={favorite}
      watchlist={watchlist}
      watched={watched}
      userRating={userRating}
      compactIndicator={compactIndicator}
      indicatorSize={indicatorSize}
      fixedIndicator={fixedIndicator}
      hoverExpand={hoverExpand}
    />
  ) : null;

  return (
    <Link
      href={detailsHref(item)}
      onClick={onClick || previewClick(item, { mediaType, episode: episodePreviewOf(item, mediaType) })}
      className={`group/card relative block ${hoverExpand ? "z-0 overflow-visible focus-within:z-[40] hover:z-[50]" : ""}`}
    >
      <HoverExpandCard
        // `backdrop`: la imagen horizontal del título (modo «Backdrop» de las
        // páginas de usuario), con la misma escalera de idioma que la actividad.
        cellClassName={backdrop ? "aspect-video" : "aspect-[2/3]"}
        // Sin fondo en la caja que recorta: un gris aquí asoma como filo claro en
        // el canto (antialias del recorte). Las cuadrículas grandes llevan el
        // mismo brillo diagonal en hover que Favoritos (`sheen`).
        // El MISMO radio en todas las vistas (y en móvil y en escritorio):
        // `rounded-card` (8 px). Antes la rejilla usaba `rounded-xl`
        // (12 px) y la compacta `rounded-lg`, así el mismo póster se veía
        // más redondeado según la vista y el dispositivo.
        className={`overflow-hidden shadow-md rounded-card${sheen && !hoverExpand ? " sv-card-sheen" : ""}`}
        enabled={hoverExpand}
        overlayAnchor="bottom"
        fixedOverlay={hoverExpand ? viewerIndicator : null}
      >

        {/* Imagen del póster */}
        <HoverExpandZoom>
          {backdrop ? (
            <ActivityBackdropImage item={item} alt={title} sizes={backdropSizes} />
          ) : src && !failed ? (
            <OptimizedImage
              src={src}
              alt={title}
              className="h-full w-full object-cover"
              loading="lazy"
              draggable={false}
              onError={() => setFailed(true)}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-zinc-900 text-zinc-700">
              <ImageOff className="h-7 w-7 opacity-50" />
            </div>
          )}
        </HoverExpandZoom>

        {cornerOverlay}

        {/* En escritorio todos los estados viven dentro del póster y aparecen
            únicamente al interactuar. `fixedIndicator` solo mantiene la
            variante visible bajo la tarjeta en superficies táctiles. */}
        {hoverExpand ? null : viewerIndicator}

      </HoverExpandCard>

      {/* La variante fija es exclusivamente táctil. En escritorio no ocupa
          espacio debajo de la tarjeta: se utiliza el overlay anterior. */}
      {showFixedIndicator && fixedIndicator && hasViewerIndicators ? (
        <div className="mt-1.5 flex justify-center lg:hidden">
          <div
            className={`inline-flex items-center overflow-hidden rounded-full ${LIQUID_GLASS_PANEL} text-white shadow-md`}
            aria-hidden="true"
          >
            {hasCollectionIndicator && (
              <span className={`flex ${indicatorItemClassName} shrink-0 items-center justify-center ${favorite ? "text-red-400" : "text-sky-400"}`}>
                {favorite ? (
                  <Heart className={`${indicatorIconClassName} fill-current`} />
                ) : (
                  <BookmarkPlus className={`${indicatorIconClassName} fill-current`} />
                )}
              </span>
            )}
            {watched && (
              <span className={`flex ${indicatorItemClassName} shrink-0 items-center justify-center text-emerald-400`}>
                <Eye className={indicatorIconClassName} />
              </span>
            )}
            {hasUserRating && (
              <span className={`flex ${indicatorRatingClassName} shrink-0 items-center justify-center font-black leading-none text-amber-300`}>
                <span className="tabular-nums leading-none">{userRating}</span>
              </span>
            )}
          </div>
        </div>
      ) : showStars && typeof item?.rating === "number" ? (
        <div className="mt-1.5 flex justify-center">
          <Stars rating={item.rating} iconClassName={starIconClassName} />
        </div>
      ) : null}
    </Link>
  );
}
