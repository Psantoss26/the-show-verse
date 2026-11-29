// Cuentas espejo de Letterboxd (lib/letterboxdMirrors): usuarios de The Show
// Verse que copian la actividad pública de otra persona en Letterboxd. Una vez
// dados de alta, la sincronización periódica de server.js los mantiene al día.
//
//   npm run letterboxd:mirrors -- add <usuario|url> [--handle nombre]
//   npm run letterboxd:mirrors -- remove <usuario|url>
//   npm run letterboxd:mirrors -- list
//
// Ojo: sin NODE_ENV=test, backend/.env.local decide a qué base de datos va.

import '../config/load-env.js';

import { closeDb } from '../db/client.js';
import { addLetterboxdMirror, listLetterboxdMirrors, removeLetterboxdMirror } from '../lib/letterboxdMirrors.js';
import { closeRedis } from '../lib/redis.js';

const HELP = `Cuentas espejo de Letterboxd

  add <usuario|url> [--handle nombre]   crea la cuenta (sin contraseña), la vincula
                                        y trae ya lo que haya en su RSS (~50 entradas)
  remove <usuario|url>                  borra la cuenta espejo y todo lo copiado
  list                                  muestra las cuentas espejo y su última pasada

Solo se copia lo público del RSS: diario, notas, "me gusta" y reseñas.
La watchlist no tiene RSS y no llega.`;

function optionValue(args, name) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

const summary = (result) =>
  result
    ? `${result.history ?? 0} visionados, ${result.ratings ?? 0} notas, ${result.favorites ?? 0} favoritas, ${result.reviews ?? 0} reseñas`
    : 'sin pasadas';

async function main() {
  const [command, target, ...rest] = process.argv.slice(2);

  if (!command || command === '--help' || command === '-h' || command === 'help') {
    console.log(HELP);
    return;
  }

  if (command === 'list') {
    const mirrors = await listLetterboxdMirrors();
    if (!mirrors.length) {
      console.log('No hay cuentas espejo.');
      return;
    }
    for (const mirror of mirrors) {
      const when = mirror.lastSyncedAt ? new Date(mirror.lastSyncedAt).toLocaleString('es-ES') : 'nunca';
      const error = mirror.lastError ? `  ERROR: ${mirror.lastError}` : '';
      console.log(`${mirror.username.padEnd(24)} ← letterboxd.com/${mirror.letterboxdUsername ?? '(sin vínculo)'}  última pasada: ${when} (${summary(mirror.lastResult)})${error}`);
    }
    return;
  }

  if (!target) throw new Error(`Falta el usuario de Letterboxd.\n\n${HELP}`);

  if (command === 'add') {
    const result = await addLetterboxdMirror(target, { handle: optionValue(rest, '--handle') });
    console.log(`${result.created ? 'Creada' : 'Ya existía'}: ${result.username} ← letterboxd.com/${result.letterboxdUsername}`);
    if (result.sync?.ok === false) console.log(`Primera pasada fallida: ${result.sync.error}`);
    else if (result.sync) console.log(`Primera pasada: ${summary(result.sync)}`);
    return;
  }

  if (command === 'remove') {
    const removed = await removeLetterboxdMirror(target);
    console.log(removed ? `Borrada: ${removed}` : 'No había cuenta espejo de ese usuario.');
    return;
  }

  throw new Error(`Comando desconocido: ${command}\n\n${HELP}`);
}

main()
  .catch((err) => {
    console.error(err.message || err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb().catch(() => {});
    await closeRedis().catch(() => {});
  });
