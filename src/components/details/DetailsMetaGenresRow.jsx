"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";

import { translateGenre } from "@/lib/details/formatters";
import { useLanguage } from "@/lib/language/LanguageProvider";
import { activeLanguage, tr } from "@/lib/language/activeLanguage";

const STATUS_LABELS = {
  get Released() { return tr("Estrenada"); },
  get Ended() { return tr("Finalizada"); },
  get "Returning Series"() { return tr("En emisión"); },
  get Canceled() { return tr("Cancelada"); },
  get "In Production"() { return tr("En producción"); },
  get "Post Production"() { return tr("Postproducción"); },
  get Planned() { return tr("Planificada"); },
  get Rumored() { return tr("Rumoreada"); },
  get Pilot() { return tr("Piloto"); },
};

export function getStatusLabel(status, { t } = activeLanguage()) {
  return Object.hasOwn(STATUS_LABELS, status) ? t(STATUS_LABELS[status]) : status;
}

function getStatusColorClass(status) {
  return status === "Ended" || status === "Canceled" ? "text-red-300" : "text-emerald-300";
}

const metaDotClass = "w-1 h-1 rounded-full bg-white/30 shrink-0";

// Estado y géneros, solo texto: mayúsculas compactas, sin fondo ni borde.
const metaLabelClass =
  "inline-flex shrink-0 items-center text-[12px] font-bold uppercase leading-normal tracking-[0.03em] md:text-[13px]";

// El color separa el estado de los géneros.
function StatusItem({ status, label }) {
  return <span className={`${metaLabelClass} ${getStatusColorClass(status)}`}>{label}</span>;
}

// La barra va dentro del elemento para que las sondas de ancho la midan con él.
function GenreItem({ label, first, ref }) {
  return (
    <li ref={ref} className={`${metaLabelClass} text-zinc-300`}>
      {!first && (
        <span aria-hidden="true" className="mx-1 font-normal text-white/35">
          /
        </span>
      )}
      {label}
    </li>
  );
}

export default function DetailsMetaGenresRow({
  yearIso,
  displayRuntimeValue,
  status,
  genres = [],
  hideGenresOnMobile = false,
}) {
  const language = useLanguage();
  const rowRef = useRef(null);
  const metaProbeRef = useRef(null);
  const genreProbeRef = useRef(null);
  const genreDotProbeRef = useRef(null);
  const genreItemProbeRefs = useRef([]);
  const [visibleGenreCount, setVisibleGenreCount] = useState(() =>
    Math.min(Array.isArray(genres) ? genres.length : 0, 3),
  );

  const visibleGenres = useMemo(
    () =>
      (Array.isArray(genres) ? genres : [])
        .filter(Boolean)
        .slice(0, 3)
        .map((genre) => ({
          id: genre.id ?? genre.name,
          label: translateGenre(genre.name, language),
        })),
    [genres, language],
  );

  const hasMeta = Boolean(yearIso || displayRuntimeValue || status);
  const statusLabel = status ? getStatusLabel(status, language) : null;

  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row) return undefined;

    const readGap = (element) => {
      if (!element || typeof window === "undefined") return 0;
      const styles = window.getComputedStyle(element);
      return Number.parseFloat(styles.columnGap || styles.gap || "0") || 0;
    };

    const updateVisibleGenres = () => {
      const maxCount = visibleGenres.length;
      if (!maxCount) {
        setVisibleGenreCount(0);
        return;
      }

      const rowWidth = row.clientWidth;
      const metaWidth = metaProbeRef.current?.scrollWidth || 0;
      const rowGap = readGap(row);
      const dotGap = readGap(genreProbeRef.current);
      const dotWidth = genreDotProbeRef.current?.offsetWidth || 0;
      const itemWidths = genreItemProbeRefs.current
        .slice(0, maxCount)
        .map((node) => node?.offsetWidth || 0);

      let nextCount = 0;
      for (let count = maxCount; count >= 1; count -= 1) {
        const itemsWidth = itemWidths
          .slice(0, count)
          .reduce((sum, width) => sum + width, 0);
        const genresWidth = dotWidth + dotGap + itemsWidth;
        const requiredWidth = metaWidth + rowGap + genresWidth;

        if (requiredWidth <= rowWidth + 1) {
          nextCount = count;
          break;
        }
      }

      setVisibleGenreCount(nextCount);
    };

    updateVisibleGenres();

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(updateVisibleGenres)
        : null;
    resizeObserver?.observe(row);
    window.addEventListener("resize", updateVisibleGenres);
    document.fonts?.ready?.then(updateVisibleGenres).catch(() => {});

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener("resize", updateVisibleGenres);
    };
  }, [displayRuntimeValue, hasMeta, status, statusLabel, visibleGenres, yearIso]);

  if (!hasMeta && visibleGenres.length === 0) return null;

  const clampedGenreCount = Math.min(visibleGenreCount, visibleGenres.length);
  const genreRow = clampedGenreCount > 0 && (
    <div
      className={`${hideGenresOnMobile ? "hidden sm:flex" : "flex"} min-w-0 shrink items-center gap-2.5`}
    >
      {hasMeta && <span className={metaDotClass} />}
      <ul aria-label={language.t("Géneros")} className="flex min-w-0 shrink flex-nowrap items-center overflow-hidden whitespace-nowrap">
        {visibleGenres.slice(0, clampedGenreCount).map((genre, index) => (
          <GenreItem key={genre.id} label={genre.label} first={index === 0} />
        ))}
      </ul>
    </div>
  );

  return (
    <div
      ref={rowRef}
      className="relative flex w-full min-w-0 max-w-full items-center justify-center overflow-hidden text-base font-medium text-zinc-300 md:justify-start md:text-lg [container-type:inline-size] flex-nowrap gap-2.5"
    >
      <div className="flex min-w-0 shrink-0 flex-nowrap items-center gap-2.5 whitespace-nowrap">
        {yearIso && (
          <span className="shrink-0 text-white font-bold tracking-wide">
            {yearIso}
          </span>
        )}

        {yearIso && displayRuntimeValue && <span className={metaDotClass} />}

        {displayRuntimeValue && (
          <span className="shrink-0">{displayRuntimeValue}</span>
        )}

        {(yearIso || displayRuntimeValue) && status && (
          <span className={metaDotClass} />
        )}

        {status && <StatusItem status={status} label={statusLabel} />}
      </div>

      {genreRow}

      <div
        aria-hidden="true"
        className="pointer-events-none fixed left-[-10000px] top-0 flex flex-nowrap items-center gap-2.5 whitespace-nowrap opacity-0"
      >
        <div
          ref={metaProbeRef}
          className="flex flex-nowrap items-center gap-2.5 whitespace-nowrap text-base font-medium text-zinc-300 md:text-lg"
        >
          {yearIso && (
            <span className="shrink-0 text-white font-bold tracking-wide">
              {yearIso}
            </span>
          )}
          {yearIso && displayRuntimeValue && <span className={metaDotClass} />}
          {displayRuntimeValue && (
            <span className="shrink-0">{displayRuntimeValue}</span>
          )}
          {(yearIso || displayRuntimeValue) && status && (
            <span className={metaDotClass} />
          )}
          {status && <StatusItem status={status} label={statusLabel} />}
        </div>
        <div
          ref={genreProbeRef}
          className="flex flex-nowrap items-center gap-2.5 whitespace-nowrap text-base font-medium md:text-lg"
        >
          <span ref={genreDotProbeRef} className={metaDotClass} />
          <ul className="flex flex-nowrap items-center">
            {visibleGenres.map((genre, index) => (
              <GenreItem
                key={genre.id}
                label={genre.label}
                first={index === 0}
                ref={(node) => {
                  genreItemProbeRefs.current[index] = node;
                }}
              />
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
