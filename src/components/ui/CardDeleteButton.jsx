"use client";

import { Check, Trash2 } from "lucide-react";

// Indicador de eliminar que va SOBRE las tarjetas: botón redondo de cristal
// oscuro con la papelera roja (el de Continuar viendo). Lo comparten
// Continuar viendo, Historial y Ajustes → Favoritos, para que quitar algo se
// vea igual en todas. `tone="complete"` es la variante verde ✓ del modo
// «finalizar» de Continuar viendo. Posición y visibilidad (siempre, en hover…)
// las pone cada página con `className`.
const TONES = {
  remove: {
    Icon: Trash2,
    color: "text-red-400 hover:bg-red-500/30 hover:text-red-200",
  },
  complete: {
    Icon: Check,
    color: "text-emerald-400 hover:bg-emerald-500/30 hover:text-emerald-200",
  },
};

const SIZES = {
  sm: { box: "h-7 w-7", icon: "h-3.5 w-3.5" },
  md: { box: "h-9 w-9", icon: "h-4 w-4" },
  lg: { box: "h-10 w-10", icon: "h-4 w-4" },
};

export default function CardDeleteButton({
  onClick,
  label,
  tone = "remove",
  size = "md",
  className = "",
  ...props
}) {
  const { Icon, color } = TONES[tone] || TONES.remove;
  const { box, icon } = SIZES[size] || SIZES.md;
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`sv-optical flex items-center justify-center rounded-full border border-white/10 bg-black/50 shadow-lg backdrop-blur-md transition-[background-color,color,opacity,scale] duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 ${box} ${color} ${className}`}
      {...props}
    >
      <Icon className={icon} aria-hidden="true" />
    </button>
  );
}
