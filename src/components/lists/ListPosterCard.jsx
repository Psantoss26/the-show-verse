"use client";


import OptimizedImage from "@/components/ui/OptimizedImage";
import Link from "next/link";
import { createContext, useContext, useState } from "react";
import { Film, ImageOff, MonitorPlay } from "lucide-react";
import { LIQUID_GLASS_HOVER_PILL_CLIP, LIQUID_GLASS_PANEL } from "@/lib/ui/liquidGlass";
import usePreviewOpen from "@/components/preview/usePreviewOpen";
import useImageLoadReady from "@/lib/hooks/useImageLoadReady";
import { useCardArtworkState } from "@/lib/hooks/useOwnCardPoster";
import { usePosterRevealGate } from "@/lib/ui/posterRevealGroup";
import { tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

// Grupo de revelado conjunto de la primera pantalla (lib/ui/posterRevealGroup):
// lo da FilterableListItems solo a las tarjetas que caben al entrar.
export const PosterRevealGroupContext = createContext(null);

// Enlace a la ficha de un título: "/details/movie/123" o "/details/tv/456".
const DETAILS_HREF_RE = /^\/details\/(movie|tv)\/(\d+)(?:[/?#]|$)/;

// Carga real de la imagen (useImageLoadReady): si ya está en la caché del
// navegador —p. ej. precargada desde el índice de /lists al pasar el ratón por
// la lista— se pinta tal cual en el primer fotograma, sin pulso ni fundido; si
// no, aparece con su fundido cuando está descargada y decodificada.
// Al pasar el ratón la portada hace lo mismo que en las filas de /lists
// (ListItemCard): pierde el leve gris de reposo, se acerca sin desenfocarse
// (`sv-crisp-zoom`, maquetada ya ampliada) y sube un poco dentro de su caja.
// El gris solo con ratón: en táctil no hay hover que lo quite.
const HOVER_ZOOM_CLASS =
  "pointer-fine:grayscale-[18%] sv-crisp-zoom [--sv-zoom:1.08] group-hover/card:scale-100 group-hover/card:-translate-y-1 group-hover/card:grayscale-0";

function TmdbPoster({ posterPath, alt, loading = false, onError, hoverZoom = false }) {
  const [failed, setFailed] = useState(false);
  const src = posterPath ? `https://image.tmdb.org/t/p/w500${posterPath}` : null;
  const { imgRef, onLoad, ready, instant: cachedInstant } = useImageLoadReady(loading ? null : src);
  const revealGroup = useContext(PosterRevealGroupContext);
  // Solo esperan entre sí los pósters con imagen que pedir.
  const gate = usePosterRevealGate(!loading && src ? revealGroup : null, ready);
  const loaded = ready && gate.released;
  // Si esperó al grupo ya no está en pantalla desde el primer fotograma.
  const instant = cachedInstant && !gate.held;

  if (loading) {
    return <div className="h-full w-full animate-pulse bg-zinc-900" aria-hidden="true" />;
  }

  if (!posterPath || failed) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-zinc-950 via-zinc-900 to-zinc-950 text-zinc-700">
        <ImageOff className="h-8 w-8 opacity-50" />
      </div>
    );
  }

  return (
    <>
      {!loaded && <div className="absolute inset-0 animate-pulse bg-zinc-900" />}
      <OptimizedImage
        ref={imgRef}
        src={src}
        alt={alt}
        className={`h-full w-full object-cover ${hoverZoom ? HOVER_ZOOM_CLASS : ""} ${loaded ? "opacity-100" : "opacity-0"}`}
        style={{
          transition: [
            instant ? null : "opacity 300ms ease",
            hoverZoom ? "scale 500ms cubic-bezier(0.4, 0, 0.2, 1), translate 500ms cubic-bezier(0.4, 0, 0.2, 1)" : null,
          ]
            .filter(Boolean)
            .join(", ") || undefined,
        }}
        loading="lazy"
        draggable={false}
        onLoad={onLoad}
        onError={() => {
          setFailed(true);
          onError?.();
        }}
      />
    </>
  );
}

function ListDetailsHoverIndicator({ mediaType, voteAverage, imdbRating }) {
  const tmdbScore = Number(voteAverage);
  const imdbScore = Number(imdbRating);
  const hasTmdbScore = Number.isFinite(tmdbScore) && tmdbScore > 0;
  const hasImdbScore = Number.isFinite(imdbScore) && imdbScore > 0;
  const isTv = mediaType === "tv";

  return (
    <div
      className={`pointer-events-none absolute bottom-2 left-1/2 z-20 hidden -translate-x-1/2 scale-95 items-center overflow-hidden rounded-full px-1.5 opacity-0 ${LIQUID_GLASS_PANEL} text-white ${LIQUID_GLASS_HOVER_PILL_CLIP} transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none lg:flex lg:group-hover/card:scale-100 lg:group-hover/card:opacity-100 lg:group-focus-visible/card:scale-100 lg:group-focus-visible/card:opacity-100 will-change-transform transform-gpu`}
      aria-hidden="true"
    >
      <span className={`flex h-9 w-10 shrink-0 items-center justify-center ${isTv ? "text-violet-400" : "text-sky-400"}`}>
        {isTv ? <MonitorPlay className="h-5 w-5" /> : <Film className="h-5 w-5" />}
      </span>
      {hasTmdbScore ? (
        <span className="flex h-9 w-10 shrink-0 items-center justify-center text-xl font-black leading-none tabular-nums text-sky-400">
          {tmdbScore.toFixed(1)}
        </span>
      ) : null}
      {hasImdbScore ? (
        <span className="flex h-9 w-10 shrink-0 items-center justify-center text-xl font-black leading-none tabular-nums text-amber-300">
          {imdbScore.toFixed(1)}
        </span>
      ) : null}
    </div>
  );
}

// Levantamiento de la tarjeta al pasar el ratón, el de las filas de /lists:
// allí es un muelle de framer (rigidez 360, amortiguación 26) que sube 6 px con
// sombra morada. Aquí la misma curva en CSS (`linear()` muestreado del muelle,
// ~5 % de rebote y asentada en 0,5 s) para no montar un motion.div por cada
// tarjeta de una parrilla que puede tener cientos.
const LIFT_SPRING_EASE =
  "linear(0,0.056,0.188,0.352,0.519,0.67,0.795,0.893,0.963,1.01,1.037,1.049,1.052,1.048,1.041,1.032,1.024,1.016,1.01,1.005,1.001,0.999,0.998,0.997,0.997,0.998,1)";
const LIFT_TRANSITION_STYLE = {
  transitionProperty: "translate, box-shadow",
  transitionDuration: "500ms",
  transitionTimingFunction: LIFT_SPRING_EASE,
};
const LIFT_CLASS =
  "sv-card-sheen transform-gpu group-hover/card:-translate-y-1.5 group-active/card:-translate-y-0.5 group-hover/card:shadow-[0_18px_48px_-24px_rgba(168,85,247,0.72),0_10px_24px_-18px_rgba(168,85,247,0.58),0_16px_30px_-24px_rgba(0,0,0,0.75)] group-focus-visible/card:-translate-y-1.5 motion-reduce:!translate-none";

export const listPosterGridClass =
  "relative z-0 grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-6 lg:gap-4";

export default function ListPosterCard({
  href,
  title = tr("Sin título"),
  mediaType = "movie",
  posterPath,
  voteAverage,
  imdbRating,
  posterLoading = false,
  // La imagen no carga (borrada en TMDb, ruta rota): quien no quiera huecos
  // en la parrilla quita la tarjeta.
  onPosterError,
  children,
  onClick,
  className = "",
  disableHover = false,
}) {
  useLanguage();
  // Sin onClick propio, un enlace a la ficha de un título abre la ficha rápida
  // (drawer lateral) si hay un DetailModalProvider encima; si no, navega.
  const previewClick = usePreviewOpen();
  const detailsMatch = typeof href === "string" ? href.match(DETAILS_HREF_RE) : null;
  // Portada elegida en la ficha o, sin ella, la más votada: manda sobre la de
  // la lista y no espera a la automática en inglés (`posterLoading`). Mientras
  // no se sabe si hay votada (`pending`, lote en camino) no se pinta la
  // automática: se veía un instante y se cambiaba por la votada.
  const { path: ownPoster, pending: ownPosterPending } = useCardArtworkState(
    detailsMatch?.[1],
    detailsMatch?.[2],
    "poster",
  );
  const shownPosterPath = ownPoster || posterPath;
  const handleClick =
    onClick ||
    (detailsMatch
      ? previewClick(
          {
            id: Number(detailsMatch[2]),
            title,
            name: title,
            poster_path: shownPosterPath || null,
          },
          { mediaType: detailsMatch[1] },
        )
      : undefined);

  const content = (
    <div
      className={`sv-list-poster-card relative aspect-[2/3] w-full overflow-hidden rounded-card-poster bg-black/20 bg-gradient-to-br from-white/10 via-transparent to-black/35 shadow-lg backdrop-blur-[28px] ${disableHover ? "" : LIFT_CLASS} ${className}`}
      style={disableHover ? undefined : LIFT_TRANSITION_STYLE}
    >
      <TmdbPoster
        posterPath={shownPosterPath}
        alt={title}
        loading={(posterLoading || ownPosterPending) && !ownPoster}
        onError={onPosterError}
        hoverZoom={!disableHover}
      />

      {!disableHover ? (
        <ListDetailsHoverIndicator
          mediaType={mediaType}
          voteAverage={voteAverage}
          imdbRating={imdbRating}
        />
      ) : null}

      {children}
    </div>
  );

  // Precarga del HTML de la ficha al acercarse con el ratón o el teclado. En
  // táctil no: un toque disparaba touchstart, el mouseenter emulado y el foco
  // (tres descargas del HTML completo) justo cuando la navegación pide su RSC,
  // y competían con ella en la red y en el hilo principal de la WebView.
  const handlePrefetch = () => {
    if (!href || typeof window === "undefined") return;
    if (!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) return;
    fetch(href, { priority: "low" }).catch(() => {});
  };

  // Sin hover tampoco se sube de capa: al pasar el ratón, la tarjeta taparía
  // los controles que quien la usa pinta encima (p. ej. «añadir»).
  const raiseOnHover = disableHover ? "" : "hover:z-[50]";
  const raiseOnFocus = disableHover ? "" : "focus:z-[50]";

  if (!href) {
    return <div className={`group/card relative z-0 block w-full select-none ${raiseOnHover}`}>{content}</div>;
  }

  return (
    <Link
      href={href}
      className={`group/card relative z-0 block w-full select-none ${raiseOnHover} ${raiseOnFocus} focus:outline-none focus-visible:rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300`}
      draggable={false}
      onClick={handleClick}
      onMouseEnter={handlePrefetch}
      onFocus={handlePrefetch}
    >
      {content}
    </Link>
  );
}

