import { activeLocale, activeNumberFormat, tr } from "../language/activeLanguage.js";

// Tarjetas de la cabecera del Perfil en sus secciones: ocupan el sitio de
// «Películas» y «Series» con el número de elementos de la sección y otro dato
// suyo. Puro: el icono y su color los pone la cabecera según `iconKey`.

const average = (value) =>
  value == null
    ? null
    : Number(value).toLocaleString(activeLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const starFormat = activeNumberFormat({ maximumFractionDigits: 1 });

/** Medias estrellas del gráfico de notas: «2,5» o «2.5». */
export const formatStars = (value) => starFormat.format(value);

const CARDS = {
  activity: ({ sections, highlights }) => [
    { iconKey: "activity", label: tr("Actividades"), value: sections?.activity ?? 0 },
    { iconKey: "month", label: tr("Este mes"), value: highlights?.activityThisMonth },
  ],
  watched: ({ sections, stats }) => [
    { iconKey: "watched", label: tr("Títulos"), value: sections?.watched ?? 0 },
    { iconKey: "episodes", label: tr("Episodios"), value: stats?.episodes },
  ],
  reviews: ({ sections, highlights }) => [
    { iconKey: "reviews", label: tr("Reseñas"), value: sections?.reviews ?? 0 },
    { iconKey: "likes", label: tr("Me gusta"), value: highlights?.reviewLikes },
  ],
  favorites: ({ sections, highlights }) => [
    { iconKey: "favorites", label: tr("Favoritos"), value: sections?.favorites ?? 0 },
    { iconKey: "average", label: tr("Nota media"), value: average(highlights?.favoritesAverage) },
  ],
  watchlist: ({ sections, highlights }) => [
    { iconKey: "watchlist", label: tr("Pendientes"), value: sections?.watchlist ?? 0 },
    { iconKey: "month", label: tr("Este mes"), value: highlights?.watchlistThisMonth },
  ],
  ratings: ({ sections, highlights }) => [
    { iconKey: "ratings", label: tr("Puntuaciones"), shortLabel: tr("Notas"), value: sections?.ratings ?? 0 },
    { iconKey: "average", label: tr("Nota media"), value: average(highlights?.ratingsAverage) },
  ],
};

// `null` en las pestañas que conservan «Películas» y «Series». Un dato que no
// llega (copia guardada o servidor anterior) o sin notas se pinta como «—».
export function profileSectionStatCards(tab, data = {}) {
  const cards = CARDS[tab]?.(data);
  return cards ? cards.map((card) => ({ ...card, value: card.value ?? "—" })) : null;
}
