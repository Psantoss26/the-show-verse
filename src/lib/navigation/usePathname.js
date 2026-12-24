"use client";
// `usePathname` de Next con la dirección visible. Inicio en inglés se
// prerenderiza en una ruta interna y, sin esto, su HTML no coincide con el del
// navegador al hidratar.
import { usePathname as useNextPathname } from "next/navigation";
import { visiblePathname } from "@/lib/language/pageRewrite";

export function usePathname() {
  return visiblePathname(useNextPathname());
}
