"use client";

// Episodios de una serie agrupados en una sola fila: modal con la lista de cada
// uno. Lo usan el Diario y la Actividad del perfil, y Social.
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import Link from "next/link";
import { ChevronRight, ImageOff, X } from "lucide-react";
import OptimizedImage from "@/components/ui/OptimizedImage";
import usePreviewOpen from "@/components/preview/usePreviewOpen";
import useModalGuard from "@/hooks/useModalGuard";
import useOwnCardPoster from "@/lib/hooks/useOwnCardPoster";
import { useLanguage } from "@/lib/language/LanguageProvider";
import { formatDiaryEpisode, getDiaryEpisode, getEpisodePreview } from "@/lib/profile/episodeGroups";
import useDrawerOverlayInset from "@/lib/ui/useDrawerOverlayInset";
import { LIQUID_GLASS_PANEL } from "@/lib/ui/liquidGlass";

const seasonStillsCache = new Map();

const entryTitle = (item) => item?.title || item?.name || item?.show?.title || "";

function episodeStillKey(season, episode) {
  return `${season}:${episode}`;
}

function loadSeasonStills(showId, season) {
  const cacheKey = `${showId}:${season}`;
  const cached = seasonStillsCache.get(cacheKey);
  if (cached) return cached instanceof Promise ? cached : Promise.resolve(cached);

  const request = fetch(`/api/tmdb/tv/${encodeURIComponent(showId)}/season/${encodeURIComponent(season)}`)
    .then((response) => (response.ok ? response.json() : null))
    .then((payload) => {
      const stills = new Map(
        (Array.isArray(payload?.episodes) ? payload.episodes : [])
          .filter((episode) => episode?.still_path)
          .map((episode) => [
            episodeStillKey(Number(episode.season_number), Number(episode.episode_number)),
            episode.still_path,
          ]),
      );
      seasonStillsCache.set(cacheKey, stills);
      return stills;
    })
    .catch(() => {
      const stills = new Map();
      seasonStillsCache.set(cacheKey, stills);
      return stills;
    });

  seasonStillsCache.set(cacheKey, request);
  return request;
}

function useEpisodeStills(showId, episodes) {
  const seasonSignature = useMemo(
    () => [...new Set((episodes || []).map(getDiaryEpisode).filter(Boolean).map((episode) => episode.season))].sort((a, b) => a - b).join(","),
    [episodes],
  );
  const [stills, setStills] = useState(() => new Map());

  useEffect(() => {
    const seasons = seasonSignature ? seasonSignature.split(",").map(Number).filter(Number.isInteger) : [];
    if (!showId || !seasons.length) {
      setStills(new Map());
      return undefined;
    }

    let cancelled = false;
    Promise.all(seasons.map((season) => loadSeasonStills(showId, season))).then((results) => {
      if (cancelled) return;
      const next = new Map();
      for (const result of results) {
        for (const [key, path] of result) next.set(key, path);
      }
      setStills(next);
    });
    return () => {
      cancelled = true;
    };
  }, [seasonSignature, showId]);

  return stills;
}

function GroupedEpisodeRow({ item, stillPath }) {
  const { t } = useLanguage();
  const previewClick = usePreviewOpen();
  const episode = getDiaryEpisode(item);
  const title = entryTitle(item) || t("Episodio");
  // Una miniatura panorámica no debe reutilizar un póster vertical: se recorta
  // y da una falsa sensación de backdrop. Sólo se muestra el still real del
  // episodio (o un estado neutro si TMDb no dispone de él).
  const imagePath = stillPath || item?.stillPath || item?.still_path || item?.backdropPath || item?.backdrop_path;
  const href = episode
    ? `/details/tv/${item.tmdbId}/season/${episode.season}/episode/${episode.episode}`
    : `/details/tv/${item.tmdbId}`;

  return (
    <div className="group/subitem relative overflow-hidden rounded-card border border-white/5 bg-white/[0.02] transition-all duration-300 hover:border-white/10 hover:bg-white/[0.06]">
      <Link
        href={href}
        onClick={previewClick(item, { mediaType: "tv", episode: getEpisodePreview(item) })}
        className="flex items-center gap-3 p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400/70"
      >
        <div className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-card-video shadow-md sm:w-28">
          {imagePath ? (
            <OptimizedImage src={`https://image.tmdb.org/t/p/w780${imagePath}`} alt="" className="h-full w-full object-cover" loading="lazy" />
          ) : (
            <span className="flex h-full w-full items-center justify-center bg-zinc-900 text-zinc-700"><ImageOff className="h-5 w-5" /></span>
          )}
        </div>
        <div className="min-w-0 flex-1 pr-12 sm:pr-14">
          <p className="text-sm font-bold text-emerald-300 sm:text-[15px]">{formatDiaryEpisode(episode) || "—"}</p>
          <p className="mt-0.5 line-clamp-1 text-xs text-zinc-300 sm:text-sm">{title}</p>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500 transition-colors group-hover/subitem:text-emerald-400" aria-hidden="true" />
      </Link>
    </div>
  );
}

export default function GroupedEpisodesModal({ entry, onClose }) {
  const { t } = useLanguage();
  const drawerInset = useDrawerOverlayInset();
  const [mounted, setMounted] = useState(false);
  const previewClick = usePreviewOpen();
  const episodes = Array.isArray(entry?.episodeGroup) ? entry.episodeGroup : [];
  const title = entryTitle(entry) || t("Serie");
  const posterPath = useOwnCardPoster("tv", entry?.tmdbId || entry?.id) || entry?.posterPath || entry?.poster_path;
  const href = `/details/tv/${entry?.tmdbId || entry?.id}`;
  const episodeStills = useEpisodeStills(entry?.tmdbId, episodes);

  useEffect(() => setMounted(true), []);
  useModalGuard({ open: mounted, onClose });

  if (!mounted || !episodes.length) return null;

  return createPortal(
    <motion.div
      className="fixed inset-0 z-[10000] flex items-center justify-center p-4 transition-[right] duration-300 ease-out motion-reduce:transition-none sm:p-6"
      ref={drawerInset.ref}
      style={drawerInset.style}
      data-detail-modal-layer=""
      onClick={(event) => event.stopPropagation()}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-lg"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }}
        aria-hidden="true"
      />
      <motion.section
        className={`relative isolate flex sv-modal-max-h w-full max-w-xl flex-col overflow-hidden rounded-[2rem] ${LIQUID_GLASS_PANEL}`}
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="grouped-episodes-title"
        aria-describedby="grouped-episodes-description"
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        transition={{ duration: 0.3, ease: "easeOut" }}
      >
        <div className="pointer-events-none absolute inset-0 -z-10 rounded-[inherit] bg-[radial-gradient(circle_at_12%_0%,rgba(16,185,129,0.12),transparent_34%),linear-gradient(135deg,rgba(255,255,255,0.05),transparent_42%)]" aria-hidden="true" />
        <header className="flex w-full shrink-0 items-center justify-between gap-4 bg-white/[0.025] px-5 py-4 sm:px-8 sm:pb-6 sm:pt-8">
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <div className="aspect-[2/3] w-10 shrink-0 overflow-hidden rounded-card-poster shadow-inner sm:w-12">
              {posterPath ? <OptimizedImage src={`https://image.tmdb.org/t/p/w185${posterPath}`} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full w-full items-center justify-center bg-zinc-900 text-zinc-700"><ImageOff className="h-4 w-4" /></span>}
            </div>
            <div className="min-w-0">
              <p className="mb-0.5 text-[10px] font-black uppercase tracking-[0.22em] text-emerald-300">{t("Serie")}</p>
              <h2 id="grouped-episodes-title" className="truncate text-lg font-black tracking-tight text-white sm:text-xl">
                <Link href={href} onClick={previewClick(entry, { mediaType: "tv" })} className="transition-colors hover:text-emerald-300">{title}</Link>
              </h2>
              <p id="grouped-episodes-description" className="mt-0.5 text-xs font-medium text-zinc-400 sm:text-sm">{t("{n} episodios agrupados", { n: episodes.length })}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/70 shadow-sm transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300" title={t("Cerrar (Esc)")} aria-label={t("Cerrar episodios agrupados")}>
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>
        <div className="sv-modal-scroll-fade min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-5 sm:px-8 sm:py-6">
          {episodes.map((episode, index) => {
            const episodeMeta = getDiaryEpisode(episode);
            const stillPath = episodeMeta
              ? episodeStills.get(episodeStillKey(episodeMeta.season, episodeMeta.episode))
              : null;
            return <GroupedEpisodeRow key={`${episode.id || episode.tmdbId || "episode"}-${index}`} item={episode} stillPath={stillPath} />;
          })}
        </div>
      </motion.section>
    </motion.div>,
    document.body,
  );
}
