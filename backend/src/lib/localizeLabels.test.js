import test from 'node:test';
import assert from 'node:assert/strict';
import { ACHIEVEMENTS } from '../level/achievements.js';
import { TIERS } from '../level/curve.js';
import { XP_SOURCES } from '../level/rules.js';
import { PERSONAS } from './yearInReviewCore.js';
import { GENRE_NAMES } from './neuralGraphCore.js';
import { localizeLabels, localizeRecap, ENGLISH_LABELS, englishGenre } from './localizeLabels.js';

test('cada logro, rango, fuente de XP y perfil tiene su texto inglés', () => {
  for (const { id } of ACHIEVEMENTS) {
    assert.ok(ENGLISH_LABELS.achievements[id]?.name && ENGLISH_LABELS.achievements[id]?.description, id);
  }
  for (const { id } of TIERS) assert.ok(ENGLISH_LABELS.tiers[id], id);
  for (const { key } of XP_SOURCES) assert.ok(ENGLISH_LABELS.sources[key], key);
  for (const id of Object.keys(PERSONAS)) {
    const persona = ENGLISH_LABELS.personas[id];
    assert.ok(persona?.name && persona.tagline && persona.description, id);
  }
  for (const name of Object.values(GENRE_NAMES)) assert.ok(ENGLISH_LABELS.genres[name], name);
});

test('traduce logros, rango y fuentes sobre una copia, sin tocar textos ajenos', () => {
  const payload = {
    tier: TIERS[0],
    breakdown: [{ key: 'movies', label: 'Películas vistas', xp: 10 }],
    achievements: { items: [{ ...ACHIEVEMENTS[0], unlocked: true }] },
    lists: [{ id: 'maraton', name: 'Mi maratón' }],
  };
  const before = structuredClone(payload);
  const result = localizeLabels(payload);
  assert.equal(result.tier.name, 'Viewer');
  assert.equal(result.breakdown[0].label, 'Movies watched');
  assert.equal(result.achievements.items[0].description, 'Mark your first movie as watched.');
  assert.equal(result.lists[0].name, 'Mi maratón');
  assert.deepEqual(payload, before);
});

test('traduce el resumen del año sobre una copia', () => {
  const recap = {
    monthly: { months: [{ month: 1, label: 'enero' }], peak: { month: 1, label: 'enero' } },
    rhythm: {
      weekdays: [{ day: 'lunes', count: 3 }],
      peakWeekday: 'lunes',
      slots: [{ id: 'noche', label: 'Por la noche' }],
      topSlot: { id: 'noche', label: 'Por la noche' },
    },
    world: {
      languages: [{ code: 'ja', name: 'Japonés' }],
      countries: [{ code: 'DE', name: 'Alemania' }],
      discovery: { code: 'ja', name: 'Japonés' },
    },
    genres: { top: [{ name: 'Ciencia ficción', covers: [{ title: 'Sin título' }] }] },
    persona: {
      id: 'cinefilo', ...PERSONAS.cinefilo,
      secondary: { id: 'fiel', name: 'El Fiel' },
      traits: [{ id: 'critico', name: 'El Crítico', score: 1 }],
    },
    milestones: { achievements: [{ id: 'maraton', name: 'Maratón', description: '5 películas vistas en un mismo día.' }] },
  };
  const before = structuredClone(recap);
  const result = localizeRecap(recap);
  assert.equal(result.monthly.months[0].label, 'January');
  assert.equal(result.monthly.peak.label, 'January');
  assert.equal(result.rhythm.weekdays[0].day, 'Monday');
  assert.equal(result.rhythm.peakWeekday, 'Monday');
  assert.equal(result.rhythm.topSlot.label, 'At night');
  assert.equal(result.world.languages[0].name, 'Japanese');
  assert.equal(result.world.discovery.name, 'Japanese');
  assert.equal(result.world.countries[0].name, 'Germany');
  assert.equal(result.genres.top[0].name, 'Science Fiction');
  assert.equal(result.genres.top[0].covers[0].title, 'Untitled');
  assert.equal(result.persona.name, 'The Cinephile');
  assert.equal(result.persona.secondary.name, 'The Loyalist');
  assert.equal(result.persona.traits[0].name, 'The Critic');
  assert.equal(result.milestones.achievements[0].name, 'Marathon');
  assert.deepEqual(recap, before);
});

test('un año vacío no falla y un género desconocido se queda igual', () => {
  assert.deepEqual(localizeRecap({ year: 2020, empty: true }), { year: 2020, empty: true });
  assert.equal(englishGenre('Kids'), 'Kids');
});
