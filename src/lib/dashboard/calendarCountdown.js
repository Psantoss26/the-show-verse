/** Cuenta atrás en días hasta un estreno; `null` cuando no hay fecha. */
export function calendarCountdown(days, t) {
  if (days == null) return t("Próximamente");
  if (days === 0) return t("Hoy");
  if (days === 1) return t("Mañana");
  if (days === 2) return t("Pasado mañana");
  if (days === -1) return t("Ayer");
  if (days < 0) return t("Hace {n} días", { n: Math.abs(days) });
  if (days < 14) return t("Dentro de {n} días", { n: days });
  const weeks = Math.round(days / 7);
  return weeks === 1 ? t("Dentro de 1 semana") : t("Dentro de {n} semanas", { n: weeks });
}
