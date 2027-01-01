import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import reliability from './sync-reliability.js';
const source = await readFile(new URL('./content.js', import.meta.url), 'utf8');

function player() {
  let tick, clock = 100_000, episode = 1, override = null;
  const sent = [], listeners = {};
  const video = { readyState: 4, duration: 1000, currentTime: 100, clientWidth: 800, clientHeight: 500, addEventListener() {} };
  const context = {
    console: { log() {}, warn() {} },
    Date: class extends Date { static now() { return clock; } },
    setInterval: fn => { tick = fn; return 1; }, clearInterval() {},
    setTimeout, clearTimeout,
    location: { hostname: 'www.netflix.com', href: 'https://www.netflix.com/watch/series' },
    navigator: {},
    document: { title: 'Test Show', querySelectorAll: selector => selector === 'video' ? [video] : [], getElementById: () => null, addEventListener() {} },
    window: { addEventListener: (name, fn) => { listeners[name] = fn; } },
    // La detección se sustituye por una señal controlada: lo que se prueba aquí es
    // el TRANSPORTE (reintentos, respuestas tardías, cierre de pestaña), no la
    // lectura del reproductor — eso lo cubre players.test.js con DOM real.
    self: { TSVSyncReliability: reliability, TSVDetection: {
      isBarePlatformName: () => false,
      composePlaybackSignal: () => ({ contentId: 'series', ...(override || { showName: 'Test Show', episodeName: `Episode ${episode}`, season: 1, episode }), durationSec: video.duration, positionSec: video.currentTime }),
      fillMissingTitles: signal => signal,
      pickProgressPoint: (live, cached) => live || cached,
    } },
    chrome: { runtime: { id: 'test', sendMessage: (message, callback) => { sent.push({ message, callback }); } },
      storage: { local: { get: (_keys, callback) => callback({ indicatorEnabled: false }) }, onChanged: { addListener() {} } } },
  };
  vm.runInNewContext(source, context);
  return { tick: () => tick(), sent, advance: ms => { clock += ms; }, episode: n => { episode = n; }, show: fields => { override = fields; }, close: () => listeners.pagehide(), video };
}

test('the actual content script retries a transient resolution failure after backoff', () => {
  const p = player(); p.tick();
  p.sent.find(x => x.message.action === 'syncWatch').callback({ success: false, status: 503 });
  p.tick();
  assert.equal(p.sent.filter(x => x.message.action === 'syncWatch').length, 1);
  p.advance(6000); p.tick();
  assert.equal(p.sent.filter(x => x.message.action === 'syncWatch').length, 2);
});
test('a late episode response cannot overwrite the next episode', () => {
  const p = player(); p.tick();
  const first = p.sent.find(x => x.message.action === 'syncWatch');
  p.episode(2); p.tick();
  const second = p.sent.filter(x => x.message.action === 'syncWatch')[1];
  second.callback({ success: true, synced: { tmdbId: 22, mediaType: 'tv', season: 1, episode: 2 } });
  first.callback({ success: true, synced: { tmdbId: 11, mediaType: 'tv', season: 1, episode: 1 } });
  p.advance(31_000); p.tick();
  assert.ok(p.sent.filter(x => x.message.action === 'syncProgress').every(x => x.message.tmdbId === 22));
});
test('closing before resolution preserves the final observation for offline recovery', () => {
  const p = player(); p.tick(); p.video.currentTime = 950; p.close();
  const pending = p.sent.find(x => x.message.action === 'queuePlayback');
  assert.equal(pending.message.positionSec, 950);
  assert.equal(pending.message.episode, 1);
});

// Película ya resuelta: al acabar, la plataforma pinta el «T1:E1» de lo siguiente
// y «Little Women» (2019) pasaba a ser el episodio 1 de «Tales of Little Women».
const watches = p => p.sent.filter(x => x.message.action === 'syncWatch');
const progress = p => p.sent.filter(x => x.message.action === 'syncProgress');
function film({ duration = 8100, title = 'Little Women', mediaType = 'movie' } = {}) {
  const p = player();
  p.video.duration = duration; p.video.currentTime = 600;
  p.show({ movieTitle: title });
  p.tick();
  watches(p)[0].callback({ success: true, synced: { tmdbId: 331482, mediaType, title } });
  return p;
}
const FOREIGN_BADGE = { showName: 'Little Women', season: 1, episode: 1 };

test('a finished film never turns into a series because of a foreign episode badge', () => {
  const p = film();
  p.advance(31_000); p.video.currentTime = 7600; p.tick();
  progress(p).at(-1).callback({ success: true, completed: true });
  p.show(FOREIGN_BADGE); p.advance(31_000); p.video.currentTime = 7700; p.tick();
  p.advance(120_000); p.tick(); p.close();
  assert.equal(watches(p).length, 1);
  assert.ok(progress(p).every(x => x.message.tmdbId === 331482));
  assert.ok(p.sent.filter(x => x.message.action === 'queuePlayback').every(x => !x.message.showName && x.message.episode == null));
});
test('a film keeps its progress while a foreign episode badge is on screen', () => {
  const p = film();
  p.show(FOREIGN_BADGE); p.advance(31_000); p.video.currentTime = 4000; p.tick();
  assert.equal(watches(p).length, 1);
  assert.equal(progress(p).at(-1).message.positionSeconds, 4000);
  assert.equal(progress(p).at(-1).message.mediaType, 'movie');
});
test('an autoplay clip under the film title neither resolves nor overwrites its position', () => {
  const p = film();
  p.advance(31_000); p.video.currentTime = 7000; p.tick();
  p.show(FOREIGN_BADGE); p.video.duration = 1500; p.video.currentTime = 90;
  p.advance(31_000); p.tick(); p.close();
  assert.equal(watches(p).length, 1);
  assert.ok(progress(p).slice(1).every(x => x.message.positionSeconds === 7000 && x.message.runtimeSeconds === 8100));
});
test('the title of the next recommendation does not replace a film watched for a while', () => {
  const p = film();
  p.advance(20 * 60_000); p.video.currentTime = 7900;
  p.show({ showName: 'Bridgerton', season: 1, episode: 1 }); p.tick();
  assert.equal(watches(p).length, 1);
});
test('the film lock lets real changes through', () => {
  const next = film();
  next.show({ showName: 'Bridgerton', season: 1, episode: 1 }); next.video.duration = 3400; next.tick();
  assert.equal(watches(next).length, 2, 'another video with another title');
  const short = film({ duration: 3000 });
  short.show(FOREIGN_BADGE); short.tick();
  assert.equal(watches(short).length, 2, 'an episode first read as a film');
  const long = film({ title: 'The Piggyback' });
  long.show({ showName: 'Stranger Things', season: 4, episode: 9 }); long.advance(20_000); long.tick();
  assert.equal(watches(long).length, 2, 'a long episode whose series appears seconds later');
  const metadata = film();
  metadata.show({ ...FOREIGN_BADGE, identitySource: 'netflix_metadata' }); metadata.tick();
  assert.equal(watches(metadata).length, 2, 'platform metadata wins');
});

// Crunchyroll web: el <video> está en un iframe (static.crunchyroll.com) y el
// título en la página principal. El iframe solo informa; la página sincroniza.
function crunchyroll({ subframe }) {
  let tick, clock = 100_000;
  const sent = [], posted = [], listeners = {};
  const video = { readyState: 4, duration: 1440, currentTime: 300, clientWidth: 800, clientHeight: 450, paused: false, ended: false, addEventListener() {} };
  const host = subframe ? 'static.crunchyroll.com' : 'www.crunchyroll.com';
  const location = { hostname: host, href: `https://${host}/watch/GZ7UV13VE` };
  const win = { addEventListener: (name, fn) => { listeners[name] = fn; } };
  win.self = win;
  win.top = subframe ? { postMessage: (data) => posted.push(data) } : win;
  const context = {
    console: { log() {}, warn() {} },
    Date: class extends Date { static now() { return clock; } },
    setInterval: fn => { tick = fn; return 1; }, clearInterval() {},
    setTimeout, clearTimeout, URL,
    location,
    navigator: {},
    document: { title: 'Frieren', querySelectorAll: selector => selector === 'video' && subframe ? [video] : [], getElementById: () => null, addEventListener() {} },
    window: win,
    self: { TSVSyncReliability: reliability, TSVDetection: {
      isBarePlatformName: () => false,
      composePlaybackSignal: (i) => ({ contentId: 'GZ7UV13VE', showName: 'Frieren', episodeName: 'La promesa', episode: 12, durationSec: i.durationSec, positionSec: i.positionSec }),
      fillMissingTitles: signal => signal,
      pickProgressPoint: (live, cached) => live || cached,
      stripPlatformPrefix: t => t,
      detectFromJsonLd: () => null,
      detectFromMeta: () => '',
    } },
    chrome: { runtime: { id: 'test', sendMessage: (message, callback) => { sent.push({ message, callback }); } },
      storage: { local: { get: (_keys, callback) => callback({ indicatorEnabled: false }) }, onChanged: { addListener() {} } } },
  };
  vm.runInNewContext(source, context);
  const message = (data, origin = 'https://static.crunchyroll.com') =>
    listeners.message({ data, origin, source: {} });
  return { tick: () => tick(), sent, posted, message, advance: ms => { clock += ms; }, video, location };
}

test('Crunchyroll player iframe only reports the video and never syncs on its own', () => {
  const p = crunchyroll({ subframe: true }); p.tick();
  assert.equal(p.sent.length, 0);
  assert.equal(p.posted.length, 1);
  assert.equal(p.posted[0].currentTime, 300);
  assert.equal(p.posted[0].duration, 1440);
});

test('Crunchyroll top page syncs progress using the iframe video', () => {
  const p = crunchyroll({ subframe: false });
  p.message({ source: 'tsv-player-frame', event: 'tick', currentTime: 300, duration: 1440, width: 800, height: 450 });
  p.tick();
  const watch = p.sent.find(x => x.message.action === 'syncWatch');
  assert.ok(watch, 'resolves the title playing in the iframe');
  assert.equal(watch.message.positionSec, 300);
  watch.callback({ success: true, synced: { tmdbId: 209867, mediaType: 'tv', season: 1, episode: 12 } });
  const progress = p.sent.find(x => x.message.action === 'syncProgress');
  assert.ok(progress, 'sends progress once resolved');
  assert.equal(progress.message.runtimeSeconds, 1440);
});

test('Crunchyroll top page ignores messages from other origins and stale state', () => {
  const p = crunchyroll({ subframe: false });
  p.message({ source: 'tsv-player-frame', currentTime: 300, duration: 1440 }, 'https://evil.example');
  p.tick();
  assert.equal(p.sent.filter(x => x.message.action === 'syncWatch').length, 0);
  p.message({ source: 'tsv-player-frame', currentTime: 300, duration: 1440 });
  p.location.href = 'https://www.crunchyroll.com/series/GY5P48XEY/frieren';
  p.tick();
  assert.equal(p.sent.filter(x => x.message.action === 'syncWatch').length, 0);
});

// Netflix desde el reproductor y sus metadatos (netflix-source.js): content.js
// real, con el módulo real, el mensaje de netflix-page.js y fetch simulado.
const netflixSource = (await import('./netflix-source.js')).default;
const STRANGER_THINGS = {
  video: {
    type: 'show', id: 80057281, title: 'Stranger Things', year: 2016, currentEpisode: 81091417,
    hiddenEpisodeNumbers: false,
    seasons: [{ seq: 4, episodes: [{ id: 81091417, seq: 5, title: 'Chapter Five: The Nina Project' }] }],
  },
};

function netflixWatch({ metadata = STRANGER_THINGS, hang = false } = {}) {
  let tick, clock = 100_000;
  const sent = [], fetched = [], listeners = {};
  const video = { readyState: 4, duration: 3100, currentTime: 600, clientWidth: 1280, clientHeight: 720, addEventListener() {} };
  const win = { addEventListener: (name, fn) => { listeners[name] = fn; } };
  const context = {
    console: { log() {}, warn() {} },
    Date: class extends Date { static now() { return clock; } },
    setInterval: fn => { tick = fn; return 1; }, clearInterval() {},
    setTimeout, clearTimeout,
    location: { hostname: 'www.netflix.com', href: 'https://www.netflix.com/watch/81091417', pathname: '/watch/81091417' },
    navigator: {},
    document: { title: 'Netflix', querySelectorAll: selector => selector === 'video' ? [video] : [], getElementById: () => null, addEventListener() {} },
    window: win,
    fetch: (url) => {
      fetched.push(url);
      if (hang) return new Promise(() => {});
      return Promise.resolve(metadata
        ? { ok: true, json: async () => metadata }
        : { ok: false, status: 404, json: async () => ({}) });
    },
    self: { TSVSyncReliability: reliability, TSVNetflix: netflixSource, TSVDetection: {
      isBarePlatformName: () => false,
      // Lo que queda en el DOM con el overlay oculto: una fila del catálogo.
      composePlaybackSignal: (i) => ({ contentId: '81091417', showName: 'Top 10 en España', episodeName: 'Fila', season: 1, episode: 1,
        durationSec: i.durationSec, positionSec: i.positionSec }),
      fillMissingTitles: signal => signal,
      pickProgressPoint: (live, cached) => live || cached,
    } },
    chrome: { runtime: { id: 'test', sendMessage: (message, callback) => { sent.push({ message, callback }); } },
      storage: { local: { get: (_keys, callback) => callback({ indicatorEnabled: false }) }, onChanged: { addListener() {} } } },
  };
  vm.runInNewContext(source, context);
  const player = (data) => listeners.message({ data: { source: 'tsv-netflix-player', ...data }, source: win });
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const watches = () => sent.filter(x => x.message.action === 'syncWatch');
  return { tick: () => tick(), sent, fetched, player, settle, watches, advance: ms => { clock += ms; } };
}

test('Netflix resolves with the metadata of the video the player reports, not the DOM', async () => {
  const p = netflixWatch();
  p.player({ videoId: '81091417', paused: false, buildId: 'v1' });
  p.tick();
  // Mientras llegan los metadatos no se resuelve con el DOM.
  assert.equal(p.watches().length, 0);
  assert.match(p.fetched[0], /memberapi\/release\/metadata\?languages=en-US&movieid=81091417$/);
  await p.settle();
  p.tick();
  const [watch] = p.watches();
  assert.equal(watch.message.showName, 'Stranger Things');
  assert.equal(watch.message.mainTitle, 'Stranger Things');
  assert.equal(watch.message.subTitle, 'Chapter Five: The Nina Project');
  assert.deepEqual([watch.message.season, watch.message.episode], [4, 5]);
  assert.equal(watch.message.contentId, '81091417');
  assert.equal(watch.message.identitySource, 'netflix_metadata');
  assert.equal(watch.message.releaseYear, 2016);
});

test('Netflix falls back to the DOM when there is no metadata', async () => {
  const p = netflixWatch({ metadata: null });
  p.tick();
  await p.settle();
  // Probó todas las variantes sin BUILD_IDENTIFIER y no reintenta en cada ciclo.
  assert.equal(p.fetched.length, 2);
  p.tick();
  const [watch] = p.watches();
  assert.equal(watch.message.showName, 'Top 10 en España');
  assert.equal(watch.message.identitySource, undefined);
  assert.equal(p.fetched.length, 2);
});

test('Netflix does not wait forever for metadata that never arrives', () => {
  const p = netflixWatch({ hang: true });
  p.tick();
  assert.equal(p.watches().length, 0);
  p.advance(7000); p.tick();
  assert.equal(p.watches().length, 1);
});

test('the video the player reports wins over the URL', async () => {
  const p = netflixWatch({ metadata: { video: { ...STRANGER_THINGS.video, currentEpisode: 81091418,
    seasons: [{ seq: 4, episodes: [{ id: 81091418, seq: 6, title: 'Chapter Six: The Dive' }] }] } } });
  p.player({ videoId: '81091418', paused: false });
  p.tick();
  assert.match(p.fetched[0], /movieid=81091418$/);
  await p.settle();
  p.tick();
  assert.deepEqual([p.watches()[0].message.contentId, p.watches()[0].message.episode], ['81091418', 6]);
});

// Ficha (navegando, sin vídeo): la tarjeta se pide una vez por título. Antes, si
// esa petición fallaba, no se volvía a intentar mientras la ficha siguiera abierta.
function detailPage() {
  let tick, clock = 100_000, title = 'HAIKYU!!', onStorage;
  const sent = [];
  const context = {
    console: { log() {}, warn() {} },
    Date: class extends Date { static now() { return clock; } },
    setInterval: fn => { tick = fn; return 1; }, clearInterval() {},
    setTimeout, clearTimeout, URL,
    location: { hostname: 'www.crunchyroll.com', href: 'https://www.crunchyroll.com/series/GY8VM8MWY' },
    navigator: {},
    document: { title: 'HAIKYU!!', querySelectorAll: () => [], getElementById: () => null, addEventListener() {} },
    window: { addEventListener() {} },
    self: {
      TSVSyncReliability: reliability,
      TSVDetection: { isBarePlatformName: () => false, isLearnedNotATitle: () => false, buildDetailsUrl: () => null },
      TSVBrowse: { detectBrowsingSignal: () => ({ mainTitle: title, showName: title, mediaTypeHint: 'tv' }) },
    },
    chrome: { runtime: { id: 'test', sendMessage: (message, callback) => { sent.push({ message, callback }); } },
      storage: { local: { get: (_keys, callback) => callback({}) }, onChanged: { addListener: fn => { onStorage = fn; } } } },
  };
  vm.runInNewContext(source, context);
  return {
    tick: () => tick(), advance: ms => { clock += ms; }, open: name => { title = name; },
    storage: changes => onStorage(changes, 'local'),
    asked: () => sent.filter(x => x.message.action === 'syncWatch').map(x => x.message.mainTitle),
    pending: () => sent.filter(x => x.message.action === 'syncWatch').at(-1).callback,
    answer(response) { this.pending()(response); },
  };
}

test('a title page asks again after a failed resolution, with backoff', () => {
  const p = detailPage(); p.tick();
  assert.equal(p.asked().length, 1);
  p.answer({ success: false, status: 503 });
  p.tick();
  assert.equal(p.asked().length, 1, 'not on the very next cycle');
  p.advance(6000); p.tick();
  assert.equal(p.asked().length, 2);
});

test('a title page gives up after a few failures and starts over with another title', () => {
  const p = detailPage(); p.tick();
  for (let i = 0; i < 10; i++) { p.answer({ success: false, status: 404 }); p.advance(10 * 60_000); p.tick(); }
  assert.equal(p.asked().length, 4);
  p.open('One Piece'); p.tick();
  p.answer({ success: false, status: 503 }); p.advance(6000); p.tick();
  assert.deepEqual(p.asked().slice(4), ['One Piece', 'One Piece']);
});

test('a title page does not ask again once resolved or when the text is not a title', () => {
  for (const response of [{ success: true, origin: 'https://x.test', synced: { tmdbId: 1 } }, { success: false, status: 422 }]) {
    const p = detailPage(); p.tick();
    p.answer(response); p.advance(10 * 60_000); p.tick();
    assert.equal(p.asked().length, 1);
  }
});

test('a late failure of the previous title does not touch the current one', () => {
  const p = detailPage(); p.tick();
  const late = p.pending();
  p.open('One Piece'); p.tick();
  p.answer({ success: true, origin: 'https://x.test', synced: { tmdbId: 1 } });
  late({ success: false, status: 503 });
  p.advance(10 * 60_000); p.tick();
  assert.deepEqual(p.asked(), ['HAIKYU!!', 'One Piece']);
});

test('connecting the extension with a title page open asks for it again', () => {
  const p = detailPage(); p.tick();
  p.answer({ success: false, error: 'sin conectar' });
  p.advance(10 * 60_000); p.tick();
  assert.equal(p.asked().length, 1, 'without a token retrying is pointless');
  p.storage({ netflixSyncToken: { newValue: 'nuevo' } }); p.tick();
  assert.equal(p.asked().length, 2);
});
