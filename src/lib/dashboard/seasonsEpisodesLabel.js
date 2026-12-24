/** "3 Temp. · 24 Eps.", o null si no se conoce el número de temporadas. */
export function seasonsEpisodesLabel(seasons, episodes, t) {
  if (!seasons) return null;
  const label = t(Number(seasons) === 1 ? "1 Temp." : "{n} Temp.", { n: seasons });
  return episodes ? `${label} · ${t("{n} Eps.", { n: episodes })}` : label;
}
