"use client";

// src/components/social/ActivityDate.jsx
//
// Fecha de un registro (Actividad del perfil, Social, Diario): en ancho, el
// texto de siempre (relativo o con año); en el móvil, compacta, solo día y mes
// («30 nov»). Las clases del corte las pasa quien la usa, porque el perfil
// mide el contenedor `detail-page` y Social la pantalla (`sm`).

import { useLanguage } from "@/lib/language/LanguageProvider";
import { activeLanguage } from "@/lib/language/activeLanguage";

const DAY_MONTH = { day: "numeric", month: "short" };
const dayMonthFormatters = new Map();

function dayMonthFormatter(locale) {
  if (!dayMonthFormatters.has(locale)) dayMonthFormatters.set(locale, new Intl.DateTimeFormat(locale, DAY_MONTH));
  return dayMonthFormatters.get(locale);
}

/** «30 nov», o "" si la fecha no vale. */
export function formatDayMonth(value, { tmdb } = activeLanguage()) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : dayMonthFormatter(tmdb).format(date);
}

/**
 * `wide`: el texto en ancho. `wideClassName`/`narrowClassName`: qué mostrar a
 * cada lado del corte (p. ej. "hidden sm:inline" y "sm:hidden"). Sin `wide`,
 * solo la compacta (para las fechas que ya solo se ven en el móvil).
 */
export default function ActivityDate({ value, wide, wideClassName = "", narrowClassName = "", className = "" }) {
  const language = useLanguage();
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const compact = formatDayMonth(date, language);
  return (
    <time dateTime={date.toISOString()} title={date.toLocaleString(language.tmdb)} className={className}>
      {wide == null ? (
        compact
      ) : (
        <>
          <span className={wideClassName}>{wide}</span>
          <span className={narrowClassName}>{compact}</span>
        </>
      )}
    </time>
  );
}
