"use client";

// Tarjeta de una temporada en la sección «Temporadas» de la ficha completa
// (DetailsClient) y de la ficha de teléfono del drawer (PhoneDetailsSections).
// Póster de la temporada a la izquierda y, a la derecha, en filas: título (y
// nombre propio), año, episodios, notas de TMDb e IMDb con sus logos y el
// progreso de vistos. El número de la temporada va en grande al fondo.
//
// El póster es el mismo que enseña la ficha de la temporada: el elegido en
// «Editar portada» (lib/details/seasonArtwork), el más votado por todos
// (lib/details/communitySeasonPosters) o el de TMDb de la temporada, y si no
// tiene, el de la serie.

import { useLayoutEffect, useState } from "react";
import { CalendarDays, Tv } from "lucide-react";
import OptimizedImage from "@/components/ui/OptimizedImage";
import LiquidGlassOpticalLayers from "@/components/ui/LiquidGlassOpticalLayers";
import { useAuth } from "@/context/AuthContext";
import { readSeasonCustomPoster } from "@/lib/details/seasonArtwork";
import { useCommunitySeasonPoster } from "@/lib/details/communitySeasonPosters";
import { useSeasonLadderPoster } from "@/lib/tmdb/useSeasonLadderPoster";
import { LIQUID_GLASS_CARD } from "@/lib/ui/liquidGlass";
import { usePosterRowSizes } from "@/lib/network/usePosterRowSizes";
import { tmdbSrcSet } from "@/lib/tmdb/imageSrcSet";
import { titlePeekSeasonAttrs } from "@/lib/navigation/titlePeek.mjs";
import useImageLoadReady from "@/lib/hooks/useImageLoadReady";
import { activeLocale } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

const LAZY_IMAGE = { loading: "lazy" };

// Entrada del póster: no se enseña hasta que la imagen está cargada y
// decodificada (useImageLoadReady) y entonces aparece con un fundido corto y
// un leve ajuste de escala; mientras, el hueco es un velo apenas visible sobre
// el cristal, no un bloque negro. Si viene de caché (volver a la ficha) sale
// de golpe, sin fundido. `hoverScale`: el zoom del hover, que comparte
// `transform` con la entrada.
//
// La entrada anima también `scale`: en Tailwind v4 `scale-*` es la propiedad
// `scale`, no `transform`. Con `transition-[opacity,transform]` el zoom del
// hover saltaba de golpe en los pósters recién cargados, y solo iba suave en
// los que salían de caché (`transition-transform` sí incluye `scale`).
// `hoverZoom`: acercamiento al pasar el ratón (`sv-crisp-zoom`, globals.css),
// o nada. Con zoom, la escala de reposo es la de la utilidad (1/zoom) y la
// entrada parte de un 3% más que ella.
function posterRevealClass({ ready, instant }, hoverZoom) {
  const motion = instant ? "transition-transform duration-500" : "transition-[opacity,transform,scale] duration-500";
  if (!hoverZoom) {
    const state = ready ? "opacity-100 scale-100" : "opacity-0 scale-[1.03]";
    return `${motion} ease-out ${state}`;
  }
  const state = ready ? "opacity-100 group-hover:scale-100" : "opacity-0 scale-[calc(1.03/var(--sv-zoom))]";
  return `${motion} ease-out sv-crisp-zoom ${hoverZoom} ${state}`;
}

/**
 * Póster de la temporada: el elegido en «Editar portada», el más votado por
 * todos, el de la escalera de idioma (inglés → español → original → sin
 * idioma; `pending` mientras llegan el voto y la escalera),
 * el de TMDb de la temporada o, si no tiene, el de la serie. La portada elegida vive en las
 * preferencias del navegador: el servidor no la conoce y pinta la automática,
 * así que se aplica tras montar (como la ficha de la temporada) para no romper
 * la hidratación.
 */
export function useSeasonPoster({
  showId = null,
  seasonNumber = null,
  seasonId = null,
  posterPath = null,
  fallbackPosterPath = null,
}) {
  const { preferences } = useAuth();
  const [mounted, setMounted] = useState(false);
  useLayoutEffect(() => setMounted(true), []);
  // El automático sigue la escalera de idioma de toda la app (con `showId`).
  const ladder = useSeasonLadderPoster(showId, seasonNumber);
  const community = useCommunitySeasonPoster(seasonId);
  const customPoster = mounted ? readSeasonCustomPoster(preferences, seasonId) : null;
  if (customPoster) return { poster: customPoster, pending: false };
  if (community.pending || ladder.pending) return { poster: null, pending: true };
  return { poster: community.poster || ladder.poster || posterPath || fallbackPosterPath || null, pending: false };
}

// TMDb pone nombre propio a algunas temporadas («Libro uno: Agua»): se enseña
// cuando no es el genérico «Temporada N».
function seasonSubtitle(name, title) {
  const value = String(name || "").trim();
  return value && value.toLocaleLowerCase(activeLocale()) !== title.toLocaleLowerCase(activeLocale()) ? value : null;
}

function seasonYear(airDate) {
  const year = Number(String(airDate || "").slice(0, 4));
  return Number.isInteger(year) && year > 1800 ? year : null;
}

export default function SeasonCard({
  // Serie de la temporada: con ella el póster sigue la escalera de idioma.
  showId = null,
  seasonNumber,
  seasonId = null,
  name = null,
  posterPath = null,
  fallbackPosterPath = null,
  airDate = null,
  // Nota media de TMDb de la temporada (`vote_average`; 0 = sin votos).
  tmdbRating = null,
  // Nota de IMDb (o la media de sus episodios en SeriesGraph, que también es de IMDb).
  imdbRating = null,
  totalEpisodes = null,
  watchedEpisodes = 0,
  onClick,
  onPrefetch,
  // Ficha completa con ratón: la tarjeta se eleva al pasar por encima.
  hoverLift = false,
  // Vista lateral de temporadas (details/sectionSheet): tarjeta más pequeña
  // desde `sm`. En el móvil es igual que la de la sección: con el póster de
  // 96px los datos no cabían y la barra de progreso quedaba por debajo.
  compact = false,
  // Vista ancha de DetailModal: sin número de fondo, y póster
  // y relleno algo menores para que los datos quepan en columnas estrechas.
  modal = false,
  // Sin efectos al pasar el ratón (vista de teléfono del modal lateral): el
  // diseño que se replica es el táctil, como el resto de secciones.
  enableHover = true,
  // Carga del póster: la sección pide en el acto las primeras tarjetas
  // (`detailsRowImageLoading`), como Reparto y Recomendaciones.
  imageLoading = LAZY_IMAGE,
}) {
  const { t } = useLanguage();
  const { poster, pending: posterPending } = useSeasonPoster({
    showId,
    seasonNumber,
    seasonId,
    posterPath,
    fallbackPosterPath,
  });
  const posterSrc = poster ? `https://image.tmdb.org/t/p/w342${poster}` : null;
  const posterLoad = useImageLoadReady(posterSrc);
  const { imgRef: posterRef, onLoad: onPosterLoad } = posterLoad;
  const posterClass = posterRevealClass(posterLoad, enableHover ? "[--sv-zoom:1.04]" : "");
  const isSpecials = Number(seasonNumber) === 0;
  const title = isSpecials ? t("Especiales") : t("Temporada {seasonNumber}", { seasonNumber });
  const subtitle = seasonSubtitle(name, title);
  const year = seasonYear(airDate);
  const total = Number(totalEpisodes) || null;
  const watched = Math.max(0, Math.min(Number(watchedEpisodes) || 0, total || 0));
  const percentage = total ? Math.round((watched / total) * 100) : 0;
  const barColor = percentage === 100 ? "bg-emerald-500" : "bg-yellow-500";
  const tmdbScore = Number(tmdbRating) > 0 ? Number(tmdbRating) : null;
  const imdbScore = Number(imdbRating) > 0 ? Number(imdbRating) : null;

  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={onPrefetch}
      onFocus={onPrefetch}
      onTouchStart={onPrefetch}
      // Mantener pulsado en el móvil abre su vista previa (MobileTitlePeek).
      {...titlePeekSeasonAttrs(showId, seasonNumber, poster)}
      // Cristal de TARJETA compartido: van en rejilla, así que sin sombra propia
      // (varias sombras juntas forman una banda oscura detrás del grupo).
      className={`group relative isolate flex w-full transform-gpu overflow-hidden rounded-card text-left ${modal ? "gap-3.5 p-3" : "gap-4 p-3"} ${LIQUID_GLASS_CARD} transition-all ${
        hoverLift && enableHover ? "hover:-translate-y-1 hover:brightness-110" : ""
      }`}
      aria-label={t("Ver {title}{value}", { title, value: subtitle ? `: ${subtitle}` : "" })}
    >
      <LiquidGlassOpticalLayers />
      {/* Número de la temporada en grande, al fondo, como en las tarjetas de
          antes: sale por el borde derecho y el borde lo recorta, pero centrado
          en vertical en vez de en la esquina superior. */}
      {modal ? null : (
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -right-4 top-1/2 z-0 -translate-y-1/2 select-none font-black leading-none text-white/5 transition-colors ${enableHover ? "group-hover:text-white/10" : ""} ${
          compact ? "text-[110px] sm:text-[88px]" : "text-[110px]"
        }`}
      >
        {seasonNumber}
      </span>
      )}

      <span
        // `self-start`: si la columna de datos es más alta, el flex estiraría
        // el póster y rompería su 2:3.
        className={`relative z-10 aspect-[2/3] shrink-0 self-start overflow-hidden rounded-card bg-white/[0.04] shadow-lg shadow-black/40 ${
          modal ? "w-32" : compact ? "w-32 sm:w-28" : "w-32 sm:w-36 lg:w-40"
        }`}
      >
        {poster ? (
          <OptimizedImage
            ref={posterRef}
            onLoad={onPosterLoad}
            src={posterSrc}
            srcSet={tmdbSrcSet(poster)}
            // Póster de 128–160px (128px y 112px desde `sm` en compacto): se
            // pide ~1,5× para que se vea nítido.
            sizes={modal ? "192px" : compact ? "(min-width: 640px) 170px, 192px" : "(min-width: 1024px) 240px, (min-width: 640px) 216px, 192px"}
            alt=""
            className={`h-full w-full object-cover ${posterClass}`}
            {...imageLoading}
          />
        ) : posterPending ? null : (
          <span className="flex h-full w-full items-center justify-center text-4xl font-black text-white/15">
            {seasonNumber}
          </span>
        )}
      </span>

      <span className="relative z-10 flex min-w-0 flex-1 flex-col py-1 pr-1">
        {/* Sin enlace a IMDb en la esquina: la tarjeta entera abre la ficha de
            la temporada. El nombre propio ocupa hasta dos líneas. */}
        <span className="min-w-0">
          <span className={`block font-bold leading-tight text-white ${modal ? "text-base" : compact ? "text-lg sm:text-base" : "text-lg"}`}>{title}</span>
          {subtitle ? (
            <span className="mt-0.5 line-clamp-2 text-xs font-bold leading-snug text-zinc-400">{subtitle}</span>
          ) : null}
        </span>

        {/* Una fila por dato: año, episodios y notas. */}
        <span className={`flex flex-col gap-1.5 text-xs font-bold text-zinc-400 ${modal ? "mt-2" : compact ? "mt-2.5 sm:mt-2" : "mt-2.5"}`}>
          {year ? (
            <span className="flex items-center gap-1.5">
              <CalendarDays className="h-3.5 w-3.5 shrink-0 text-zinc-500" aria-hidden="true" />
              {year}
            </span>
          ) : null}
          {total != null ? (
            <span className="flex items-center gap-1.5">
              <Tv className="h-3.5 w-3.5 shrink-0 text-zinc-500" aria-hidden="true" />
              {t("{total} episodios", { total })}</span>
          ) : null}
          {tmdbScore != null || imdbScore != null ? (
            <span className="flex items-center gap-3 pt-0.5 text-sm text-white">
              {tmdbScore != null ? (
                <span className="flex items-center gap-1.5" title={t("Nota en TMDb")}>
                  <OptimizedImage src="/logo-TMDb.png" alt="TMDb" className="h-3.5 w-auto" />
                  {tmdbScore.toFixed(1)}
                </span>
              ) : null}
              {imdbScore != null ? (
                <span className="flex items-center gap-1.5" title={t("Nota en IMDb")}>
                  <OptimizedImage src="/logo-IMDb.png" alt="IMDb" className="h-4 w-auto" />
                  {imdbScore.toFixed(1)}
                </span>
              ) : null}
            </span>
          ) : null}
        </span>

        {/* Progreso de vistos, abajo del todo para que todas las tarjetas lo
            alineen aunque falte algún dato. */}
        {total != null ? (
          <span className="mt-auto block pt-3">
            <span className="mb-1.5 flex items-end justify-between text-xs font-bold">
              <span className={percentage > 0 ? "text-white" : "text-zinc-500"}>
                {watched} <span className="font-normal text-zinc-500">{t("vistos")}</span>
              </span>
              <span className="text-zinc-500">{percentage}%</span>
            </span>
            <span className="block h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <span
                className={`block h-full rounded-full transition-all duration-500 ${barColor}`}
                style={{ width: `${percentage}%` }}
              />
            </span>
          </span>
        ) : null}
      </span>
    </button>
  );
}

/**
 * La misma temporada como póster, para la vista en fila (carrusel) de la
 * sección: el póster con el título y el año encima, como las tarjetas de
 * Reparto y Recomendaciones, y el progreso de vistos en el borde inferior.
 */
export function SeasonPosterCard({
  showId = null,
  seasonNumber,
  seasonId = null,
  name = null,
  posterPath = null,
  fallbackPosterPath = null,
  totalEpisodes = null,
  watchedEpisodes = 0,
  onClick,
  onPrefetch,
  // Ver SeasonCard: sin efectos al pasar el ratón en la vista de teléfono.
  enableHover = true,
  imageLoading = LAZY_IMAGE,
}) {
  const { t } = useLanguage();
  const posterSizes = usePosterRowSizes();
  const { poster, pending: posterPending } = useSeasonPoster({
    showId,
    seasonNumber,
    seasonId,
    posterPath,
    fallbackPosterPath,
  });
  const isSpecials = Number(seasonNumber) === 0;
  const title = isSpecials ? t("Especiales") : t("Temporada {seasonNumber}", { seasonNumber });
  const subtitle = seasonSubtitle(name, title);
  const total = Number(totalEpisodes) || null;
  const watched = Math.max(0, Math.min(Number(watchedEpisodes) || 0, total || 0));
  const percentage = total ? Math.round((watched / total) * 100) : 0;
  const posterSrc = poster ? `https://image.tmdb.org/t/p/w342${poster}` : null;
  const posterLoad = useImageLoadReady(posterSrc);
  const { imgRef: posterRef, onLoad: onPosterLoad } = posterLoad;
  const posterClass = posterRevealClass(posterLoad, enableHover ? "[--sv-zoom:1.1]" : "");

  // Solo el póster; el progreso va DEBAJO, fuera de la imagen, como en
  // «Continuar viendo» del dashboard.
  return (
    <div>
      <button
        type="button"
        onClick={onClick}
        onMouseEnter={onPrefetch}
        onFocus={onPrefetch}
        onTouchStart={onPrefetch}
        {...titlePeekSeasonAttrs(showId, seasonNumber, poster)}
        aria-label={t("Ver {title}{value}", { title, value: subtitle ? `: ${subtitle}` : "" })}
        title={title}
        className={`group relative block aspect-[2/3] w-full overflow-hidden rounded-card bg-white/[0.04] shadow-md transition-shadow duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400 ${enableHover ? "lg:hover:shadow-yellow-900/20" : ""}`}
      >
        {poster ? (
          <OptimizedImage
            ref={posterRef}
            onLoad={onPosterLoad}
            src={posterSrc}
            srcSet={tmdbSrcSet(poster)}
            sizes={posterSizes}
            alt=""
            className={`h-full w-full object-cover ${posterClass}`}
            {...imageLoading}
          />
        ) : posterPending ? null : (
          <span className="flex h-full w-full items-center justify-center bg-neutral-800 text-5xl font-black text-white/15">
            {seasonNumber}
          </span>
        )}
      </button>
      {total != null && watched > 0 ? (
        <div
          role="progressbar"
          aria-label={t("Episodios vistos de la {title}", { title })}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={watched}
          aria-valuetext={t("{watched} de {total} episodios vistos", { watched, total })}
          className="mx-auto mt-2 h-1 w-[85%] overflow-hidden rounded-full bg-white/25"
        >
          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${percentage}%` }} />
        </div>
      ) : null}
    </div>
  );
}
