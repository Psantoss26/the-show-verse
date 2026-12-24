// Textos propios del backend en inglés: logros, rangos, fuentes de XP y el
// resumen del año. Los catálogos y las cachés siguen en español; se traduce al
// responder y sobre copias. Un texto se cambia solo si coincide su id (o su
// clave) Y su texto español, para no tocar nunca lo que escribe un usuario.

import { ACHIEVEMENTS } from '../level/achievements.js';
import { TIERS } from '../level/curve.js';
import { XP_SOURCES } from '../level/rules.js';
import { PERSONAS } from './yearInReviewCore.js';
import { walk, wantsEnglish } from './localizeTitles.js';

const text = (name, description) => ({ name, description });

export const ENGLISH_LABELS = Object.freeze({
  achievements: {
    'primera-pelicula': text('Opening Night', 'Mark your first movie as watched.'),
    'diez-peliculas': text('Double Feature', '10 movies watched.'),
    'cincuenta-peliculas': text('Season Ticket', '50 movies watched.'),
    'cien-peliculas': text('Centurion', '100 movies watched.'),
    'doscientas-cincuenta-peliculas': text('Film Library', '250 movies watched.'),
    'quinientas-peliculas': text('Projectionist', '500 movies watched.'),
    'primer-episodio': text('Pilot', 'Watch your first episode.'),
    'cien-episodios': text('Season After Season', '100 episodes watched.'),
    'quinientos-episodios': text('Binge-Watcher', '500 episodes watched.'),
    'mil-episodios': text('Never-Ending', '1000 episodes watched.'),
    'primera-serie-completada': text('End Credits', 'Complete your first show.'),
    'cinco-series-completadas': text('Finale Collector', 'Complete 5 shows.'),
    'veinticinco-series-completadas': text('Case Closed', 'Complete 25 shows.'),
    'primera-puntuacion': text('First Rating', 'Rate a title.'),
    'diez-puntuaciones': text('Discerning', 'Rate 10 titles.'),
    'cien-puntuaciones': text('Jury Member', 'Rate 100 titles.'),
    'trescientas-puntuaciones': text('Your Own Awards', 'Rate 300 titles.'),
    'primera-resena': text('Speak Up', 'Write your first review.'),
    'diez-resenas': text('Columnist', 'Write 10 reviews.'),
    'resena-extensa': text('Unabridged', 'Write a review of more than 300 characters.'),
    'primer-favorito': text('Love at First Sight', 'Add your first favorite.'),
    'cincuenta-favoritos': text('Good Taste', '50 favorites.'),
    'doscientos-favoritos': text('Unfiltered Heart', '200 favorites.'),
    'primera-lista': text('Curator', 'Create your first list.'),
    'lista-cincuenta': text('Signature List', 'Gather 50 titles in a single list.'),
    'perfil-curado': text('Showcase', 'Choose the 10 highlights of your profile.'),
    'primer-seguidor': text('Not Alone', 'Get your first follower.'),
    'diez-seguidores': text('Drawing a Crowd', '10 followers.'),
    sociable: text('Sociable', 'Follow 10 members.'),
    'veinticinco-me-gusta': text('Trusted Voice', 'Receive 25 likes.'),
    'racha-siete': text('Perfect Week', '7 days in a row with activity.'),
    'racha-treinta': text('A Month on the Marquee', '30 days in a row with activity.'),
    'racha-cien': text('Unstoppable', '100 days in a row with activity.'),
    'anio-activo': text('Reserved Seat', '365 days with activity.'),
    maraton: text('Marathon', '5 movies watched in a single day.'),
    trasnochador: text('Night Owl', '10 watches between midnight and 5 AM.'),
    veterano: text('Veteran', 'Reach level 20.'),
    'leyenda-viva': text('Living Legend', 'Reach level 36.'),
  },
  tiers: {
    espectador: 'Viewer',
    aficionado: 'Enthusiast',
    cinefilo: 'Cinephile',
    critico: 'Critic',
    coleccionista: 'Collector',
    archivista: 'Expert',
    maestro: 'Master',
    leyenda: 'Legend',
  },
  sources: {
    movies: 'Movies watched',
    movieRewatches: 'Rewatches',
    episodes: 'Episodes watched',
    completedShows: 'Completed shows',
    ratings: 'Ratings',
    reviews: 'Reviews',
    longReviews: 'Long reviews',
    favorites: 'Favorites',
    watchlist: 'Watchlist',
    lists: 'Lists created',
    listItems: 'Titles in your lists',
    profileFavorites: 'Profile highlights',
    followers: 'Followers',
    following: 'Members you follow',
    likesReceived: 'Likes received',
    likesGiven: 'Likes given',
    activeDays: 'Active days',
  },
  personas: {
    maratoniano: {
      name: 'The Binge-Watcher',
      tagline: '“Just one more” was never just one.',
      description: 'You go through episodes like breathing. A season lasts you a weekend.',
    },
    cinefilo: {
      name: 'The Cinephile',
      tagline: 'Your place is in the theater seat.',
      description: 'You love stories that begin and end in a single sitting. Movies rule your year.',
    },
    explorador: {
      name: 'The Explorer',
      tagline: 'No genre is too far away.',
      description: 'You jump between countries, languages and genres without looking back. Your list has no borders.',
    },
    nostalgico: {
      name: 'The Archaeologist',
      tagline: 'Classics never go out of style.',
      description: 'You dig through past decades looking for gems. The back catalog holds no secrets for you.',
    },
    aldia: {
      name: 'The Trendsetter',
      tagline: 'If it came out yesterday, you’ve already seen it.',
      description: 'You’re always up to date: premieres, new seasons and whatever people are talking about.',
    },
    noctambulo: {
      name: 'The Night Owl',
      tagline: 'Your prime time starts at midnight.',
      description: 'While everyone else sleeps, you press play. The small hours are your private theater.',
    },
    critico: {
      name: 'The Critic',
      tagline: 'Everything deserves a rating.',
      description: 'You don’t just watch: you rate, compare and have a taste all your own.',
    },
    fiel: {
      name: 'The Loyalist',
      tagline: 'Good things are worth rewatching.',
      description: 'You return to your favorite stories again and again. Rewatching is a pleasure too.',
    },
    constante: {
      name: 'The Steady One',
      tagline: 'A little every day.',
      description: 'You never lose your rhythm: few weeks go by without you pressing play.',
    },
  },
  genres: {
    'Acción': 'Action',
    'Aventura': 'Adventure',
    'Animación': 'Animation',
    'Comedia': 'Comedy',
    'Crimen': 'Crime',
    'Documental': 'Documentary',
    'Drama': 'Drama',
    'Familia': 'Family',
    'Fantasía': 'Fantasy',
    'Historia': 'History',
    'Terror': 'Horror',
    'Música': 'Music',
    'Misterio': 'Mystery',
    'Romance': 'Romance',
    'Ciencia ficción': 'Science Fiction',
    'Suspense': 'Thriller',
    'Bélica': 'War',
    'Western': 'Western',
    'Noticias': 'News',
    'Reality': 'Reality',
    'Telenovela': 'Soap',
    'Talk show': 'Talk Show',
  },
});

const SLOTS = {
  madrugada: 'After midnight',
  manana: 'In the morning',
  tarde: 'In the afternoon',
  noche: 'At night',
};
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = {
  lunes: 'Monday',
  martes: 'Tuesday',
  'miércoles': 'Wednesday',
  jueves: 'Thursday',
  viernes: 'Friday',
  'sábado': 'Saturday',
  domingo: 'Sunday',
};

const own = (map, key) => (Object.hasOwn(map, key) ? map[key] : undefined);

/** Género en inglés; el que no se conoce se queda como está. */
export const englishGenre = (name) => own(ENGLISH_LABELS.genres, name) ?? name;

// Cada catálogo: [entradas en español, campo que identifica, texto inglés de una entrada].
const CATALOGS = [
  [ACHIEVEMENTS.map((entry) => [entry.id, entry]), 'id', (id) => ENGLISH_LABELS.achievements[id]],
  [TIERS.map((entry) => [entry.id, entry]), 'id', (id) => ({ name: ENGLISH_LABELS.tiers[id] })],
  [XP_SOURCES.map((entry) => [entry.key, entry]), 'key', (key) => ({ label: ENGLISH_LABELS.sources[key] })],
  [Object.entries(PERSONAS), 'id', (id) => ENGLISH_LABELS.personas[id]],
].map(([entries, field, english]) => ({ spanish: new Map(entries), field, english }));

function translateCatalogEntry(value) {
  for (const { spanish, field, english } of CATALOGS) {
    const source = spanish.get(value[field]);
    if (!source) continue;
    const translated = english(value[field]);
    // El nombre identifica la entrada; si no coincide, es otra cosa con el mismo id.
    const main = translated.label ? 'label' : 'name';
    if (value[main] !== source[main]) continue;
    for (const [key, entry] of Object.entries(translated)) {
      if (value[key] === source[key]) value[key] = entry;
    }
  }
}

/** Copia de `payload` con logros, rangos, fuentes de XP y perfiles en inglés. */
export function localizeLabels(payload) {
  return walk(payload, translateCatalogEntry);
}

function displayName(type, code, fallback) {
  try {
    return new Intl.DisplayNames(['en'], { type }).of(code) || fallback;
  } catch {
    return fallback;
  }
}

/** Copia del resumen del año con todos sus textos en inglés (los títulos van aparte). */
export function localizeRecap(recap) {
  const copy = walk(recap, (value) => {
    translateCatalogEntry(value);
    if (value.title === 'Sin título') value.title = 'Untitled';
  });
  const { monthly, rhythm, world, genres } = copy;

  for (const month of [...(monthly?.months || []), monthly?.peak]) {
    if (month) month.label = MONTHS[month.month - 1] ?? month.label;
  }

  if (rhythm) {
    for (const weekday of rhythm.weekdays || []) weekday.day = own(WEEKDAYS, weekday.day) ?? weekday.day;
    rhythm.peakWeekday = own(WEEKDAYS, rhythm.peakWeekday) ?? rhythm.peakWeekday;
    for (const slot of [...(rhythm.slots || []), rhythm.topSlot]) {
      if (slot) slot.label = own(SLOTS, slot.id) ?? slot.label;
    }
  }

  if (world) {
    for (const language of [...(world.languages || []), world.discovery]) {
      if (language?.code) language.name = displayName('language', language.code, language.name);
    }
    for (const country of world.countries || []) {
      if (country?.code) country.name = displayName('region', country.code, country.name);
    }
  }

  if (genres) {
    copy.genres = walk(genres, (value) => {
      if (typeof value.name === 'string') value.name = englishGenre(value.name);
    });
  }
  return copy;
}

/** preSerialization de las rutas del nivel y del perfil. */
export async function localizeLabelsHook(req, _reply, payload) {
  return req.method === 'GET' && wantsEnglish(req) ? localizeLabels(payload) : payload;
}
