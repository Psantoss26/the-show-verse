export const isMainDirectorCredit = (credit) =>
  credit?.job === "Director" || credit?.job === "Co-Director";

export const getMovieDirectorsFromCrew = (crew) =>
  Array.isArray(crew) ? crew.filter(isMainDirectorCredit) : [];

export const formatCreditNames = (list) =>
  Array.isArray(list) && list.length
    ? list.map((person) => person?.name).filter(Boolean).join(", ")
    : null;

export function pickBestRoleName(roles) {
  const arr = Array.isArray(roles) ? roles : [];
  if (!arr.length) return "";

  const best = [...arr].sort(
    (a, b) => Number(b?.episode_count || 0) - Number(a?.episode_count || 0),
  )[0];
  return best?.character || "";
}

export function normalizeCastFromTmdb(raw = [], { isAggregate = false } = {}) {
  const list = Array.isArray(raw) ? raw : [];

  const normalized = list
    .filter((person) => person?.id && person?.name)
    .map((person, idx) => {
      const order = Number.isFinite(Number(person?.order))
        ? Number(person.order)
        : Number.isFinite(Number(person?.cast_id))
          ? Number(person.cast_id)
          : idx;

      const character =
        person?.character ||
        (isAggregate ? pickBestRoleName(person?.roles) : "") ||
        "";

      return {
        ...person,
        character,
        order,
      };
    });

  const seen = new Set();
  const unique = [];

  for (const item of normalized) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    unique.push(item);
  }

  unique.sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9));
  return unique;
}

export function buildCastDataForUI({ baseCast, creativeCredits }) {
  const base = Array.isArray(baseCast) ? baseCast : [];
  const creative = Array.isArray(creativeCredits) ? creativeCredits : [];
  const creativeIds = new Set(
    creative.map((person) => person?.id).filter(Boolean),
  );
  const baseHasOrder = base.some((person) =>
    Number.isFinite(Number(person?.order)),
  );

  const normalizedBase = base
    .filter((person) => person?.id && person?.name)
    .filter((person) => !creativeIds.has(person.id))
    .map((person, idx) => ({
      ...person,
      order: Number.isFinite(Number(person?.order))
        ? Number(person.order)
        : baseHasOrder
          ? 1000 + idx
          : idx,
    }));

  const seen = new Set();
  const mergedUnique = [];

  for (const item of [...creative, ...normalizedBase]) {
    if (!item?.id) continue;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    mergedUnique.push(item);
  }

  if (baseHasOrder) {
    mergedUnique.sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9));
  }

  return mergedUnique;
}

// Reparto de un EPISODIO = reparto fijo + invitados, con UNA entrada por
// persona. TMDb puede repetir a alguien entre ambas listas (o dentro de una)
// cuando hace varios personajes: en anime es habitual que un mismo actor de
// doblaje esté en el reparto y entre los invitados (Ataque a los titanes T2E1:
// Takehito Koyasu como Zeke y como el Titán Bestia). Repetido, rompía la clave
// de las tarjetas (`person.id`) y React avisaba de claves duplicadas. Sus
// personajes se unen en uno («Zeke / The Beast Titan»).
export function mergeEpisodeCast(cast, guestStars, limit = 20) {
  const merged = [];
  const byKey = new Map();
  const all = [
    ...(Array.isArray(cast) ? cast : []),
    ...(Array.isArray(guestStars) ? guestStars : []),
  ];
  for (const person of all) {
    if (!person) continue;
    const key = person.id ?? person.credit_id ?? person.name;
    if (key == null) continue;
    const character =
      typeof person.character === "string" ? person.character.trim() : "";
    const existing = byKey.get(key);
    if (existing) {
      if (character && !existing.characters.includes(character)) {
        existing.characters.push(character);
        existing.person.character = existing.characters.join(" / ");
      }
      continue;
    }
    const entry = { person: { ...person }, characters: character ? [character] : [] };
    byKey.set(key, entry);
    merged.push(entry.person);
  }
  return merged.slice(0, limit);
}

// Reparto de una película que ya trae el servidor (`credits` va en el append de
// la ruta); null si no viene o es una serie (el agregado se pide aparte).
export const ssrMovieCastFrom = (endpointType, data) =>
  endpointType === "movie" && Array.isArray(data?.credits?.cast) && data.credits.cast.length
    ? data.credits.cast
    : null;

// Base del Reparto Principal: el de TMDb si hay, si no el que llega en props.
export const pickCastBase = (tmdbCast, castData) =>
  Array.isArray(tmdbCast) && tmdbCast.length
    ? tmdbCast
    : Array.isArray(castData)
      ? castData
      : [];

// Endpoint de créditos de TMDb: `aggregate` (todas las temporadas) solo en series.
export const tmdbCreditsUrl = (endpointType, id, apiKey, { aggregate = false } = {}) =>
  `https://api.themoviedb.org/3/${endpointType}/${id}/${aggregate ? "aggregate_credits" : "credits"}?api_key=${apiKey}`;
