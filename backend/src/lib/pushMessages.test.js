import assert from 'node:assert/strict';
import test from 'node:test';
import { alertUrl, buildPushMessages } from './pushMessages.js';

const NOW = Date.parse('2026-09-28T12:00:00.000Z');
const ago = (minutes) => new Date(NOW - minutes * 60_000).toISOString();

test('push: visto automático y su recordatorio van en UNA notificación', () => {
  const messages = buildPushMessages({
    events: [{ id: 'auto:1', type: 'auto_watched', tmdbId: 1399, mediaType: 'tv', season: 1, episode: 3, title: 'Juego de tronos', posterPath: '/p.jpg', createdAt: ago(1) }],
    reminders: [{ id: 'r1', type: 'reminder', level: 'episode', tmdbId: 1399, mediaType: 'tv', season: 1, episode: 3, title: 'Juego de tronos', createdAt: ago(1), needsRating: true, needsReview: false }],
  }, { now: NOW });
  assert.equal(messages.length, 1);
  assert.deepEqual(messages[0].alertIds, ['auto:1', 'r1']);
  assert.equal(messages[0].title, 'Juego de tronos');
  assert.equal(messages[0].body, 'Has terminado S01E03. Puntúa el episodio S01E03');
  assert.equal(messages[0].url, '/details/tv/1399/season/1/episode/3');
  assert.equal(messages[0].image, 'https://image.tmdb.org/t/p/w342/p.jpg');
  assert.equal(messages[0].tag, 'tsv:tv:1399');
  assert.equal(messages[0].type, 'auto_watched');
});

test('push: textos de película, temporada y serie', () => {
  const reminders = [
    { id: 'm', level: 'movie', tmdbId: 603, mediaType: 'movie', title: 'Matrix', createdAt: ago(3), needsRating: true, needsReview: true },
    { id: 's', level: 'season', tmdbId: 1, mediaType: 'tv', season: 2, episode: null, title: 'A', createdAt: ago(2), needsRating: true, needsReview: false },
    { id: 'w', level: 'show', tmdbId: 2, mediaType: 'tv', season: null, episode: null, title: 'B', createdAt: ago(1), needsRating: false, needsReview: true },
  ];
  const bodies = buildPushMessages({ reminders }, { now: NOW }).map((m) => [m.body, m.url]);
  assert.deepEqual(bodies, [
    ['Puntúa y reseña la película', '/details/movie/603'],
    ['Puntúa la temporada 2', '/details/tv/1/season/2'],
    ['Escribe tu reseña', '/details/tv/2'],
  ]);
});

test('push: ni alertas viejas ni ya enviadas', () => {
  const events = [
    { id: 'old', type: 'show_completed', tmdbId: 1, mediaType: 'tv', createdAt: ago(60) },
    { id: 'sent', type: 'cw_added', tmdbId: 2, mediaType: 'tv', season: 1, episode: 1, platform: 'netflix', createdAt: ago(1) },
    { id: 'new', type: 'cw_added', tmdbId: 3, mediaType: 'movie', platform: 'primevideo', createdAt: ago(1) },
  ];
  const messages = buildPushMessages({ events }, { now: NOW, delivered: new Set(['sent']) });
  assert.deepEqual(messages.map((m) => m.alertIds), [['new']]);
  assert.equal(messages[0].body, 'Añadida a Continuar viendo · Prime Video');
});

test('push: url de la ficha', () => {
  assert.equal(alertUrl({ tmdbId: 5, mediaType: 'tv' }), '/details/tv/5');
  assert.equal(alertUrl({ tmdbId: 0, mediaType: 'tv' }), '/');
});

test('push: nuevo seguidor, solo y al perfil', () => {
  const follower = { username: 'ana b', displayName: 'Ana', avatarUrl: 'https://x/a.png' };
  const messages = buildPushMessages({
    events: [
      { id: 'follower:1', type: 'new_follower', follower, createdAt: ago(1) },
      { id: 'follower:2', type: 'new_follower', follower: { username: 'luis', displayName: 'Luis', avatarUrl: null }, createdAt: ago(2) },
    ],
  }, { now: NOW });
  assert.equal(messages.length, 2);
  const ana = messages.find((m) => m.alertIds[0] === 'follower:1');
  assert.equal(ana.type, 'new_follower');
  assert.equal(ana.title, 'Ana');
  assert.equal(ana.body, 'Ha empezado a seguirte');
  assert.equal(ana.url, '/u/ana%20b');
  assert.equal(ana.image, 'https://x/a.png');
  assert.equal(ana.tag, 'tsv:follower:ana b');
});

test('push: un avatar data: no viaja en el mensaje', () => {
  const [message] = buildPushMessages({
    events: [{ id: 'follower:3', type: 'new_follower', follower: { username: 'eva', displayName: 'Eva', avatarUrl: 'data:image/webp;base64,AAAA' }, createdAt: ago(1) }],
  }, { now: NOW });
  assert.equal(message.image, null);
});

test('push: temporada completada y su recordatorio van juntos y llevan a la temporada', () => {
  const messages = buildPushMessages({
    events: [{ id: 'season-completed:1399:2', type: 'season_completed', tmdbId: 1399, mediaType: 'tv', season: 2, episode: null, title: 'Juego de tronos', createdAt: ago(1) }],
    reminders: [{ id: 'r', type: 'reminder', level: 'season', tmdbId: 1399, mediaType: 'tv', season: 2, episode: null, title: 'Juego de tronos', createdAt: ago(1), needsRating: true, needsReview: false }],
  }, { now: NOW });
  assert.equal(messages.length, 1);
  assert.equal(messages[0].body, 'Has completado la temporada 2. Puntúa la temporada 2');
  assert.equal(messages[0].url, '/details/tv/1399/season/2');
  assert.equal(messages[0].type, 'season_completed');
});

test('push: las invitaciones a listas llevan a la lista y no se mezclan entre sí', () => {
  const actor = { username: 'ana', displayName: 'Ana', avatarUrl: 'https://x/a.png' };
  const messages = buildPushMessages({
    events: [
      { id: 'list-invite:1', type: 'list_invite', actor, list: { id: 'l1', name: 'Noches de cine' }, createdAt: ago(2) },
      { id: 'list-accepted:2', type: 'list_accepted', actor, list: { id: 'l2', name: 'Terror' }, createdAt: ago(1) },
      { id: 'follower:9', type: 'new_follower', follower: actor, createdAt: ago(3) },
    ],
  }, { now: NOW });
  assert.equal(messages.length, 3);
  const [, invite, accepted] = messages;
  assert.equal(invite.type, 'list_invite');
  assert.equal(invite.title, 'Ana');
  assert.equal(invite.body, 'Te invita a colaborar en la lista «Noches de cine»');
  assert.equal(invite.url, '/lists/l1');
  assert.equal(invite.image, 'https://x/a.png');
  assert.equal(accepted.body, 'Ya colabora en tu lista «Terror»');
  assert.equal(accepted.url, '/lists/l2');
});

test('push: textos en inglés', () => {
  const at = ago(1);
  const base = { tmdbId: 1, mediaType: 'tv', title: 'A', createdAt: at };
  const events = [
    { ...base, id: '1', type: 'cw_added', season: 1, episode: 2, platform: 'netflix' },
    { ...base, id: '2', tmdbId: 2, type: 'cw_added' },
    { ...base, id: '3', tmdbId: 3, type: 'auto_watched', season: 1, episode: 3 },
    { ...base, id: '4', tmdbId: 4, mediaType: 'movie', type: 'auto_watched' },
    { ...base, id: '5', tmdbId: 5, type: 'season_completed', season: 2 },
    { ...base, id: '6', tmdbId: 6, type: 'show_completed' },
    { ...base, id: '7', tmdbId: 7, mediaType: 'movie', type: 'collection_next', afterTitle: 'The Matrix' },
    { id: '8', type: 'new_follower', follower: { username: 'ana' }, createdAt: at },
    { id: '9', type: 'list_invite', list: { id: 'l', name: 'Cine' }, createdAt: at },
    { id: '10', type: 'list_accepted', list: { id: 'l', name: 'Cine' }, createdAt: at },
  ];
  const reminders = [
    { ...base, id: 'a', tmdbId: 11, level: 'episode', season: 1, episode: 3, needsRating: true },
    { ...base, id: 'b', tmdbId: 12, level: 'season', season: 2, needsRating: true, needsReview: true },
    { ...base, id: 'c', tmdbId: 13, mediaType: 'movie', needsRating: true },
    { ...base, id: 'd', tmdbId: 14, needsRating: false, needsReview: true },
  ];
  const bodies = buildPushMessages({ events, reminders }, { now: NOW, language: 'en' }).map((m) => m.body);
  assert.deepEqual(bodies, [
    'S01E02 was added to Continue watching · Netflix',
    'Added to Continue watching',
    'You finished S01E03',
    'You finished the movie',
    'You completed season 2',
    'You completed the series',
    'Next in the saga after The Matrix',
    'Started following you',
    'Invited you to collaborate on the list “Cine”',
    'Now collaborates on your list “Cine”',
    'Rate episode S01E03',
    'Rate and review season 2',
    'Rate the movie',
    'Write your review',
  ]);
});
