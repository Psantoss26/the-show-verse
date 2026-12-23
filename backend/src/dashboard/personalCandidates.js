// backend/src/dashboard/personalCandidates.js
// Candidatos y orden personales: parecidos a lo que gustó + búsquedas por los
// gustos del perfil, puntuados por parecido, encaje y calidad. No guarda nada
// de cada usuario; `db` solo se usa para la caché común de rasgos.

import { aggregateCandidates } from './score.js';
import { tmdbList, tmdbDiscover } from './tmdb.js';
import {
  contentPriorityWeight, excludeKidsReality, hasReliablePublicSignal, TV_WITHOUT_GENRES,
} from './filters.js';
import { publicQuality } from './ranking.js';
import { buildSignals, buildTasteProfile, tasteMatch, diversify, titleKey } from './taste.js';
import { resolveTitleTraits } from './titleTraits.js';

// Piso de votos: con muy pocos la nota no es representativa.
const REC_MIN_VOTES = { movie: 500, tv: 180 };
const GENRE_FILL_VOTES = { movie: 1000, tv: 300 };
const SEEDS_MAX = 80;
const SEED_WEIGHT = 10; // escala de `score` que espera rankRowItems
const PROFILE_MAX = 160;
const PROFILE_OTHER_MAX = 40; // la otra mitad del catálogo comparte temas y personas
const RANKED_MAX = 260; // candidatos con rasgos (una petición cada uno, cacheada)
const DIRECT_MAX = 240;
const FILL_MAX = 80;
const TOP_PEOPLE = 5;
const TOP_KEYWORDS = 5;
const TOP_GENRES = 2;
// Medidos ocultando títulos que gustaron y mirando cuántos recupera el orden.
// Los votos van con poco peso a propósito: subirlos solo acerca a lo popular.
const FIT = { similar: 0.6, taste: 0.5, quality: 2, votes: 0.1 };

const isFill = (item) => item.reasons.some((r) => r.type === 'based_on_genres');

export function refineRecommendationItems(items, mediaType) {
  const minVotes = REC_MIN_VOTES[mediaType] ?? 0;
  return (items || []).filter((c) => (c?.voteCount || 0) >= minVotes && hasReliablePublicSignal(c));
}

/** Títulos que no se proponen nunca: nota de 1 a 5 o descartados. */
export function rejectedIds(lib) {
  const disliked = (lib?.ratings ?? []).filter((r) => Number(r.rating) >= 1 && Number(r.rating) <= 5);
  return new Set([...disliked, ...(lib?.dismissals ?? [])].map(titleKey));
}

/** Los títulos que mejor definen el gusto, a favor o en contra. */
export function tasteBasis(signals, mediaType) {
  const strongest = signals.filter((s) => s.value).sort((a, b) => Math.abs(b.value) - Math.abs(a.value) || a.tmdbId - b.tmdbId);
  return [
    ...strongest.filter((s) => s.mediaType === mediaType).slice(0, PROFILE_MAX),
    ...strongest.filter((s) => s.mediaType !== mediaType).slice(0, PROFILE_OTHER_MAX),
  ];
}

export async function loadTasteProfile(lib, mediaType, { db = null, signals = buildSignals(lib), ...options } = {}) {
  const basis = tasteBasis(signals, mediaType);
  return buildTasteProfile(basis, await resolveTitleTraits(basis.map(titleKey), { db, ...options }));
}

function topFeatures(profile, group, max, minLiked = 2) {
  return [...profile.groups[group]]
    .filter(([, stat]) => stat.liked >= minLiked && stat.affinity > 0)
    .sort((a, b) => b[1].affinity - a[1].affinity || a[0] - b[0])
    .slice(0, max)
    .map(([id]) => id);
}

async function discoverByTaste(profile, mediaType) {
  const search = (params) => tmdbDiscover({
    mediaType,
    params: {
      sort_by: 'vote_count.desc',
      'vote_count.gte': REC_MIN_VOTES[mediaType],
      ...(mediaType === 'tv' ? { without_genres: TV_WITHOUT_GENRES } : {}),
      ...params,
    },
  }).catch(() => []);
  // TMDb no admite with_people en series.
  const people = mediaType === 'movie' ? topFeatures(profile, 'people', TOP_PEOPLE) : [];
  const [byTaste, byGenre] = await Promise.all([
    Promise.all([
      ...people.map((id) => search({ with_people: id })),
      ...topFeatures(profile, 'keywords', TOP_KEYWORDS).map((id) => search({ with_keywords: id })),
    ]),
    Promise.all(topFeatures(profile, 'genres', TOP_GENRES, 1).map((id) => search({
      with_genres: id, sort_by: 'popularity.desc', 'vote_count.gte': GENRE_FILL_VOTES[mediaType],
    }))),
  ]);
  return { byTaste: byTaste.flat(), byGenre: byGenre.flat() };
}

export async function buildRecommendationItems(lib, mediaType, { db = null } = {}) {
  const signals = buildSignals(lib);
  const seeds = signals
    .filter((s) => s.mediaType === mediaType && s.value > 0)
    .sort((a, b) => b.value - a.value || a.tmdbId - b.tmdbId)
    .slice(0, SEEDS_MAX)
    .map((s) => ({ ...s, weight: s.value * SEED_WEIGHT }));
  if (!seeds.length) return [];

  let successfulSources = 0;
  const source = (seed, kind) => tmdbList({ path: `/${mediaType}/${seed.tmdbId}/${kind}`, mediaType, pages: 1 })
    .then((items) => { successfulSources += 1; return items; }).catch(() => []);
  const fetchSimilar = async (seed) => {
    const [recommendations, similar] = await Promise.all([source(seed, 'recommendations'), source(seed, 'similar')]);
    return { recommendations, similar };
  };

  const [similarItems, profile] = await Promise.all([
    aggregateCandidates({ seeds, fetchSimilar }),
    loadTasteProfile(lib, mediaType, { db, signals }),
  ]);
  if (!successfulSources) throw new Error('Recommendation sources unavailable');
  const { byTaste, byGenre } = await discoverByTaste(profile, mediaType);

  // Lo ya visto no se excluye: cada fila limita cuántos admite (seenRatioLimit).
  const taken = new Set([...rejectedIds(lib), ...seeds.map(titleKey)]);
  const admit = (cards, reasons) => refineRecommendationItems(excludeKidsReality(cards), mediaType)
    .filter((card) => !taken.has(titleKey(card)) && taken.add(titleKey(card)))
    .map((card) => (reasons ? { ...card, score: 0, reasons: [...reasons] } : card));
  const candidates = [
    ...admit(similarItems).slice(0, RANKED_MAX),
    ...admit(byTaste, []),
    ...admit(byGenre, [{ type: 'based_on_genres', seedTmdbId: null, seedTitle: null }]),
  ];

  const traits = await resolveTitleTraits(candidates.map(titleKey), { db });
  const ranked = candidates.map((item) => {
    const own = traits.get(titleKey(item));
    const { score: taste, person } = tasteMatch(profile, own);
    // log1p acerca lo muy repetido entre semillas (casi siempre lo más popular).
    const fit = FIT.similar * Math.log1p(item.score)
      + FIT.taste * taste * contentPriorityWeight(item)
      + FIT.quality * (publicQuality(item) / 10)
      + FIT.votes * Math.log10(1 + item.voteCount);
    const reasons = person
      ? [...item.reasons, { type: 'by_person', personId: person.id, name: person.name, role: person.role }]
      : item.reasons;
    return { ...item, reasons, traits: own, score: Math.max(0, Math.expm1(fit)) };
  });
  const ordered = diversify(ranked).map((item) => {
    const card = { ...item };
    delete card.traits;
    return card;
  });
  // Hueco reservado para el relleno por género: alimenta su propia fila.
  const direct = ordered.filter((item) => !isFill(item)).slice(0, DIRECT_MAX);
  const fills = ordered.filter(isFill).slice(0, FILL_MAX);
  return [...direct, ...fills].sort((a, b) => b.score - a.score);
}
