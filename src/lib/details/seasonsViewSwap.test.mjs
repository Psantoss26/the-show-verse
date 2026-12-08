import assert from 'node:assert/strict';
import test from 'node:test';

import {
  SEASON_ITEM_SELECTOR,
  seasonEnterKeyframes,
  seasonExitKeyframes,
  seasonFadeTargets,
} from './seasonsViewSwap.js';

const el = (className = '', children = []) => ({
  className,
  children,
  firstElementChild: children[0] ?? null,
});

test('de una tarjeta de cristal se funden sus hijos, no la caja', () => {
  const poster = el('relative z-10');
  const text = el('relative z-10 flex');
  const card = el('group relative bg-black/20 backdrop-blur-[50px]', [poster, text]);
  const item = el('', [card]);
  assert.deepEqual(seasonFadeTargets(item), [poster, text]);
});

test('un póster sin cristal se funde entero', () => {
  const item = el('', [el('group relative block aspect-[2/3]')]);
  assert.deepEqual(seasonFadeTargets(item), [item]);
});

test('una temporada vacía o sin className de texto se funde entera', () => {
  const empty = el('');
  assert.deepEqual(seasonFadeTargets(empty), [empty]);
  const svgLike = { className: { baseVal: 'backdrop-blur' }, children: [] };
  const item = { firstElementChild: svgLike };
  assert.deepEqual(seasonFadeTargets(item), [item]);
});

test('sin blur y sin layout: solo opacidad y transform', () => {
  for (const frames of [
    seasonEnterKeyframes(true),
    seasonEnterKeyframes(false),
    seasonExitKeyframes(true),
    seasonExitKeyframes(false),
  ]) {
    for (const frame of frames) {
      for (const key of Object.keys(frame)) assert.ok(['opacity', 'transform'].includes(key), key);
    }
  }
  // Los hijos del cristal no se mueven dentro de su caja quieta.
  assert.ok(seasonEnterKeyframes(false).every((frame) => !('transform' in frame)));
  assert.ok(seasonExitKeyframes(false).every((frame) => !('transform' in frame)));
});

test('la entrada va de 0 a 1 y la salida de 1 a 0', () => {
  for (const whole of [true, false]) {
    const enter = seasonEnterKeyframes(whole);
    const exit = seasonExitKeyframes(whole);
    assert.equal(enter[0].opacity, 0);
    assert.equal(enter.at(-1).opacity, 1);
    assert.equal(exit[0].opacity, 1);
    assert.equal(exit.at(-1).opacity, 0);
  }
});

test('el selector apunta a las temporadas', () => {
  assert.equal(SEASON_ITEM_SELECTOR, '[data-season-item]');
});
