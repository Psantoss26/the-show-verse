"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { ChevronDown, ChevronUp } from "lucide-react";
import GroupSurface from "@/components/ui/GroupSurface";
import { formatWeekRange, groupWeeksByMonth, splitDayEntries } from "@/lib/calendar/weekView";
import useStickyGroup from "@/lib/hooks/useStickyGroup";
import { GROUP_STICKY_TOP_CLASS } from "@/lib/ui/groupStickyTop";
import { useLanguage } from "@/lib/language/LanguageProvider";

// Vista semanal de Calendario e Historial: una fila por semana, siete columnas y
// las portadas de cada día apiladas en la suya. Solo se ven portadas: el título,
// el episodio y la hora quedan para el lector de pantalla y la ayuda del ratón.
//
// Manda el ancho del CONTENEDOR y no el de la pantalla: el panel de la ficha se
// lleva parte del sitio.

const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

// Clases enteras: Tailwind no ve las que se montan por trozos.
const ACCENTS = {
  yellow: {
    dot: "from-yellow-400 to-yellow-500 shadow-[0_0_15px_rgba(234,179,8,0.4)]",
    arrow: "hover:bg-yellow-500/15 focus-visible:outline-yellow-400",
    today: "bg-gradient-to-b from-yellow-500/25 to-yellow-500/10 text-yellow-200",
    selected: "bg-white/10 text-yellow-100",
    more: "hover:text-yellow-300 focus-visible:ring-yellow-500/60",
  },
  emerald: {
    dot: "from-emerald-500 to-emerald-600 shadow-[0_0_15px_rgba(16,185,129,0.4)]",
    arrow: "hover:bg-emerald-500/15 focus-visible:outline-emerald-400",
    today: "bg-gradient-to-b from-emerald-500/25 to-emerald-500/10 text-emerald-200",
    selected: "bg-white/10 text-emerald-100",
    more: "hover:text-emerald-300 focus-visible:ring-emerald-500/60",
  },
};

// Donde queda lo que se salta (una semana o un día): justo debajo de la cabecera
// de su mes, ya acoplada. Es GROUP_STICKY_TOP_CLASS más la cabecera y su margen.
const SCROLL_MARGIN =
  "scroll-mt-[calc(var(--sv-page-sticky-top)+108px)] sm:scroll-mt-[calc(5rem+var(--sv-safe-top,0px)+116px)]";

// Sin cabecera acoplada encima, el salto queda bajo la barra de filtros.
const FLAT_SCROLL_MARGIN =
  "scroll-mt-[calc(var(--sv-page-sticky-top)+60px)] sm:scroll-mt-[calc(5rem+var(--sv-safe-top,0px)+60px)]";

const scrollToElement = (element) => {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  element?.scrollIntoView({
    behavior: reduced ? "auto" : "smooth",
    block: "start",
  });
};

// La cabecera de agrupación de Favoritos y Pendientes, siempre en su tamaño
// compacto (el que allí toma al fijarse).
function MonthHeader({ month, colors, isStart, isEnd, onStep }) {
  const { t } = useLanguage();
  const { ref, isSticky } = useStickyGroup(false, false);
  const arrowClass = `inline-flex h-9 w-9 items-center justify-center rounded-full text-zinc-200 transition-[color,background-color,opacity] duration-200 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-35 ${colors.arrow}`;

  return (
    <div
      ref={ref}
      data-group-divider
      data-group-still
      data-menu-pinned={isSticky}
      data-sv-pinned-bar
      className={`sticky z-[60] mb-3 sm:mb-4 ${GROUP_STICKY_TOP_CLASS}`}
    >
      <div className="flex min-w-0 items-stretch gap-2 sm:gap-3 lg:gap-4">
        <div className="relative isolate flex min-w-0 flex-1 items-center">
          <GroupSurface
            skipMotion
            className="bg-gradient-to-br from-white/10 to-white/5 shadow-md backdrop-blur-lg"
          />
          <div className="relative z-10 flex min-w-0 flex-1 items-center gap-2 px-3 sm:gap-4 sm:px-6">
            <div
              className={`h-2 w-2 shrink-0 rounded-full bg-gradient-to-b ${colors.dot}`}
            />
            <div
              data-compact
              className="sv-group-compact-title flex min-w-0 flex-1 items-center gap-x-2 sm:gap-x-3"
            >
              <h2
                data-group-title
                className="min-w-0 truncate text-lg font-black leading-tight tracking-tight text-white drop-shadow-md sm:text-[1.75rem] lg:text-[2.25rem] lg:leading-10"
              >
                {month.title}
              </h2>
              <div data-group-meta data-fit="yes" className="flex shrink-0">
                <div className="flex items-center gap-x-2 whitespace-nowrap text-sm font-bold text-zinc-300 sm:gap-x-3 sm:text-base">
                  <span
                    aria-hidden="true"
                    className="h-1 w-1 rounded-full bg-zinc-500"
                  />
                  <span>
                    <span className="tabular-nums text-white">{month.count}</span>{" "}
                    {month.count === 1 ? t("título") : t("títulos")}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 gap-1 overflow-hidden rounded-2xl bg-gradient-to-br from-white/10 to-white/5 p-1 shadow-md backdrop-blur-lg">
          <button
            type="button"
            onClick={() => onStep(-1)}
            // Sin acoplar, la primera cabecera tiene encima solo el principio.
            disabled={isStart && !isSticky}
            aria-label={t("Ir a la semana de arriba")}
            className={arrowClass}
          >
            <ChevronUp className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => onStep(1)}
            disabled={isEnd && month.weeks.length === 1}
            aria-label={t("Ir a la semana de abajo")}
            className={arrowClass}
          >
            <ChevronDown className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
}

function DayColumn({
  day,
  weekday,
  colors,
  isToday,
  isSelected,
  dimmed,
  expanded,
  onToggle,
  baseIndex,
  scrollMargin,
  renderCard,
}) {
  const { t } = useLanguage();
  const { shown, hidden } = splitDayEntries(day.entries, expanded);
  const collapsible = expanded && splitDayEntries(day.entries, false).hidden > 0;
  const tone = isToday
    ? colors.today
    : isSelected
      ? colors.selected
      : "text-zinc-400";

  return (
    <div data-week-day={day.key} className={`min-w-0 ${scrollMargin}`}>
      <div
        aria-current={isToday ? "date" : undefined}
        className={`mb-2 flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 @2xl:mb-3 @2xl:gap-1 @2xl:rounded-2xl @2xl:py-2.5 ${tone}`}
      >
        <span className="text-[10px] font-bold uppercase leading-none tracking-wide @2xl:text-xs @2xl:tracking-widest">
          {weekday}
        </span>
        <span
          className={`text-xl font-black leading-none tabular-nums @2xl:text-3xl ${
            isToday || isSelected ? "" : "text-white"
          }`}
        >
          {day.date.getDate()}
        </span>
        {isToday && <span className="sr-only">{t("Hoy")}</span>}
      </div>

      <div className="grid grid-cols-1 gap-1 @2xl:gap-3">
        {shown.map((entry, index) => {
          const { lead, items, label } = entry;
          const text = [
            lead.title,
            label || (lead.kind === "episode" ? lead.subtitle : t("Película")),
            items.length > 1 && t("{n} episodios", { n: items.length }),
            lead.timeLabel,
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            // Sube la celda entera: la tarjeta ampliada pasa sobre las vecinas.
            <div
              key={entry.key}
              title={text}
              className="relative z-0 min-w-0 focus-within:z-40 hover:z-50"
            >
              <div
                className={
                  dimmed
                    ? "brightness-[0.55] saturate-[0.7] transition-[filter] duration-200 focus-within:brightness-100 focus-within:saturate-100 hover:brightness-100 hover:saturate-100"
                    : undefined
                }
              >
                {renderCard(entry, baseIndex + index)}
              </div>
              <p className="sr-only">{text}</p>
            </div>
          );
        })}
      </div>

      {(hidden > 0 || collapsible) && (
        <button
          type="button"
          onClick={() => onToggle(day.key)}
          aria-expanded={expanded}
          aria-label={
            hidden > 0 ? t("Ver {hidden} títulos más", { hidden }) : t("Ver menos títulos")
          }
          className={`mt-2 h-9 w-full rounded-xl bg-white/5 text-xs font-bold text-zinc-300 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 ${colors.more}`}
        >
          {hidden > 0 ? `+${hidden}` : "−"}
        </button>
      )}
    </div>
  );
}

export default function WeekCalendarView({
  weeks,
  accent = "yellow",
  todayKey,
  selectedDay = null,
  dimPast = false,
  // { key: "yyyy-MM-dd" }: un objeto nuevo en cada salto, para poder repetir día.
  scrollTarget = null,
  onVisibleWeekChange,
  // Más allá de la primera y la última semana cargadas (-1 / 1). Sin ella, las
  // flechas se apagan en los extremos.
  onEdge = null,
  // (month) => cabecera propia de la página en lugar de la fija con flechas.
  renderMonthHeader = null,
  renderCard,
}) {
  const { t } = useLanguage();
  const colors = ACCENTS[accent] || ACCENTS.yellow;
  const scrollMargin = renderMonthHeader ? FLAT_SCROLL_MARGIN : SCROLL_MARGIN;
  const rootRef = useRef(null);
  const handledTargetRef = useRef(null);
  const [expandedDays, setExpandedDays] = useState(() => new Set());

  const toggleDay = useCallback((key) => {
    setExpandedDays((previous) => {
      const next = new Set(previous);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }, []);

  // Índice de la primera tarjeta de cada día, para que la cascada de entrada sea
  // una sola y no se reinicie en cada columna.
  const offsets = useMemo(() => {
    const result = new Map();
    let total = 0;
    for (const week of weeks) {
      for (const day of week.days) {
        result.set(day.key, total);
        total += day.entries.length;
      }
    }
    return result;
  }, [weeks]);

  const weekKeys = weeks.map((week) => week.key).join("|");

  // Semana que se está mirando: la que cruza una franja bajo la barra de filtros.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !onVisibleWeekChange) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((entry) => entry.isIntersecting);
        if (visible) onVisibleWeekChange(visible.target.dataset.week);
      },
      { rootMargin: "-30% 0px -69% 0px" },
    );
    root
      .querySelectorAll("[data-week]")
      .forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [weekKeys, onVisibleWeekChange]);

  // Salto a un día. Si todavía no está cargado se queda pendiente y se cumple
  // cuando llegue su semana.
  useEffect(() => {
    if (!scrollTarget || handledTargetRef.current === scrollTarget) return;
    const root = rootRef.current;
    const day = root?.querySelector(`[data-week-day="${scrollTarget.key}"]`);
    if (!day) return;
    handledTargetRef.current = scrollTarget;
    scrollToElement(day);
  }, [scrollTarget, weekKeys]);

  const months = useMemo(() => groupWeeksByMonth(weeks), [weeks, t]);

  // Las flechas van de semana en semana aunque la cabecera sea del mes: parten
  // de la última semana del mes que ya ha llegado bajo ella.
  const stepWeek = (month, direction) => {
    const find = (week) =>
      rootRef.current?.querySelector(`[data-week="${week.key}"]`);
    const current =
      month.weeks.findLast((week) => {
        const element = find(week);
        if (!element) return false;
        const dock = Number.parseFloat(getComputedStyle(element).scrollMarginTop);
        return element.getBoundingClientRect().top <= dock + 2;
      }) || month.weeks[0];
    const target = weeks[weeks.indexOf(current) + direction];
    if (!target && onEdge) onEdge(direction);
    else scrollToElement(find(target || current));
  };

  return (
    <div ref={rootRef} className="@container space-y-10">
      {months.map((month, monthIndex) => (
        <div key={month.key} data-week-month={month.key}>
          {renderMonthHeader ? (
            renderMonthHeader(month)
          ) : (
            <MonthHeader
              month={month}
              colors={colors}
              isStart={!onEdge && monthIndex === 0}
              isEnd={!onEdge && monthIndex === months.length - 1}
              onStep={(direction) => stepWeek(month, direction)}
            />
          )}

          {month.weeks.map((week, weekIndex) => (
            <Fragment key={week.key}>
              {weekIndex > 0 && (
                <div
                  aria-hidden="true"
                  data-week-divider
                  className="my-6 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent @2xl:my-8"
                />
              )}
              <section
                data-week={week.key}
                aria-label={t("Semana del {value}", { value: formatWeekRange(week.start) })}
                className={`grid grid-cols-7 gap-1 @2xl:gap-3 ${scrollMargin}`}
              >
                {week.days.map((day, index) => (
                  <DayColumn
                    key={day.key}
                    day={day}
                    weekday={t(WEEKDAYS[index])}
                    colors={colors}
                    isToday={day.key === todayKey}
                    isSelected={day.key === selectedDay}
                    dimmed={dimPast && Boolean(todayKey) && day.key < todayKey}
                    expanded={expandedDays.has(day.key)}
                    onToggle={toggleDay}
                    baseIndex={offsets.get(day.key) || 0}
                    scrollMargin={scrollMargin}
                    renderCard={renderCard}
                  />
                ))}
              </section>
            </Fragment>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Clave de día en hora local, la misma que llevan las columnas. */
export const dayKeyOf = (date) => format(date, "yyyy-MM-dd");
