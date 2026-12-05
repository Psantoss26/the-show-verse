"use client";

// src/components/details/DetailsScoreboardPanel.jsx
//
// Componente PRESENTACIONAL compartido para el "scoreboard" de puntuaciones +
// estadísticas de comunidad. Es la ÚNICA fuente de verdad del bloque, para que
// la ficha completa (DetailsClient) y el modal del dashboard (DetailModal) se
// vean IDÉNTICOS.
//
// El markup (clases/wrappers/orden de los badges) es VERBATIM del bloque
// original de DetailsClient; solo los DATOS se parametrizan por props.
//
// Interfaz de props (todo opcional; cada pieza se oculta si su dato es null):
//   loading:     boolean  -> spinner (placeholder invisible, igual que la ficha)
//   tmdb:        { value, sub, href } | null   (badge TMDb)
//   trakt:       { value, sub, href } | null   (badge Trakt "conectado")
//   traktPublic: { value, sub } | null         (badge Trakt público sin conexión)
//   imdb:        { value, sub, href } | null    (badge IMDb)
//   rt:          { value, sub, href } | null          (badge Rotten Tomatoes, solo >= sm)
//   mc:          { value, sub, href } | null          (badge Metacritic, solo >= sm;
//                                                     no se pinta si hay `lb`)
//   lb:          { value, sub, href } | null  (badge Letterboxd sobre 10, solo >= sm)
//   phoneScores: string[] | null  (puntuaciones del marcador de teléfono,
//                                  ajuste «Puntuaciones en el móvil», ya
//                                  filtradas para el tipo del título con
//                                  `phoneScoresFor` de lib/ui/phoneScoreboardScores.js;
//                                  null = TMDb, Trakt e IMDb)
//   stats:       { watchers, plays, lists, favorited } | null  (fila de stats)
//   showFavoritedStat: boolean                  (oculta Favoritos cuando no aplica)
//   toolbarActions: ReactNode | null            (acciones inline al final)
//
// `value`/`sub` se pasan ya formateados por el llamante (mismos formatters que la
// ficha: formatCountShort para los sub-labels). Las stats se formatean aquí con
// formatShortNumber para garantizar que ambos consumidores rindan igual.

import { Fragment, useLayoutEffect, useRef } from "react";
import styles from "./DetailsScoreboardPanel.module.css";
import { motion, useReducedMotion } from "framer-motion";
import NextImage from "next/image";
import { Eye, Play, List, Heart, MoreHorizontal, MonitorPlay, UsersRound, Link2, Plus } from "lucide-react";

import {
  CompactBadge,
  ExternalLinkButton,
  ActionShareButton,
  SCOREBOARD_PILL_CLASS,
  GLASS_ICON_BUTTON_CLASS,
  GlassIconLayers,
} from "@/components/details/DetailHeaderBits";
import { formatShortNumber } from "@/lib/details/formatters";
import { useLinksWithWikipedia } from "@/lib/details/useWikipediaLink";
import { LIQUID_GLASS_BAR, LIQUID_GLASS_SURFACE } from "@/lib/ui/liquidGlass";
import { DEFAULT_PHONE_SCORES, phoneScoresWithFallback } from "@/lib/ui/phoneScoreboardScores";
import LiquidGlassOpticalLayers from "@/components/ui/LiquidGlassOpticalLayers";

// Badge de estadística de Trakt (Watchers, Plays, Lists, Favorited).
// Movido VERBATIM desde DetailsClient para compartirlo con el modal.
function TraktStatBadge({
  icon: Icon,
  value,
  label,
  tooltip,
  pending = false,
  phone = false,
  // Tamaño grande en móvil (ver `spread` de la fila de stats).
  large = false,
  // Se retira en el marcador de teléfono (`phone-sb`): para stats que sobran
  // ahí y harían que la fila no cupiera.
  hideOnPhone = false,
}) {
  return (
    <motion.div
      // Ver la nota de DetailAtoms: nada de entrada propia, o el panel se ve
      // vacío mientras sus estadísticas hacen el fundido.
      initial={false}
      whileHover={{ y: -1 }}
      className={`relative flex min-w-0 items-center justify-start select-none group/statbadge py-1 transition-colors duration-200 ${phone ? "shrink-0 px-1.5" : "px-0.5 sm:shrink-0 sm:px-1.5"} ${large ? "phone-sb:shrink-0 phone-sb:px-0" : ""} ${hideOnPhone ? "phone-sb:hidden" : ""}`}
      aria-label={tooltip || label}
    >
      {/* Teléfono del drawer: iconos y cifras del tamaño de escritorio, pero
          sin la etiqueta de texto, que es lo que no cabe en ese ancho. */}
      <div className={`grid min-w-0 grid-rows-[auto_auto] items-center ${phone ? "grid-cols-[1.25rem_auto] gap-x-2" : "grid-cols-[1rem_auto] gap-x-1 sm:grid-cols-[1.25rem_auto] sm:gap-x-2"} ${large ? "phone-sb:grid-cols-[calc(18*var(--sb-su,1px))_auto] phone-sb:gap-x-[calc(6*var(--sb-su,1px))]" : ""}`}>
        {/* Trazo de 2 px EXACTOS a 20 px (2,4 en la rejilla de 24 de lucide).
            El trazo relativo (2 → 1,67 px) caía siempre entre dos píxeles y
            pintaba cada línea con dos medios tonos: a 1x el icono se veía
            borroso junto a las cifras. La caja ya cae en píxel entero (Chrome
            redondea la maquetación); un `translate` para «ajustarla» la saca
            del píxel y lo empeora. El marcador de teléfono (`large`, 18 px en
            pantallas densas) conserva el trazo relativo. */}
        <Icon className={`col-start-1 row-start-1 shrink-0 self-center text-zinc-400 transition-colors duration-200 group-hover/statbadge:text-zinc-200 ${phone ? "h-5 w-5 [stroke-width:2.4]" : "h-4 w-4 sm:h-5 sm:w-5 sm:[stroke-width:2.4]"} ${large ? "phone-sb:h-[calc(18*var(--sb-su,1px))] phone-sb:w-[calc(18*var(--sb-su,1px))] phone-sb:[stroke-width:2]" : ""}`} />
        <span className={`col-start-2 row-start-1 block self-center font-bold leading-none tracking-tight text-white/90 [font-variant-numeric:tabular-nums] [text-box:trim-both_cap_alphabetic] ${phone ? "text-sm" : "text-[11px] sm:text-sm"} ${large ? "phone-sb:text-[length:calc(14*var(--sb-su,1px))]" : ""}`}>
          {/* CARGANDO ≠ SIN DATO. Mientras la consulta está en vuelo el hueco
              se reserva con un valor INVISIBLE: ocupa lo mismo, pero no afirma
              nada. El guion queda para cuando ya se sabe que no hay dato. */}
          {pending ? (
            <span className="invisible" aria-hidden="true">
              0
            </span>
          ) : (
            value || "-"
          )}
        </span>
        <span className={`col-start-2 row-start-2 mt-1 hidden text-[8px] font-bold uppercase leading-none tracking-widest text-zinc-500 transition-colors duration-200 group-hover/statbadge:text-zinc-400 [text-box:trim-both_cap_alphabetic] ${phone ? "" : "sm:block sm:text-[9px]"}`}>
          {label}
        </span>
      </div>
      {tooltip && (
        // Marcador de teléfono (`large`, < sm): sin tooltip. No hay hover en un
        // teléfono y, aun invisible, un tooltip largo junto al borde ensanchaba
        // la fila y la volvía desplazable.
        <div className={`pointer-events-none absolute bottom-full mb-2.5 left-1/2 z-[100] -translate-x-1/2 scale-95 whitespace-nowrap rounded-lg border border-white/10 bg-black/90 px-2.5 py-1.2 text-[10px] font-bold text-white opacity-0 shadow-2xl transition-all duration-200 ease-out group-hover/statbadge:scale-100 group-hover/statbadge:opacity-100 group-hover/statbadge:delay-[1500ms] ${large ? "max-sm:hidden" : ""}`}>
          {tooltip}
        </div>
      )}
    </motion.div>
  );
}

// ---------------------------------------------------------------------------
// A. RATINGS - Fila de badges de puntuaciones (TMDb, Trakt, IMDb, RT, Metacritic, Letterboxd)
//    Markup VERBATIM del bloque original; los datos vienen por props.
// ---------------------------------------------------------------------------
export function DetailsRatingsBadges({
  loading = false,
  tmdb = null,
  trakt = null,
  traktPublic = null,
  imdb = null,
  rt = null,
  mc = null,
  lb = null,
  // Dentro de un carril que se desplaza (ver `compactToolbar`), la fila tiene
  // que medir lo que miden sus insignias. Sin esto es un contenedor de bloque
  // que ocupa el ancho del carril, sus hijos se reparten menos espacio del que
  // piden y el recuento de votos —que lleva `truncate`— se queda en "8…".
  // `shrink-0` no lo evitaba: solo actúa cuando la fila es un ÍTEM flex, y
  // dentro del carril no lo es.
  compact = false,
  // Disposición de teléfono forzada (ver `phoneLayout` del panel).
  phone = false,
  // Móvil (< sm) de la ficha: las puntuaciones ocupan TODA la barra repartidas
  // a partes iguales, como el marcador de la imagen compartible (ver
  // `mobileScoresOnly` del panel).
  spread = false,
  // Marcador: puntuaciones y logos un punto mayores desde
  // `xl` (ver `roomy` en CompactBadge).
  roomy = false,
  // Marcador de teléfono (`spread`): qué puntuaciones enseña (ajuste
  // «Puntuaciones en el móvil», hasta cuatro). Desde `sm` no cuenta.
  phoneScores = null,
  // Editor de Ajustes: hueco «+» en esa posición del marcador de teléfono
  // (vista previa de dónde caerá la puntuación que se arrastra).
  phoneAddSlotAt = null,
}) {
  // Ya filtradas por tipo (`phoneScoresFor`): aquí solo se consultan.
  // La que no tenga nota (ni se espere) cede su puesto a TMDb.
  const phoneAvailable = { tmdb, trakt: trakt || traktPublic, imdb, rt, mc, lb };
  const phonePicked = phoneScoresWithFallback(
    phoneScores ?? DEFAULT_PHONE_SCORES.movie,
    (name) => !!phoneAvailable[name],
  );
  const onPhone = (name) => spread && phonePicked.includes(name);
  // TMDb / Trakt / IMDb no elegidas: en el teléfono se retiran (`.phoneOff`);
  // en la ficha, desde `sm`, siguen. Las elegidas no llevan envoltorio.
  const phoneOffWrap = (name, node) =>
    spread && !onPhone(name) ? <div className={styles.phoneOff}>{node}</div> : node;
  // Envoltorio de RT / Metacritic / Letterboxd: solo desde `sm`, salvo las
  // elegidas para el marcador de teléfono (`.phoneOn`, que las muestra en
  // `phone-sb` aunque `.optionalScore` las retire por ancho). `deskOff`:
  // Metacritic con Letterboxd presente solo se ve en el teléfono.
  const optionalWrapClass = (name, deskOff = false) =>
    `${(phone && !onPhone(name)) || deskOff ? "hidden" : "hidden sm:block"} ${styles.optionalScore} ${onPhone(name) ? styles.phoneOn : ""}`;
  // ORDEN ELEGIDO en el teléfono (el del editor de Ajustes): las insignias van
  // en el DOM en orden fijo; las elegidas se envuelven en `.phoneSlot`, que
  // fuera del teléfono es `display: contents` (no existe para el flex) y en el
  // teléfono es el ítem flex con `order` = su posición en la lista.
  const addSlotAt = spread && Number.isInteger(phoneAddSlotAt) ? phoneAddSlotAt : null;
  const slotOrder = (name) => {
    const index = phonePicked.indexOf(name);
    return addSlotAt != null && index >= addSlotAt ? index + 1 : index;
  };
  const phoneSlot = (name, node) =>
    spread && onPhone(name) ? (
      <div className={styles.phoneSlot} data-phone-score={name} style={{ "--sb-order": slotOrder(name) }}>
        {node}
      </div>
    ) : node;
  // Cuántas se ven en el teléfono: con cuatro la escala se recalcula.
  const phoneCount = [
    ["tmdb", tmdb],
    ["trakt", trakt || traktPublic],
    ["imdb", imdb],
    ["rt", rt],
    ["mc", mc],
    ["lb", lb],
  ].filter(([name, score]) => score && onPhone(name)).length + (addSlotAt != null ? 1 : 0);
  const isPendingScore = (score) =>
    !!score && score.pending === true && score.value == null;
  const resolvedValue = (score) =>
    score?.value === undefined ? null : score?.value;
  const scoreStateKey = (name, score) =>
    `${name}-${score?.value == null ? "empty" : "ready"}`;

  // CARGANDO ≠ SIN DATO, y el hueco se reserva (misma regla que TraktStatBadge,
  // más abajo). Mientras la consulta está en vuelo la insignia se pinta INVISIBLE
  // con cifras de relleno: ocupa su sitio, pero no se ve, no afirma nada, no se
  // puede enfocar y no la anuncia el lector de pantalla.
  //
  // RESERVARLO NO ES COSMÉTICO. Los botones de la derecha (plataformas, enlaces,
  // compartir) pierden su etiqueta por CONSULTA DE CONTENEDOR sobre el hueco que
  // DEJAN estas insignias —ver el módulo CSS—. Si una insignia pendiente no ocupa
  // nada, ese hueco nace más ancho del que va a tener, así que al abrir otro
  // título en el mismo panel los botones aparecían un instante con su etiqueta y
  // se compactaban de golpe en cuanto llegaban las puntuaciones. Con el hueco
  // reservado, la barra nace ya con su disposición final.
  // `placeholder` son las cifras de relleno, con la forma típica de cada
  // insignia: nota y recuento ("8,4" · "12 k"), igual en las cinco (RT y
  // Metacritic enseñan la nota del público en escala 10 con sus votos). Así el
  // hueco reservado mide prácticamente lo que va a medir el real. Sin `href` la
  // insignia no es un enlace, así que tampoco entra en el orden de tabulación.
  //
  // Una pendiente NO elegida para el teléfono se retira entera (`.phoneOff` en
  // el envoltorio invisible). Su `.phoneOff` de dentro ya la escondía, pero el
  // envoltorio seguía siendo un ítem flex vacío que `justify-evenly` contaba
  // como uno más: en el drawer, TMDb sin elegir y aún sin nota abría un hueco
  // a la izquierda y la primera puntuación (Letterboxd) nacía desplazada hasta
  // que llegaba TMDb.
  const scoreSlot = (name, score, render, placeholder = { value: "0.0", sub: "00 k" }) => {
    if (!score) return null;
    const node = !isPendingScore(score) ? render(score) : (
      <div data-score-pending="" className={`invisible ${spread && !onPhone(name) ? styles.phoneOff : ""}`} aria-hidden="true">
        {render({ ...score, ...placeholder, href: undefined })}
      </div>
    );
    return phoneSlot(name, node);
  };

  return (
    <div
      data-scoreboard-ratings=""
      className={`flex items-center gap-3 shrink-0 ${
        compact
          // BARRA ESTRECHA: las puntuaciones ENVUELVEN en vez de recorrerse.
          //
          // Antes iban en un carril horizontal, y un carril recorta por
          // definición: a partir de cierto ancho de panel la tercera
          // puntuación quedaba fuera y solo se podía ver desplazándola. Aquí
          // tienen que verse las tres SIEMPRE, así que cuando no caben en una
          // línea pasan a la siguiente y la barra crece de alto. `shrink-0` en
          // cada insignia impide que se compriman y trunquen su recuento de
          // votos, que es el otro modo de "recortarse".
          ? "flex-wrap gap-y-2 [&>*]:shrink-0"
          : phone
            ? ""
            : "sm:gap-5"
      } ${spread ? `phone-sb:w-full phone-sb:justify-evenly ${styles.spreadScores} ${phoneCount >= 4 ? styles.spreadScores4 : ""}` : ""}`}
    >
      {/* Indicador de carga mientras se obtienen las puntuaciones de Trakt */}
      <div className="absolute opacity-0 pointer-events-none w-4 h-4">
        {loading ? (
          <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
        ) : null}
      </div>

      {/* Badge de TMDb - Muestra la puntuación promedio y número de votos */}
      {scoreSlot("tmdb", tmdb, (score) => phoneOffWrap("tmdb",
        <CompactBadge
          key={scoreStateKey("tmdb", score)}
          logo="/logo-TMDb.png"
          logoClassName={`h-5 sm:h-5 ${phone ? "" : roomy ? "lg:h-6 xl:h-7" : "lg:h-6"} ${spread ? "phone-sb:h-[calc(28*var(--sb-u,1px))]" : ""}`}
          phone={phone}
          large={spread}
          value={resolvedValue(score)}
          sub={score.sub}
          hideSubOnMobile={!!score.hideSubOnMobile}
          href={score.href}
          disableHoverLift
          roomy={roomy}
          tooltip={score.href ? "Ver en TMDb" : "TMDb"}
        />
      ))}

      {/* Badge de Trakt - Muestra puntuación en formato decimal cuando el usuario está conectado */}
      {scoreSlot("trakt", trakt, (score) => phoneOffWrap("trakt",
        <CompactBadge
          key={scoreStateKey("trakt", score)}
          logo="/logo-Trakt.png"
          value={resolvedValue(score)}
          sub={score.sub}
          href={score.href}
          disableHoverLift
          roomy={roomy}
          onClick={undefined}
          tooltip={score.href ? "Ver en Trakt" : "Trakt"}
          phone={phone}
          large={spread}
        />
      ))}

      {/* Badge de Trakt alternativo cuando no hay conexión pero existe score público */}
      {scoreSlot("trakt", traktPublic, (score) => phoneOffWrap("trakt",
        <CompactBadge
          key={scoreStateKey("trakt-public", score)}
          logo="/logo-Trakt.png"
          value={resolvedValue(score)}
          sub={score.sub}
          disableHoverLift
          roomy={roomy}
          onClick={undefined}
          tooltip="Ver en Trakt"
          phone={phone}
          large={spread}
        />
      ))}

      {/* Badge de IMDb - Muestra rating y votos, enlaza al título en IMDb */}
      {scoreSlot("imdb", imdb, (score) => phoneOffWrap("imdb",
        <CompactBadge
          key={scoreStateKey("imdb", score)}
          logo="/logo-IMDb.png"
          logoWrapClassName={`min-w-[28px] ${phone ? "" : roomy ? "lg:min-w-[34px] xl:min-w-[40px]" : "lg:min-w-[34px]"}`}
          logoClassName={
            phone
              ? `!h-5 !max-h-none !max-w-[34px] ${spread ? "phone-sb:!h-[calc(28*var(--sb-u,1px))] phone-sb:!max-w-[calc(48*var(--sb-u,1px))]" : ""}`
              : `!h-5 sm:!h-[22px] ${roomy ? "lg:!h-[26px] lg:!max-w-[40px] xl:!h-[30px] xl:!max-w-[46px]" : "lg:!h-[26px] lg:!max-w-[40px]"} !max-h-none !max-w-[34px] ${spread ? "phone-sb:!h-[calc(28*var(--sb-u,1px))] phone-sb:!max-w-[calc(48*var(--sb-u,1px))]" : ""}`
          }
          phone={phone}
          large={spread}
          value={resolvedValue(score)}
          sub={score.sub}
          hideSubOnMobile={!!score.hideSubOnMobile}
          href={score.href}
          disableHoverLift
          roomy={roomy}
          tooltip={score.href ? "Ver en IMDb" : "IMDb"}
        />
      ))}

      {/* Badge de Rotten Tomatoes - Solo visible en desktop (>= sm), y se
          retira además cuando la barra se queda estrecha (ver `.optionalScore`
          en el módulo CSS). Nota del público (Popcornmeter) en escala 10, con
          sus votos como `sub`, leída de la ficha de RT. */}
      {scoreSlot(
        "rt",
        rt,
        (score) => (
          <div className={optionalWrapClass("rt")}>
            <CompactBadge
              logo="/logo-RottenTomatoes.png"
              phone={phone}
              large={onPhone("rt")}
              value={score.value}
              sub={score.sub}
              href={score.href}
              disableHoverLift
              roomy={roomy}
              tooltip={score.href ? "Ver en Rotten Tomatoes" : "Rotten Tomatoes"}
            />
          </div>
        ),
        // RT da sus votos por tramos («250K+»): con el relleno de siempre
        // («00 k») el hueco reservado medía unos 7 px menos y, al llegar la
        // nota, el marcador de teléfono se recolocaba 2–4 px.
        { value: "0.0", sub: "250K+" },
      )}

      {/* Badge de Metacritic - mismo criterio que Rotten Tomatoes, con la
          nota de los usuarios (User Score). Si hay Letterboxd (o se está
          esperando), Letterboxd ocupa su sitio: en películas manda Letterboxd
          y Metacritic queda para series y películas sin nota allí. */}
      {scoreSlot(
        "mc",
        lb && !onPhone("mc") ? null : mc,
        (score) => (
          <div className={optionalWrapClass("mc", !!lb)}>
            <CompactBadge
              logo="/logo-Metacritic.png"
              phone={phone}
              large={onPhone("mc")}
              value={score.value}
              sub={score.sub}
              href={score.href}
              disableHoverLift
              roomy={roomy}
              tooltip={score.href ? "Ver en Metacritic" : "Metacritic"}
            />
          </div>
        ),
      )}

      {/* Badge de Letterboxd - en el hueco de Metacritic, con su propia
          Solo películas; su media 0–5 llega ya sobre 10
          (`letterboxdScoreBadge`), como las demás. */}
      {scoreSlot(
        "lb",
        lb,
        (score) => (
          <div className={optionalWrapClass("lb")}>
            <CompactBadge
              logo="/logo-Letterboxd.png"
              phone={phone}
              large={onPhone("lb")}
              // Es el icono de la app: un cuadrado oscuro que se funde con el
              // marcador, y lo que se ve son los puntos (74 % del ancho del
              // PNG). Se amplía para que los puntos midan lo que los demás
              // logos; el hover mantiene su +10 %.
              logoClassName="scale-[1.35] group-hover:!scale-[1.485]"
              value={score.value}
              sub={score.sub}
              href={score.href}
              disableHoverLift
              roomy={roomy}
              tooltip={score.href ? "Ver en Letterboxd" : "Letterboxd"}
            />
          </div>
        ),
        { value: "0.0", sub: "00 k" },
      )}

      {addSlotAt != null ? (
        <div className={styles.phoneSlot} data-phone-add-slot="" style={{ "--sb-order": addSlotAt }} aria-hidden="true">
          <div className={styles.phoneAddSlot}>
            <Plus />
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// B. FOOTER DE ESTADÍSTICAS (Watchers, Plays, Lists, Favorited)
//    Markup VERBATIM del bloque original; los datos vienen por props.
// ---------------------------------------------------------------------------
export function DetailsStatsRow({
  stats = null,
  // Variante para entidades que no proceden de Trakt (listas, colecciones,
  // perfiles…). Conserva exactamente la pieza visual del marcador, pero evita
  // inventar "seguidores" o "reproducciones" cuando esos datos no existen.
  // Cada entrada: { icon, value, label, tooltip?, hideOnPhone? }.
  statItems = null,
  showFavoritedStat = true,
  // `pending`: las stats de Trakt todavía vienen de camino. La fila se monta
  // igualmente para RESERVAR SU ALTO. Puede hacerse con exactitud porque el
  // markup es fijo -- siempre las mismas insignias, cambian solo los números--,
  // así que reservado y definitivo miden lo mismo. Sin esto, el pie aparecía al
  // llegar la respuesta, el panel crecía y empujaba hacia abajo todo lo que va
  // debajo.
  pending = false,
  narrowLabels = false,
  // Disposición de teléfono forzada (ver `phoneLayout` del panel).
  phone = false,
  // Contenido anclado a la DERECHA de la fila, solo en escritorio (p. ej. los
  // avatares de "Tus amigos" en la ficha). En teléfono no se pinta: la fila es
  // un carril que se desplaza y no tiene "derecha".
  trailing = null,
  compactTrailing = false,
  // Móvil (< sm) de la ficha: las stats se reparten centradas a lo ancho en vez
  // de ir en un carril alineado a la izquierda (ver `mobileScoresOnly`).
  spread = false,
}) {
  const customStatItems = Array.isArray(statItems)
    ? statItems.filter((item) => item?.label && item?.value != null)
    : [];
  const hasCustomStats = customStatItems.length > 0;
  // Mostrar cuando hay stats numéricas (incluyendo de cache stale)
  const hasStats = Object.values(stats || {}).some(
    (v) => typeof v === "number",
  );
  const showTrailing = Boolean(trailing) && !phone;
  if (!hasCustomStats && !hasStats && !pending && !showTrailing) return null;
  const trailingNode = showTrailing ? (
    <div className={`ml-auto hidden items-center sm:flex ${compactTrailing ? "min-w-[50px] flex-1 pl-2" : "shrink-0"}`}>{trailing}</div>
  ) : null;

  // Teléfono: una sola fila que se desplaza, sin etiquetas. Los `sm:`/`md:`
  // miran el viewport, así que en la ficha de teléfono del drawer (tablet)
  // activaban la fila ancha con etiquetas y las stats se partían en dos filas.
  // Keep vertical padding inside the grid item: padding on the scroller
  // sets a minimum height and makes the last pixels of collapse snap shut.
  const statsScrollerClass = `overflow-x-auto scrollbar-hide overscroll-x-contain [touch-action:pan-y] ${
    spread
      ? phone
        ? "px-[calc(0.5rem+env(safe-area-inset-left))]"
        : "max-sm:px-[calc(0.5rem+env(safe-area-inset-left))] sm:pl-[calc(1.25rem+env(safe-area-inset-left))] sm:pr-[calc(0.75rem+env(safe-area-inset-right))]"
      : "pl-[calc(1.25rem+env(safe-area-inset-left))] pr-[calc(0.75rem+env(safe-area-inset-right))]"
  } ${
    phone
      ? ""
      : "sm:pl-[calc(1.5rem+env(safe-area-inset-left))] sm:pr-[calc(1.25rem+env(safe-area-inset-right))] md:overflow-x-visible"
  }`;
  // Marcador de teléfono (`spread`): sin relleno arriba. Las notas siguen
  // centradas en su franja de 72 px (no se mueven al desplegar las stats) y con
  // los 10 px de antes la tinta de las stats quedaba a 31,5 px de la de las
  // notas, el doble que el hueco de arriba: parecía que las notas estaban subidas.
  const statsTrackClass = `${compactTrailing ? styles.compactStatsTrack : ""} ${narrowLabels === "few" ? styles.narrowStatsTrackFew : narrowLabels ? styles.narrowStatsTrack : ""} py-2.5 flex w-max min-w-0 flex-nowrap items-center justify-start gap-x-4 gap-y-1.5 ${
    phone ? "" : compactTrailing ? "sm:w-full sm:flex-nowrap sm:gap-x-2" : "sm:w-full sm:flex-wrap"
  } ${spread ? `phone-sb:w-full phone-sb:justify-evenly phone-sb:gap-x-2.5 phone-sb:pt-0 ${styles.spreadStats}` : ""}`;

  if (hasCustomStats) {
    return (
      <div data-scoreboard-stats="" className="sv-scoreboard-stats relative z-10 rounded-b-2xl">
        <div className={statsScrollerClass}>
          <div className={statsTrackClass}>
            {customStatItems.map((item, index) => (
              <TraktStatBadge
                key={item.key || `${item.label}-${index}`}
                icon={item.icon || List}
                value={
                  typeof item.value === "number"
                    ? formatShortNumber(item.value)?.toUpperCase() || "0"
                    : String(item.value)
                }
                label={item.label}
                tooltip={item.tooltip}
                phone={phone}
                large={spread}
                hideOnPhone={spread && item.hideOnPhone === true}
              />
            ))}
            {trailingNode}
          </div>
        </div>
      </div>
    );
  }

  // Con `pending` no se pasa valor: la insignia reserva el hueco con un
  // marcador invisible. Un "0" sería un dato ("no lo sigue nadie") y un guion
  // sería "no hay dato"; durante la carga no se sabe ninguna de las dos cosas.
  const statValue = (value) =>
    hasStats ? formatShortNumber(value ?? 0)?.toUpperCase() || "0" : null;

  // Sin stats (ni pendientes) pero con contenido a la derecha: solo eso.
  if (!hasStats && !pending) {
    return (
      <div data-scoreboard-stats="" className="sv-scoreboard-stats relative z-10 hidden rounded-b-2xl sm:block">
        <div className={statsScrollerClass}>
          <div className={statsTrackClass}>{trailingNode}</div>
        </div>
      </div>
    );
  }

  return (
    <div data-scoreboard-stats="" className="sv-scoreboard-stats relative z-10 rounded-b-2xl">
      {/* Scroller con padding + safe-area para que no se recorte en bordes */}
      <div className={statsScrollerClass}>
        <div className={statsTrackClass}>
          {/* Watchers - Usuarios que siguen este contenido */}
          <TraktStatBadge
            icon={Eye}
            value={statValue(stats?.watchers)}
            pending={!hasStats && pending}
            label="SEGUIDORES"
            phone={phone}
                large={spread}
            tooltip="Seguidores"
          />

          {/* Plays - Número de reproducciones totales */}
          <TraktStatBadge
            icon={Play}
            value={statValue(stats?.plays)}
            pending={!hasStats && pending}
            label="REPRODUCCIONES"
            phone={phone}
                large={spread}
            tooltip="Reproducciones"
          />

          {/* Lists - Cantidad de listas que incluyen este contenido */}
          <TraktStatBadge
            icon={List}
            value={statValue(stats?.lists)}
            pending={!hasStats && pending}
            label="LISTAS"
            phone={phone}
                large={spread}
            tooltip="En listas"
          />

          {showFavoritedStat && (
            <TraktStatBadge
              icon={Heart}
              value={statValue(stats?.favorited)}
            pending={!hasStats && pending}
              label="FAVORITOS"
              phone={phone}
                large={spread}
              tooltip="Favoritos"
            />
          )}
          {trailingNode}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// C. Región de acciones de la barra: separador + enlaces externos + separador +
//    botón de compartir. Markup VERBATIM del bloque original de DetailsClient.
//    - `externalLinks`: array de descriptores { icon, href, title?, fallbackHref?,
//       wrapperClassName?, key? }. Si está vacío/ausente no se pinta la región de
//       enlaces (equivale al modo backdrop de DetailsClient).
//    - `onMoreLinks`: callback del botón "..." que abre el modal de enlaces.
//    - `onMorePlatforms`: sustituye en móvil el acceso a enlaces por el de
//       plataformas, sin modificar la composición de escritorio.
//    - `externalLinksMenuOnly`: mantiene esos enlaces en el botón también en
//       escritorio, en vez de desplegarlos como iconos individuales.
//    - `platformsMenuOnly`: muestra plataformas en un botón etiquetado también
//      en escritorio (variante de DetailModal).
//    - `showExternalLinksLabel`: muestra la etiqueta del botón desde `sm`.
//    - `share`: { title, text?, url?, card?, story?, kind? } -> <ActionShareButton>.
//      Se ancla a la derecha con ml-auto (siempre visible si se pasa). Con
//      `card` abre la hoja de compartir con la imagen de la ficha; con `story`,
//      también con el vídeo.
// ---------------------------------------------------------------------------
// Separador compartido de las regiones del marcador.
export function ToolbarSeparator({ className = "" }) {
  return (
    <div
      aria-hidden="true"
      className={`h-6 w-px shrink-0 bg-white/20 ${className}`}
    />
  );
}

function StreamingProviderButton({ provider }) {
  if (!provider?.icon || !provider?.href) return null;

  return (
    <motion.a
      href={provider.href}
      target="_blank"
      rel="noreferrer"
      initial={false}
      whileHover={{ scale: 1.1 }}
      aria-label={provider.title}
      title={provider.title}
      className="group/stream relative block shrink-0 transition hover:brightness-110"
    >
      <span className="relative block h-7 w-7 overflow-hidden rounded-xl bg-black/20 shadow-lg lg:h-8 lg:w-8">
        <NextImage
          src={provider.icon}
          alt=""
          fill
          sizes="32px"
          className="object-cover"
          loading="lazy"
        />
      </span>

      <div className="pointer-events-none absolute top-full left-1/2 z-[100] mt-2 -translate-x-1/2 scale-95 whitespace-nowrap rounded-lg border border-white/10 bg-black/90 px-2.5 py-1 text-[10px] font-bold text-white opacity-0 shadow-xl transition-all duration-200 ease-out group-hover/stream:scale-100 group-hover/stream:opacity-100 group-hover/stream:delay-[2000ms]">
        {provider.title}
      </div>
    </motion.a>
  );
}

function DetailsToolbarActions({
  externalLinks: baseExternalLinks = null,
  // { wikidataId, imdbId, type, tmdbId }: Wikipedia se añade aquí al
  // resolverse, sin volver a pintar la ficha (ver useLinksWithWikipedia).
  wikipedia = null,
  streamingProviders = null,
  onMoreLinks,
  onMorePlatforms,
  onActivity,
  platformsMenuOnly = false,
  externalLinksMenuOnly = false,
  showExternalLinksLabel = false,
  share = null,
  shareIconOnly = false,
  toolbarActions = null,
  compactToolbar = false,
  phone = false,
}) {
  const prefersReducedMotion = useReducedMotion();
  const resolvedExternalLinks = useLinksWithWikipedia(baseExternalLinks, wikipedia);
  const externalLinks = Array.isArray(baseExternalLinks) ? resolvedExternalLinks : baseExternalLinks;
  const hasExternalLinks =
    Array.isArray(externalLinks) && externalLinks.length > 0;
  const hasStreamingProviders =
    Array.isArray(streamingProviders) && streamingProviders.length > 0;
  const hasPlatformAction = typeof onMorePlatforms === "function";
  const hasMobilePlatformAction = hasPlatformAction && !platformsMenuOnly;
  const hasDesktopInlineActions =
    hasExternalLinks || hasStreamingProviders || (hasPlatformAction && platformsMenuOnly);
  const hasInlineActions =
    hasDesktopInlineActions || hasPlatformAction;

  // Portada backdrop de la ficha (`shareIconOnly` fuera del teléfono): los
  // botones redondos del marcador llevan el cristal de la fila de acciones.
  const glassIconActions = shareIconOnly && !phone;

  // Con cristal, Compartir queda fuera del grupo Actividad/Enlaces y lo separa
  // el hueco de la fila (`sm:gap-4`, 16 px), no el del grupo (`sm:gap-3`,
  // 12 px): `-ml-1` lo deja a la misma distancia que los otros dos. Sin ese
  // grupo, `ml-auto` lo sigue llevando a la derecha.
  const shareButton = share && glassIconActions ? (
    <div className={`${platformsMenuOnly ? "" : hasInlineActions ? "-ml-1" : "ml-auto"} shrink-0`}>
      <ActionShareButton
        variant="glass"
        title={share.title}
        text={share.text}
        url={share.url}
        card={share.card}
        story={share.story}
        kind={share.kind}
      />
    </div>
  ) : share ? (
    <div className={`${platformsMenuOnly ? "" : "ml-auto"} shrink-0 ${phone ? "[&>button]:!rounded-full [&>button>svg]:!h-5 [&>button>svg]:!w-5" : ""} max-sm:[&>button]:!grid max-sm:[&>button]:!place-items-center max-sm:[&>button]:!isolate max-sm:[&>button]:!transform-gpu max-sm:[&>button]:!overflow-hidden max-sm:[&>button]:!w-10 max-sm:[&>button]:!h-10 max-sm:[&>button]:!p-0 max-sm:[&>button]:!rounded-full max-sm:[&>button]:!border-0 max-sm:[&>button]:!ring-0 max-sm:[&>button]:!outline-none max-sm:[&>button]:[-webkit-tap-highlight-color:transparent] max-sm:[&>button]:!bg-black/[0.04] max-sm:[&>button]:!bg-gradient-to-br max-sm:[&>button]:!from-white/10 max-sm:[&>button]:!via-transparent max-sm:[&>button]:!to-black/10 max-sm:[&>button]:!backdrop-blur-[6px] max-sm:[&>button]:!shadow-none max-sm:[&>button]:!text-zinc-200 max-sm:[&>button]:!transition-all max-sm:[&>button]:!duration-300 hover:max-sm:[&>button]:!text-white hover:max-sm:[&>button]:!bg-white/[0.08] hover:max-sm:[&>button]:!-translate-y-0.5 hover:max-sm:[&>button]:!border-0 hover:max-sm:[&>button]:!ring-0 focus:max-sm:[&>button]:!outline-none focus:max-sm:[&>button]:!border-0 focus:max-sm:[&>button]:!ring-0 active:max-sm:[&>button]:!border-0 active:max-sm:[&>button]:!ring-0 max-sm:[&>button>span]:!hidden max-sm:[&>button>svg]:!block max-sm:[&>button>svg]:!h-5 max-sm:[&>button>svg]:!w-5 max-sm:[&>button>svg]:!shrink-0`}>
      <ActionShareButton
        title={share.title}
        text={share.text}
        url={share.url}
        card={share.card}
        story={share.story}
        kind={share.kind}
        iconOnly={shareIconOnly || phone}
        animateEntrance={!platformsMenuOnly}
      />
    </div>
  ) : null;

  return (
    <>
      {/* ========== Separador vertical 1 + ENLACES EXTERNOS / STREAMING ========== */}
      {hasInlineActions && (
        <>
          <div
            className={`flex flex-1 items-center justify-center ${phone ? "" : `sm:block sm:flex-none ${hasDesktopInlineActions ? "" : "sm:hidden"}`}`}
          >
            <ToolbarSeparator />
          </div>

          <div
            // Teléfono: los botones miden lo suyo (`flex-none`) y el resto del
            // ancho es para las puntuaciones. Con `sm:flex-1` se quedaban con
            // la mitad de la barra y la tercera puntuación bajaba de línea.
            className={`min-w-0 flex flex-none items-center justify-end gap-2.5 ${phone ? "" : `sm:flex-1 sm:gap-3 ${hasDesktopInlineActions ? "" : "sm:hidden"} ${platformsMenuOnly ? styles.actionsViewport : ""}`}`}
          >
            <div className={`flex w-full items-center justify-end gap-2.5 ${phone ? "" : `sm:gap-3 ${platformsMenuOnly ? styles.actionRow : ""}`}`}>
            {/* Versión Desktop: plataformas primero, enlaces externos después. */}
            {!phone && (!platformsMenuOnly || !externalLinksMenuOnly) && (
              <div className="hidden sm:flex items-center gap-2.5 sm:gap-3">
                {hasStreamingProviders && !platformsMenuOnly && (
                  <div className="flex items-center gap-2.5 sm:gap-3">
                    {streamingProviders.map((provider, i) => (
                      <StreamingProviderButton
                        key={provider.key ?? `${provider.title}-${i}`}
                        provider={provider}
                      />
                    ))}
                  </div>
                )}

                {hasStreamingProviders && !platformsMenuOnly && hasExternalLinks && !externalLinksMenuOnly && (
                  <ToolbarSeparator className="mx-0.5" />
                )}

                {hasExternalLinks && !externalLinksMenuOnly && (
                  <>
                    {externalLinks.map((link, i) => {
                      const key = link.key ?? `${link.icon}-${i}`;
                      const btn = (
                        <ExternalLinkButton
                          icon={link.icon}
                          title={link.title}
                          href={link.href}
                          fallbackHref={link.fallbackHref}
                        />
                      );
                      return link.wrapperClassName ? (
                        <div key={key} className={link.wrapperClassName}>
                          {btn}
                        </div>
                      ) : (
                        <Fragment key={key}>{btn}</Fragment>
                      );
                    })}
                  </>
                )}
              </div>
            )}

            {hasPlatformAction && (
              <motion.button
                type="button"
                onClick={onMorePlatforms}
                layout={prefersReducedMotion ? false : "size"}
                initial={false}
                transition={
                  prefersReducedMotion
                    ? { duration: 0 }
                    : { layout: { duration: 0.3, ease: [0.22, 1, 0.36, 1] } }
                }
                aria-haspopup="dialog"
                className={`relative isolate flex h-10 w-10 shrink-0 transform-gpu items-center justify-center overflow-hidden rounded-full bg-black/[0.04] bg-gradient-to-br from-white/10 via-transparent to-black/10 text-zinc-200 shadow-none backdrop-blur-[6px] transition-all duration-300 hover:-translate-y-0.5 hover:bg-white/[0.08] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/30 ${phone ? "" : platformsMenuOnly ? "sm:inline-flex sm:h-auto sm:w-auto sm:gap-2 sm:rounded-xl sm:px-3 sm:py-2" : "sm:hidden"}`}
                title="Plataformas"
                aria-label="Abrir plataformas disponibles"
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-[inherit] bg-gradient-to-br from-white/10 via-transparent to-white/[0.02]"
                />
                <MonitorPlay aria-hidden="true" className="relative z-10 h-5 w-5" />
                {platformsMenuOnly && !phone && (
                  <span className="relative z-10 hidden text-sm font-medium sm:block">
                    Plataformas
                  </span>
                )}
              </motion.button>
            )}

            {/* En móvil, y en variantes compactas, el botón "..." abre el
                modal de enlaces para no recargar la barra.

                BARRA ESTRECHA: no se pinta. En un teléfono este botón ya va
                oculto (`hidden sm:flex` cuando hay plataformas) porque los
                enlaces viven en su propia pestaña de <DetailsInfoTabs>. Ese
                `sm:` mira el VIEWPORT, así que en el drawer casa siempre y el
                botón reaparecía: la barra acababa con tres acciones donde la
                ficha tiene dos, y ese ancho de más es el que se estaba comiendo
                la tercera puntuación. */}
            {/* Actividad de quienes sigues (portada backdrop): botón redondo
                como «…» y Compartir, en lugar de los avatares en las stats. */}
            {typeof onActivity === "function" && !compactToolbar && !phone && (
              <button
                type="button"
                onClick={onActivity}
                aria-haspopup="dialog"
                className={`${GLASS_ICON_BUTTON_CLASS} max-sm:!hidden`}
                title="Actividad"
                aria-label="Ver la actividad de quienes sigues"
              >
                <GlassIconLayers />
                <UsersRound className="relative z-10 h-[22px] w-[22px]" />
              </button>
            )}
            {onMoreLinks && !compactToolbar && (
              <motion.button
                type="button"
                onClick={onMoreLinks}
                // El cambio entre h-10/w-10 y el tamaño automático de la
                // etiqueta no es animable por CSS. `layout="size"` conserva
                // la misma curva al expandirse y al contraerse.
                layout={prefersReducedMotion ? false : "size"}
                initial={false}
                transition={
                  prefersReducedMotion
                    ? { duration: 0 }
                    : { layout: { duration: 0.3, ease: [0.22, 1, 0.36, 1] } }
                }
                className={glassIconActions ? `${GLASS_ICON_BUTTON_CLASS} ${hasMobilePlatformAction ? "max-sm:!hidden" : externalLinksMenuOnly ? "" : "sm:!hidden"}` : `${hasMobilePlatformAction ? "hidden sm:flex" : externalLinksMenuOnly ? "flex" : "sm:hidden"} relative isolate h-10 w-10 shrink-0 transform-gpu items-center justify-center overflow-hidden rounded-full bg-black/[0.04] bg-gradient-to-br from-white/10 via-transparent to-black/10 text-zinc-200 shadow-none backdrop-blur-[6px] transition-all duration-300 hover:-translate-y-0.5 hover:bg-white/[0.08] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/30 ${showExternalLinksLabel ? "sm:inline-flex sm:h-auto sm:w-auto sm:gap-2 sm:rounded-xl sm:px-3 sm:py-2" : ""}`}
                title="Enlaces"
                aria-label="Abrir enlaces externos"
              >
                {glassIconActions ? (
                  <GlassIconLayers />
                ) : (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-[inherit] bg-gradient-to-br from-white/10 via-transparent to-white/[0.02]"
                  />
                )}
                {glassIconActions ? (
                  <Link2 aria-hidden="true" className="relative z-10 h-[22px] w-[22px]" />
                ) : (
                  <MoreHorizontal className="relative z-10 h-5 w-5" />
                )}
                {showExternalLinksLabel && (
                  <span className="relative z-10 hidden text-sm font-medium sm:block">
                    Enlaces
                  </span>
                )}
              </motion.button>
            )}
            {platformsMenuOnly && shareButton}
            </div>
          </div>

          {share && !phone && !externalLinksMenuOnly && hasDesktopInlineActions && (
            <ToolbarSeparator className="hidden md:block" />
          )}
        </>
      )}

      {/* Fuera de la variante compacta, Compartir conserva su posición. */}
      {!platformsMenuOnly && shareButton}

      {toolbarActions && (
        <>
          <ToolbarSeparator />
          <div className="flex-1 min-w-0" />
          <ToolbarSeparator className="hidden sm:block" />
          <div className="flex shrink-0 items-center gap-3 [&_[data-liquid-button]_.text-xl]:!text-[22px] [&_[data-liquid-button]_svg]:!h-[22px] [&_[data-liquid-button]_svg]:!w-[22px]">
            {toolbarActions}
          </div>
        </>
      )}
    </>
  );
}

// Píldora de acción bajo el marcador móvil (ver `mobileScoresOnly`): icono +
// título, a media línea. Compartir usa la misma píldora desde ActionShareButton.
// `iconOnly`: solo el icono (la fila de cuatro de la ficha de teléfono); la
// etiqueta pasa al tooltip y, si no se da otro, al `aria-label`.
export function ScoreboardPill({ icon: Icon, label, onClick, iconOnly = false, className = "", ...props }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${SCOREBOARD_PILL_CLASS} ${iconOnly ? "!px-0" : ""} ${className}`}
      {...(iconOnly ? { title: label, "aria-label": label } : {})}
      {...props}
    >
      <LiquidGlassOpticalLayers />
      <Icon aria-hidden="true" className="relative z-10 h-5 w-5 shrink-0" />
      {iconOnly ? null : <span className="relative z-10 truncate">{label}</span>}
    </button>
  );
}

/**
 * Teléfono: la fila bajo el marcador, con sus botones a partes iguales
 * (Plataformas · Actividad · Enlaces · Compartir, solo iconos).
 */
export function ScoreboardPillRow({ children, className = "" }) {
  return <div className={`flex gap-3 [&>*]:flex-1 ${className}`}>{children}</div>;
}

// ---------------------------------------------------------------------------
// Panel compuesto: contenedor + barra (ratings + enlaces/compartir) + stats +
// `children`. Reproduce la tarjeta de DetailsClient; la usan tanto la ficha
// (DetailsClient) como el modal del dashboard.
// `children` se renderiza al final (p. ej. la fila de "plataformas disponibles").
// ---------------------------------------------------------------------------
// FICHA CON PORTADA VERTICAL (`.scoresOnly`): la barra solo lleva puntuaciones,
// pero el panel se estrecha según los bloques que tenga al lado (Actividad,
// Enlaces, Compartir). En vez de retirar Rotten Tomatoes y Metacritic, la fila
// de puntuaciones se ESCALA (`zoom`, que sí cambia su caja de maquetación)
// hasta caber en el ancho útil de la barra. Se mide a zoom 1 y se descuentan
// márgenes, huecos del flex y lo que ocupen otros ítems visibles.
function flexItems(el) {
  return [...el.children].flatMap((child) =>
    getComputedStyle(child).display === "contents" ? flexItems(child) : [child],
  );
}

function useFitScoresZoom(toolbarRef, enabled) {
  useLayoutEffect(() => {
    const toolbar = toolbarRef.current;
    if (!enabled || !toolbar) return undefined;
    let frame = 0;
    const fit = () => {
      frame = 0;
      const ratings = toolbar.querySelector("[data-scoreboard-ratings]");
      if (!ratings) return;
      ratings.style.zoom = "";
      // Por debajo de `sm` la barra es la de teléfono, con su propia escala.
      if (window.matchMedia("(max-width: 639.98px)").matches) return;
      const natural = ratings.getBoundingClientRect().width;
      const style = getComputedStyle(toolbar);
      const gap = parseFloat(style.columnGap) || 0;
      const items = flexItems(toolbar).filter((item) => {
        if (item === ratings) return true;
        const itemStyle = getComputedStyle(item);
        return itemStyle.position !== "absolute" && itemStyle.display !== "none";
      });
      let others = 0;
      for (const item of items) {
        if (item === ratings) continue;
        // Los botones por lo que ocupan: una caja `flex-1 min-w-0` puede medir 0.
        const controls = [...item.querySelectorAll("a, button")]
          .map((node) => node.getBoundingClientRect())
          .filter((rect) => rect.width > 0);
        others += controls.length
          ? Math.max(...controls.map((r) => r.right)) - Math.min(...controls.map((r) => r.left))
          : item.getBoundingClientRect().width;
      }
      const available =
        toolbar.clientWidth -
        (parseFloat(style.paddingLeft) || 0) -
        (parseFloat(style.paddingRight) || 0) -
        others -
        gap * Math.max(0, items.length - 1);
      const zoom = natural > 0 ? Math.min(1, available / natural) : 1;
      if (zoom < 1) ratings.style.zoom = String(Math.max(0.5, Math.floor(zoom * 1000) / 1000));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(fit);
    };
    fit();
    const resize = new ResizeObserver(schedule);
    resize.observe(toolbar);
    // Llegan puntuaciones (pendiente → real) o cambian los botones.
    const mutations = new MutationObserver(schedule);
    mutations.observe(toolbar, { childList: true, subtree: true, characterData: true });
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutations.disconnect();
      const ratings = toolbar.querySelector("[data-scoreboard-ratings]");
      if (ratings) ratings.style.zoom = "";
    };
  }, [toolbarRef, enabled]);
}

export default function DetailsScoreboardPanel({
  loading = false,
  tmdb = null,
  trakt = null,
  traktPublic = null,
  imdb = null,
  rt = null,
  mc = null,
  lb = null,
  stats = null,
  statItems = null,
  showFavoritedStat = true,
  // Las stats de Trakt aún no han llegado. El panel se pinta ya con su ALTO
  // DEFINITIVO (pie de estadísticas incluido) en vez de crecer al recibirlas y
  // empujar hacia abajo lo que tenga debajo. Es opcional: quien no la pase
  // conserva el comportamiento anterior.
  statsPending = false,
  // Contenido a la derecha de la fila de stats, solo en escritorio.
  statsTrailing = null,
  compactStatsTrailing = false,
  // Panel acortado (ficha normal con Enlaces y Compartir fuera): si el panel
  // es estrecho, las stats pierden su etiqueta (queda en el tooltip) antes de
  // partirse en dos líneas. Ver `.narrowStatsTrack` en el módulo CSS. Con
  // "few" (ficha de episodio, tres stats) no se quitan: pasan a dos columnas
  // o a una (`.narrowStatsTrackFew`).
  narrowStatLabels = false,
  // Puntuaciones algo mayores desde `xl` (ver DetailsRatingsBadges). Activo en
  // todos los marcadores; las mini-puntuaciones del destacado y de las tarjetas
  // del inicio usan DetailsRatingsBadges directamente y no lo llevan.
  roomyScores = true,
  externalLinks = null,
  externalLinksWikipedia = null,
  streamingProviders = null,
  onMoreLinks,
  onMorePlatforms,
  // Botón redondo de Actividad junto a «…» y Compartir (portada backdrop).
  onActivity,
  platformsMenuOnly = false,
  externalLinksMenuOnly = false,
  showExternalLinksLabel = false,
  share = null,
  // Modo de portada backdrop: el marcador comparte fila con las puntuaciones y
  // las estadísticas, así que "Compartir" va sin texto para no comerse el ancho.
  shareIconOnly = false,
  // Modo de portada backdrop: con los botones ya en icono, Rotten Tomatoes y
  // Metacritic se quedan junto a las otras puntuaciones mientras quepan, en
  // lugar de retirarse al bajar de 40rem (ver `.fitAllScores` en el módulo CSS).
  fitAllScores = false,
  // BARRA ESTRECHA (ficha de teléfono del drawer). Las insignias van en un
  // carril que se DESPLAZA en vez de empujar: por defecto el bloque es
  // `shrink-0`, igual que los botones de la derecha, así que en un panel
  // estrecho la fila crecía más que el panel y los botones se salían por el
  // borde. Aquí las insignias ceden el ancho y se recorren con el dedo, y los
  // botones quedan siempre completos.
  compactToolbar = false,
  // Disposición de TELÉFONO forzada, igual que la de una pantalla < 640px.
  // La usa la ficha de teléfono del drawer: en tablet la ventana supera `sm` y
  // todos los `sm:`/`md:` de este bloque se activaban aunque el panel sea
  // estrecho, con lo que puntuaciones, stats y botones se partían en dos filas.
  phoneLayout = false,
  // MÓVIL DE LA FICHA (< sm, DetailsClient): el marcador enseña SOLO las
  // puntuaciones y las stats de Trakt, centradas y repartidas a lo ancho como en
  // la imagen compartible. Plataformas y Compartir salen de la barra: la ficha
  // los pinta debajo como dos píldoras (ScoreboardPill + ActionShareButton
  // `variant="pill"`). Desde `sm` el marcador es el de siempre. Con
  // `phoneLayout` (ficha de teléfono del drawer) se aplica a cualquier ancho de
  // ventana: el panel marca `data-phone-scoreboard` y la variante `phone-sb:`
  // (globals.css) activa ahí lo mismo que `max-sm:` en un teléfono.
  mobileScoresOnly = false,
  // Puntuaciones del marcador de teléfono (ver DetailsRatingsBadges).
  phoneScores = null,
  phoneAddSlotAt = null,
  toolbarActions = null,
  className = "",
  children = null,
}) {
  // Una puntuación PENDIENTE (objeto presente pero aún sin valor) no pinta
  // nada: su badge se omite más abajo. Contarla como contenido hacía que, al
  // recargar la ficha, se dibujara la CÁSCARA del panel —cristal, sombra y
  // separadores— completamente vacía hasta que llegaban los datos. Aquí solo
  // cuenta lo que de verdad se va a ver.
  const hasVisibleScore = (score) =>
    !!score && !(score.pending === true && score.value == null);
  const hasRatings = [tmdb, trakt, traktPublic, imdb, rt, mc, lb].some(
    hasVisibleScore,
  );
  const hasPendingRatings = [tmdb, trakt, traktPublic, imdb, rt, mc, lb].some(Boolean);
  const hasStats = Object.values(stats || {}).some(
    (v) => typeof v === "number",
  );
  const hasCustomStats = Array.isArray(statItems) && statItems.some(
    (item) => item?.label && item?.value != null,
  );
  // Con `mobileScoresOnly` la barra móvil solo lleva puntuaciones: se monta en
  // cuanto hay alguna, aunque esté pendiente (reserva su hueco invisible, ver
  // DetailsRatingsBadges), y sin ninguna no se pinta una franja vacía.
  const hasMobileScores = [tmdb, trakt, traktPublic, imdb].some(Boolean);
  const hasExternalLinks =
    Array.isArray(externalLinks) && externalLinks.length > 0;
  const hasStreamingProviders =
    Array.isArray(streamingProviders) && streamingProviders.length > 0;
  // Sin botones en la barra de escritorio (ficha con portada vertical: Enlaces
  // y Compartir van en bloques aparte) las puntuaciones tienen toda la línea
  // para ellas: RT y Metacritic no se retiran, la fila se escala para caber
  // (ver `useFitScoresZoom` y `.scoresOnly` en el módulo CSS).
  const hasDesktopToolbarActions =
    hasExternalLinks ||
    hasStreamingProviders ||
    (typeof onMorePlatforms === "function" && platformsMenuOnly) ||
    typeof onActivity === "function" ||
    !!toolbarActions;
  // Si el panel se pinta igualmente (hay stats o se esperan), las puntuaciones
  // PENDIENTES también montan la barra: su hueco invisible reserva el alto. Sin
  // ella, al abrir un título aún sin ninguna nota el marcador nacía con solo la
  // fila de stats (~58px) y los bloques de al lado (DetailModal), que toman su
  // alto, salían aplastados hasta que llegaba la primera.
  const reservePendingRatings =
    hasPendingRatings && (hasStats || hasCustomStats || statsPending);
  const hasToolbar =
    hasRatings ||
    reservePendingRatings ||
    hasExternalLinks ||
    hasStreamingProviders ||
    typeof onMorePlatforms === "function" ||
    !!share ||
    !!toolbarActions;

  const toolbarRef = useRef(null);
  useFitScoresZoom(
    toolbarRef,
    !hasDesktopToolbarActions && !fitAllScores && !phoneLayout && !compactToolbar && hasToolbar,
  );

  // `statsPending` cuenta como contenido: si no, el panel entero no se montaría
  // hasta que llegasen las stats y aparecería de golpe, que es justo el salto
  // que se quiere evitar.
  if (!hasToolbar && !hasStats && !hasCustomStats && !statsPending && !statsTrailing && !children) return null;

  return (
    <div
      className={`sv-score-panel w-full rounded-2xl ${LIQUID_GLASS_SURFACE} ${styles.panel} ${fitAllScores ? styles.fitAllScores : ""} ${hasDesktopToolbarActions ? "" : styles.scoresOnly} ${className}`}
      data-phone-scoreboard={mobileScoresOnly && phoneLayout ? "" : undefined}
    >
      {/* Refracción, reflejo especular y luz difusa compartidos con InfoTabs.
          `contents`: la maquetación es la de siempre; en la ficha móvil con la
          fila de stats plegable se apagan y las lleva la placa de abajo. */}
      <div className="sv-score-panel-optics contents">
        <LiquidGlassOpticalLayers />
      </div>
      {/* PLACA del cristal en la ficha móvil (solo con `.sv-stats-unfold`, ver
          globals.css y details/MobileDetailsHero): desenfoque, tinte, capas
          ópticas y sombra en UNA pieza, cuya altura real crece y encoge con la
          fila de stats. Fuera de ella, `display: none`. Lleva su propio
          `backdrop-filter` y su ámbito: la capa compartida de la app no la
          cuenta. */}
      <div
        aria-hidden="true"
        data-sv-glass-scope=""
        className={`sv-score-plate pointer-events-none absolute inset-0 isolate overflow-hidden rounded-[inherit] ${LIQUID_GLASS_BAR}`}
      >
        <LiquidGlassOpticalLayers />
      </div>

      {hasToolbar && (
        <div
          ref={toolbarRef}
          data-scoreboard-toolbar=""
          className={
            mobileScoresOnly
              ? `relative z-10 py-3 flex items-center gap-2.5 overflow-x-clip overscroll-x-none [touch-action:pan-y]
      px-[calc(0.75rem+env(safe-area-inset-left))]
      ${phoneLayout ? "" : "sm:pl-[calc(1.5rem+env(safe-area-inset-left))] sm:pr-[calc(1.25rem+env(safe-area-inset-right))] sm:gap-4 sm:overflow-visible"}
      ${hasMobileScores ? "" : "phone-sb:hidden"}`
              : phoneLayout
              ? "relative z-10 py-3 pl-[calc(1.25rem+env(safe-area-inset-left))] pr-[calc(0.75rem+env(safe-area-inset-right))] flex items-center gap-2.5 overflow-x-clip overscroll-x-none [touch-action:pan-y]"
              : `
      relative z-10
      py-3
      pl-[calc(1.25rem+env(safe-area-inset-left))]
      pr-[calc(0.75rem+env(safe-area-inset-right))]
      sm:pl-[calc(1.5rem+env(safe-area-inset-left))]
      sm:pr-[calc(1.25rem+env(safe-area-inset-right))]
      flex items-center gap-2.5 sm:gap-4
      overflow-x-clip sm:overflow-visible overscroll-x-none [touch-action:pan-y]
    `
          }
          // SOLO en horizontal (`overscroll-x-none`, no `overscroll-none`). Con
          // `overflow: hidden` esta fila es un contenedor de scroll, y bloquear
          // el encadenamiento en los DOS ejes impedía que un arrastre vertical
          // sobre las puntuaciones llegara al scroll del panel: era la única
          // zona de la ficha de teléfono donde no se podía desplazar con el
          // dedo. Lo que había que evitar era el rebote lateral.
          style={compactToolbar ? { overflow: "hidden" } : undefined}
        >
          {/* `contents` deja la barra ancha EXACTAMENTE como estaba: el
              envoltorio desaparece de la maquetación. */}
          {/* `contents` deja la barra ancha EXACTAMENTE como estaba. */}
          {/* Teléfono: las puntuaciones parten de su ancho natural
              (`flex-initial`) y solo ceden —pasando a otra línea— si de verdad
              no caben. Con `flex-1` se repartían el ancho a partes iguales con
              el separador, que también es `flex-1`, y con la mitad de la barra
              la tercera puntuación bajaba de fila aunque hubiera sitio. */}
          <div
            className={
              compactToolbar
                ? phoneLayout
                  ? "min-w-0 flex-initial"
                  : "min-w-0 flex-1"
                : "contents"
            }
          >
            <DetailsRatingsBadges
              loading={loading}
              tmdb={tmdb}
              trakt={trakt}
              traktPublic={traktPublic}
              imdb={imdb}
              rt={rt}
              mc={mc}
              lb={lb}
              compact={compactToolbar}
              phone={phoneLayout}
              spread={mobileScoresOnly}
              roomy={roomyScores}
              phoneScores={phoneScores}
              phoneAddSlotAt={phoneAddSlotAt}
            />
          </div>

          {/* En `mobileScoresOnly` las acciones solo existen desde `sm`; en
              móvil la ficha las pinta como píldoras bajo el marcador. */}
          <div className={mobileScoresOnly ? "contents phone-sb:hidden" : "contents"}>
          <DetailsToolbarActions
            externalLinks={externalLinks}
            wikipedia={externalLinksWikipedia}
            streamingProviders={streamingProviders}
            onMoreLinks={onMoreLinks}
            onMorePlatforms={onMorePlatforms}
            onActivity={onActivity}
            platformsMenuOnly={platformsMenuOnly}
            externalLinksMenuOnly={externalLinksMenuOnly}
            showExternalLinksLabel={showExternalLinksLabel}
            share={share}
            shareIconOnly={shareIconOnly}
            toolbarActions={toolbarActions}
            compactToolbar={compactToolbar}
            phone={phoneLayout}
          />
          </div>
        </div>
      )}

      <DetailsStatsRow
        stats={stats}
        statItems={statItems}
        showFavoritedStat={showFavoritedStat}
        pending={statsPending}
        phone={phoneLayout}
        trailing={statsTrailing}
        compactTrailing={compactStatsTrailing}
        narrowLabels={narrowStatLabels}
        spread={mobileScoresOnly}
      />

      {children}
    </div>
  );
}
