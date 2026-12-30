"use client";

import { CalendarRange, LayoutList } from "lucide-react";
import { useLanguage } from "@/lib/language/LanguageProvider";

// Clases enteras: Tailwind no ve las que se montan por trozos.
const ACCENTS = {
  emerald: {
    thumb: "from-emerald-500 to-emerald-600 shadow-emerald-500/20",
    active: "text-white",
    ring: "focus-visible:ring-emerald-300",
  },
  yellow: {
    thumb: "from-yellow-400 to-yellow-500 shadow-yellow-500/20",
    active: "text-black",
    ring: "focus-visible:ring-yellow-200",
  },
};

// Pie del calendario del mes (Historial y Calendario): lista o semanas. Las dos
// opciones están siempre a la vista y en el mismo sitio; la pastilla marca la
// que se ve. El carril lleva el tono de las casillas de los días: uno oscuro se
// perdía sobre el panel del móvil.
export default function CalendarViewSwitch({ calendar, onToggle, accent = "emerald", className = "" }) {
  const { t } = useLanguage();
  const tone = ACCENTS[accent];
  const options = [
    { id: "list", label: t("Lista"), Icon: LayoutList, active: !calendar },
    { id: "calendar", label: t("Calendario"), Icon: CalendarRange, active: calendar },
  ];

  return (
    <div
      role="group"
      aria-label={t("Cambiar vista")}
      className={`relative grid h-12 grid-cols-2 rounded-2xl bg-white/5 p-1 ${className}`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-xl bg-gradient-to-br shadow-lg transition-transform duration-300 ease-out motion-reduce:transition-none ${tone.thumb} ${calendar ? "translate-x-full" : ""}`}
      />
      {options.map(({ id, label, Icon, active }) => (
        <button
          key={id}
          type="button"
          aria-pressed={active}
          onClick={active ? undefined : onToggle}
          className={`relative flex min-w-0 items-center justify-center gap-2 rounded-xl px-3 text-sm font-bold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 ${tone.ring} ${
            active ? `cursor-default ${tone.active}` : "text-zinc-400 hover:bg-white/5 hover:text-white"
          }`}
        >
          <Icon className="h-4 w-4 shrink-0" />
          <span className="truncate">{label}</span>
        </button>
      ))}
    </div>
  );
}
