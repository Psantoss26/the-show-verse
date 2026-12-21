// Borra las listas IMPORTADAS de Trakt que no cumplen el criterio de
// community/listQuality.js (poco populares, casi vacías o con un título
// inapropiado). La app ya no las enseña aunque sigan guardadas; esto las quita
// de la base, con sus títulos. Se conservan las que tienen algún me gusta de un
// usuario de la app (se enlazan desde su actividad). Las listas publicadas por
// usuarios no se tocan.
//
// Uso (con la base que toque; ver load-env.js):
//   npm run community:prune-lists             # simulación
//   npm run community:prune-lists -- --apply  # lo aplica

import { and, desc, eq, inArray, not, sql } from 'drizzle-orm';

import { closeDb, db } from '../db/client.js';
import { communityLists } from '../db/schema.js';
import { relevantTraktListSql } from '../community/listQuality.js';

const apply = process.argv.includes('--apply');

const discarded = and(
  eq(communityLists.source, 'trakt'),
  not(relevantTraktListSql),
  sql`not exists (select 1 from list_likes k where k.list_id = ${communityLists.id})`,
);

const [{ total }] = await db
  .select({ total: sql`count(*)::int` })
  .from(communityLists)
  .where(eq(communityLists.source, 'trakt'));
const rows = await db
  .select({ id: communityLists.id, name: communityLists.name, likes: communityLists.likes, itemCount: communityLists.itemCount })
  .from(communityLists)
  .where(discarded)
  .orderBy(desc(communityLists.likes));

console.log(`Listas importadas de Trakt: ${total}. Se borran: ${rows.length}. Quedan: ${total - rows.length}.`);
for (const row of rows.slice(0, 60)) console.log(`  - ${row.name} (${row.likes} me gusta, ${row.itemCount} títulos)`);
if (rows.length > 60) console.log(`  … y ${rows.length - 60} más`);

if (apply && rows.length) {
  // Se repite el criterio al borrar: un me gusta dado entre medias la salva.
  const removed = await db
    .delete(communityLists)
    .where(and(inArray(communityLists.id, rows.map((row) => row.id)), discarded))
    .returning({ id: communityLists.id });
  console.log(`Aplicado: ${removed.length} listas borradas.`);
} else if (!apply) {
  console.log('Simulación: añade --apply para borrarlas.');
}

await closeDb();
