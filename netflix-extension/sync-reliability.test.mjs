import { test } from 'node:test';
import assert from 'node:assert/strict';
import reliability from './sync-reliability.js';
const { createOutbox, contentKey } = reliability;

test('a failed delivery survives worker restart with the same event identity', async () => {
  let state, clock = 0, attempts = [];
  const options = { read: async () => structuredClone(state), write: async v => { state = structuredClone(v); }, now: () => clock };
  const first = createOutbox({ ...options, send: async p => { attempts.push(p.eventId); throw Error('offline'); } });
  await first.enqueue('user-a', { eventId: 'one', positionSeconds: 20 });
  await first.drain('user-a');
  assert.equal(state.entries.length, 1);
  clock = 600_000;
  const restarted = createOutbox({ ...options, send: async p => { attempts.push(p.eventId); return { status: 200 }; } });
  await restarted.drain('user-a');
  assert.deepEqual(attempts, ['one', 'one']);
  assert.equal(state.entries.length, 0);
});
test('concurrent enqueue and drain do not erase newly recorded progress', async () => {
  let state, release;
  const outbox = createOutbox({ read: async () => structuredClone(state), write: async v => { state = structuredClone(v); },
    send: async p => { if (p.eventId === 'a') await new Promise(r => { release = r; }); return { status: 200 }; } });
  await outbox.enqueue('owner', { eventId: 'a' });
  const draining = outbox.drain('owner');
  await new Promise(r => setImmediate(r));
  await outbox.enqueue('owner', { eventId: 'b' });
  release(); await draining;
  assert.equal(state.entries.length, 0);
});
test('paused and unauthorized deliveries remain queued; new pairing cannot upload old data', async () => {
  let state, status = { paused: true }, sent = 0;
  const outbox = createOutbox({ read: async () => structuredClone(state), write: async v => { state = structuredClone(v); },
    send: async () => { sent++; return status; } });
  await outbox.enqueue('old', { eventId: 'old' }); await outbox.drain('old');
  assert.equal(state.entries.length, 1);
  status = { status: 401 }; await outbox.drain('old');
  assert.equal(state.entries.length, 1);
  await outbox.drain('new'); assert.equal(sent, 2);
  await outbox.enqueue('new', { eventId: 'new' });
  assert.deepEqual(state.entries.map(e => e.payload.eventId), ['new']);
});
test('series content IDs cannot hide an episode change', () => {
  assert.notEqual(contentKey('max', { contentId: 'series', season: 1, episode: 1 }), contentKey('max', { contentId: 'series', season: 1, episode: 2 }));
});

// ── Un evento que falla no puede dejar atascados a los demás ──
function memoryOutbox(respond) {
  const box = { state: undefined, clock: 0, sent: [] };
  box.outbox = createOutbox({
    read: async () => structuredClone(box.state),
    write: async v => { box.state = structuredClone(v); },
    now: () => box.clock,
    send: async p => { box.sent.push(p.eventId); return respond(p.eventId); },
  });
  box.pending = () => box.state.entries.map(e => e.payload.eventId);
  return box;
}
const OK = { status: 200, valid: true };
const DAY = 24 * 60 * 60_000;

for (const [name, failure] of [
  ['500', () => ({ status: 500 })],
  ['timeout', () => { throw Error('timeout'); }],
  ['unidentified title', () => ({ status: 404 })],
  ['2xx without confirmation', () => ({ status: 200, valid: false })],
]) {
  test(`a failing event (${name}) does not block the ones behind it`, async () => {
    const box = memoryOutbox(id => (id === 'bad' ? failure() : OK));
    for (const eventId of ['bad', 'b', 'c']) await box.outbox.enqueue('o', { eventId });
    await box.outbox.drain('o');
    assert.deepEqual(box.pending(), ['bad']);
    await box.outbox.enqueue('o', { eventId: 'd' });
    await box.outbox.drain('o');
    assert.deepEqual(box.pending(), ['bad']);
  });
}
test('a general outage stops after three failures and loses nothing', async () => {
  let up = false;
  const box = memoryOutbox(() => (up ? OK : { status: 503 }));
  const ids = ['a', 'b', 'c', 'd', 'e'];
  for (const eventId of ids) await box.outbox.enqueue('o', { eventId });
  await box.outbox.drain('o');
  assert.equal(box.sent.length, 3);
  box.clock = 30 * DAY;
  await box.outbox.drain('o');
  assert.deepEqual(box.pending(), ids);
  up = true; box.clock += DAY;
  await box.outbox.drain('o');
  assert.deepEqual(box.pending(), []);
});
test('rate limit holds the whole queue until Retry-After', async () => {
  let limited = true;
  const box = memoryOutbox(() => (limited ? { status: 429, retryAfter: 120_000 } : OK));
  for (const eventId of ['a', 'b']) await box.outbox.enqueue('o', { eventId });
  await box.outbox.drain('o');
  await box.outbox.enqueue('o', { eventId: 'c' });
  await box.outbox.drain('o');
  assert.equal(box.sent.length, 1);
  limited = false; box.clock = 120_000;
  await box.outbox.drain('o');
  assert.deepEqual(box.pending(), []);
});
test('an event is dropped only after a day failing while others are confirmed', async () => {
  const box = memoryOutbox(id => (id === 'bad' ? { status: 500 } : OK));
  await box.outbox.enqueue('o', { eventId: 'bad' });
  for (let i = 0; i < 6; i++) {
    box.clock = i * 3_600_000;
    await box.outbox.enqueue('o', { eventId: `ok-${i}` });
    await box.outbox.drain('o');
    assert.deepEqual(box.pending(), ['bad']);
  }
  box.clock = DAY + 3_600_000;
  await box.outbox.enqueue('o', { eventId: 'last' });
  await box.outbox.drain('o');
  assert.deepEqual(box.pending(), []);
});
test('connection failures do not use up the attempts to identify a title', async () => {
  let status = 503;
  const box = memoryOutbox(() => ({ status }));
  await box.outbox.enqueue('o', { eventId: 'a' });
  for (let i = 1; i <= 3; i++) { await box.outbox.drain('o'); box.clock = i * DAY; }
  status = 404;
  await box.outbox.drain('o');
  assert.deepEqual(box.pending(), ['a']);
});
