// src/components/details/DetailHeaderBits.jsx
"use client";

import { canonicalDetailsHref } from "@/lib/navigation/embeddedDetails";
import OptimizedImage from "@/components/ui/OptimizedImage";
import { useCallback, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Star, Share2, Check } from "lucide-react";
import { isAndroidApp, shareFromApp } from "@/lib/android/appBridge";
import { useDetailsStaticMotion } from "@/components/details/AnimatedSection";
import { useIsHistoryNavigation } from "@/lib/hooks/useIsHistoryNavigation";
import DetailsShareSheet, { prefetchShare } from "@/components/details/DetailsShareSheet";
import LiquidGlassOpticalLayers from "@/components/ui/LiquidGlassOpticalLayers";
import {
  LIQUID_GLASS_SURFACE,
  LIQUID_GLASS_SURFACE_CARD,
  LIQUID_GLASS_ELEVATION,
} from "@/lib/ui/liquidGlass";
import { useLanguage } from "@/lib/language/LanguageProvider";
import { tr } from "@/lib/language/activeLanguage";

export function CompactBadge({
  logo,
  label,
  value,
  sub,
  suffix,
  href,
  onClick,
  className = "",
  hideSubOnMobile = false,
  logoClassName = "",
  logoWrapClassName = "w-6",
  animateOnMount = true,
  disableHoverLift = false,
  tooltip,
  // Fuerza los tamaños de teléfono aunque la ventana sea ancha (ficha de
  // teléfono del drawer): los `sm:` de abajo miran el viewport, no el panel.
  phone = false,
  // Tamaño GRANDE en móvil (< sm): el marcador de la ficha con las puntuaciones
  // repartidas a todo el ancho (`mobileScoresOnly`). Logo, cifra y votos crecen
  // para llenar la barra, escalados con `--sb-u`, que la fila calcula según el
  // ancho del panel para que nunca se salgan (ver `.spreadScores` en el módulo
  // CSS del marcador). Desde `sm` no cambia nada.
  large = false,
  // Tamaño HOLGADO en escritorio (los marcadores de ficha, vista rápida y
  // episodio): desde `xl` cifra, votos y logo suben un punto (a 1024 px, sin fila de
  // estadísticas, IMDb ya no cabía).
  roomy = false,
}) {
  const { t } = useLanguage();
  const MotionComp = href ? motion.a : onClick ? motion.button : motion.div;
  const isInteractive = !!(href || onClick);
  const prefersReducedMotion = useReducedMotion();
  const isStaticDetails = useDetailsStaticMotion();
  // Al volver atrás/adelante, la página se pinta estática: sin entrada.
  const isBackNav = useIsHistoryNavigation();
  const shouldAnimateOnMount =
    animateOnMount && !prefersReducedMotion && !isStaticDetails && !isBackNav;

  const titleText =
    tooltip ||
    (sub
      ? `${label || ""} ${value ?? ""} ${suffix || ""} · ${sub}`.trim()
      : undefined);

  return (
    <MotionComp
      href={href}
      onClick={onClick}
      target={href ? "_blank" : undefined}
      rel={href ? "noopener noreferrer" : undefined}
      type={onClick && !href ? "button" : undefined}
      draggable={false}
      onDragStart={(event) => event.preventDefault()}
      initial={shouldAnimateOnMount ? { opacity: 0, y: 6, scale: 0.99 } : false}
      animate={
        shouldAnimateOnMount ? { opacity: 1, y: 0, scale: 1 } : undefined
      }
      whileHover={isInteractive && !disableHoverLift ? { y: -1 } : undefined}
      transition={
        shouldAnimateOnMount
          ? { duration: 0.32, ease: [0.22, 1, 0.36, 1] }
          : undefined
      }
      className={`
        relative flex items-center gap-2.5 group group/badge select-none min-w-0 ${large ? "phone-sb:min-h-[calc(48*var(--sb-u,1px))] phone-sb:gap-[calc(12*var(--sb-u,1px))]" : ""}
        ${isInteractive ? "cursor-pointer" : ""}
        ${className}
      `}
      aria-label={titleText}
    >
      <span
        className={`grid h-6 shrink-0 place-items-center ${phone ? "" : roomy ? "lg:h-7 lg:min-w-7 xl:h-8 xl:min-w-8" : "lg:h-7 lg:min-w-7"} ${large ? "phone-sb:h-[calc(32*var(--sb-u,1px))] phone-sb:min-w-[calc(36*var(--sb-u,1px))]" : ""} ${logoWrapClassName}`}
      >
        <OptimizedImage
          src={logo}
          alt={label || t("Provider")}
          draggable="false"
          className={`
            max-h-5 max-w-6 w-auto object-contain drop-shadow-sm transition-transform duration-300 group-hover:scale-110
            ${phone ? "" : roomy ? "lg:max-h-6 lg:max-w-7 xl:max-h-7 xl:max-w-8" : "lg:max-h-6 lg:max-w-7"}
            ${large ? "phone-sb:max-h-[calc(28*var(--sb-u,1px))] phone-sb:max-w-[calc(38*var(--sb-u,1px))]" : ""}
            ${logoClassName}
          `}
        />
      </span>

      {/* Marcador de teléfono (`large`): la cifra heredaba una caja de línea de
          ~1,55em con el aire arriba, y la tinta de cifra + votos quedaba ~4 px por
          debajo del centro del logo y de la barra. Se recorta la cifra a su tinta
          (`text-box` cap/alphabetic) y el hueco hasta los votos se fija a mano
          (mismo espacio visual que antes); la altura de la insignia se conserva
          con su `min-h`. Con `hideSubOnMobile` (detalle de listas y colecciones,
          sin recuento de votos) no hay nada debajo: se quitan ese relleno y el
          margen de la fila vacía para que la cifra quede centrada con el logo. Los votos no se recortan: `truncate` cortaría la coma. */}
      <div className={`flex flex-col justify-center leading-none min-w-0 ${large && !hideSubOnMobile ? "phone-sb:pt-[calc(1.5*var(--sb-u,1px))]" : ""}`}>
        <div className="flex items-baseline gap-1 min-w-0">
          <span className={`${phone ? "text-lg" : roomy ? "text-lg sm:text-xl xl:text-[22px]" : "text-lg sm:text-xl"} ${large ? "phone-sb:text-[length:calc(22*var(--sb-u,1px))] phone-sb:leading-none phone-sb:[text-box:trim-both_cap_alphabetic]" : ""} font-black text-white/85 group-hover:text-white tracking-tight drop-shadow-sm transition-colors`}>
            {value != null ? value : "-"}
          </span>

          {suffix && (
            <span className={`text-[10px] ${roomy && !phone ? "xl:text-xs" : ""} font-bold text-white/55 mb-0.5 shrink-0 transition-colors group-hover:text-white/70`}>
              {suffix}
            </span>
          )}
        </div>

        <div className={`flex items-center gap-1 mt-0.5 min-w-0 ${large ? (hideSubOnMobile ? "phone-sb:mt-0" : "phone-sb:mt-[calc(11*var(--sb-u,1px))]") : ""}`}>
          {label && (
            <span className="text-[9px] font-bold text-white/45 uppercase tracking-widest bg-white/5 px-1 rounded-sm shrink-0">
              {label}
            </span>
          )}

          {sub && (
            <span
              className={`
                ${phone ? "text-[11px]" : roomy ? "text-[11px] sm:text-xs xl:text-[13px]" : "text-[11px] sm:text-xs"} ${large ? "phone-sb:text-[length:calc(12*var(--sb-u,1px))]" : ""} font-bold text-white/65 group-hover:text-white/80 transition-colors tracking-wide
                truncate
                ${hideSubOnMobile ? (phone ? "hidden" : "hidden sm:inline") : ""}
              `}
            >
              {sub}
            </span>
          )}
        </div>
      </div>

      {titleText && (
        <div className="pointer-events-none absolute top-full mt-2 left-1/2 z-[100] -translate-x-1/2 scale-95 whitespace-nowrap rounded-lg border border-white/10 bg-black/90 px-2.5 py-1 text-[10px] font-bold text-white opacity-0 shadow-xl transition-all duration-200 ease-out group-hover/badge:scale-100 group-hover/badge:opacity-100 group-hover/badge:delay-[2000ms]">
          {titleText}
        </div>
      )}
    </MotionComp>
  );
}

export function ExternalLinkButton({
  icon,
  href,
  title = tr("Enlace externo"),
  onClick,
  size,
  iconSize,
  iconClassName = "",
  className = "",
  loading = false,
  fallbackHref = null,
}) {
  useLanguage();
  const isStaticDetails = useDetailsStaticMotion();
  const finalHref = href || fallbackHref || null;
  const disabled = !finalHref && !loading;
  const isLetterboxdIcon = icon?.includes("logo-Letterboxd");

  return (
    <motion.button
      type="button"
      disabled={disabled}
      initial={isStaticDetails ? false : { opacity: 0, y: 8, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!finalHref) return;
        if (onClick) return onClick(e);
        window.open(finalHref, "_blank", "noopener,noreferrer");
      }}
      aria-label={title}
      className={[
        "group/extlink relative flex-shrink-0 transition-transform transform hover:scale-110 hover:brightness-110 hover:z-10",
        disabled ? "opacity-0 pointer-events-none" : "",
        className,
      ].join(" ")}
      style={size ? { width: size, height: size } : undefined}
    >
      <OptimizedImage
        src={icon}
        alt=""
        style={
          iconSize
            ? typeof iconSize === "object"
              ? iconSize
              : { width: iconSize, height: iconSize }
            : undefined
        }
        className={`w-7 h-7 lg:w-8 lg:h-8 rounded-xl shadow-lg object-contain ${isLetterboxdIcon ? "scale-[1.2]" : ""} ${iconClassName}`}
        draggable="false"
      />

      {loading && (
        <span className="absolute inset-0 grid place-items-center">
          <span className="w-5 h-5 rounded-full border-2 border-white/20 border-t-white/70 animate-spin" />
        </span>
      )}

      <div className="pointer-events-none absolute top-full mt-2 left-1/2 z-[100] -translate-x-1/2 scale-95 whitespace-nowrap rounded-lg border border-white/10 bg-black/90 px-2.5 py-1 text-[10px] font-bold text-white opacity-0 shadow-xl transition-all duration-200 ease-out group-hover/extlink:scale-100 group-hover/extlink:opacity-100 group-hover/extlink:delay-[2000ms]">
        {title}
      </div>
    </motion.button>
  );
}

export function MiniStat({ icon: Icon, value, tooltip }) {
  const isStaticDetails = useDetailsStaticMotion();
  return (
    <motion.div
      initial={isStaticDetails ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="relative flex items-center gap-1.5 group group/ministat shrink-0 text-zinc-400 transition-colors"
      aria-label={tooltip}
    >
      <Icon className="w-3.5 h-3.5 text-zinc-500 transition-colors group-hover/ministat:text-zinc-300" />
      <span className="text-xs font-semibold text-zinc-300 font-mono leading-none tracking-tight transition-colors group-hover/ministat:text-zinc-100 [text-box:trim-both_cap_alphabetic]">
        {value}
      </span>
      {tooltip && (
        <div className="pointer-events-none absolute top-full mt-2 left-1/2 z-[100] -translate-x-1/2 scale-95 whitespace-nowrap rounded-lg border border-white/10 bg-black/90 px-2.5 py-1 text-[10px] font-bold text-white opacity-0 shadow-xl transition-all duration-200 ease-out group-hover/ministat:scale-100 group-hover/ministat:opacity-100 group-hover/ministat:delay-[2000ms]">
          {tooltip}
        </div>
      )}
    </motion.div>
  );
}

export function UnifiedRateButton({
  rating,
  loading,
  onRate,
  connected,
  onConnect,
}) {
  const { t } = useLanguage();
  const isStaticDetails = useDetailsStaticMotion();
  if (!connected) {
    return (
      <motion.button
        onClick={onConnect}
        initial={isStaticDetails ? false : { opacity: 0, y: 8, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="flex items-center gap-2 px-3 h-9 rounded-full bg-white/5 border border-white/10 hover:bg-white/10 transition-colors"
        title={t("Conectar para puntuar")}
      >
        <Star className="w-4 h-4 text-zinc-500" />
        <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider">
          {t("Rate")}
        </span>
      </motion.button>
    );
  }

  const hasRating = rating && rating > 0;

  return (
    <motion.div
      initial={isStaticDetails ? false : { opacity: 0, y: 8, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className={`
      relative group flex items-center justify-center gap-2 px-3 h-9 rounded-full transition-all border cursor-pointer
      ${
        hasRating
          ? "bg-yellow-500/10 border-yellow-500/50 shadow-[0_0_15px_rgba(234,179,8,0.15)]"
          : "bg-white/5 border-white/10 hover:border-white/30 hover:bg-white/10"
      }
    `}
    >
      {loading ? (
        <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
      ) : (
        <>
          <Star
            className={`w-4 h-4 transition-colors ${hasRating ? "fill-yellow-500 text-yellow-500" : "text-zinc-400 group-hover:text-white"}`}
          />
          <span
            className={`text-sm font-black tracking-tight ${hasRating ? "text-yellow-500" : "text-zinc-400 group-hover:text-white"}`}
          >
            {hasRating ? rating : t("RATE")}
          </span>
        </>
      )}

      {!loading && (
        <select
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer appearance-none"
          value={rating || ""}
          onChange={(e) => {
            const val = e.target.value === "" ? null : Number(e.target.value);
            onRate(val);
          }}
          title={t("Tu Puntuación (TMDb + Trakt)")}
        >
          <option value="">{t("Borrar nota")}</option>
          <option disabled>──────────</option>
          {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((val) => (
            <option key={val} value={val}>
              {val}
            </option>
          ))}
        </select>
      )}
    </motion.div>
  );
}

// `iconOnly`: se queda en el botón cuadrado de 40px A TODOS LOS ANCHOS, sin
// crecer con la etiqueta a partir de `sm`. Lo usa el modo de portada backdrop de
// la ficha, donde el marcador comparte fila con las puntuaciones y las
// estadísticas y "Compartir" escrito se llevaba un trozo de ancho que allí hace
// falta. El texto no se pierde: pasa al tooltip y al `aria-label`, que ya
// existían para la versión móvil.
//
// `card`: payload de la imagen compartible (ver lib/details/shareCard). Con él,
// el botón abre la hoja de compartir —imagen de la ficha + enlace, estilo
// Spotify— en vez de mandar directamente el enlace. Se toma una FOTO del
// payload al pulsar: si una puntuación termina de cargar con la hoja abierta,
// la imagen que se está viendo no se regenera por debajo.
// `story`: datos del vídeo compartible (ver lib/details/shareStory); con él la
// hoja ofrece también el vídeo. Se fotografía igual que `card`.
//
// `variant="pill"`: la píldora que la ficha móvil pinta bajo el marcador (ver
// SCOREBOARD_PILL_CLASS); con `iconOnly`, solo el icono, como el resto de su
// fila (ScoreboardPillRow). Es un <button> normal, sin Framer: su
// entrada la pone el revelado del marcador sobre el propio botón, y una
// transformación de Framer encima se pelearía con ella.
/**
 * Lógica de COMPARTIR sin el botón: con `card`, abre la hoja de compartir
 * (imagen y vídeo); sin él, manda el enlace (selector del sistema o
 * portapapeles). La usan ActionShareButton y el botón de acción de las listas
 * (ListDetailsActionRow), que pinta su propio LiquidButton.
 *
 * Devuelve `{ handleShare, sheet, copied, buttonRef, warmProps }`: `sheet` se
 * monta junto al botón y `warmProps` se esparce en él para que la imagen
 * empiece a generarse al acercarse (ratón encima, foco, primer toque) y no
 * después del clic. Al cerrar la hoja el foco vuelve al botón (`buttonRef`) o, si no se
 * enganchó, al elemento que tenía el foco al abrirla.
 */
export function useShareAction({ title, text, url, card = null, story = null, kind = "details" }) {
  const { lang } = useLanguage();
  const [copied, setCopied] = useState(false);
  const [sheetCard, setSheetCard] = useState(null);
  const [sheetStory, setSheetStory] = useState(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const buttonRef = useRef(null);
  const openerRef = useRef(null);

  const resolveUrl = useCallback(
    () =>
      url ||
      (typeof window !== "undefined"
        ? canonicalDetailsHref(window.location.href, window.location.origin).href
        : ""),
    [url],
  );

  // Una vez por imagen: la hoja reutiliza esa misma petición (`prefetchShare`).
  const warmedRef = useRef("");
  const warm = useCallback(() => {
    if (!card) return;
    const key = JSON.stringify([kind, card, story]);
    if (warmedRef.current === key) return;
    warmedRef.current = key;
    prefetchShare({ kind, card, story });
  }, [card, story, kind, lang]);
  const warmProps = card ? { onPointerEnter: warm, onFocus: warm, onTouchStart: warm } : null;

  const closeSheet = useCallback(() => {
    setSheetOpen(false);
    (buttonRef.current || openerRef.current)?.focus?.({ preventScroll: true });
  }, []);

  const handleShare = async () => {
    if (card) {
      openerRef.current = typeof document !== "undefined" ? document.activeElement : null;
      setSheetCard(card);
      setSheetStory(story);
      setSheetOpen(true);
      return;
    }

    const finalUrl = resolveUrl();
    if (!finalUrl) return;

    // Dentro de la app de Android no existe navigator.share: el WebView no
    // implementa la Web Share API, así que sin esto compartir se quedaba en
    // copiar el enlace. El puente abre el selector del sistema, que es lo que
    // espera cualquiera desde una app.
    if (isAndroidApp()) {
      shareFromApp(text || title, finalUrl);
      return;
    }

    if (navigator.share) {
      try {
        await navigator.share({ title, text, url: finalUrl });
        return;
      } catch {}
    }

    try {
      await navigator.clipboard.writeText(finalUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Error al copiar", err);
    }
  };

  const sheet = sheetCard ? (
    <DetailsShareSheet
      open={sheetOpen}
      onClose={closeSheet}
      card={sheetCard}
      story={sheetStory}
      kind={kind}
      title={title}
      text={text}
      getUrl={resolveUrl}
    />
  ) : null;

  // `open`: la hoja está abierta (botones que se marcan activos mientras tanto).
  return { handleShare, sheet, copied, buttonRef, warmProps, open: sheetOpen };
}

// Bloque de acción de escritorio a la derecha del marcador (ficha normal):
// mismo cristal que el panel, alto completo del marcador (`self-stretch`),
// icono grande encima y etiqueta debajo. Por debajo de `xl` los dos bloques
// se apilan en una columna (medio alto cada uno, icono y etiqueta en fila)
// para dejar ancho al marcador.
const SCOREBOARD_TILE_BASE = `${LIQUID_GLASS_SURFACE} sv-score-tile group/tile relative flex w-36 min-h-0 flex-1 flex-row items-center justify-center gap-2 rounded-2xl text-sm font-bold text-white/80 [-webkit-tap-highlight-color:transparent] transition-[color,scale] duration-300 hover:text-white active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/40`;
// Cuándo pasan a ser bloques altos uno al lado del otro: la ficha decide por la
// ventana (`xl`); el panel de DetailModal, que se estrecha arrastrando, por el
// ancho de su fila (contenedor `@container/sbrow`, 56rem).
const SCOREBOARD_TILE_WIDE = {
  viewport: "xl:w-[6.5rem] xl:flex-none xl:flex-col",
  container: "@4xl/sbrow:w-[6.5rem] @4xl/sbrow:flex-none @4xl/sbrow:flex-col",
};
const SCOREBOARD_TILE_ICON_WIDE = {
  viewport: "xl:h-6 xl:w-6",
  container: "@4xl/sbrow:h-6 @4xl/sbrow:w-6",
};
export const SCOREBOARD_TILE_CLASS = `${SCOREBOARD_TILE_BASE} ${SCOREBOARD_TILE_WIDE.viewport}`;

export function ScoreboardTile({ icon: Icon, label, onClick, wideBy = "viewport", className = "", ...props }) {
  return (
    <button type="button" onClick={onClick} className={`${SCOREBOARD_TILE_BASE} ${SCOREBOARD_TILE_WIDE[wideBy]} ${className}`} {...props}>
      <LiquidGlassOpticalLayers />
      <Icon aria-hidden="true" className={`sv-score-tile-icon relative z-10 h-5 w-5 shrink-0 transition-transform duration-300 group-hover/tile:scale-110 ${SCOREBOARD_TILE_ICON_WIDE[wideBy]}`} />
      <span className="sv-score-tile-label relative z-10">{label}</span>
    </button>
  );
}

// Botón redondo de cristal con la receta de los botones de acción de la ficha
// (`LiquidButton liquidGlass` → `.sv-lg-btn` de globals.css): mismo cristal,
// elevación, reflejo, brillo y hundimiento al pulsar. Lo usan Actividad,
// Enlaces y Compartir dentro del marcador con portada backdrop, para que no
// sean círculos planos distintos de la fila de acciones de encima.
export const GLASS_ICON_BUTTON_CLASS = `${LIQUID_GLASS_SURFACE_CARD} ${LIQUID_GLASS_ELEVATION} sv-lg-btn flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-zinc-100 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/40`;

export function GlassIconLayers() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-full">
      <LiquidGlassOpticalLayers />
      <span className="sv-lg-tint" />
      <span className="sv-lg-sheen" />
      <span className="sv-lg-spec" />
      <span className="sv-lg-press" />
    </div>
  );
}

export function ActionShareButton({ title, text, url, card = null, story = null, kind = "details", iconOnly = false, animateEntrance = true, variant = "default", tileWideBy = "viewport", className = "" }) {
  const { t } = useLanguage();
  const { handleShare, sheet, copied, buttonRef, warmProps } = useShareAction({ title, text, url, card, story, kind });
  const prefersReducedMotion = useReducedMotion();
  const isStaticDetails = useDetailsStaticMotion();

  if (variant === "tile") {
    return (
      <>
        <button
          ref={buttonRef}
          type="button"
          onClick={handleShare}
          {...warmProps}
          aria-haspopup={card ? "dialog" : undefined}
          aria-label={copied ? t("¡Enlace copiado!") : t("Compartir")}
          className={`${SCOREBOARD_TILE_BASE} ${SCOREBOARD_TILE_WIDE[tileWideBy]} ${className}`}
        >
          <LiquidGlassOpticalLayers />
          {copied ? (
            <Check aria-hidden="true" className={`sv-score-tile-icon relative z-10 h-5 w-5 shrink-0 ${SCOREBOARD_TILE_ICON_WIDE[tileWideBy]}`} />
          ) : (
            <Share2 aria-hidden="true" className={`sv-score-tile-icon relative z-10 h-5 w-5 shrink-0 transition-transform duration-300 group-hover/tile:scale-110 ${SCOREBOARD_TILE_ICON_WIDE[tileWideBy]}`} />
          )}
          <span className="sv-score-tile-label relative z-10">{copied ? t("Copiado") : t("Compartir")}</span>
        </button>
        {sheet}
      </>
    );
  }

  if (variant === "glass") {
    return (
      <>
        <button
          ref={buttonRef}
          type="button"
          onClick={handleShare}
          {...warmProps}
          aria-haspopup={card ? "dialog" : undefined}
          aria-label={copied ? t("¡Enlace copiado!") : t("Compartir")}
          title={copied ? t("Copiado") : t("Compartir")}
          className={`sv-optical ${GLASS_ICON_BUTTON_CLASS} ${className}`}
        >
          <GlassIconLayers />
          {copied ? (
            <Check aria-hidden="true" className="relative z-10 h-[22px] w-[22px] shrink-0" />
          ) : (
            <Share2 aria-hidden="true" className="relative z-10 h-[22px] w-[22px] shrink-0" />
          )}
        </button>
        {sheet}
      </>
    );
  }

  if (variant === "pill") {
    return (
      <>
        <button
          ref={buttonRef}
          type="button"
          onClick={handleShare}
          {...warmProps}
          aria-haspopup={card ? "dialog" : undefined}
          aria-label={copied ? t("¡Enlace copiado!") : t("Compartir")}
          title={iconOnly ? (copied ? t("Copiado") : t("Compartir")) : undefined}
          className={`${SCOREBOARD_PILL_CLASS} ${iconOnly ? "sv-optical !px-0" : ""} ${className}`}
        >
          <LiquidGlassOpticalLayers />
          {copied ? (
            <Check aria-hidden="true" className="relative z-10 h-5 w-5 shrink-0" />
          ) : (
            <Share2 aria-hidden="true" className="relative z-10 h-5 w-5 shrink-0" />
          )}
          {iconOnly ? null : <span className="relative z-10">{copied ? t("Copiado") : t("Compartir")}</span>}
        </button>
        {sheet}
      </>
    );
  }

  return (
    <>
      <motion.button
        ref={buttonRef}
        type="button"
        onClick={handleShare}
        {...warmProps}
        aria-haspopup={card ? "dialog" : undefined}
        // `w-auto` no se puede interpolar con CSS. Al alternar entre el modo
        // compacto y el que muestra etiqueta, Framer mide ambos tamaños y anima
        // la diferencia en los dos sentidos.
        layout={prefersReducedMotion ? false : "size"}
        initial={
          animateEntrance && !isStaticDetails ? { opacity: 0, y: 8, scale: 0.98 } : false
        }
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{
          duration: 0.3,
          ease: [0.22, 1, 0.36, 1],
          layout: prefersReducedMotion
            ? { duration: 0 }
            : { duration: 0.3, ease: [0.22, 1, 0.36, 1] },
        }}
        className={[
          `sv-optical group/share relative isolate inline-grid h-10 w-10 transform-gpu place-items-center overflow-hidden ${
            iconOnly ? "rounded-full text-zinc-200" : "rounded-xl"
          } bg-black/[0.04] bg-gradient-to-br from-white/10 via-transparent to-black/10 shadow-none backdrop-blur-[6px] transition-all duration-300 hover:bg-white/[0.08] hover:text-white hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/30`,
          iconOnly
            ? ""
            : "sm:inline-flex sm:h-auto sm:w-auto sm:items-center sm:justify-center sm:gap-2 sm:px-3 sm:py-2",
        ].join(" ")}
        aria-label={copied ? t("¡Enlace copiado!") : t("Compartir")}
      >
        <div
          className="absolute inset-0 rounded-[inherit] bg-gradient-to-br from-white/10 via-transparent to-white/[0.02] pointer-events-none overflow-hidden"
          style={{ WebkitMaskImage: "-webkit-radial-gradient(white, black)" }}
        />
        {copied ? (
          <Check className="relative z-10 block h-4 w-4 shrink-0 transition-transform group-hover/share:scale-110" />
        ) : (
          <Share2 className="relative z-10 block h-4 w-4 shrink-0 transition-transform group-hover/share:scale-110" />
        )}
        {!iconOnly && (
          <span className="relative z-10 hidden sm:block text-sm font-medium">
            {copied ? t("Copiado") : t("Compartir")}
          </span>
        )}
        {/* Con etiqueta visible el tooltip sobra a partir de `sm`; en la variante
            de solo icono es lo único que nombra el botón, así que se queda. */}
        <div
          className={`pointer-events-none absolute top-full mt-2 left-1/2 z-[100] -translate-x-1/2 scale-95 whitespace-nowrap rounded-lg border border-white/10 bg-black/90 px-2.5 py-1 text-[10px] font-bold text-white opacity-0 shadow-xl transition-all duration-200 ease-out group-hover/share:scale-100 group-hover/share:opacity-100 group-hover/share:delay-[2000ms]${
            iconOnly ? "" : " sm:hidden"
          }`}
        >
          {copied ? t("¡Enlace copiado!") : t("Compartir")}
        </div>
      </motion.button>
      {sheet}
    </>
  );
}

// PÍLDORA "bocadillo" de la ficha móvil, bajo el marcador: media línea, icono +
// título y el MISMO cristal que el marcador (LIQUID_GLASS_SURFACE, con las capas
// ópticas como primer hijo), solo que en `rounded-full`. La comparten
// Plataformas (ScoreboardPill) y Compartir (ActionShareButton variant="pill").
// En pantallas muy estrechas (< 340px) aprietan relleno, hueco y texto para que
// el título no se recorte.
export const SCOREBOARD_PILL_CLASS = `${LIQUID_GLASS_SURFACE} flex h-12 w-full min-w-0 items-center justify-center gap-2.5 rounded-full px-4 text-sm font-bold max-[340px]:gap-1.5 max-[340px]:px-2.5 max-[340px]:text-[13px] text-white/90 [-webkit-tap-highlight-color:transparent] transition-[color,scale] duration-300 hover:text-white active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/40`;
