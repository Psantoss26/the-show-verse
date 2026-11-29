// Historial completo de las cuentas espejo de Letterboxd (lib/letterboxdBackfill).
//
//   node src/scripts/letterboxd-mirrors-backfill.js <perfiles.json> [--apply] [--cache <slugs.json>]
//
// <perfiles.json>: { "<usuario de Letterboxd>": { diary, watched, likes,
// watchlist, reviews } }, leído de las páginas públicas desde un navegador
// (el diario está detrás de Cloudflare para peticiones de servidor).
// Sin --apply solo cuenta lo que entraría. Las fichas de película sí se
// pueden leer desde aquí: cada slug se pasa a TMDb una vez y se guarda en la
// caché (por defecto <perfiles.json>.slugs.json) para repetir sin volver a
// pedirlas.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';

import { closeDb } from '../db/client.js';
import {
  backfillSlugs,
  buildLetterboxdBackfill,
  importLetterboxdBackfill,
  parseLetterboxdFilmTmdb,
} from '../lib/letterboxdBackfill.js';

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
  Accept: 'text/html',
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function resolveSlug(slug) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const res = await fetch(`https://letterboxd.com/film/${encodeURIComponent(slug)}/`, { headers: HEADERS, signal: AbortSignal.timeout(20_000) });
      if (res.status === 404) return null;
      if (res.ok) {
        const html = await res.text();
        if (/<body\b[^>]*data-tmdb-/i.test(html) || /<body\b[^>]*class="[^"]*film/i.test(html)) return parseLetterboxdFilmTmdb(html);
      }
    } catch (_) {}
    await sleep(5000 * (attempt + 1));
  }
  return undefined; // sin respuesta: se reintenta en la próxima pasada
}

async function main() {
  const args = process.argv.slice(2);
  const file = args.find((arg) => !arg.startsWith('--'));
  if (!file) throw new Error('Uso: letterboxd-mirrors-backfill.js <perfiles.json> [--apply] [--cache <slugs.json>]');
  const apply = args.includes('--apply');
  const cacheFile = args.includes('--cache') ? args[args.indexOf('--cache') + 1] : `${file}.slugs.json`;

  const profiles = JSON.parse(readFileSync(file, 'utf8'));
  const cache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, 'utf8')) : {};
  const slugs = [...new Set(Object.values(profiles).flatMap(backfillSlugs))].filter((slug) => !(slug in cache));
  console.log(`${slugs.length} películas por pasar a TMDb (${Object.keys(cache).length} en caché)`);
  let unresolved = 0;
  for (const [index, slug] of slugs.entries()) {
    const tmdbId = await resolveSlug(slug);
    if (tmdbId === undefined) unresolved += 1;
    else cache[slug] = tmdbId;
    if ((index + 1) % 50 === 0) {
      writeFileSync(cacheFile, JSON.stringify(cache));
      console.log(`  ${index + 1}/${slugs.length}`);
    }
    await sleep(300);
  }
  writeFileSync(cacheFile, JSON.stringify(cache));
  if (unresolved) console.log(`${unresolved} fichas sin respuesta: vuelve a lanzarlo para reintentarlas`);

  const tmdbBySlug = new Map(Object.entries(cache).filter(([, id]) => id));
  for (const [username, scraped] of Object.entries(profiles)) {
    const data = buildLetterboxdBackfill(scraped, tmdbBySlug);
    const result = await importLetterboxdBackfill(username, data, { dryRun: !apply });
    console.log(JSON.stringify({ letterboxd: username, ...result }));
  }
}

main()
  .catch((err) => {
    console.error(err.message || err);
    process.exitCode = 1;
  })
  .finally(() => closeDb?.());
