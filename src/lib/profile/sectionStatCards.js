// Tarjetas de la cabecera del Perfil en sus secciones: ocupan el sitio de
// «Películas» y «Series» con el número de elementos de la sección y otro dato
// suyo. Puro: el icono y su color los pone la cabecera según `iconKey`.

const average = (value) =>
  value == null
    ? null
    : Number(value).toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const CARDS = {
  activity: ({ sections, highlights }) => [
    { iconKey: "activity", label: "Actividades", value: sections?.activity ?? 0 },
    { iconKey: "month", label: "Este mes", value: highlights?.activityThisMonth },
  ],
  watched: ({ sections, stats }) => [
    { iconKey: "watched", label: "Títulos", value: sections?.watched ?? 0 },
    { iconKey: "episodes", label: "Episodios", value: stats?.episodes },
  ],
  reviews: ({ sections, highlights }) => [
    { iconKey: "reviews", label: "Reseñas", value: sections?.reviews ?? 0 },
    { iconKey: "likes", label: "Me gusta", value: highlights?.reviewLikes },
  ],
  favorites: ({ sections, highlights }) => [
    { iconKey: "favorites", label: "Favoritos", value: sections?.favorites ?? 0 },
    { iconKey: "average", label: "Nota media", value: average(highlights?.favoritesAverage) },
  ],
  watchlist: ({ sections, highlights }) => [
    { iconKey: "watchlist", label: "Pendientes", value: sections?.watchlist ?? 0 },
    { iconKey: "month", label: "Este mes", value: highlights?.watchlistThisMonth },
  ],
  ratings: ({ sections, highlights }) => [
    { iconKey: "ratings", label: "Puntuaciones", shortLabel: "Notas", value: sections?.ratings ?? 0 },
    { iconKey: "average", label: "Nota media", value: average(highlights?.ratingsAverage) },
  ],
};

// `null` en las pestañas que conservan «Películas» y «Series». Un dato que no
// llega (copia guardada o servidor anterior) o sin notas se pinta como «—».
export function profileSectionStatCards(tab, data = {}) {
  const cards = CARDS[tab]?.(data);
  return cards ? cards.map((card) => ({ ...card, value: card.value ?? "—" })) : null;
}
