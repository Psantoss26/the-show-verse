import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { webcrypto } from 'node:crypto';

const source = await readFile(new URL('../../../public/sw.js', import.meta.url), 'utf8');
const origin = 'https://app.test';
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function harness() {
  const stores = new Map();
  const listeners = {};
  const messages = [];
  const key = (request) => typeof request === 'string' ? new URL(request, origin).href : request.url;
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        async match(request) { return store.get(key(request))?.clone(); },
        async put(request, response) { store.set(key(request), response.clone()); },
        async keys() { return [...store.keys()].map((url) => new Request(url)); },
      };
    },
    async match(request) { for (const store of stores.values()) { const found = store.get(key(request)); if (found) return found.clone(); } },
    async keys() { return [...stores.keys()]; },
    async delete(name) { return stores.delete(name); },
  };
  let handler = () => json({ ok: true });
  const background = [];
  // Ventanas abiertas del origen: una por defecto (la app ya está en marcha).
  const windows = [{ id: 'window-1', postMessage: (message) => messages.push(message) }];
  const context = vm.createContext({
    URL, URLSearchParams, Request, Response, Headers, TextEncoder, Uint8Array, Blob, atob,
    crypto: webcrypto, AbortController, setTimeout, clearTimeout, console, caches,
    fetch: async (request) => handler(request),
    self: { location: { href: `${origin}/sw.js?v=build-a`, origin }, skipWaiting: async () => {},
      clients: { claim: async () => {}, matchAll: async () => [...windows] },
      addEventListener: (name, fn) => { listeners[name] = fn; },
    },
  });
  vm.runInContext(source, context);
  context.HEALTH_CONFIRM_MS = 0;
  return {
    context, caches, stores, messages, listeners,
    network(fn) { handler = fn; },
    // Idioma elegido en la web (cookie showverse_lang).
    language(lang) { context.self.cookieStore = { get: async (name) => (name === 'showverse_lang' ? { name, value: lang } : null) }; },
    // Arranque en frío: ninguna página del origen abierta.
    closeWindows() { windows.length = 0; },
    async online() { await context.connectivity(true); },
    async login(id) { await context.changeOwner(id); },
    async read(path, init = {}) { return context.apiRead(new Request(`${origin}${path}`, init)); },
    async navigate(path) { return context.navigation(new Request(`${origin}${path}`, { headers: { Accept: 'text/html' } })); },
    async message(data, source) { let pending; let result; listeners.message({ data, source, ports: [{ postMessage: (value) => { result = value; } }], waitUntil: (promise) => { pending = promise; } }); await pending; return result; },
    async activate() { let pending; listeners.activate({ waitUntil: (promise) => { pending = promise; } }); await pending; },
    async fetch(path, init, resultingClientId = '') { let response; listeners.fetch({ request: new Request(path.startsWith('http') ? path : `${origin}${path}`, init), resultingClientId, respondWith: (promise) => { response = promise; }, waitUntil: (promise) => { background.push(promise); } }); return response; },
    // Trabajo que el worker dejó en segundo plano (event.waitUntil).
    async settle() { while (background.length) await background.shift(); },
  };
}

test('NAS 503 preserves complete API snapshot; successful online reads always win', async () => {
  const sw = harness(); await sw.login('alice');
  sw.network(() => json({ items: [{ id: 42, favorite: true, rating: 8 }] }));
  await sw.read('/api/favorites?b=2&a=1');
  sw.network(() => new Response('<html>Cloudflare</html>', { status: 503 }));
  const offline = await sw.read('/api/favorites?a=1&b=2');
  assert.equal(offline.status, 200);
  assert.equal(offline.headers.get('X-Showverse-Offline'), '1');
  assert.equal((await offline.json()).items[0].rating, 8);
  await sw.online(); sw.network(() => json({ items: [] }));
  assert.deepEqual(await (await sw.read('/api/favorites?a=1&b=2')).json(), { items: [] });
});

test('authentication errors do not expose stale private responses', async () => {
  const sw = harness(); await sw.login('alice');
  sw.network(() => json({ private: true })); await sw.read('/api/favorites');
  sw.network(() => json({ error: 'Unauthorized' }, 401));
  assert.equal((await sw.read('/api/favorites')).status, 401);
});

test('logout / account switch clears private data and in-flight old responses', async () => {
  const sw = harness(); await sw.login('alice');
  let resolve;
  sw.network(() => new Promise((done) => { resolve = done; }));
  const request = sw.read('/api/favorites');
  while (!resolve) await new Promise((done) => setImmediate(done));
  await sw.login('bob'); resolve(json({ secret: 'alice' })); await request;
  sw.network(() => { throw new Error('offline'); });
  assert.equal((await sw.read('/api/favorites')).status, 503);
  assert.equal((await sw.message({ type: 'OFFLINE_STATUS' })).owner, 'bob');
});

test('private POST state reads work offline across different batches', async () => {
  const sw = harness(); await sw.login('alice');
  sw.network(() => json({ states: { 'movie:1': { favorite: true, rating: 9 }, 'tv:2': { watched: true } } }));
  const init = (items) => ({ method: 'POST', body: JSON.stringify({ items }) });
  await sw.read('/api/backend/items/states', init([{ mediaType: 'movie', tmdbId: 1 }, { mediaType: 'tv', tmdbId: 2 }]));
  sw.network(() => { throw new Error('offline'); });
  const response = await sw.read('/api/backend/items/states', init([{ mediaType: 'tv', tmdbId: 2 }]));
  assert.deepEqual(await response.json(), { states: { 'tv:2': { watched: true } } });
});

test('full profile collection supports unseen pagination and follower shape', async () => {
  const sw = harness(); await sw.login('alice');
  const items = Array.from({ length: 140 }, (_, id) => ({ id }));
  await sw.message({ type: 'OFFLINE_COLLECTION', owner: 'alice', path: '/api/users/alice/favorites', items });
  await sw.message({ type: 'OFFLINE_COLLECTION', owner: 'alice', path: '/api/users/alice/followers', items });
  sw.network(() => { throw new Error('offline'); });
  const result = await (await sw.read('/api/users/alice/favorites?limit=20&offset=120')).json();
  assert.equal(result.items.length, 20); assert.equal(result.items[0].id, 120); assert.equal(result.hasMore, false);
  const followers = await (await sw.read('/api/users/alice/followers?limit=5&offset=0')).json();
  assert.equal(followers.users.length, 5);
});

test('navigation keeps the actual title document, not a home shell at a different URL', async () => {
  const sw = harness(); await sw.login('alice');
  sw.network(() => new Response('<html>Movie 42</html>', { headers: { 'Content-Type': 'text/html' } }));
  await sw.navigate('/details/movie/42');
  sw.network(() => new Response('NAS down', { status: 502 }));
  assert.match(await (await sw.navigate('/details/movie/42')).text(), /Movie 42/);
  const missing = await sw.navigate('/details/movie/99');
  assert.equal(missing.status, 204);
  assert.equal(await missing.text(), '');
});

test('mutations are rejected offline without a network write or queue', async () => {
  const sw = harness(); await sw.login('alice'); await sw.context.connectivity(false);
  let writes = 0; sw.network(() => { writes++; return json({ ok: true }); });
  const response = await sw.fetch('/api/trakt/ratings', { method: 'POST', body: '{"rating":1}' });
  assert.equal(response.status, 503); assert.equal(writes, 0);
});

test('HTML masquerading as a successful API response cannot erase saved auth', async () => {
  const sw = harness(); await sw.login('alice');
  sw.network(() => json({ authenticated: true, user: { id: 'alice' } })); await sw.read('/api/auth/me');
  sw.network(() => new Response('<html>proxy error</html>', { headers: { 'Content-Type': 'text/html' } }));
  assert.equal((await (await sw.read('/api/auth/me')).json()).user.id, 'alice');
});

test('RSC response is never replayed into a different router tree', async () => {
  const sw = harness(); await sw.context.connectivity(false);
  const response = await sw.fetch('/details/movie/42?_rsc=random', { headers: { RSC: '1' } });
  assert.equal(response.type, 'error');
});

test('offline RSC navigation replays the saved page full-tree stream, never a prefetch', async () => {
  const sw = harness(); await sw.login('alice');
  const push = (entry) => `<script>self.__next_f.push(${JSON.stringify(entry).replaceAll('<', '\\u003c')})</script>`;
  const html = `<html><body><script>(self.__next_f=self.__next_f||[]).push([0])</script>${push([1, '0:{"b":"build-a","f":[]}\n'])}${push([1, '1:"<b>"\n'])}</body></html>`;
  sw.network(() => new Response(html, { headers: { 'Content-Type': 'text/html' } }));
  await sw.navigate('/favorites');
  sw.network(() => { throw new Error('offline'); }); await sw.context.connectivity(false);
  const response = await sw.fetch('/favorites?_rsc=abc', { headers: { RSC: '1' } });
  assert.equal(response.headers.get('Content-Type'), 'text/x-component');
  assert.equal(await response.text(), '0:{"b":"build-a","f":[]}\n1:"<b>"\n');
  const prefetch = await sw.fetch('/favorites?_rsc=abc', { headers: { RSC: '1', 'Next-Router-Prefetch': '1' } });
  assert.equal(prefetch.type, 'error');
});

test('saved full history serves unseen pages and filters without inventing an empty list', async () => {
  const sw = harness(); await sw.login('alice');
  const items = Array.from({ length: 201 }, (_, id) => ({ id, tmdbId: id, type: id % 2 ? 'movie' : 'show', watched_at: '2026-09-18T12:00:00Z' }));
  sw.network(() => json({ connected: true, items, pagination: { hasMore: false } }));
  await sw.read('/api/trakt/history?type=all&page=1&limit=all&extended=full&enrich=1');
  sw.network(() => new Response('NAS unavailable', { status: 502 }));
  const result = await (await sw.read('/api/trakt/history?type=all&page=2&limit=100&extended=full&enrich=0')).json();
  assert.equal(result.items.length, 100); assert.equal(result.items[0].id, 100); assert.equal(result.pagination.hasMore, true);
  const movies = await (await sw.read('/api/trakt/history?type=movies&limit=all')).json();
  assert.equal(movies.items.length, 100); assert.equal(movies.items[0].type, 'movie');
});

test('a broken integration does not put a healthy app in global offline mode', async () => {
  const sw = harness();
  sw.network((request) => new URL(request.url).pathname === '/api/health' ? json({ok:true}) : json({error:'upstream'}, 503));
  await sw.read('/api/soundtrack');
  assert.equal((await sw.message({type:'OFFLINE_STATUS'})).online, true);
});

test('successful login switches snapshot ownership before subsequent account reads', async () => {
  const sw = harness(); await sw.login('alice');
  sw.network(() => json({ secret: 'alice' }));
  await sw.read('/api/favorites');
  sw.network(() => json({ user: { id: 'bob' } }));
  assert.equal((await sw.fetch('/api/auth/login', { method: 'POST', body: '{}' })).status, 200);
  assert.equal((await sw.message({ type: 'OFFLINE_STATUS' })).owner, 'bob');
  sw.network(() => { throw new Error('NAS down'); });
  assert.equal((await sw.read('/api/favorites')).status, 503);
});

test('shared assets survive pruning their original build cache', async () => {
  const sw = harness();
  const path = `${origin}/_next/static/shared.js`;
  await (await sw.caches.open('showverse-assets-older')).put(path, new Response('shared module'));
  sw.network(() => { throw new Error('offline'); });
  assert.equal(await (await sw.fetch('/_next/static/shared.js')).text(), 'shared module');
  await sw.message({ type: 'PRUNE_BUILDS' });
  assert.equal(await (await sw.fetch('/_next/static/shared.js')).text(), 'shared module');
});

test('availability is account scoped and detail display queries reuse the saved title', async () => {
  const sw = harness(); await sw.login('alice');
  sw.network(() => new Response('<html>Title with complete data</html>', { headers: { 'Content-Type': 'text/html' } }));
  await sw.navigate('/details/movie/42');
  assert.equal((await sw.message({ type: 'OFFLINE_HAS_ROUTE', path: '/details/movie/42?from=profile#cast' })).available, true);
  assert.equal((await sw.message({ type: 'OFFLINE_HAS_ROUTE', path: '/details/movie/99' })).available, false);
  assert.equal((await sw.message({ type: 'OFFLINE_HAS_ROUTE', path: 'https://other.test/details/movie/42' })).available, false);
  await sw.login('bob');
  assert.equal((await sw.message({ type: 'OFFLINE_HAS_ROUTE', path: '/details/movie/42' })).available, false);
});

test('a page with an unavailable entry chunk is not advertised as saved', async () => {
  const sw = harness(); await sw.login('alice');
  sw.network((request) => new URL(request.url).pathname.startsWith('/_next/')
    ? new Response('unavailable', { status: 503 })
    : new Response('<html><script src="/_next/static/missing.js"></script></html>', { headers: { 'Content-Type': 'text/html' } }));
  await sw.navigate('/details/movie/42');
  assert.equal((await sw.message({ type: 'OFFLINE_HAS_ROUTE', path: '/details/movie/42' })).available, false);
});

test('worker-owned title preparation saves the document and supporting reads', async () => {
  const sw = harness(); await sw.login('alice');
  const reads = [];
  sw.network((request) => {
    const path = new URL(request.url).pathname; reads.push(path);
    if (path === '/api/auth/me') return json({ authenticated: true, user: { id: 'alice' } });
    if (path.startsWith('/details/')) return new Response('<html>Complete series</html>', { headers: { 'Content-Type': 'text/html' } });
    return json({ watched: true, rating: 9 });
  });
  const result = await sw.message({ type: 'OFFLINE_PREPARE_TITLE', mediaType: 'tv', id: 42, seasons: [1, 2] });
  assert.equal(result.ok, true);
  assert(reads.includes('/api/tmdb/tv/42/season/2'));
  sw.network(() => { throw new Error('NAS off'); });
  assert.match(await (await sw.navigate('/details/tv/42?from=history')).text(), /Complete series/);
  assert.equal((await (await sw.read('/api/trakt/item/status?type=show&tmdbId=42')).json()).rating, 9);
});

// Guardar la copia sin conexión NO puede retener la respuesta: antes cada
// petición de la página esperaba a que el worker leyera el cuerpo entero, lo
// parseara y lo escribiera en Cache Storage, y en producción (único entorno con
// worker) toda la app iba más lenta que en local.
const never = () => new Promise(() => {});
function stallWrites(sw) {
  const open = sw.caches.open;
  sw.caches.open = async (name) => ({ ...(await open(name)), put: never });
}
const within = (promise, ms = 200) => Promise.race([promise, new Promise((_, fail) => setTimeout(() => fail(new Error('response held by the cache write')), ms))]);

test('a page API read is answered before its offline snapshot is written', async () => {
  const sw = harness(); await sw.login('alice');
  sw.network(() => json({ items: [1, 2, 3] }));
  stallWrites(sw);
  const response = await within(sw.fetch('/api/favorites'));
  assert.deepEqual(await response.json(), { items: [1, 2, 3] });
});

test('the deferred snapshot is still saved for offline use', async () => {
  const sw = harness(); await sw.login('alice');
  sw.network(() => json({ items: [7] }));
  await sw.fetch('/api/favorites');
  await sw.settle();
  sw.network(() => new Response('NAS down', { status: 502 }));
  assert.deepEqual(await (await sw.read('/api/favorites')).json(), { items: [7] });
});

test('a page document is answered before its assets are copied', async () => {
  const sw = harness(); await sw.login('alice');
  sw.network((request) => new URL(request.url).pathname.startsWith('/_next/')
    ? never()
    : new Response('<html><script src="/_next/static/entry.js"></script>Home</html>', { headers: { 'Content-Type': 'text/html' } }));
  const response = await within(sw.fetch('/favorites', { headers: { Accept: 'text/html' } }));
  assert.match(await response.text(), /Home/);
});

test('static chunks and images are answered before being cached', async () => {
  const sw = harness();
  sw.network(() => new Response('chunk'));
  stallWrites(sw);
  assert.equal(await (await within(sw.fetch('/_next/static/chunk.js'))).text(), 'chunk');
});

test('a title saved recently in this build is not prepared again', async () => {
  const sw = harness(); await sw.login('alice');
  let reads = 0;
  sw.network((request) => {
    reads++;
    const path = new URL(request.url).pathname;
    if (path === '/api/auth/me') return json({ authenticated: true, user: { id: 'alice' } });
    if (path.startsWith('/details/')) return new Response('<html>Movie</html>', { headers: { 'Content-Type': 'text/html' } });
    return json({ ok: true });
  });
  assert.equal((await sw.message({ type: 'OFFLINE_PREPARE_TITLE', mediaType: 'movie', id: 42 })).ok, true);
  const first = reads;
  assert.equal((await sw.message({ type: 'OFFLINE_PREPARE_TITLE', mediaType: 'movie', id: 42 })).ok, true);
  assert.equal(reads, first);
});

// Las portadas de TMDb llegan como peticiones `no-cors` de <img>. Guardadas por
// el worker eran respuestas OPACAS, y Chrome apunta cada una como ~7 MB de cuota
// por relleno de seguridad: 519 portadas del dashboard ocupaban 3,9 GB, la cuota
// se agotaba y la copia sin conexión fallaba y se rehacía una y otra vez.
const poster = 'https://image.tmdb.org/t/p/w342/poster.jpg';

test('posters go straight to the network and the HTTP cache, not through the worker', async () => {
  const sw = harness();
  let answered = false;
  const { listeners } = sw;
  listeners.fetch({ request: new Request(poster, { mode: 'no-cors' }), respondWith: () => { answered = true; }, waitUntil: () => {} });
  assert.equal(answered, false);
});

test('activation drops the old cache of opaque posters', async () => {
  const sw = harness();
  await (await sw.caches.open('showverse-offline-images-v1')).put(poster, new Response('opaque'));
  await sw.activate();
  assert.equal(sw.stores.has('showverse-offline-images-v1'), false);
});

// Las lecturas de la copia sin conexión van en segundo plano y algunas son
// pesadas (historial completo). Cortarlas a los 6 s no paraba al servidor, que
// las seguía calculando, y como contaban como fallo se repetían en cada copia.
test('offline-copy reads get a longer timeout than page reads', async () => {
  const sw = harness(); await sw.login('alice');
  const timeouts = [];
  const realSetTimeout = sw.context.setTimeout;
  sw.context.setTimeout = (fn, ms) => { timeouts.push(ms); return realSetTimeout(fn, 0 * ms + 1e9); };
  sw.network(() => json({ items: [] }));
  await sw.read('/api/favorites');
  await sw.read('/api/trakt/history?limit=all', { headers: { 'X-Showverse-Prepare': '1' } });
  assert.equal(timeouts[0], 6000);
  assert(timeouts[1] >= 60000);
});

test('one failed health probe does not switch the app to read-only', async () => {
  const sw = harness();
  let probes = 0;
  sw.network((request) => {
    if (new URL(request.url).pathname !== '/api/health') return json({ items: [] });
    probes += 1;
    if (probes === 1) throw new TypeError('net::ERR_NETWORK_CHANGED');
    return json({ ok: true });
  });
  const response = await sw.context.health(new Request(`${origin}/api/health`));
  assert.equal(response.status, 200);
  assert.equal(probes, 2);
  assert.equal((await sw.message({ type: 'OFFLINE_STATUS' })).online, true);
  assert.ok(!sw.messages.some((m) => m.type === 'OFFLINE_CONNECTION' && m.online === false));
});

test('two failed health probes do switch the app to read-only', async () => {
  const sw = harness();
  let probes = 0;
  sw.network((request) => {
    if (new URL(request.url).pathname === '/api/health') probes += 1;
    return json({ ok: false }, 503);
  });
  await sw.context.health(new Request(`${origin}/api/health`));
  assert.equal(probes, 2);
  assert.equal((await sw.message({ type: 'OFFLINE_STATUS' })).online, false);
  assert.ok(sw.messages.some((m) => m.type === 'OFFLINE_CONNECTION' && m.online === false));
});

const html = (body) => new Response(`<html>${body}</html>`, { headers: { 'Content-Type': 'text/html' } });

test('cold start without a copy of the last page opens a saved page instead of a blank screen', async () => {
  const sw = harness(); await sw.login('alice');
  sw.network(() => html('Inicio'));
  await sw.navigate('/');
  sw.network(() => new Response('NAS down', { status: 502 }));
  sw.closeWindows();
  const response = await sw.fetch('/details/tv/77?season=2', { headers: { Accept: 'text/html' } });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('Location'), `${origin}/`);
});

test('cold start with nothing saved fails the load so the app can explain it', async () => {
  const sw = harness(); await sw.login('alice');
  sw.network(() => new Response('NAS down', { status: 502 }));
  sw.closeWindows();
  const response = await sw.fetch('/details/tv/77', { headers: { Accept: 'text/html' } });
  assert.equal(response.type, 'error');
});

test('a page served from the saved copy is told so, to show the offline notice at once', async () => {
  const sw = harness(); await sw.login('alice');
  sw.network(() => html('Inicio'));
  await sw.navigate('/');
  sw.network(() => new Response('NAS down', { status: 502 }));
  sw.closeWindows();
  const response = await sw.fetch('/', { headers: { Accept: 'text/html' } }, 'window-2');
  assert.match(await response.text(), /Inicio/);
  assert.equal((await sw.message({ type: 'OFFLINE_STATUS' }, { id: 'window-2' })).servedOffline, true);
  assert.equal((await sw.message({ type: 'OFFLINE_STATUS' }, { id: 'window-1' })).servedOffline, false);
});

// Al cambiar de idioma la página pide OFFLINE_CLEAR y recarga: lo guardado en el
// anterior no puede volver a salir, tampoco sin sesión iniciada.
test('clearing the copy also drops what a signed-out visitor had saved', async () => {
  const sw = harness();
  sw.network(() => json({ title: 'El Padrino' }));
  await sw.read('/api/tmdb/title-meta?id=238');
  await sw.message({ type: 'OFFLINE_CLEAR' });
  sw.network(() => { throw new Error('offline'); });
  assert.equal((await sw.read('/api/tmdb/title-meta?id=238')).status, 503);
});

test('a read in flight while the copy is cleared is not saved in the old language', async () => {
  const sw = harness();
  let resolve;
  sw.network(() => new Promise((done) => { resolve = done; }));
  const request = sw.read('/api/tmdb/title-meta?id=238');
  while (!resolve) await new Promise((done) => setImmediate(done));
  await sw.message({ type: 'OFFLINE_CLEAR' });
  resolve(json({ title: 'El Padrino' })); await request;
  sw.network(() => { throw new Error('offline'); });
  assert.equal((await sw.read('/api/tmdb/title-meta?id=238')).status, 503);
});

test('offline messages follow the chosen language', async () => {
  const sw = harness(); sw.network(() => { throw new Error('offline'); });
  await sw.context.connectivity(false);
  const read = async () => (await (await sw.read('/api/favorites')).json()).error;
  assert.match(await read(), /^There is no saved copy/, 'sin cookie, en inglés');
  sw.language('es');
  const write = async () => (await (await sw.fetch('/api/trakt/ratings', { method: 'POST', body: '{}' })).json()).error;
  assert.match(await read(), /^No hay una copia/); assert.match(await write(), /^Modo sin conexión/);
  sw.language('en');
  assert.equal(await read(), 'There is no saved copy of this data on this device.');
  assert.equal(await write(), 'Offline mode: view only. No changes have been saved.');
});

test('title preparation asks for seasons with the URL the English page uses', async () => {
  const sw = harness(); await sw.login('alice'); sw.language('en');
  sw.network((request) => {
    const path = new URL(request.url).pathname;
    if (path === '/api/auth/me') return json({ authenticated: true, user: { id: 'alice' } });
    if (path.startsWith('/details/')) return new Response('<html>Series</html>', { headers: { 'Content-Type': 'text/html' } });
    return json({ url: request.url });
  });
  await sw.message({ type: 'OFFLINE_PREPARE_TITLE', mediaType: 'tv', id: 42, seasons: [1] });
  sw.network(() => { throw new Error('offline'); });
  assert.equal((await sw.read('/api/tmdb/tv/42/season/1?language=en-US')).status, 200);
});
