"use client";

// Vídeos y tráileres de la ficha: parte de los que trae la ficha, completa con
// TMDb en español e inglés (fusionados, sin duplicados, solo reproducibles y
// ordenados por relevancia) y lleva el modal que los reproduce.

import { useMemo, useState } from "react";
import {
  restoredValue,
  useRestorableEffect,
  useRestorableLayoutEffect,
} from "@/lib/details/detailsBackSnapshot";
import { getVideos } from "@/lib/api/tmdb";
import { pickPreferredVideo, playableRankedVideos } from "@/lib/details/videos";
import { useLanguage } from "@/lib/language/LanguageProvider";
import { contentLocale } from "@/lib/language/activeLanguage";

const TMDB_API_KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY;

export function useTitleVideos({ backSnapshot, id, endpointType, initialVideos }) {
  const { t } = useLanguage();
  const [videos, setVideos] = useState(() => restoredValue(backSnapshot, "videos", initialVideos));
  const [videosLoading, setVideosLoading] = useState(() => restoredValue(backSnapshot, "videosLoading",
    () => !!TMDB_API_KEY && initialVideos.length === 0,
  ));
  const [videosResolved, setVideosResolved] = useState(() => restoredValue(backSnapshot, "videosResolved",
    () => !TMDB_API_KEY || initialVideos.length > 0,
  ));
  const [videosError, setVideosError] = useState(() => restoredValue(backSnapshot, "videosError", ""));
  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [activeVideo, setActiveVideo] = useState(null);

  // El mejor vídeo (tráiler oficial preferido).
  const preferredVideo = useMemo(() => pickPreferredVideo(videos), [videos]);

  const openVideo = (v) => {
    if (!v) return;
    setActiveVideo(v);
    setVideoModalOpen(true);
  };

  const closeVideo = () => {
    setVideoModalOpen(false);
    setActiveVideo(null);
  };

  // El modal se cierra al cambiar de contenido.
  useRestorableEffect(backSnapshot, "videoModalReset", () => {
    setVideoModalOpen(false);
    setActiveVideo(null);
  }, [id, endpointType]);

  useRestorableLayoutEffect(backSnapshot, "videosReset", () => {
    if (!TMDB_API_KEY || !id) {
      setVideos(initialVideos);
      setVideosError("");
      setVideosLoading(false);
      setVideosResolved(true);
      return;
    }

    setVideos(initialVideos);
    setVideosError("");
    setVideosLoading(initialVideos.length === 0);
    setVideosResolved(initialVideos.length > 0);
  }, [id, endpointType, initialVideos], videosResolved);

  useRestorableEffect(backSnapshot, "videos", () => {
    let ignore = false;

    // Un idioma que falla cuenta como vacío.
    const safeFetchVideos = async (language) => {
      if (!TMDB_API_KEY) return [];
      try {
        const json = await getVideos(endpointType, id, language);
        return Array.isArray(json?.results) ? json.results : [];
      } catch {
        return [];
      }
    };

    const load = async () => {
      if (!TMDB_API_KEY || !id) {
        setVideos([]);
        setVideosError("");
        setVideosLoading(false);
        setVideosResolved(true);
        return;
      }

      setVideosLoading(initialVideos.length === 0);
      setVideosError("");

      try {
        const [es, en] = await Promise.all([
          safeFetchVideos(contentLocale()),
          safeFetchVideos("en-US"),
        ]);
        if (ignore) return;
        setVideos(playableRankedVideos([...initialVideos, ...es, ...en]));
      } catch (e) {
        if (!ignore && initialVideos.length === 0) {
          setVideosError(e?.message || t("Error cargando vídeos"));
        }
      } finally {
        if (!ignore) {
          setVideosLoading(false);
          setVideosResolved(true);
        }
      }
    };

    load();
    return () => {
      ignore = true;
    };
  }, [id, endpointType, initialVideos], videosResolved && !videosLoading);

  return {
    videos,
    videosLoading,
    videosResolved,
    videosError,
    preferredVideo,
    videoModalOpen,
    activeVideo,
    setActiveVideo,
    openVideo,
    closeVideo,
  };
}
