// Repara los títulos que las cuentas espejo de Letterboxd guardaron sin
// comprobar en TMDb (antes de lib/letterboxdTmdb):
//   - id de película que TMDb ya no tiene → el título bueno (película o serie)
//     buscado por nombre y año; si no está en TMDb, la fila se borra (no tiene
//     ficha ni portada y no aparecía en ninguna parte);
//   - título con el año pegado («La La Land (2016)») → sin el año;
//   - sin portada → la de TMDb.
// Un visionado que resulta ser de una serie se borra (sin episodio no es un
// visionado); su nota, favorita o pendiente pasan a la serie.
//
//   node src/scripts/letterboxd-repair-titles.js [usuario de Letterboxd…] [--apply]
//
// Sin usuarios, todas las cuentas espejo. Sin --apply solo cuenta.

import { and, eq, inArray, isNull, like } from 'drizzle-orm';

import { closeDb, db } from '../db/client.js';
import { favorites, titleComments, userRatings, users, watchHistory, watchlist } from '../db/schema.js';
import { mirrorEmail } from '../lib/letterboxdMirrors.js';
import { cleanLetterboxdTitle, resolveLetterboxdTitle } from '../lib/letterboxdTmdb.js';

const TABLES = [
  ['history', watchHistory],
  ['ratings', userRatings],
  ['favorites', favorites],
  ['watchlist', watchlist],
  ['reviews', titleComments],
];

async function rowsOf(name, table, userIds) {
  const filters = [inArray(table.userId, userIds), eq(table.mediaType, 'movie')];
  if (name === 'ratings') filters.push(isNull(table.season), isNull(table.episode));
  if (name === 'reviews') filters.push(eq(table.source, 'native'));
  return db.select().from(table).where(and(...filters));
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const names = args.filter((arg) => !arg.startsWith('--'));
  const accounts = await db
    .select({ id: users.id, username: users.username })
    .from(users)
    .where(names.length ? inArray(users.email, names.map(mirrorEmail)) : like(users.email, 'mirror+%'));
  if (!accounts.length) throw new Error('No hay cuentas espejo con esos nombres');
  const userIds = accounts.map((account) => account.id);
  console.log(`Cuentas: ${accounts.map((account) => account.username).join(', ')}`);

  const rows = [];
  for (const [name, table] of TABLES) for (const row of await rowsOf(name, table, userIds)) rows.push({ name, table, row });

  // Las reseñas no guardan el nombre: se toma de otra fila del mismo título.
  const titleById = new Map();
  for (const { row } of rows) if (row.title && !titleById.has(row.tmdbId)) titleById.set(row.tmdbId, row.title);

  const resolved = new Map();
  const ids = [...new Set(rows.map(({ row }) => row.tmdbId))];
  console.log(`${rows.length} filas de ${ids.length} títulos por comprobar en TMDb`);
  for (const [index, tmdbId] of ids.entries()) {
    resolved.set(tmdbId, await resolveLetterboxdTitle({ tmdbId, mediaType: 'movie', title: titleById.get(tmdbId) }));
    if ((index + 1) % 250 === 0) console.log(`  ${index + 1}/${ids.length}`);
  }

  const count = { deleted: {}, moved: {}, cleaned: {}, unchecked: 0 };
  const bump = (bucket, name) => (bucket[name] = (bucket[name] || 0) + 1);
  const gone = new Set();
  const moved = new Set();
  for (const { name, table, row } of rows) {
    const result = resolved.get(row.tmdbId);
    if (result === undefined) {
      count.unchecked += 1;
      continue;
    }
    const remove = async () => {
      bump(count.deleted, name);
      if (apply) await db.delete(table).where(eq(table.id, row.id));
    };
    if (result === null || (result.mediaType === 'tv' && name === 'history')) {
      if (result === null) gone.add(cleanLetterboxdTitle(titleById.get(row.tmdbId)).title || `#${row.tmdbId}`);
      await remove();
      continue;
    }
    const patch = {};
    if (result.tmdbId !== row.tmdbId || result.mediaType !== row.mediaType) {
      patch.tmdbId = result.tmdbId;
      patch.mediaType = result.mediaType;
      moved.add(`${titleById.get(row.tmdbId)} → ${result.mediaType} ${result.tmdbId}`);
    }
    if (name !== 'reviews') {
      const clean = row.title ? cleanLetterboxdTitle(row.title).title : result.title;
      if (clean && clean !== row.title) patch.title = clean;
      if (!row.posterPath && result.posterPath) patch.posterPath = result.posterPath;
    }
    if (!Object.keys(patch).length) continue;
    bump(patch.tmdbId ? count.moved : count.cleaned, name);
    if (!apply) continue;
    try {
      await db.update(table).set(patch).where(eq(table.id, row.id));
    } catch (err) {
      // Ya tenía ese título (otra fila): esta sobra.
      if (err?.code !== '23505' && err?.cause?.code !== '23505') throw err;
      bump(count.deleted, name);
      await db.delete(table).where(eq(table.id, row.id));
    }
  }

  console.log(JSON.stringify({ apply, ...count }, null, 2));
  if (moved.size) console.log(`Corregidos en TMDb:\n  ${[...moved].join('\n  ')}`);
  if (gone.size) console.log(`Sin ficha en TMDb (fuera):\n  ${[...gone].join('\n  ')}`);
  if (count.unchecked) console.log('TMDb no respondió para algunos: vuelve a lanzarlo.');
}

main()
  .catch((err) => {
    console.error(err.message || err);
    process.exitCode = 1;
  })
  .finally(() => closeDb?.());
