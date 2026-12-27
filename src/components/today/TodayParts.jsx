"use client";

// src/components/today/TodayParts.jsx
// Bloques de Hoy (Social): carril de historias,
// historia destacada, destacados, «Para ti», los más activos y los seguimientos. La agrupación
// del feed vive en TodayFeed y el reproductor en TodayStoryViewer.

import Link from "next/link";
import { ImageOff, Play, Star, UserPlus } from "lucide-react";

import OptimizedImage from "@/components/ui/OptimizedImage";
import { PersonNameLine } from "@/components/social/PersonActivity";
import Avatar from "@/components/ui/Avatar";
import usePreviewOpen from "@/components/preview/usePreviewOpen";
import { hasUnseenFrames } from "@/lib/today/seenStories";
import { summarizeActions } from "@/lib/today/stories";
import {
  CARD_SURFACE,
  displayName,
  episodeLabel,
  milestoneLabel,
  profileHref,
  ratingTen,
  titleHref,
  tmdbImage,
  whenLabel,
} from "./todayUi";
import useOwnCardPoster from "@/lib/hooks/useOwnCardPoster";
import { FeedMarks, listMarksLabel } from "./TodayMarks";
import { tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

export function previewItem(media) {
  return {
    id: media.tmdbId,
    tmdbId: media.tmdbId,
    title: media.title,
    name: media.title,
    poster_path: media.posterPath,
    backdrop_path: media.backdropPath,
  };
}

/** Avatar redondo con la inicial de respaldo. */
export function UserAvatar({ user, className = "h-8 w-8", ring = "" }) {
  useLanguage();
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-zinc-800 text-xs font-bold text-zinc-200 ${ring} ${className}`}
    >
      <Avatar src={user?.avatarUrl} name={displayName(user)} alt="" />
    </span>
  );
}

// Caras montadas una sobre otra SIN aro: cada una recorta con una máscara el
// hueco donde se apoya la siguiente (el AvatarStack «cutout» de Trakt, como la
// píldora del navbar). El solape es el de `-space-x-2` (8 px) y el hueco, 2 px;
// la máscara va en porcentajes para servir a cualquier tamaño de cara.
const STACK_CUTOUT = "radial-gradient(calc(50% + 2px) calc(50% + 2px) at calc(150% - 8px) 50%, transparent 98%, #000 100%)";
const stackCutoutStyle = (last) => (last ? undefined : { WebkitMaskImage: STACK_CUTOUT, maskImage: STACK_CUTOUT });

export function AvatarStack({ users, max = 4, size = "h-7 w-7" }) {
  const shown = users.slice(0, max);
  const rest = users.length - shown.length;
  return (
    <span className="flex items-center -space-x-2">
      {shown.map((user, index) => (
        <span key={user.id} className="inline-flex" style={stackCutoutStyle(index === shown.length - 1 && rest <= 0)}>
          <UserAvatar user={user} className={size} />
        </span>
      ))}
      {rest > 0 ? (
        <span className={`inline-flex items-center justify-center rounded-full bg-zinc-800 text-xs font-bold text-zinc-300 ${size}`}>
          +{rest}
        </span>
      ) : null}
    </span>
  );
}

export function Poster({ media, className = "", size = "w185" }) {
  // Portada elegida en la ficha o, sin ella, la más votada.
  const cardPoster = useOwnCardPoster(media?.type === "tv" ? "tv" : "movie", media?.tmdbId);
  const src = tmdbImage(cardPoster || media?.posterPath, size);
  return (
    <span className={`block overflow-hidden bg-zinc-900 ${className}`}>
      {src ? (
        <OptimizedImage src={src} alt={media?.title || ""} className="h-full w-full object-cover" loading="lazy" />
      ) : (
        <span className="flex h-full w-full items-center justify-center text-zinc-700">
          <ImageOff className="h-4 w-4" aria-hidden="true" />
        </span>
      )}
    </span>
  );
}

/** Enlace al título que abre la ficha rápida (DetailModal) en un clic normal. */
export function TitleLink({ media, className = "", children, ...props }) {
  const previewClick = usePreviewOpen();
  const href = titleHref(media);
  if (!href) return <span className={className}>{children}</span>;
  return (
    <Link
      href={href}
      prefetch={false}
      onClick={previewClick(previewItem(media), { mediaType: media.type })}
      className={className}
      {...props}
    >
      {children}
    </Link>
  );
}

function PersonName({ user, onOpenPerson }) {
  useLanguage();
  return (
    <button
      type="button"
      onClick={() => onOpenPerson?.(user)}
      className="font-bold text-white hover:text-pink-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/70 rounded"
    >
      {displayName(user)}
    </button>
  );
}

// ─────────────────────────────────────────────
// Carril de historias (estilo Instagram, con el cartel 2:3 en vez de círculo)
// ─────────────────────────────────────────────

export function StoryRail({ groups, seen, onOpen }) {
  const { t } = useLanguage();
  if (!groups.length) return null;
  return (
    // Ancho medido sobre el carril (@container): en móvil caben 4 carteles
    // enteros y medio quinto asomando (1rem de margen + 4 huecos de 8 px), sea
    // cual sea el ancho del teléfono; en tabletas se queda en 112 px.
    <section aria-label={t("Historias")} className="@container -mx-4 mb-6 sm:mx-0" data-mobile-page-swipe-ignore>
      <ol className="no-scrollbar flex gap-2 overflow-x-auto overscroll-x-contain px-4 py-1 sm:px-0">
        {groups.map((group, index) => {
          const unseen = hasUnseenFrames(group, seen);
          return (
            <li
              key={group.key}
              className="w-[min(112px,calc((100cqw-3rem)/4.5))] shrink-0 sm:w-[min(112px,calc((100cqw-2rem)/4.5))]"
            >
              <button
                type="button"
                onClick={() => onOpen(index)}
                className="group block w-full focus-visible:outline-none"
                aria-label={t("Ver historia de {value}", { value: group.kind === "for-you" ? t("Para ti") : group.media?.title })}
              >
                {/* Radios concéntricos: el cartel lleva el de las tarjetas
                    (rounded-card, 8 px) y cada anillo suma su grosor. */}
                <span
                  className={`block rounded-[12.5px] p-[2.5px] transition-transform group-hover:scale-[1.03] group-focus-visible:ring-2 group-focus-visible:ring-pink-400 ${
                    unseen ? "bg-gradient-to-tr from-amber-400 via-pink-500 to-fuchsia-600" : "bg-zinc-700"
                  }`}
                >
                  <span className="block rounded-[10px] bg-black p-[2px]">
                    <Poster media={group.media} size="w185" className="aspect-[2/3] w-full rounded-card" />
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// ─────────────────────────────────────────────
// Cabeceras de columna
// ─────────────────────────────────────────────

/**
 * Título de cada columna de Hoy (Historia destacada · feed · Más activos), con
 * la misma letra que «Películas favoritas» del perfil (SectionHeader en
 * ProfileClient): 12 px en negrita, versalitas espaciadas y gris, con una
 * línea horizontal fina debajo. Las tres tienen la misma altura para quedar
 * alineadas arriba, y sus líneas también.
 */
export function ColumnHeading({ id, children, count, action }) {
  return (
    <div className="mb-4 flex h-9 items-center justify-between gap-3 border-b border-white/10 pb-2">
      <h2 id={id} className="flex min-w-0 items-center gap-2 text-xs font-bold uppercase tracking-widest text-zinc-400">
        <span className="truncate">{children}</span>
        {typeof count === "number" ? (
          <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-xs font-bold leading-none tracking-normal tabular-nums text-zinc-300">
            {count}
          </span>
        ) : null}
      </h2>
      {action}
    </div>
  );
}

/**
 * Nota de 0 a 10 en una píldora de fondo suave, sin borde, con la estrella
 * ámbar delante: «★ 9,5». La estrella usa trazo de 2 px de pantalla para que
 * no se vea borrosa a 1x, y estrella y cifra se centran en la caja de la
 * píldora (`leading-none`).
 */
export function RatingBadge({ rating, className = "" }) {
  const { t } = useLanguage();
  const value = ratingTen(rating);
  if (!value) return null;
  return (
    <span
      className={`inline-flex h-6 items-center gap-1 rounded-full bg-white/[0.07] pl-1.5 pr-2 text-xs font-bold leading-none tabular-nums text-zinc-100 ${className}`}
      aria-label={t("Nota {value} de 10", { value })}
    >
      <Star size={13} strokeWidth={2} absoluteStrokeWidth className="shrink-0 fill-amber-400 text-amber-400" aria-hidden="true" />
      <span>{value}</span>
    </span>
  );
}

function mediaKind(media) {
  return media?.type === "tv" ? tr("Serie") : tr("Película");
}

// ─────────────────────────────────────────────
// Historia destacada
// ─────────────────────────────────────────────

export function TodayHero({ story, tz, onPlay, onOpenPerson }) {
  const { t } = useLanguage();
  if (!story) return null;
  const backdrop = tmdbImage(story.media.backdropPath, "w780");
  // La cara y el nombre son los de quien dio el hito (el final visto); si no
  // hay hito, los de lo último.
  const lead = story.actions.find((a) => story.milestone && a.milestone === story.milestone) || story.actions[0];
  const chip = story.milestone ? milestoneLabel(story.milestone) : mediaKind(story.media);
  return (
    <article className="relative overflow-hidden rounded-2xl bg-zinc-950">
      {backdrop ? (
        <OptimizedImage src={backdrop} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" />
      ) : null}
      <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-black/40 to-black" />

      <div className="relative flex flex-col p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onOpenPerson?.(lead.user)}
            className="flex min-w-0 items-center gap-2 rounded-full text-sm font-bold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/70"
          >
            <UserAvatar user={lead.user} className="h-7 w-7" />
            <span className="truncate">{displayName(lead.user)}</span>
            {story.users.length > 1 ? <span className="text-zinc-400">{t("y {count} más", { count: story.users.length - 1 })}</span> : null}
          </button>
          <span className="shrink-0 rounded-full bg-pink-500/90 px-2.5 py-1 text-xs font-bold leading-none text-white">
            {chip}
          </span>
        </div>

        <button
          type="button"
          onClick={onPlay}
          aria-label={t("Reproducir la historia de {title}", { title: story.media.title })}
          className="mx-auto my-5 block w-[38%] max-w-[170px] transition-transform duration-300 hover:scale-[1.03] focus-visible:outline-none"
        >
          <Poster media={story.media} size="w342" className="aspect-[2/3] w-full rounded-card shadow-2xl" />
        </button>

        <TitleLink media={story.media} className="block truncate text-xl font-bold text-white hover:underline">
          {story.media.title}
        </TitleLink>
        <p className="mt-1 flex items-center gap-2 text-sm text-zinc-400">
          <span className="truncate">{summarizeActions(story.actions, { people: story.users.length })}</span>
          <span aria-hidden="true">·</span>
          <span className="shrink-0 tabular-nums">{whenLabel(story.latestAt, tz)}</span>
          {story.averageRating != null ? <RatingBadge rating={story.averageRating} className="ml-auto" /> : null}
        </p>
        <button
          type="button"
          onClick={onPlay}
          className="mt-4 inline-flex h-10 w-fit items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-bold text-white transition-colors hover:bg-white/15"
        >
          {t("Reproducir historia")}
          <Play className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}

// ─────────────────────────────────────────────
// Destacados (reseña y nota), en fila compacta
// ─────────────────────────────────────────────

/**
 * Destacado: fila con la misma firma que la vista lista del feed (usuario y
 * `FeedMarks` con lo que hizo con ese título, `actions`) y la foto a la
 * derecha. El texto de la reseña no va: haría la fila más alta que las demás.
 */
export function TodayHighlightCard({ action, actions, tz, onOpenPerson }) {
  useLanguage();
  const openPerson = () => onOpenPerson?.(action.user);
  return (
    <article className={`flex items-center gap-3 rounded-2xl p-2.5 ${CARD_SURFACE}`}>
      <TitleLink media={action.media} className="shrink-0">
        <Poster media={action.media} size="w154" className="aspect-[2/3] w-12 rounded-card" />
      </TitleLink>
      <div className="min-w-0 flex-1">
        <TitleLink media={action.media} className="block truncate text-sm font-bold text-white hover:underline">
          {action.media.title}
        </TitleLink>
        <button
          type="button"
          onClick={openPerson}
          className="group/link mt-1 flex max-w-full rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/70"
        >
          <PersonNameLine user={action.user} usernameOnly />
        </button>
        <span className="sr-only">{`${summarizeActions(actions)}${listMarksLabel(actions)}`}</span>
        <FeedMarks actions={actions} when={whenLabel(action.activityAt, tz)} className="mt-1" />
      </div>
      <button
        type="button"
        onClick={openPerson}
        aria-label={displayName(action.user)}
        className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/70"
      >
        <UserAvatar user={action.user} className="h-7 w-7" />
      </button>
    </article>
  );
}

// ─────────────────────────────────────────────
// Para ti
// ─────────────────────────────────────────────

// Debajo de cada cartel de «Para ti» solo va una etiqueta corta: el título ya
// está en la portada (y en el `title` y la `aria-label` del enlace).
const FOR_YOU_REASON = {
  get new_episode() { return tr("Nuevo episodio"); },
  get watchlist_release() { return tr("Estreno"); },
};

function forYouLabel(item) {
  if (item.milestone) return milestoneLabel(item.milestone);
  if (item.reason === "new_episode" && item.season != null) return episodeLabel(item);
  return FOR_YOU_REASON[item.reason] || "";
}

// Rejilla de tres carteles por fila que se reparten el ancho de la columna:
// antes era una fila de ancho fijo con scroll y en la columna de la historia
// destacada el tercero quedaba cortado contra el borde.
export function TodayForYouRow({ items, className = "" }) {
  const { t } = useLanguage();
  if (!items?.length) return null;
  return (
    <section aria-labelledby="today-for-you" className={`mt-8 w-full ${className}`}>
      <ColumnHeading id="today-for-you" count={items.length}>{t("Para ti")}</ColumnHeading>
      <ol className="grid grid-cols-3 gap-3">
        {items.map((item) => {
          const label = forYouLabel(item);
          return (
            <li key={item.key} className="min-w-0">
              <TitleLink
                media={item.media}
                className="group block"
                title={item.media.title}
                aria-label={label ? `${item.media.title}: ${label}` : item.media.title}
              >
                <Poster media={item.media} className="aspect-[2/3] w-full rounded-card" />
                {label ? (
                  <span className="mt-2 block truncate text-xs font-bold tabular-nums text-pink-300" aria-hidden="true">
                    {label}
                  </span>
                ) : null}
              </TitleLink>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// ─────────────────────────────────────────────
// Más activos
// ─────────────────────────────────────────────

export function TodayMostActive({ ranking, onOpenPerson }) {
  const { t } = useLanguage();
  if (!ranking.length) return null;
  return (
    <ol className={`space-y-1 rounded-2xl p-2 ${CARD_SURFACE}`}>
      {ranking.map((entry) => (
        <li key={entry.key}>
          <button
            type="button"
            onClick={() => onOpenPerson(entry.user)}
            className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/70"
          >
            <span className="w-4 shrink-0 text-center text-xs tabular-nums text-zinc-500">{entry.rank}</span>
            <UserAvatar user={entry.user} className="h-9 w-9" />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate text-sm font-bold text-white">{displayName(entry.user)}</span>
                <span className="shrink-0 text-xs tabular-nums text-zinc-400">
                  {entry.count} {entry.count === 1 ? t("historia") : t("historias")}
                </span>
              </span>
              <span className="mt-2 block h-1 overflow-hidden rounded-full bg-white/10">
                <span
                  className="block h-full origin-left rounded-full bg-pink-500"
                  style={{ transform: `scaleX(${entry.share})` }}
                />
              </span>
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

// ─────────────────────────────────────────────
// Seguimientos: quién empezó a seguir a quién en el día elegido
// ─────────────────────────────────────────────

export function TodayFollows({ follows, tz, onOpenPerson }) {
  const { t } = useLanguage();
  if (!follows?.length) return null;
  return (
    <ol className={`space-y-1 rounded-2xl p-2 ${CARD_SURFACE}`}>
      {follows.map((follow) => (
        <li key={follow.key} className="flex items-center gap-3 rounded-xl px-2 py-2.5">
          <button
            type="button"
            onClick={() => onOpenPerson(follow.user)}
            aria-label={displayName(follow.user)}
            className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/70"
          >
            <UserAvatar user={follow.user} className="h-9 w-9" />
          </button>
          <UserPlus className="h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />
          <span className="min-w-0 flex-1 text-sm leading-5 text-zinc-400">
            <PersonName user={follow.user} onOpenPerson={onOpenPerson} /> {t("ha empezado a seguir a")}{" "}
            <PersonName user={follow.target} onOpenPerson={onOpenPerson} />
            <span className="block text-xs text-zinc-500">{whenLabel(follow.at, tz)}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

export { PersonName, profileHref };
