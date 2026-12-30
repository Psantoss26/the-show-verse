import { ListVideo } from "lucide-react";

import { LISTS_ICON_VIEW_BOX, listsIconStrokeWidth } from "@/lib/ui/listsIconGeometry";

// Icono de «Listas» para ponerlo junto a otros iconos (botones de la ficha,
// barra de navegación, títulos de sección): el dibujo de `ListVideo`, ampliado
// para igualar a sus vecinos. Ver `listsIconGeometry`.
export default function ListsIcon({ strokeWidth = 2, className = "", ...props }) {
  return (
    <ListVideo
      {...props}
      viewBox={LISTS_ICON_VIEW_BOX}
      strokeWidth={listsIconStrokeWidth(strokeWidth)}
      className={`overflow-visible ${className}`}
    />
  );
}
