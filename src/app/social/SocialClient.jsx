"use client";

// src/app/social/SocialClient.jsx
//
// SECCIÓN SOCIAL: la barra con el selector Hoy / Siguiendo / Yo y lo que se ve
// debajo. «Siguiendo» y «Yo» son la actividad completa y paginada de las cuentas
// que sigo y la mía; «Hoy» es lo destacado del día (TodayClient). La barra es la
// misma en los tres: con «Hoy» sus desplegables pasan a ser Quién, Día y
// Agrupar. SocialHub pone el fondo, la cabecera y las cifras.
//
// Comparte la maqueta de las páginas de usuario (Favoritos, Pendientes,
// Historial…): fondo con manchas difuminadas del color de la sección, cabecera
// con rótulo + título + tarjetas de recuento, y una barra de filtros STICKY que
// toma el cristal del navbar al fijarse (`data-menu-pinned`, ver globals.css).
// El color propio de esta sección es el ROSA/FUCSIA; los demás ya estaban
// cogidos: rojo (Favoritos), azul (Pendientes), esmeralda (Historial y En
// progreso), ámbar (Biblioteca) y morado (Listas).

import {
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpDown,
  CalendarDays,
  Flame,
  Globe2,
  ChevronDown,
  Eye,
  Filter,
  Heart,
  ImageOff,
  Layers3,
  Image as ImageIcon,
  LayoutGrid,
  List,
  ListPlus,
  Loader2,
  MessageSquare,
  Search,
  SlidersHorizontal,
  MonitorPlay,
  Star,
  User,
  UserPlus,
  Users,
  BookmarkPlus,
  X,
} from "lucide-react";
import DropdownPresence from "@/components/ui/DropdownPresence";
import MenuCheckMark from "@/components/ui/MenuCheckMark";

import OptimizedImage from "@/components/ui/OptimizedImage";
import Avatar from "@/components/ui/Avatar";
import { useAuth } from "@/context/AuthContext";
import useStickyToolbarState from "@/hooks/useStickyToolbarState";
import { useIsHistoryNavigation } from "@/lib/hooks/useIsHistoryNavigation";
import { writeSocialPrefsCookie } from "@/lib/today/socialPrefs";
import EntranceItem, { estimateVisibleRows } from "@/components/ui/EntranceItem";
import { useSlidingSectionIndicator } from "@/components/ui/useSlidingSectionIndicator";
import { useSearchParams } from "next/navigation";
import { defaultSocialLanding, todayHref } from "@/lib/today/params";
import { dayTabLabel } from "@/components/today/todayUi";
import TodayClient from "./TodayClient";
import {
  SOCIAL_GROUP_OPTIONS,
  SOCIAL_GROUP_SHORT_LABELS,
  groupSocialFeed,
} from "@/lib/social/feedGrouping";
import { episodeCode, relativeTime } from "@/lib/notifications/alerts";
import {
  formatActivityRatingTarget,
  getActivityDetailsHref,
} from "@/lib/profile/activityRatingTarget";
import {
  activityActionKey,
  hasTargetActivity,
  likeTargetHref,
  likeTargetName,
  likeVerb,
  targetActivitySummary,
} from "@/lib/profile/activityLikes";
import Stars from "@/components/social/Stars";
import { ActivityMarksLine } from "@/components/social/PersonActivity";
import ReviewQuote from "@/components/social/ReviewQuote";
import ActivityDate from "@/components/social/ActivityDate";
import { formatScore } from "@/lib/details/followingActivity";
import GroupedEpisodesModal from "@/components/social/GroupedEpisodesModal";
import { episodeGroupLabel } from "@/lib/profile/episodeGroups";
import { groupEpisodeEntries, mergeContiguousTitleEvents, TITLE_MERGE_WINDOW_MS, titleActivityMarks, titleActivityTargetLabel } from "@/lib/social/activityMerge";
import MobileOptionsSheet, { SheetOption, SheetOptionGroup, useInOptionsSheet } from "@/components/ui/MobileOptionsSheet";
import ActivityBackdropImage from "@/components/social/ActivityBackdropImage";
import { activityBackdropTarget, hasActivityBackdropArtwork, isPortraitActivity, isUserActivity } from "@/lib/profile/activityBackdrops";
import useOwnCardPoster from "@/lib/hooks/useOwnCardPoster";
import { LIST_ROW_SURFACE } from "@/lib/ui/listRowSurface";
import { ROW_PRIMARY_CLASS, ROW_PRIMARY_PROPS, openRowPrimary } from "@/lib/ui/rowPrimaryClick";
import { tr, trRows } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

const PAGE_SIZE = 30;
// `cargandoMas`/`errorMas`: la página siguiente (carga al llegar al final);
// un fallo ahí no tapa la lista, deja un botón para reintentar.
const FEED_VACIO = { items: [], hasMore: false, offset: 0, loaded: false, error: "", cargandoMas: false, errorMas: false };

// Icono y tono de cada acción: EXACTAMENTE los de la Actividad del perfil
// (`ActivityRow` en ProfileSection), para que una acción se vea igual en los
// dos sitios. Favoritos van rellenos; las puntuaciones no llevan
// icono en la fila, enseñan la nota.
const ACCIONES = {
  watched: { Icono: Eye, tono: "text-emerald-400" },
  watchlist: { Icono: BookmarkPlus, tono: "text-sky-400" },
  favorite: { Icono: Heart, tono: "text-red-500", relleno: true },
  rating: { Icono: Star, tono: "text-amber-400" },
  review: { Icono: MessageSquare, tono: "text-orange-400" },
  list: { Icono: ListPlus, tono: "text-violet-400" },
  follow: { Icono: UserPlus, tono: "text-sky-400" },
  follower: { Icono: UserPlus, tono: "text-sky-400" },
};

// Conjugación: en "Siguiendo" habla el autor del evento ("Ana ha visto…"); en
// "Yo" se habla en primera persona, como tu propio perfil ("Has visto…").
const VERBOS = {
  tercera: {
    get watched() { return tr("ha visto"); },
    get completed() { return tr("ha completado"); },
    get watchlist() { return tr("ha añadido a Pendientes"); },
    get favorite() { return tr("ha añadido a Favoritos"); },
    get rating() { return tr("ha puntuado"); },
    get review() { return tr("ha escrito una reseña de"); },
    get list() { return tr("ha creado la lista"); },
    get list_item() { return tr("ha añadido a una lista"); },
  },
  primera: {
    get watched() { return tr("Has visto"); },
    get completed() { return tr("Has completado"); },
    get watchlist() { return tr("Has añadido a Pendientes"); },
    get favorite() { return tr("Has añadido a Favoritos"); },
    get rating() { return tr("Has puntuado"); },
    get review() { return tr("Has escrito una reseña de"); },
    get list() { return tr("Has creado la lista"); },
    get list_item() { return tr("Has añadido a una lista"); },
  },
};

const FILTROS = trRows([
  ["all", "Todo"],
  ["watched", "Visionados"],
  ["rating", "Puntuaciones"],
  ["review", "Reseñas"],
  ["favorite", "Favoritos"],
  ["watchlist", "Pendientes"],
  ["list", "Listas"],
  ["like", "Likes"],
  ["follow", "Seguimientos"],
]);

// Vista y agrupado se RECUERDAN entre visitas, como en las páginas de usuario:
// quien elige la lista con póster espera encontrársela la próxima vez.
const CLAVE_VISTA = "showverse:social:viewMode";
const CLAVE_AGRUPADO = "showverse:social:groupBy";
// Las TRES vistas de la Actividad del perfil: "list" (avatar de quien actúa),
// "poster-list" (cartel del título) y "backdrop-list" (backdrop del título, más
// grande). Un valor antiguo guardado ("compact", "grid") ya no existe y vuelve
// a la lista.
const VISTAS = new Set(["list", "poster-list", "backdrop-list"]);
// Vistas de Hoy: rejilla de carteles (la de Trakt) o lista, que aprovecha el
// alto. Por defecto, la lista. Se recuerda aparte de la vista de Siguiendo /
// Yo. La clave lleva versión: con la de antes (`…:todayLayout`), quien había
// pasado alguna vez por la cuadrícula se quedaba en ella y no veía el nuevo
// valor por defecto.
const CLAVE_VISTA_HOY = "showverse:social:todayLayout:v2";
const VISTA_HOY_POR_DEFECTO = "list";
const VISTAS_HOY = trRows([
  ["grid", LayoutGrid, "Cuadrícula"],
  ["list", List, "Lista"],
], 2);
const VISTAS_FEED = trRows([
  ["list", List, "Lista"],
  ["poster-list", ImageIcon, "Lista con póster"],
  ["backdrop-list", MonitorPlay, "Lista con backdrop"],
], 2);

function leerVistaGuardada() {
  if (typeof window === "undefined") return "list";
  const guardada = window.localStorage.getItem(CLAVE_VISTA);
  return VISTAS.has(guardada) ? guardada : "list";
}

function leerAgrupadoGuardado() {
  if (typeof window === "undefined") return "none";
  const guardado = window.localStorage.getItem(CLAVE_AGRUPADO);
  return SOCIAL_GROUP_OPTIONS.some(([v]) => v === guardado) ? guardado : "none";
}

function tipoDeFiltro(evento) {
  // "Listas" agrupa la creación y los elementos añadidos, y "Likes" los tres me
  // gusta: para quien lee el feed son la misma acción.
  return activityActionKey(evento);
}

function accionDe(evento) {
  return ACCIONES[evento.type] || ACCIONES.watched;
}

function hrefDeEvento(evento) {
  const likeHref = likeTargetHref(evento);
  if (likeHref) return likeHref;
  if (evento.type === "list") {
    // En "Siguiendo" el id va prefijado con el autor ("<autor>:list:<id>").
    const id = String(evento.id || "").split("list:").pop();
    return id ? `/lists/${id}` : null;
  }
  return getActivityDetailsHref(evento);
}

// Título enlazado a su ficha, con el mismo peso que en el perfil y el hover en
// el rosa de la sección.
function TituloEvento({ evento, className = "", onAbrirGrupo }) {
  const { t } = useLanguage();
  const titulo = hasTargetActivity(evento) ? likeTargetName(evento) || t("Sin título") : evento.title || evento.name || t("Sin título");
  // Varios episodios en una fila: abre la lista, como en el Diario.
  if (evento.episodeGroup) {
    return (
      <button
        type="button"
        onClick={() => onAbrirGrupo?.(evento)}
        className={`max-w-full truncate text-left align-top font-bold text-white transition-colors hover:text-pink-300 group-hover/row:text-pink-300 ${className}`}
        aria-haspopup="dialog"
        aria-label={t("Ver {n} episodios agrupados de {title}", { n: evento.episodeGroup.length, title: titulo })}
        {...ROW_PRIMARY_PROPS}
      >
        {titulo}
      </button>
    );
  }
  const href = hrefDeEvento(evento);
  if (!href) return <span className={`font-bold text-white ${className}`}>{titulo}</span>;
  return (
    <Link href={href} prefetch={false} className={`font-bold text-white transition-colors hover:text-pink-300 group-hover/row:text-pink-300 ${className}`} {...ROW_PRIMARY_PROPS}>
      {titulo}
    </Link>
  );
}

// Sujeto de la frase: el autor (enlazado a su perfil) o "Has…" en la tuya.
function SujetoEvento({ evento, mostrarAutor }) {
  const autor = mostrarAutor ? evento.author : null;
  if (!autor) return null;
  const nombre = autor.displayName || autor.username;
  return (
    <>
      {autor.username ? (
        <Link
          href={`/u/${encodeURIComponent(autor.username)}`}
          prefetch={false}
          className="font-semibold text-zinc-300 transition-colors hover:text-pink-300"
        >
          {nombre}
        </Link>
      ) : (
        <span className="font-semibold text-zinc-300">{nombre}</span>
      )}{" "}
    </>
  );
}

function verboDe(evento, mostrarAutor) {
  if (hasTargetActivity(evento)) return likeVerb(evento, { firstPerson: !(mostrarAutor && evento.author) });
  const v = mostrarAutor && evento.author ? VERBOS.tercera : VERBOS.primera;
  if (evento.type === "watched" && evento.completedShow) return v.completed;
  return v[evento.type] || v.watched;
}

// Cartel enlazado, como `ActivityPoster` del perfil. Con `backdrop`, el
// backdrop del título (vista «Lista con backdrop»).
function CartelEvento({ evento, className = "", backdrop = false, size = "w185", onAbrirGrupo }) {
  const { t } = useLanguage();
  const href = hrefDeEvento(evento);
  // Portada elegida en la ficha o, sin ella, la más votada (como en el
  // Perfil). Las temporadas conservan la suya.
  const target = evento.mediaType === "season" ? null : activityBackdropTarget(evento);
  const cardPoster = useOwnCardPoster(target?.mediaType, target?.tmdbId);
  const posterPath = cardPoster || evento.posterPath;
  const src = posterPath ? `https://image.tmdb.org/t/p/${size}${posterPath}` : null;
  // Me gusta a una persona con backdrop: solo su foto centrada, sin fondo.
  const fondo = backdrop && isPortraitActivity(evento) ? "" : "bg-zinc-900";
  const imagen = backdrop ? (
    <ActivityBackdropImage item={evento} alt={evento.title || ""} />
  ) : isUserActivity(evento) ? (
    <Avatar
      src={evento.targetUser?.avatarUrl}
      name={likeTargetName(evento)}
      alt=""
      loading="lazy"
      fallbackClassName="flex h-full w-full items-center justify-center text-lg font-black text-zinc-300"
    />
  ) : src ? (
    <OptimizedImage src={src} alt={evento.title || ""} className="h-full w-full object-cover" loading="lazy" />
  ) : (
    <span className="flex h-full w-full items-center justify-center text-zinc-700">
      <ImageOff className="h-4 w-4" aria-hidden="true" />
    </span>
  );
  if (evento.episodeGroup) {
    // El título ya es el botón accesible de la fila; este solo amplía la zona.
    return (
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onClick={() => onAbrirGrupo?.(evento)}
        className={`${className} shrink-0 overflow-hidden ${fondo} transition-transform hover:scale-[1.03]`}
      >
        {imagen}
      </button>
    );
  }
  if (!href) {
    return (
      <span aria-hidden="true" className={`${className} flex shrink-0 items-center justify-center overflow-hidden ${fondo}`}>
        {imagen}
      </span>
    );
  }
  return (
    <Link
      href={href}
      prefetch={false}
      aria-label={t("Ver {value}", { value: evento.title || evento.name || "ficha" })}
      className={`${className} shrink-0 overflow-hidden ${fondo} transition-transform hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/70`}
    >
      {imagen}
    </Link>
  );
}

const AVATAR_EVENTO = "flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/10 bg-zinc-900 text-xs font-black text-zinc-300";

// Avatar de quien actúa, como `ActivityAvatar` del perfil: abre su perfil.
function AvatarEvento({ actor }) {
  const { t } = useLanguage();
  const nombre = actor?.displayName || actor?.username || t("Usuario");
  const avatar = <Avatar src={actor?.avatarUrl} name={nombre} alt="" loading="lazy" />;
  if (!actor?.username) return <span className={AVATAR_EVENTO}>{avatar}</span>;
  return (
    <Link
      href={`/u/${encodeURIComponent(actor.username)}`}
      prefetch={false}
      aria-label={t("Ver el perfil de {nombre}", { nombre })}
      className={`${AVATAR_EVENTO} transition-[border-color,transform] hover:scale-[1.06] hover:border-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/70`}
    >
      {avatar}
    </Link>
  );
}

// Detalle tras el icono de un me gusta o de un añadido a una lista (como
// `TargetActivityDetail` del perfil): la lista, o «Lista de» / «Reseña de» y
// el autor, enlazado a su perfil si es de aquí.
function DetalleObjetivo({ resumen }) {
  const { detail, author } = resumen;
  if (!author) return detail;
  return (
    <>
      {detail}{" "}
      {author.href ? (
        <Link href={author.href} prefetch={false} className="text-zinc-400 transition-colors hover:text-pink-300">
          {author.name}
        </Link>
      ) : (
        author.name
      )}
    </>
  );
}

// La MISMA fila que la Actividad del perfil (`ActivityRow`): sin fondo propio,
// cartel o backdrop según la vista, el avatar de quien actúa (en las tres),
// icono (o la nota) de 32px, la frase y la hora a la derecha.
function EventoFila({ evento, actor, mostrarAutor, conPoster, conBackdrop }) {
  useLanguage();
  const { Icono, tono, relleno } = accionDe(evento);
  const objetivo =
    evento.type === "rating"
      ? `${formatActivityRatingTarget(evento)} `
      : evento.type === "watched"
        ? episodeCode(evento)
        : "";

  return (
    <article className={`flex min-w-0 items-center gap-3 px-3 py-3 sm:px-4 ${FONDO_FILA} ${ROW_PRIMARY_CLASS}`} onClick={openRowPrimary}>
      {conBackdrop ? (
        <CartelEvento evento={evento} backdrop className={BACKDROP_FILA} />
      ) : conPoster ? (
        <CartelEvento evento={evento} className={POSTER_FILA} />
      ) : null}
      {/* El avatar de quien actúa va en las tres vistas: con cartel o backdrop
          también hay que ver de quién es cada evento. */}
      <AvatarEvento actor={actor} />
      {/* La caja del icono (o la nota) mide lo que el glifo: centrado en 32 px
          dejaba 6 px de aire a cada lado y el hueco avatar → icono → texto se
          veía mayor que el avatar → título de las filas de títulos. */}
      {evento.type === "rating" ? (
        <span
          className={`flex h-8 shrink-0 items-center text-xl font-black leading-none tabular-nums [filter:drop-shadow(0_1px_1px_rgba(0,0,0,0.65))] ${tono}`}
          aria-hidden="true"
        >
          {evento.rating}
        </span>
      ) : (
        <span className={`flex h-8 shrink-0 items-center [filter:drop-shadow(0_1px_1px_rgba(0,0,0,0.65))] ${tono}`} aria-hidden="true">
          <Icono strokeWidth={2.5} className={`h-5 w-5 ${relleno ? "fill-current" : ""}`} />
        </span>
      )}
      <p className="min-w-0 flex-1 text-sm leading-5 text-zinc-400">
        <SujetoEvento evento={evento} mostrarAutor={mostrarAutor} />
        {verboDe(evento, mostrarAutor)} {objetivo}
        {/* El espacio de PT Sans (~4 px) se perdía junto a la negrita del
            título: un margen lo separa de la frase. */}
        <TituloEvento evento={evento} className="ml-1" />
        {/* En el móvil la fecha sigue a la frase (tras el título); en ancho,
            a la derecha de la fila. */}
        <FechaMovil value={evento.createdAt} separador className="text-xs font-semibold text-zinc-500" />
      </p>
      <FechaAncha value={evento.createdAt} />
    </article>
  );
}

// Eventos de un título (visto, nota, favorito, pendiente, reseña), solos o
// unidos con los contiguos del mismo título y autor (activityMerge.js): la
// fila de `TitleActivityRow` del perfil, con el título y debajo la nota y los
// iconos, quién (si no eres tú), el episodio y cuándo. La reseña, como cita.
// Los me gusta y los títulos añadidos a una lista usan la misma fila
// (`targetActivitySummary`): arriba lo que se tocó y debajo el icono, la lista
// o el autor y, en las reseñas, la cita.
function FilaTitulo({ evento, actor, mostrarAutor, conPoster, conBackdrop, onAbrirGrupo }) {
  useLanguage();
  const deObjetivo = evento.titleActivity ? null : targetActivitySummary(evento);
  const resumen = evento.titleActivity;
  const marcas = deObjetivo ? deObjetivo.marks : titleActivityMarks(resumen, formatScore);
  const objetivo = deObjetivo
    ? deObjetivo.detail ? <DetalleObjetivo resumen={deObjetivo} /> : null
    : episodeGroupLabel(evento.episodeGroup) || titleActivityTargetLabel(evento);
  const resena = deObjetivo ? deObjetivo.quote : resumen.review;
  const autor = mostrarAutor ? evento.author : null;
  const conResena = Boolean(resena?.body);
  // Con reseña, el cartel va arriba (self-start) y el bloque de texto centrado
  // respecto a él: si el bloque es más alto que el cartel, empieza en su mismo
  // borde superior, así que el avatar nunca lo sobrepasa.
  const cartelClase = conResena ? "self-start" : "";
  const titulo = (
    <p className="min-w-0 truncate text-sm leading-5 sm:text-[15px]">
      <TituloEvento evento={evento} onAbrirGrupo={onAbrirGrupo} />
    </p>
  );
  const marcasLinea = (
    <ActivityMarksLine
      marks={marcas}
      className="mt-1.5"
      // Si solo queda la fecha (en ancho va a la derecha), fuera también el punto.
      childrenClassName={autor || objetivo ? "" : "sm:hidden"}
    >
      {/* En el móvil la fecha va justo tras las marcas y después el nombre y
          el detalle: si no cabe todo, se recorta el nombre, no la fecha. En
          ancho la fecha va a la derecha de la fila. */}
      <FechaMovil value={evento.createdAt} />
      {autor || objetivo ? (
        <>
          <span className="sm:hidden"> · </span>
          {autor ? <span>{autor.displayName || autor.username}</span> : null}
          {autor && objetivo ? " · " : null}
          {objetivo ? <span className="tabular-nums">{objetivo}</span> : null}
        </>
      ) : null}
    </ActivityMarksLine>
  );
  return (
    <article className={`px-3 py-3 sm:px-4 ${FONDO_FILA} ${ROW_PRIMARY_CLASS}`} onClick={openRowPrimary}>
      <div className="flex min-w-0 items-center gap-3">
        {conBackdrop ? (
          <CartelEvento evento={evento} onAbrirGrupo={onAbrirGrupo} backdrop className={`${BACKDROP_FILA} ${cartelClase}`} />
        ) : conPoster ? (
          <CartelEvento evento={evento} onAbrirGrupo={onAbrirGrupo} className={`${POSTER_FILA} ${cartelClase}`} />
        ) : null}
        {conResena ? (
          /* Con reseña: arriba, el avatar centrado con el título y las marcas
             (como en las filas sin reseña) y, debajo, la reseña alineada con
             el avatar, al mismo hueco del cartel. */
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-3">
              <AvatarEvento actor={actor} />
              <div className="min-w-0 flex-1">
                {titulo}
                {marcasLinea}
              </div>
            </div>
            <ReviewQuote review={resena} size="lg-screen" lines={2} className="mt-2 min-w-0" />
          </div>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <AvatarEvento actor={actor} />
            <div className="min-w-0 flex-1">
              {titulo}
              {marcasLinea}
            </div>
          </div>
        )}
        <FechaAncha value={evento.createdAt} />
      </div>
    </article>
  );
}

// Reseña: la tarjeta de `ActivityReview` del perfil, con el texto (tapado si
// tiene spoilers) y la nota en estrellas. En la lista lleva el avatar y, con
// sitio, el cartel; en la lista con póster o backdrop, la imagen grande y el
// avatar.
function EventoResena({ evento, actor, mostrarAutor, conPoster, conBackdrop }) {
  const { t } = useLanguage();
  const [verSpoiler, setVerSpoiler] = useState(false);
  return (
    <article className={`px-3 py-4 sm:px-4 ${FONDO_FILA} ${ROW_PRIMARY_CLASS}`} onClick={openRowPrimary}>
      <div className="flex items-start gap-3">
        {conBackdrop ? (
          <>
            <CartelEvento evento={evento} backdrop className={`${BACKDROP_FILA} self-start`} />
            <AvatarEvento actor={actor} />
          </>
        ) : conPoster ? (
          <>
            <CartelEvento evento={evento} size="w342" className={`${POSTER_RESENA} self-start`} />
            <AvatarEvento actor={actor} />
          </>
        ) : (
          <>
            <AvatarEvento actor={actor} />
            <CartelEvento evento={evento} className="mr-1 hidden h-28 w-[76px] self-start rounded-card-poster sm:block" />
          </>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-zinc-400">
            <span>
              <SujetoEvento evento={evento} mostrarAutor={mostrarAutor} />
              {verboDe(evento, mostrarAutor)}
            </span>
            <TituloEvento evento={evento} />
            {typeof evento.rating === "number" ? <Stars rating={evento.rating} /> : null}
          </div>
          {evento.spoiler && !verSpoiler ? (
            <button
              type="button"
              onClick={() => setVerSpoiler(true)}
              className="mt-3 text-xs font-bold uppercase tracking-widest text-amber-300 transition-colors hover:text-amber-200"
            >
              {t("Contiene spoilers — mostrar reseña")}
            </button>
          ) : evento.body ? (
            <p className="mt-3 whitespace-pre-line text-sm leading-6 text-zinc-200 sm:text-[15px] sm:leading-7">
              {evento.body}
            </p>
          ) : null}
        </div>
        <ActivityDate value={evento.createdAt} wide={relativeTime(evento.createdAt)} wideClassName="hidden sm:inline" narrowClassName="sm:hidden" className={`${HORA_DERECHA} self-start`} />
      </div>
    </article>
  );
}

// Hora de cada registro en ancho, a la derecha de la fila (14 px, negrita,
// cifras tabulares, zinc-400).
// `mr-2`: 8 px más de aire con el borde de la fila que el relleno (12/16 px).
const HORA_DERECHA = "mr-1 sm:mr-2 shrink-0 whitespace-nowrap text-xs sm:text-sm font-bold tabular-nums leading-4 sm:leading-5 text-zinc-400";

// Fecha de los eventos (como en la Actividad del perfil): en el móvil va en la
// línea de las marcas, tras los iconos, el nombre o la frase (`FechaMovil`,
// solo día y mes); en ancho, a la derecha de la fila (`FechaAncha`, relativa o
// con año).
function FechaMovil({ value, separador = false, className = "" }) {
  return (
    <span className={`sm:hidden ${className}`}>
      {separador ? " · " : null}
      <ActivityDate value={value} className="tabular-nums" />
    </span>
  );
}

function FechaAncha({ value }) {
  useLanguage();
  return (
    <ActivityDate
      value={value}
      wide={relativeTime(value)}
      narrowClassName="hidden"
      className={`${HORA_DERECHA} hidden sm:block`}
    />
  );
}

// Zona de cada registro (eventos y reseñas): el fondo de las filas de las
// vistas de lista del perfil (ProfileSection), no transparente sobre el fondo.
const FONDO_FILA = LIST_ROW_SURFACE;

// Vistas «Lista con backdrop» y «Lista con póster»: el mismo criterio y tamaño
// que la Actividad y las listas de las secciones del perfil. Crecen con la
// pantalla (en monitores 2K, con tamaño de móvil, se quedaban diminutos) hasta
// un tamaño intermedio. Cartel 2:3: 57×80 px, 64×96 desde `xl` y 75×112 desde
// `2xl`; la miniatura 16:9 tiene su alto (142×80, 171×96 y 199×112).
// `mr-1`: entre la imagen y lo que la sigue (avatar, icono o texto) quedan
// 16 px en vez de los 12 del hueco de la fila.
const BACKDROP_FILA = "mr-1 aspect-video w-[8.9rem] rounded-card-video xl:w-[10.67rem] 2xl:w-[12.45rem]";
const POSTER_FILA = "mr-1 h-20 w-[3.55rem] rounded-card-poster xl:h-24 xl:w-16 2xl:h-28 2xl:w-[4.67rem]";
// Cartel de una reseña en esa vista (el de Reseñas del perfil): de 64×96 a
// 85×128 px.
const POSTER_RESENA = "mr-1 h-24 w-16 rounded-card-poster xl:h-28 xl:w-[4.67rem] 2xl:h-32 2xl:w-[5.33rem]";

// Un bloque de eventos con la vista elegida, como `ActivityFeed` del perfil.
// Lo usan los dos caminos de pintado (con grupos y sin ellos) para que no
// puedan divergir. `yo` es el actor de los eventos propios (pestaña "Yo").
// Cada fila entra con la cascada de las páginas de usuario; `inicio` es el
// índice global de la primera (con grupos, la cascada sigue de uno a otro).
function ListaEventos({ eventos, vista, mostrarAutor, yo, inicio = 0, total = eventos.length }) {
  useLanguage();
  const conPoster = vista === "poster-list";
  const conBackdrop = vista === "backdrop-list";
  const animarHasta = estimateVisibleRows(conBackdrop ? 110 : conPoster ? 90 : 72);
  // Se unen los eventos del mismo título y autor contiguos, y también con
  // registros de otros en medio si caen dentro de la ventana (TITLE_MERGE_WINDOW_MS)
  // o el mismo día (las vistas importadas llevan una hora inventada).
  // Después, los episodios seguidos de una serie y autor van en una sola fila.
  const entradas = useMemo(() => {
    const opciones = { byAuthor: true, windowMs: TITLE_MERGE_WINDOW_MS, sameDay: true };
    return groupEpisodeEntries(mergeContiguousTitleEvents(eventos, opciones), opciones);
  }, [eventos]);
  const [grupoAbierto, setGrupoAbierto] = useState(null);
  return (
    <>
    <ol role="list" className="space-y-3">
      {entradas.map((evento, indice) => {
        const actor = mostrarAutor && evento.author ? evento.author : yo;
        const props = { evento, actor, mostrarAutor, conPoster, conBackdrop };
        return (
          <EntranceItem
            as="li"
            key={evento.id}
            className="min-w-0"
            index={inicio + indice}
            total={total}
            animateWithin={animarHasta}
          >
            {evento.titleActivity || targetActivitySummary(evento) ? (
              <FilaTitulo {...props} onAbrirGrupo={setGrupoAbierto} />
            ) : evento.type === "review" ? (
              <EventoResena {...props} />
            ) : (
              <EventoFila {...props} />
            )}
          </EntranceItem>
        );
      })}
    </ol>
    <AnimatePresence>
      {grupoAbierto ? <GroupedEpisodesModal entry={grupoAbierto} onClose={() => setGrupoAbierto(null)} /> : null}
    </AnimatePresence>
    </>
  );
}

// Valor de ?view= de cada opción del selector (la de «Hoy» no lo lleva).
const VISTA_DE_ALCANCE = { following: "activity", me: "mine" };
const ALCANCE_DE_VISTA = { activity: "following", mine: "me" };
// Orden de los botones del selector (Actividad · Siguiendo · Yo).
const ORDEN_ALCANCES = ["today", "following", "me"];

export default function SocialClient({ initialView = "today", initialToday = {}, initialFeedPrefs = {}, onTodaySummary, onScopeChange }) {
  const { t } = useLanguage();
  const { session, account, hydrated } = useAuth();
  const isBackNav = useIsHistoryNavigation();

  // «today» | «following» | «me». Con «today» la barra lleva los controles de
  // Hoy y debajo se pinta TodayClient.
  const [scope, setScope] = useState(ALCANCE_DE_VISTA[initialView] || "today");
  // ¿Ha elegido el usuario algo del menú en esta visita? Solo entonces se
  // guardan las preferencias (socialPrefs.js): los saltos automáticos de la
  // llegada (Hoy vacío → Semana o Siguiendo) no son una elección y, guardados,
  // impedirían ese salto en las visitas siguientes.
  const eligioRef = useRef(false);
  const esHoy = scope === "today";
  // CAMBIO DE SECCIÓN DESDE EL SELECTOR: la sección nueva se pinta en una
  // transición (ver SelectorAlcance, que mueve su pastilla antes).
  const elegirScope = useCallback((valor) => {
    eligioRef.current = true;
    startTransition(() => setScope(valor));
  }, []);
  // Dirección de la entrada del contenido: llega desde el lado en que está su
  // botón en el selector, como las pestañas de las fichas (`.sv-tab-panel`).
  // Se calcula en el render; la sección inicial no se desliza.
  const [seccionMotion, setSeccionMotion] = useState({ scope, dir: null });
  if (seccionMotion.scope !== scope) {
    const desde = ORDEN_ALCANCES.indexOf(seccionMotion.scope);
    const hasta = ORDEN_ALCANCES.indexOf(scope);
    setSeccionMotion({ scope, dir: hasta > desde ? "forward" : "back" });
  }
  // La cabecera (SocialHub) releva sus tarjetas al CAMBIAR de sección; la de
  // llegada no se avisa (ya entran con su animación de llegada).
  const scopeAvisadoRef = useRef(scope);
  useEffect(() => {
    if (scopeAvisadoRef.current === scope) return;
    scopeAvisadoRef.current = scope;
    onScopeChange?.(scope);
  }, [scope, onScopeChange]);
  // Controles de Hoy, en la misma barra (Quién · Día · Agrupar).
  const [hoyQuien, setHoyQuien] = useState(initialToday.scope || "following");
  const [hoyDia, setHoyDia] = useState(initialToday.day || "today");
  const [hoyAgrupar, setHoyAgrupar] = useState(initialToday.group || "title");
  const [hoyDias, setHoyDias] = useState(initialToday.data?.days || null);
  // Entrada sin elegir nada y sin datos del servidor: con los primeros
  // recuentos, un «Hoy» vacío pasa a la Semana y una semana vacía a Siguiendo
  // (lo mismo que decide page.jsx cuando sí los tiene). Solo una vez y solo si
  // no se ha tocado nada todavía.
  const autoLandingRef = useRef(initialToday.autoLanding || null);
  useEffect(() => {
    const auto = autoLandingRef.current;
    if (!auto || !hoyDias) return;
    autoLandingRef.current = null;
    if (scope !== "today" || hoyDia !== "today") return;
    const landing = defaultSocialLanding(hoyDias);
    if (landing === "activity" && auto.view) setScope("following");
    else if (landing !== "today") setHoyDia("week");
    // Solo reacciona a la llegada de los recuentos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hoyDias]);
  // Se lee tras montar (no en el estado inicial) para que el HTML del servidor y
  // el primer render del cliente coincidan.
  const [hoyVista, setHoyVistaState] = useState(VISTA_HOY_POR_DEFECTO);
  useEffect(() => {
    try {
      const guardada = window.localStorage.getItem(CLAVE_VISTA_HOY);
      if (VISTAS_HOY.some(([v]) => v === guardada)) setHoyVistaState(guardada);
    } catch {
      // Sin almacenamiento: la lista.
    }
  }, []);
  const setHoyVista = useCallback((modo) => {
    setHoyVistaState(modo);
    try {
      window.localStorage.setItem(CLAVE_VISTA_HOY, modo);
    } catch {
      // Se queda solo para esta visita.
    }
  }, []);

  // La píldora «Hoy» del navbar enlaza a /social?story=…: estando en Siguiendo
  // o Yo, vuelve a Hoy para que el reproductor se abra.
  const searchParams = useSearchParams();
  const storyParam = searchParams.get("story");
  useEffect(() => {
    if (storyParam) setScope("today");
  }, [storyParam]);

  // URL compartible sin volver a pedir el RSC. Con ?story= pendiente se espera
  // a que TodayClient la consuma.
  useEffect(() => {
    if (storyParam) return;
    const href = esHoy
      ? todayHref({ scope: hoyQuien, day: hoyDia, group: hoyAgrupar })
      : `/social?view=${VISTA_DE_ALCANCE[scope]}`;
    if (`${window.location.pathname}${window.location.search}` !== href) {
      window.history.replaceState(window.history.state, "", href);
    }
  }, [esHoy, scope, hoyQuien, hoyDia, hoyAgrupar, storyParam]);
  // Un feed POR ALCANCE ("siguiendo" y "yo"). Antes había uno solo que se
  // vaciaba y se volvía a pedir en cada cambio: hasta que respondía la red se
  // seguía viendo la lista del otro alcance (y ya redactada como la nueva, con
  // o sin autor), y luego se sustituía de golpe. Con uno por alcance, volver a
  // una pestaña ya cargada es instantáneo y el otro se precarga en segundo
  // plano, así que el primer cambio tampoco espera.
  const [feeds, setFeeds] = useState({});
  const feedActual = feeds[scope] || FEED_VACIO;
  const { items, hasMore, offset, error, cargandoMas, errorMas } = feedActual;
  const loading = !feedActual.loaded;


  const [q, setQ] = useState("");
  // Filtro y orden de Siguiendo / Yo: los guardados (cookie, socialPrefs.js)
  // si siguen existiendo.
  const [filtro, setFiltro] = useState(() =>
    FILTROS.some(([v]) => v === initialFeedPrefs.filter) ? initialFeedPrefs.filter : "all");
  const [orden, setOrden] = useState(initialFeedPrefs.order === "oldest" ? "oldest" : "recent");
  // Setters de los menús que marcan la elección del usuario.
  const elegir = useMemo(() => {
    const marcar = (set) => (valor) => {
      eligioRef.current = true;
      set(valor);
    };
    return {
      quien: marcar(setHoyQuien),
      dia: marcar(setHoyDia),
      agrupar: marcar(setHoyAgrupar),
      filtro: marcar(setFiltro),
      orden: marcar(setOrden),
    };
  }, []);
  // Lo elegido se mantiene al salir y volver a entrar: la cookie la lee el
  // servidor (page.jsx) para abrir ya con ello.
  useEffect(() => {
    if (!eligioRef.current) return;
    writeSocialPrefsCookie({
      view: scope === "today" ? "today" : VISTA_DE_ALCANCE[scope],
      scope: hoyQuien,
      day: hoyDia,
      group: hoyAgrupar,
      filter: filtro,
      order: orden,
    });
  }, [scope, hoyQuien, hoyDia, hoyAgrupar, filtro, orden]);
  // Las MISMAS dos vistas que la Actividad del perfil: lista con avatar y
  // lista con póster.
  const [vista, setVistaState] = useState(leerVistaGuardada);
  // Agrupado, como en Historial/Favoritos/Pendientes. Por defecto sin agrupar:
  // un muro de actividad se lee en orden, y quien quiera cortarlo por días lo
  // pide.
  const [agrupar, setAgruparState] = useState(leerAgrupadoGuardado);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const filtersRef = useRef(null);
  const listaRef = useRef(null);
  const cargarMasRef = useRef(null);
  const { isPinned: filtersPinned } = useStickyToolbarState(filtersRef);

  const setVista = useCallback((modo) => {
    setVistaState(modo);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(CLAVE_VISTA, modo);
    }
  }, []);

  const setAgrupar = useCallback((modo) => {
    setAgruparState(modo);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(CLAVE_AGRUPADO, modo);
    }
  }, []);

  // REANCLAJE DE LA LISTA AL USAR EL MENÚ.
  //
  // La barra de filtros es sticky y sus controles son de cristal: lo que queda
  // DETRÁS de ellos se ve difuminado, que es justo el efecto que se busca al
  // desplazarse. El problema aparece al cambiar de vista (o de filtro) estando
  // desplazado: la lista cambia de alto, el navegador recorta el scroll y las
  // PRIMERAS tarjetas acaban debajo del cristal, así que el contenido empieza
  // con una banda difuminada.
  //
  // Al pulsar el menú se devuelve la lista a su inicio, justo por debajo de la
  // barra. Si ya se veía entera no se toca el scroll: solo corrige el caso en
  // que el principio del contenido ha quedado tapado.
  const reanclarLista = useCallback(() => {
    if (typeof window === "undefined") return;
    const ajustar = () => {
      const lista = listaRef.current;
      const barra = filtersRef.current;
      if (!lista || !barra) return;
      const HUECO = 12;
      const limite = barra.getBoundingClientRect().bottom + HUECO;
      const arriba = lista.getBoundingClientRect().top;
      if (arriba >= limite - 1) return;
      window.scrollTo({ top: Math.max(0, window.scrollY + arriba - limite) });
    };
    ajustar();
    // Segunda pasada al fotograma siguiente: al acortarse mucho la página (por
    // ejemplo lista -> carteles) el navegador reajusta el scroll DESPUÉS de
    // este efecto, y sin corregirlo la lista vuelve a quedarse bajo el cristal.
    window.requestAnimationFrame(ajustar);
  }, []);

  // Última petición lanzada por alcance: una respuesta que llega tarde (por
  // alternar rápido o por una revalidación solapada) no pisa a una más nueva.
  const peticionRef = useRef({});
  const feedsRef = useRef(feeds);
  useLayoutEffect(() => {
    feedsRef.current = feeds;
  }, [feeds]);

  const cargar = useCallback(
    async ({ scope: alcance, offset: desde = 0, append = false } = {}) => {
      if (!session || !account?.id) return;
      const peticion = (peticionRef.current[alcance] || 0) + 1;
      peticionRef.current[alcance] = peticion;
      const marcar = (cambios) =>
        setFeeds((prev) => ({
          ...prev,
          [alcance]: { ...(prev[alcance] || FEED_VACIO), ...cambios },
        }));
      if (append) marcar({ cargandoMas: true, errorMas: false });
      try {
        const res = await fetch(
          `/api/users/feed?scope=${alcance}&limit=${PAGE_SIZE}&offset=${desde}`,
          { credentials: "include", cache: "no-store" },
        );
        const json = await res.json().catch(() => ({}));
        if (peticionRef.current[alcance] !== peticion) return;
        if (!res.ok) {
          // Un fallo NO vacía el feed: se conserva lo que hubiera (mismo
          // criterio que las listas de usuario).
          marcar(append ? { cargandoMas: false, errorMas: true } : { loaded: true, error: tr("No se pudo cargar la actividad.") });
          return;
        }
        const nuevos = Array.isArray(json?.items) ? json.items : [];
        setFeeds((prev) => {
          const previo = prev[alcance] || FEED_VACIO;
          return {
            ...prev,
            [alcance]: {
              items: append ? [...previo.items, ...nuevos] : nuevos,
              hasMore: !!json?.hasMore,
              offset: Number(json?.offset) || desde + nuevos.length,
              loaded: true,
              error: "",
              cargandoMas: false,
              errorMas: false,
            },
          };
        });
      } catch {
        if (peticionRef.current[alcance] !== peticion) return;
        marcar(append ? { cargandoMas: false, errorMas: true } : { loaded: true, error: tr("No se pudo cargar la actividad.") });
      }
    },
    [session, account?.id, t],
  );

  // Otra cuenta (cerrar sesión y entrar con otra sin salir de la página): las
  // listas guardadas son del usuario anterior y no deben verse ni revalidarse.
  const cuentaId = account?.id ?? null;
  const cuentaPreviaRef = useRef(cuentaId);
  useEffect(() => {
    if (cuentaPreviaRef.current === cuentaId) return;
    cuentaPreviaRef.current = cuentaId;
    peticionRef.current = {};
    feedsRef.current = {};
    setFeeds({});
  }, [cuentaId]);

  // Carga al llegar al final (Siguiendo y Yo), con el patrón de Historial y
  // las secciones del perfil: un observador sobre el pie de la lista que pide
  // la página siguiente 360 px antes. Se vuelve a conectar tras cada página,
  // así que si la lista filtrada aún no llena la pantalla sigue pidiendo.
  useEffect(() => {
    if (
      scope === "today" ||
      loading ||
      !hasMore ||
      cargandoMas ||
      errorMas ||
      typeof IntersectionObserver === "undefined"
    ) {
      return undefined;
    }
    const pie = cargarMasRef.current;
    if (!pie) return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) cargar({ scope, offset, append: true });
      },
      { threshold: 0.01, rootMargin: "0px 0px 360px" },
    );
    observer.observe(pie);
    return () => observer.disconnect();
  }, [cargandoMas, cargar, errorMas, hasMore, loading, offset, scope]);

  // Al entrar en un alcance: si ya estaba cargado se enseña TAL CUAL y se
  // revalida en segundo plano (solo si no se ha paginado: sustituir por la
  // primera página tiraría lo que el usuario ya cargó al bajar). Si no
  // estaba, se pide.
  useEffect(() => {
    if (scope === "today") return;
    const previo = feedsRef.current[scope];
    if (!previo?.loaded || previo.offset <= PAGE_SIZE) {
      cargar({ scope, offset: 0 });
    }
  }, [cargar, scope]);

  // Precarga del OTRO alcance en cuanto el actual ha llegado, para que el
  // primer cambio de pestaña ya encuentre su lista.
  const actualCargado = feedActual.loaded;
  useEffect(() => {
    if (!actualCargado || scope === "today") return;
    const otro = scope === "following" ? "me" : "following";
    if (!feedsRef.current[otro] && !peticionRef.current[otro]) {
      cargar({ scope: otro, offset: 0 });
    }
  }, [actualCargado, scope, cargar]);

  // Desde Actividad se precargan las dos listas en un hueco libre: si no,
  // el primer cambio a Siguiendo o Yo entraba vacío y la lista aparecía de
  // golpe al llegar la respuesta, sin la entrada de la sección.
  useEffect(() => {
    if (scope !== "today" || !session || !account?.id) return undefined;
    const precargar = () => {
      for (const alcance of ["following", "me"]) {
        if (!feedsRef.current[alcance] && !peticionRef.current[alcance]) {
          cargar({ scope: alcance, offset: 0 });
        }
      }
    };
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(precargar, { timeout: 2500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(precargar, 1200);
    return () => window.clearTimeout(id);
  }, [scope, session, account?.id, cargar]);


  // Los cuatro valores del menú solo cambian pulsándolo, así que basta con
  // observarlos para saber que hay que reanclar.
  const primerRender = useRef(true);
  const reanclajePendiente = useRef(false);
  useLayoutEffect(() => {
    if (primerRender.current) {
      primerRender.current = false;
      return;
    }
    reanclajePendiente.current = true;
  }, [vista, agrupar, filtro, orden, scope, hoyQuien, hoyDia, hoyAgrupar]);

  // Se reancla en cuanto hay lista que reanclar. Sin lista de dependencias a
  // propósito: al cambiar de alcance el feed se recarga y en ese commit todavía
  // no hay lista, así que hay que reintentarlo en el siguiente. El trabajo real
  // lo protege la bandera. Va en useLayoutEffect porque con useEffect el
  // navegador llega a pintar un fotograma con la lista bajo el cristal.
  useLayoutEffect(() => {
    if (!reanclajePendiente.current || !listaRef.current) return;
    reanclajePendiente.current = false;
    reanclarLista();
  });

  const filtrados = useMemo(() => {
    const texto = q.trim().toLowerCase();
    let lista = items.filter((evento) => {
      if (filtro !== "all" && tipoDeFiltro(evento) !== filtro) return false;
      if (!texto) return true;
      const titulo = (evento.title || evento.name || "").toLowerCase();
      const autor = (evento.author?.displayName || "").toLowerCase();
      return titulo.includes(texto) || autor.includes(texto);
    });
    if (orden === "oldest") {
      lista = [...lista].sort(
        (a, b) => new Date(a.createdAt) - new Date(b.createdAt),
      );
    }
    return lista;
  }, [items, q, filtro, orden]);

  // Lista con póster: como en el perfil, fuera las acciones sin portada (una
  // lista creada, por ejemplo), que dejarían un hueco vacío en lugar del cartel.
  // Los seguimientos se quedan: su cartel es la foto de la otra cuenta. Con
  // backdrop entran también las que tienen backdrop de título, colección o
  // estantería de lista.
  const visibles = useMemo(() => {
    const conCartel = (evento) =>
      isUserActivity(evento) || (typeof evento.posterPath === "string" && evento.posterPath.trim());
    if (vista === "poster-list") return filtrados.filter(conCartel);
    if (vista === "backdrop-list") return filtrados.filter(hasActivityBackdropArtwork);
    return filtrados;
  }, [filtrados, vista]);

  // `null` cuando no hay que agrupar: quien pinta decide entre una sola rejilla
  // y una cabecera por grupo sin mirar longitudes.
  const grupos = useMemo(
    () => groupSocialFeed(visibles, agrupar, { orden }),
    [visibles, agrupar, orden, t],
  );
  // Índice global de la primera fila de cada grupo, para la cascada continua.
  const inicioDeGrupo = useMemo(() => {
    const inicios = [];
    let acumulado = 0;
    for (const grupo of grupos || []) {
      inicios.push(acumulado);
      acumulado += grupo.items.length;
    }
    return inicios;
  }, [grupos]);

  // Sin sesión lo resuelve SocialHub.
  if (!hydrated || !session || !account?.id) return null;

  const controlGlass =
    "bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg";
  const activo = "bg-gradient-to-br from-pink-500 to-fuchsia-600 text-white shadow-lg shadow-pink-500/20";

  // Desplegables de Hoy. Cada día lleva el recuento de su pestaña en una
  // insignia (como Portadas y fondos); el botón muestra solo el día. «Ayer» es
  // el primer día anterior y el resto de la semana va por su nombre.
  const cuenta = (key) => hoyDias?.find((d) => d.key === key)?.count;
  const diaValor = hoyDia === "yesterday" ? hoyDias?.[1]?.key || "yesterday" : hoyDia;
  const opcionesDia = [
    ["today", t("Hoy"), cuenta("today")],
    ...(hoyDias || [])
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.key))
      .map((d, i) => [d.key, dayTabLabel(d.key, i + 1), d.count]),
    ["week", t("Semana"), cuenta("week")],
  ];
  if (!opcionesDia.some(([v]) => v === diaValor)) {
    opcionesDia.splice(1, 0, [diaValor, diaValor === "yesterday" ? t("Ayer") : diaValor]);
  }
  const OPCIONES_QUIEN = [
    ["following", t("Siguiendo")],
    ["community", t("Comunidad")],
  ];
  const OPCIONES_AGRUPAR_HOY = [
    ["title", t("Por título")],
    ["person", t("Por persona")],
    ["time", t("Por hora")],
  ];
  const selectorQuien = (props = {}) => (
    <SelectorSimple icon={Globe2} label={t("Quién")} opciones={OPCIONES_QUIEN} valor={hoyQuien} onChange={elegir.quien} {...props} />
  );
  const selectorDia = (props = {}) => (
    <SelectorSimple icon={CalendarDays} label={t("Día")} opciones={opcionesDia} valor={diaValor} onChange={elegir.dia} {...props} />
  );
  const selectorAgruparHoy = (props = {}) => (
    <SelectorSimple icon={Layers3} label={t("Agrupar")} opciones={OPCIONES_AGRUPAR_HOY} valor={hoyAgrupar} onChange={elegir.agrupar} {...props} />
  );
  const placeholder = esHoy ? t("Buscar en Hoy...") : t("Buscar en la actividad...");

  return (
    <>
        {/* BARRA DE FILTROS: la MISMA base que la de /lists (Mis listas ·
            Comunidad · Colecciones): sticky bajo el navbar, sus superficies
            toman el cristal del navbar al fijarse (`[data-menu-pinned]`), el
            selector de secciones con la pastilla que se desliza, y en el
            escritorio una fila simple sin compactado medido. */}
        <motion.div
          ref={filtersRef}
          data-menu-pinned={filtersPinned}
          data-social-toolbar=""
          data-sv-pinned-bar
          className="relative sticky top-[var(--sv-page-sticky-top)] z-[60] space-y-3 mb-6 transition-all duration-300 sm:top-[calc(5rem+var(--sv-safe-top,0px))]"
          // Solo el fundido, con los tiempos de las demás páginas de usuario
          // (Favoritos…): sin movimiento vertical, ni en escritorio ni en móvil.
          initial={isBackNav ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={
            isBackNav ? { duration: 0 } : { duration: 0.4, delay: 0.5 }
          }
        >
          {/* Móvil: barra y hoja de filtros en el mismo envoltorio, como en
              /lists. */}
          <div className="relative z-10 lg:hidden">
          <div className="relative z-10 flex gap-2 lg:hidden">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-pink-500" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={placeholder}
                className={`h-11 w-full rounded-2xl py-2.5 pl-10 pr-10 text-sm text-white transition-all placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-pink-500/50 ${controlGlass}`}
              />
              {q ? (
                <button
                  type="button"
                  onClick={() => setQ("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 transition-colors hover:bg-white/10"
                >
                  <X className="h-3.5 w-3.5 text-zinc-400" />
                </button>
              ) : null}
            </div>
            {/* Las secciones, entre el buscador y el botón de la hoja. */}
            <div className="flex shrink-0 gap-2">
            <SelectorAlcance scope={scope} setScope={elegirScope} />
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((v) => !v)}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition-all ${controlGlass} ${
                mobileFiltersOpen
                  ? "text-pink-400 shadow-[0_0_15px_rgba(236,72,153,0.3)]"
                  : "text-zinc-200 hover:bg-black/30"
              }`}
              aria-label={t("Filtros")}
            >
              <SlidersHorizontal className="h-4 w-4 text-[#ec4899]" />
            </button>
            </div>
          </div>

          {/* La MISMA hoja de filtros que las páginas de usuario. */}
          <MobileOptionsSheet
            open={mobileFiltersOpen}
            onClose={() => setMobileFiltersOpen(false)}
            accent="pink"
          >
            {esHoy ? (
              <>
                {selectorQuien()}
                {selectorDia()}
                {selectorAgruparHoy()}
                <SelectorVista
                  vista={hoyVista}
                  setVista={setHoyVista}
                  opciones={VISTAS_HOY}
                  controlGlass={controlGlass}
                  activo={activo}
                />
              </>
            ) : (
              <>
                <SelectorSimple
                  icon={Filter}
                  label={t("Acción")}
                  opciones={FILTROS}
                  valor={filtro}
                  onChange={elegir.filtro}
                />
                <SelectorSimple
                  icon={ArrowUpDown}
                  label={t("Orden")}
                  opciones={[
                    ["recent", t("Reciente")],
                    ["oldest", t("Antiguo")],
                  ]}
                  valor={orden}
                  onChange={elegir.orden}
                />
                <SelectorSimple
                  icon={Layers3}
                  label={t("Agrupar")}
                  opciones={SOCIAL_GROUP_OPTIONS}
                  valor={agrupar}
                  onChange={setAgrupar}
                />
                <SelectorVista
                  vista={vista}
                  setVista={setVista}
                  controlGlass={controlGlass}
                  activo={activo}
                />
              </>
            )}
          </MobileOptionsSheet>
          </div>

          {/* Escritorio: todo en una fila, como /lists. El selector de
              secciones abre la barra: decide QUÉ se está viendo. */}
          <div className="hidden lg:flex gap-3 relative z-10">
            <SelectorAlcance scope={scope} setScope={elegirScope} />
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-pink-500" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={placeholder}
                className={`h-11 w-full rounded-2xl py-2.5 pl-10 pr-10 text-sm text-white transition-all placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-pink-500/50 ${controlGlass}`}
              />
              {q ? (
                <button
                  type="button"
                  onClick={() => setQ("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 transition-colors hover:bg-white/10"
                >
                  <X className="h-3.5 w-3.5 text-zinc-400" />
                </button>
              ) : null}
            </div>
            {esHoy ? (
              <>
                {selectorQuien()}
                {selectorDia()}
                {selectorAgruparHoy()}
                <SelectorVista
                  vista={hoyVista}
                  setVista={setHoyVista}
                  opciones={VISTAS_HOY}
                  controlGlass={controlGlass}
                  activo={activo}
                />
              </>
            ) : (
              <>
                <SelectorSimple
                  icon={Filter}
                  label={t("Acción")}
                  opciones={FILTROS}
                  valor={filtro}
                  onChange={elegir.filtro}
                />
                <SelectorSimple
                  icon={Layers3}
                  label={t("Agrupar")}
                  opciones={SOCIAL_GROUP_OPTIONS}
                  valor={agrupar}
                  onChange={setAgrupar}
                />
                <SelectorSimple
                  icon={ArrowUpDown}
                  label={t("Orden")}
                  opciones={[
                    ["recent", t("Reciente")],
                    ["oldest", t("Antiguo")],
                  ]}
                  valor={orden}
                  onChange={elegir.orden}
                />
                <SelectorVista
                  vista={vista}
                  setVista={setVista}
                  controlGlass={controlGlass}
                  activo={activo}
                />
              </>
            )}
          </div>
        </motion.div>

        {/* La `key` remonta la sección en cada cambio y su entrada CSS
            (`.sv-section-switch`) vuelve a correr. */}
        <div
          key={scope}
          className={seccionMotion.dir ? "sv-section-switch" : undefined}
          data-tab-dir={seccionMotion.dir ?? undefined}
        >
        {esHoy ? (
          <div ref={listaRef}>
            <TodayClient
              scope={hoyQuien}
              day={hoyDia}
              group={hoyAgrupar}
              layout={hoyVista}
              query={q}
              onScopeChange={elegir.quien}
              onDayChange={elegir.dia}
              onDaysChange={setHoyDias}
              onSummaryChange={onTodaySummary}
              initialScope={initialToday.scope}
              initialDay={initialToday.day}
              initialData={initialToday.data}
            />
          </div>
        ) : null}

        {!esHoy && error ? (
          <p className="mb-4 text-sm text-pink-300">{t(error)}</p>
        ) : null}

        {esHoy ? null : loading && items.length === 0 ? null : visibles.length === 0 ? (
          <motion.div
            className="rounded-3xl border border-dashed border-zinc-800 bg-zinc-900/20 py-24 text-center"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4 }}
          >
            <Users className="mx-auto mb-4 h-16 w-16 text-zinc-800" />
            <p className="font-medium text-zinc-500">
              {filtrados.length > 0
                ? t("No hay acciones con portada para mostrar.")
                : scope === "following"
                  ? t("Todavía no hay actividad de las cuentas que sigues.")
                  : t("Todavía no tienes actividad.")}
            </p>
            {scope === "following" && filtrados.length === 0 ? (
              <Link
                href="/members"
                className="mt-4 inline-block text-sm font-bold text-pink-400 hover:underline"
              >
                {t("Descubrir miembros")}
              </Link>
            ) : null}
          </motion.div>
        ) : (
          <>
            {/* Con agrupado, una cabecera por grupo y su propia rejilla debajo,
                igual que en las páginas de usuario. Sin agrupado, una sola. */}
            {/* La `key` remonta la lista al cambiar de sección o de vista para
                que vuelva a entrar en cascada, como en las páginas de usuario. */}
            <div ref={listaRef} key={`${scope}:${vista}:${agrupar}`}>
              {grupos ? (
                <div className="space-y-8">
                  {grupos.map((grupo, indice) => (
                    <div key={grupo.key}>
                      <GrupoDivisor
                        titulo={grupo.label}
                        cuenta={grupo.items.length}
                        total={visibles.length}
                        primero={indice === 0}
                        isBackNav={isBackNav}
                      />
                      <ListaEventos
                        eventos={grupo.items}
                        vista={vista}
                        mostrarAutor={scope === "following"}
                        yo={account}
                        inicio={inicioDeGrupo[indice]}
                        total={visibles.length}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <ListaEventos
                  eventos={visibles}
                  vista={vista}
                  mostrarAutor={scope === "following"}
                  yo={account}
                />
              )}
            </div>

            {/* Al acercarse al final se pide la página siguiente (como Historial
                y la Actividad del perfil); el botón queda solo para reintentar
                un fallo de red. */}
            {hasMore ? (
              <div ref={cargarMasRef} className="mt-6 flex min-h-10 w-full items-center justify-center" aria-live="polite">
                {cargandoMas ? (
                  <span className="inline-flex items-center gap-2 text-sm font-bold text-zinc-400">
                    <Loader2 className="h-4 w-4 animate-spin text-pink-400" aria-hidden="true" />
                    {t("Cargando más...")}
                  </span>
                ) : errorMas ? (
                  <button
                    type="button"
                    onClick={() => cargar({ scope, offset, append: true })}
                    className="text-sm font-bold text-pink-300 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/70"
                  >
                    {t("Reintentar cargar más")}
                  </button>
                ) : (
                  <span className="sr-only">{t("Desplázate para cargar más actividad.")}</span>
                )}
              </div>
            ) : null}
          </>
        )}
        </div>
    </>
  );
}

// Selector Actividad · Siguiendo · Yo: el MISMO que el de /lists
// (ListsSourceSelector), con la pastilla de la sección activa que se desliza
// entre botones (useSlidingSectionIndicator) y el rótulo solo en escritorio.
//
// El botón pulsado se marca AQUÍ, en un estado del selector, y la sección
// llega después en una transición (`setScope`): montar Actividad o una lista
// larga cuesta, y si el clic tuviera que volver a pintar toda la página antes
// de mover la pastilla, esta saldría con retraso o a tirones.
const SOCIAL_SCOPE_ACTIVE_PILL = "bg-gradient-to-br from-pink-500 to-fuchsia-600 shadow-lg shadow-pink-500/20";
const SOCIAL_SCOPE_OPTIONS = [
  { value: "today", get label() { return tr("Actividad"); }, Icon: Flame },
  { value: "following", get label() { return tr("Siguiendo"); }, Icon: Users },
  { value: "me", get label() { return tr("Yo"); }, Icon: User },
];

function SelectorAlcance({ scope, setScope, className = "" }) {
  const { t } = useLanguage();
  const [elegido, setElegido] = useState(null);
  const activa = elegido ?? scope;
  useEffect(() => {
    setElegido(null);
  }, [scope]);
  const navRef = useRef(null);
  const { ready, indicator } = useSlidingSectionIndicator({
    navRef,
    activeKey: activa,
    groupId: "social-scope",
    className: SOCIAL_SCOPE_ACTIVE_PILL,
  });
  return (
    <nav
      ref={navRef}
      aria-label={t("Sección de Social")}
      className={`relative inline-flex h-11 max-w-full shrink-0 gap-1 overflow-x-auto rounded-2xl bg-gradient-to-br from-white/10 to-white/5 p-1 shadow-lg backdrop-blur-lg [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden ${className}`}
    >
      {indicator}
      {SOCIAL_SCOPE_OPTIONS.map(({ value, label, Icon }) => {
        const active = activa === value;
        return (
          <button
            key={value}
            type="button"
            data-section-key={value}
            onClick={() => {
              setElegido(value);
              setScope(value);
            }}
            aria-pressed={active}
            aria-label={label}
            title={label}
            className={`relative z-10 flex h-full items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-sm font-bold transition-all lg:px-3.5 ${
              active
                ? `text-white ${ready ? "" : SOCIAL_SCOPE_ACTIVE_PILL}`
                : "text-zinc-400 hover:bg-white/10 hover:text-white"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {/* En escritorio cada sección muestra su título, no solo la activa. */}
            <span className="hidden lg:inline">{label}</span>
          </button>
        );
      })}
    </nav>
  );
}

// Desplegable con el MISMO comportamiento que el de Historial.
//
// El menú se renderiza POR PORTAL en <body> con `position: fixed` calculado
// desde el botón: el panel de filtros tiene `backdrop-filter`, que crea un
// contexto de apilamiento, y un menú `absolute` dentro quedaría recortado por
// él. Con el portal siempre se ve por encima de todo.
// Dentro de la hoja de filtros móvil (MobileOptionsSheet) el desplegable se
// pinta como un grupo con todas sus opciones a la vista.
function InlineDropdown(props) {
  if (useInOptionsSheet()) {
    return <SheetOptionGroup single label={props.label} icon={props.icon}>{props.children}</SheetOptionGroup>;
  }
  return <InlineDropdownMenu {...props} />;
}

function InlineDropdownMenu({ label, valueLabel, icon: Icon, children }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const [menuStyle, setMenuStyle] = useState(null);

  // Igual que en Favoritos: el menú mide lo que su CONTENIDO, nunca menos que
  // su botón (que en la barra estrecha se queda en un icono) ni más que la
  // ventana.
  const updateMenuPosition = useCallback(() => {
    if (!buttonRef.current || typeof window === "undefined") return;
    const rect = buttonRef.current.getBoundingClientRect();
    const menuMaxWidth = window.innerWidth - 24;
    const measured = menuRef.current?.offsetWidth || rect.width;
    const left = Math.min(
      Math.max(12, rect.left),
      Math.max(12, window.innerWidth - Math.min(measured, menuMaxWidth) - 12),
    );
    const availableBelow = window.innerHeight - rect.bottom - 12;
    setMenuStyle({
      position: "fixed",
      top: rect.bottom + 8,
      left,
      width: "max-content",
      minWidth: rect.width,
      maxWidth: menuMaxWidth,
      maxHeight: Math.max(64, Math.min(448, availableBelow)),
      zIndex: 1000,
    });
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (ref.current?.contains(e.target) || menuRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    updateMenuPosition();
    const frame = window.requestAnimationFrame(updateMenuPosition);
    window.addEventListener("resize", updateMenuPosition);
    window.addEventListener("scroll", updateMenuPosition, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", updateMenuPosition);
      window.removeEventListener("scroll", updateMenuPosition, true);
    };
  }, [open, updateMenuPosition]);

  return (
    <div ref={ref} className="relative min-w-0 w-full lg:w-auto lg:shrink">
      {/* El botón del desplegable de /lists. */}
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="h-11 min-w-0 w-full inline-flex items-center justify-between gap-3 px-4 rounded-2xl transition text-sm lg:min-w-[140px] lg:w-auto lg:max-w-none bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-zinc-200 hover:from-white/15 hover:to-white/10 focus:outline-none"
      >
        <div className="flex min-w-0 items-center gap-2">
          {Icon ? <Icon className="w-4 h-4 shrink-0 text-pink-500" /> : null}
          <span className="shrink-0 text-zinc-500 font-bold sv-cap-text text-xs uppercase tracking-wider">
            {label}:
          </span>
          <span className="sv-cap-text min-w-0 truncate font-semibold text-white">
            {valueLabel}
          </span>
        </div>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 text-zinc-500 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {typeof document !== "undefined" &&
        createPortal(
          <DropdownPresence
            show={open && menuStyle}
            ref={menuRef}
            className="sv-upage-menu flex flex-col overflow-hidden rounded-2xl bg-black/40 bg-gradient-to-br from-white/10 to-white/5 p-2 shadow-2xl backdrop-blur-2xl"
            style={menuStyle}
          >
            <div
              className="min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain"
            >
              {children({ close: () => setOpen(false) })}
            </div>
          </DropdownPresence>,
          document.body,
        )}
    </div>
  );
}

// Dentro de la hoja de filtros móvil, cada opción es una píldora.
function DropdownItem(props) {
  if (useInOptionsSheet()) {
    return <SheetOption active={props.active} onClick={props.onClick} count={props.count}>{props.children}</SheetOption>;
  }
  return <DropdownMenuItem {...props} />;
}

// `count`: insignia con el número de elementos de la opción, la misma de
// CreditFilterControls (Portadas y fondos).
function DropdownMenuItem({ active, onClick, children, count = null }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center justify-between gap-6 rounded-xl px-3 py-2 text-left text-sm transition ${
        active
          ? "bg-white/10 font-bold text-white"
          : "text-zinc-300 hover:bg-white/5 hover:text-white"
      }`}
    >
      <span className="flex min-w-0 items-center gap-2">
        <span className="whitespace-nowrap font-medium">{children}</span>
        {count != null ? (
          // `pt-px`: centra las cifras de PT Sans (ver SheetOption).
          <span className="inline-flex min-h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-white/[0.08] px-1.5 pt-px text-[11px] font-bold tabular-nums leading-none text-zinc-400">
            {count}
          </span>
        ) : null}
      </span>
      <MenuCheckMark active={active} className="text-pink-500" />
    </button>
  );
}

// Envoltorio: mismo desplegable con una lista simple de opciones.
function SelectorSimple({ icon, label, opciones, valor, onChange }) {
  const actual = opciones.find(([v]) => v === valor)?.[1] || opciones[0][1];
  return (
    <InlineDropdown label={label} valueLabel={actual} icon={icon}>
      {({ close }) => (
        <>
          {opciones.map(([v, etiqueta, count]) => (
            <DropdownItem
              key={v}
              active={valor === v}
              count={typeof count === "number" ? count : null}
              onClick={() => {
                onChange(v);
                close();
              }}
            >
              {etiqueta}
            </DropdownItem>
          ))}
        </>
      )}
    </InlineDropdown>
  );
}

// Cabecera de grupo con la misma forma que la de las páginas de usuario:
// pastilla de cristal, barra de color de la sección, título y recuento.
function GrupoDivisor({ titulo, cuenta, total, primero, isBackNav }) {
  const { t } = useLanguage();
  const porcentaje = total > 0 ? Math.round((cuenta / total) * 100) : 0;
  return (
    <motion.div
      className={primero ? "mb-4 mt-0 sm:mb-6" : "mb-4 sm:mb-6"}
      initial={isBackNav ? false : { opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={isBackNav ? { duration: 0 } : { duration: 0.4, ease: "easeOut" }}
    >
      <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-white/10 to-white/5 shadow-xl backdrop-blur-lg">
        <div className="relative flex items-center gap-2 px-3 py-2.5 sm:gap-4 sm:px-6 sm:py-5">
          <div className="h-8 w-1 shrink-0 rounded-full bg-gradient-to-b from-pink-500 to-fuchsia-600 shadow-[0_0_15px_rgba(236,72,153,0.4)] sm:h-12 sm:w-1.5" />
          <div className="min-w-0 flex-1">
            <h2 className="line-clamp-1 text-base font-black leading-tight tracking-tight text-white sm:text-2xl">
              {titulo}
            </h2>
            <div className="mt-0.5 flex items-center gap-x-1.5 text-[10px] font-medium text-zinc-500 sm:mt-1 sm:gap-x-2 sm:text-sm">
              <span className="font-bold text-zinc-300">{cuenta}</span>
              <span>{cuenta === 1 ? t("actividad") : t("actividades")}</span>
              <span className="h-0.5 w-0.5 rounded-full bg-zinc-700 sm:h-1 sm:w-1" />
              <span className="opacity-90">{porcentaje}%</span>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

// Grupo de vistas de /lists (Rejilla · Filas · Lista).
function SelectorVista({ vista, setVista, controlGlass, activo, opciones = VISTAS_FEED }) {
  const { t } = useLanguage();
  // En la hoja de filtros móvil, las vistas como píldoras con su nombre.
  if (useInOptionsSheet()) {
    return (
      <SheetOptionGroup label={t("Vista")} icon={LayoutGrid}>
        {opciones.map(([valor, Icono, etiqueta]) => (
          <SheetOption key={valor} icon={Icono} active={vista === valor} onClick={() => setVista(valor)}>
            {etiqueta}
          </SheetOption>
        ))}
      </SheetOptionGroup>
    );
  }
  return (
    <div
      className={`flex rounded-2xl p-1 h-11 items-center shrink-0 ${controlGlass}`}
    >
      {opciones.map(([valor, Icono, etiqueta]) => (
        <button
          key={valor}
          type="button"
          onClick={() => setVista(valor)}
          aria-label={t("Vista {etiqueta}", { etiqueta })}
          title={etiqueta}
          className={`h-full px-3 rounded-xl text-sm font-bold transition-all flex items-center gap-2 focus:outline-none ${
            vista === valor
              ? activo
              : "text-zinc-400 hover:bg-white/10 hover:text-white"
          }`}
        >
          <Icono className="h-4 w-4" />
        </button>
      ))}
    </div>
  );
}
