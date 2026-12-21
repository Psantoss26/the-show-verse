// backend/src/community/listQuality.js
//
// QUÉ LISTAS DE TRAKT VALEN PARA «LISTAS DE LA COMUNIDAD». Un único criterio
// para importarlas (seed.js), servirlas (store.js) y limpiar las que ya estaban
// guardadas (scripts/prune-community-lists.js):
//   - populares: un mínimo de me gusta. Por debajo son casi todas personales o
//     de prueba («Movies», «Favourite», «Boat bert»);
//   - con contenido: un mínimo de títulos;
//   - públicas y con un título apropiado (sin sexo, palabrotas ni piratería).
// Las listas publicadas por usuarios de la app no pasan por aquí.
import { sql } from 'drizzle-orm';
import { communityLists } from '../db/schema.js';
import { normalizeTraktList } from './normalize.js';

export const MIN_TRAKT_LIST_LIKES = 50;
export const MIN_TRAKT_LIST_ITEMS = 5;
// Listas que se copian por título (las que enseña la ficha) y candidatas que se
// piden a Trakt para que las descartadas no dejen la ficha corta.
export const TRAKT_LISTS_PER_TITLE = 12;
export const TRAKT_LIST_CANDIDATES = 50;

// El mismo patrón se evalúa en JavaScript y en PostgreSQL (`~*`): solo sintaxis
// común a los dos (nada de \b, \w ni \p{…}, que cambian o no existen en uno).
const LETTER = 'a-zß-öø-ÿ';
const BLOCKED_WORDS = [
  // Sexo
  'sex(?:y|o|e|es|ual|uales|uality|ualidad|flix|ploitation)?',
  `porn[${LETTER}]*`,
  `softcore|hardcore porn|hentai|ecchi|xxx+|nsfw|milfs?|fetish[${LETTER}]*|bdsm`,
  `erotic[${LETTER}]*|erótic[${LETTER}]*|érotique[${LETTER}]*`,
  `nud(?:e|es|ity|ist|ists|ité)|naked|desnud[${LETTER}]*`,
  'boobs?|boobies|tits|titties|raunchy|horny|incest[os]?',
  // «Adult Animation», «Adult Swim» y «Young Adult» son categorías normales.
  '(?<!young )(?<!young-)adults?(?![ -](?:swim|animat|cartoon|anime))',
  'mature audiences?|(?:para|solo|sólo) adultos|nc-?17|x-rated',
  // Palabrotas e insultos
  `[${LETTER}]*f[u*@#]ck[${LETTER}]*`,
  `(?:bull)?sh[i*]t(?:s|ty)?|bitch(?:es)?|cunts?|assholes?|whores?|sluts?`,
  'mierdas?|putas?|coños?|follar|pollas?|fagg?ots?|nigg(?:er|a)s?|retards?|retarded',
  // Piratería
  'pirated|torrents?|warez',
];

export const BLOCKED_LIST_NAME_PATTERN =
  `(?:^|[^${LETTER}])(?:${BLOCKED_WORDS.join('|')})(?:$|[^${LETTER}])`
  + '|(?:^|[^0-9])18 ?[+]|[+] ?18(?:$|[^0-9])';

const BLOCKED_LIST_NAME = new RegExp(BLOCKED_LIST_NAME_PATTERN, 'i');

export function hasAppropriateListName(name) {
  const text = String(name || '').normalize('NFC').trim();
  return Boolean(text) && !BLOCKED_LIST_NAME.test(text);
}

/** ¿Vale esta lista de Trakt (fila de normalizeTraktList) para la comunidad? */
export function isRelevantTraktList(list) {
  return Boolean(list)
    && (list.privacy || 'public') === 'public'
    && Number(list.likes) >= MIN_TRAKT_LIST_LIKES
    && Number(list.itemCount) >= MIN_TRAKT_LIST_ITEMS
    && hasAppropriateListName(list.name);
}

/** De las candidatas de Trakt, las que se importan: las mejores, por me gusta. */
export function selectTraktListsToImport(rawLists, limit = TRAKT_LISTS_PER_TITLE) {
  return (Array.isArray(rawLists) ? rawLists : [])
    .map(normalizeTraktList)
    .filter(isRelevantTraktList)
    .sort((a, b) => b.likes - a.likes)
    .slice(0, limit);
}

/** El mismo criterio en SQL, sobre `community_lists`. */
export const relevantTraktListSql = sql`(
  coalesce(${communityLists.privacy}, 'public') = 'public'
  and ${communityLists.likes} >= ${MIN_TRAKT_LIST_LIKES}
  and ${communityLists.itemCount} >= ${MIN_TRAKT_LIST_ITEMS}
  and ${communityLists.name} !~* ${BLOCKED_LIST_NAME_PATTERN}
)`;

/** Listas que se enseñan: las de usuarios de la app y las de Trakt que valen. */
export const visibleCommunityListSql = sql`(${communityLists.source} <> 'trakt' or ${relevantTraktListSql})`;
