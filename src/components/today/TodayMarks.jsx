"use client";

// src/components/today/TodayMarks.jsx
// La línea de nota e iconos de Hoy: la usan las tarjetas y la lista del feed
// (TodayFeed), los destacados (TodayParts) y el pie de las historias
// (TodayStoryViewer).

import { ActivityMarksLine } from "@/components/social/PersonActivity";
import { formatScore } from "@/lib/details/followingActivity";
import { actionBadges } from "@/lib/today/stories";
import { tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

function averageOf(actions) {
  const values = actions
    .map((a) => (a.kind === "rating" || a.kind === "watch" ? a.rating : null))
    .filter((v) => typeof v === "number");
  if (!values.length) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/**
 * Lo que hizo la persona que firma (`actions` ya filtradas a ella), como en el
 * modal Actividad de la ficha: su nota (o la media) en ámbar, ojo si lo vio,
 * corazón o marcador si tiene el título en favoritos o pendientes y bocadillo
 * si escribió reseña.
 */
export function feedMarks(actions) {
  const badges = actionBadges(actions);
  const rating = averageOf(actions);
  const marks = [];
  if (typeof rating === "number") marks.push({ id: "rating", value: formatScore(rating), label: tr("Su nota: {value}", { value: formatScore(rating) }) });
  if (badges.watched) marks.push({ id: "watched", label: tr("Vista") });
  if (actions.some((a) => a.favorite)) marks.push({ id: "favorite", label: tr("En favoritos") });
  if (actions.some((a) => a.watchlist)) marks.push({ id: "watchlist", label: tr("En pendientes") });
  if (badges.reviewed) marks.push({ id: "review", label: tr("Ha escrito una reseña") });
  return marks;
}

// La nota y los iconos no se leen: de favoritos y pendientes se avisa en la
// `aria-label` (lo demás ya lo dice `summarizeActions`).
export function listMarksLabel(actions) {
  return feedMarks(actions)
    .filter((mark) => mark.id === "favorite" || mark.id === "watchlist")
    .map((mark) => `, ${mark.label.toLowerCase()}`)
    .join("");
}

/** `feedMarks` y detrás el episodio («T1·E2») o cuántos («3 ep.») y cuándo. */
export function FeedMarks({ actions, when, wrap, className }) {
  useLanguage();
  const badges = actionBadges(actions);
  const marks = feedMarks(actions);
  const episode = badges.episode
    ? tr("T{season}·E{episode}", { season: badges.episode.season, episode: badges.episode.episode })
    : badges.episodes
      ? `${badges.episodes} ep.`
      : null;
  const text = [episode, when].filter(Boolean).join(" · ");
  return (
    <ActivityMarksLine marks={marks} wrap={wrap} className={className}>
      {text ? <span className="tabular-nums">{text}</span> : null}
    </ActivityMarksLine>
  );
}
