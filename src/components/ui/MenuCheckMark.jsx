import { CheckCircle2 } from "lucide-react";

// Marca ✓ de la opción elegida a la derecha de un desplegable de ajustes o
// filtros. Siempre montada: aparece y se va con un fundido y un pequeño
// escalado (`.sv-menu-check`, globals.css) en lugar de saltar de golpe, y su
// hueco queda reservado, así que el ancho del menú no cambia según qué opción
// esté elegida. `className`: el color del acento de la página; `icon`: otra
// marca (p. ej. `Check` en el menú del Perfil).
export default function MenuCheckMark({ active, className = "", icon: Icon = CheckCircle2 }) {
  return (
    <span aria-hidden="true" className="sv-menu-check h-4 w-4" data-on={active ? "true" : "false"}>
      <Icon className={`h-4 w-4 ${className}`} />
    </span>
  );
}
