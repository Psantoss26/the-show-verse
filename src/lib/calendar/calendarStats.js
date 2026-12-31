// Cifras de las tarjetas de la cabecera del Calendario, a partir de los títulos
// ya normalizados (la misma forma que usa agenda.js).

/** Películas, episodios y series distintas, y cuántos títulos son del usuario. */
export function calendarStats(items) {
  let movies = 0;
  let ownMovies = 0;
  let episodes = 0;
  const shows = new Set();
  const ownShows = new Set();

  for (const item of items) {
    if (item.kind === "movie") {
      movies += 1;
      if (item.mine) ownMovies += 1;
      continue;
    }
    episodes += 1;
    const show = item.showId ?? item.key;
    shows.add(show);
    if (item.own) ownShows.add(show);
  }

  return { movies, episodes, shows: shows.size, own: ownMovies + ownShows.size };
}
