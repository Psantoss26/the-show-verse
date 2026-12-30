import assert from 'node:assert/strict';
import test from 'node:test';

import { pickWidgetArt, resolveWidgetArt } from './widgetArt.js';

const logo = (file_path, iso_639_1, vote_count = 0, iso_3166_1 = null) => ({ file_path, iso_639_1, vote_count, iso_3166_1 });

test('el logotipo es un PNG en el idioma pedido, y en español el de España', () => {
  const images = { logos: [
    logo('/es.svg', 'es', 90, 'ES'), logo('/mx.png', 'es', 50, 'MX'), logo('/es.png', 'es', 1, 'ES'),
    logo('/en1.png', 'en', 3), logo('/en2.png', 'en', 9), logo('/ja.png', 'ja', 99),
  ] };
  assert.equal(pickWidgetArt({ images }, 'es').logoPath, '/es.png');
  assert.equal(pickWidgetArt({ images }, 'en').logoPath, '/en2.png');
});

test('un logotipo que Android no puede pintar o en otro alfabeto no vale: se queda el texto', () => {
  assert.equal(pickWidgetArt({ images: { logos: [logo('/a.svg', 'es')] } }, 'es').logoPath, null);
  assert.equal(pickWidgetArt({ images: { logos: [logo('/ja.png', 'ja')] } }, 'es').logoPath, null);
  assert.deepEqual(pickWidgetArt({}, 'es'), { logoPath: null, genres: [], overview: null });
});

test('géneros y sinopsis salen de la misma ficha', () => {
  const art = pickWidgetArt({ genres: [{ name: 'Drama' }, { name: 'Crimen' }, { name: 'Misterio' }], overview: ' Una historia. ' }, 'es');
  assert.deepEqual(art.genres, ['Drama', 'Crimen']);
  assert.equal(art.overview, 'Una historia.');
});

// Caché mínima con la misma forma que usa drizzle.
function fakeDb(rows = []) {
  const saved = [];
  return {
    saved,
    select: () => ({ from: () => ({ where: async () => rows }) }),
    insert: () => ({ values: (value) => ({ onConflictDoUpdate: async () => { saved.push(value); } }) }),
  };
}

test('pregunta una vez a TMDb en el idioma pedido y lo guarda; un fallo no se guarda', async (t) => {
  process.env.TMDB_API_KEY = 'k';
  const urls = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    urls.push(String(url));
    if (String(url).includes('/tv/901')) return new Response('', { status: 500 });
    return Response.json({ overview: 'Hola', images: { logos: [logo('/l.png', 'en')] } });
  });
  const db = fakeDb();
  const art = await resolveWidgetArt(db, ['movie:900', 'tv:901', 'movie:900'], 'en');
  assert.equal(art.get('movie:900').logoPath, '/l.png');
  assert.equal(art.has('tv:901'), false);
  assert.equal(urls.length, 2);
  assert.ok(urls.every((url) => url.includes('language=en-US')));
  assert.deepEqual(db.saved.map((row) => row.cacheKey), ['widget:art:v1:en:movie:900']);

  const cached = await resolveWidgetArt(fakeDb([{
    cacheKey: 'widget:art:v1:en:movie:900', data: db.saved[0].data, expiresAt: new Date(Date.now() + 1000),
  }]), ['movie:900'], 'en');
  assert.equal(cached.get('movie:900').overview, 'Hola');
  assert.equal(urls.length, 2);
});
