"use client";

import { useId } from "react";
import { useServerOnline } from "@/context/ServerStatusContext";

// Fila de Ajustes con las opciones a la vista: mismo icono, título y
// descripción que las filas con botón o interruptor. En el móvil las opciones
// bajan a su propia línea, salvo con `inline` (opciones muy cortas).
// options: [{ value, label, icon?, lang? }]; `icon` es un nodo ya pintado.
export default function SettingChoiceRow({
  icon: Icon,
  title,
  description,
  value,
  options,
  disabled: disabledProp,
  onChange,
  panelClassName = "",
  inline = false,
}) {
  const online = useServerOnline();
  const disabled = disabledProp || !online;
  const id = useId();
  return (
    <div
      className={`${panelClassName} group flex justify-between gap-4 rounded-2xl p-4 sm:p-5 ${
        inline ? "items-center" : "flex-col md:flex-row md:items-center"
      }`}
    >
      <div className="flex min-w-0 items-center gap-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/5 text-emerald-400 transition-all duration-300 group-hover:scale-105 group-hover:bg-white/10">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h3 id={`${id}-title`} className="text-sm font-bold tracking-wide text-white">{title}</h3>
          <p id={`${id}-desc`} className="mt-1 text-pretty text-xs leading-relaxed text-zinc-400 sm:text-sm">{description}</p>
        </div>
      </div>
      <div
        role="group"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-desc`}
        className="flex shrink-0 gap-1 rounded-xl bg-white/5 p-1"
      >
        {options.map((option) => {
          const active = value === option.value;
          return (
            <button
              key={option.value}
              type="button"
              lang={option.lang}
              aria-pressed={active}
              disabled={disabled}
              onClick={() => {
                if (!active) onChange(option.value);
              }}
              className={`flex min-h-9 items-center justify-center gap-2 whitespace-nowrap rounded-lg text-xs font-bold transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm ${
                inline ? "min-w-11 px-3" : "flex-1 px-2 sm:px-4 md:flex-none"
              } ${
                active
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
              }`}
            >
              {option.icon}
              <span>{option.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
