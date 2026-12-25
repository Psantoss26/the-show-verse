import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'

import {
  ARTWORK_PREFERENCES_CACHE_KEY,
  applyArtworkOverrideChanges,
  fetchArtworkOverride,
  fetchArtworkOverrides,
  fetchArtworkVoteCounts,
  fetchCommunityArtwork,
  forgetCommunityArtwork,
  readPersistedArtworkOverride,
  readPersistedArtworkOverrides,
  resolveCachedArtworkOverride,
  saveArtworkOverrides
} from './artworkApi.js'
import { setArtworkLanguageForTests } from './language/artworkLanguage.js'

const ENTRY = { poster: '/es.jpg', background: '/comun.jpg', langs: { en: { poster: '/en.jpg' } } }
const PREFERENCES = { uiSettings: { artworkOverrides: { 'movie:7': ENTRY } } }
const storage = {
  getItem: (key) => (key === ARTWORK_PREFERENCES_CACHE_KEY ? JSON.stringify(PREFERENCES) : null)
}
const originalFetch = globalThis.fetch
let requests = []

beforeEach(() => {
  requests = []
  globalThis.fetch = async (url, options) => {
    requests.push({ url, body: options?.body ? JSON.parse(options.body) : null })
    return { ok: true, status: 200, json: async () => ({ preferences: PREFERENCES, artwork: { poster: '/v.jpg' }, votes: {} }) }
  }
})
afterEach(() => {
  globalThis.fetch = originalFetch
  setArtworkLanguageForTests(null)
})

for (const [language, poster] of [['es', '/es.jpg'], ['en', '/en.jpg']]) {
  test(`la elección propia que se lee es la de ese idioma (${language})`, async () => {
    setArtworkLanguageForTests(language)
    const expected = { poster, background: '/comun.jpg' }
    const title = { type: 'movie', id: 7 }

    assert.deepEqual(resolveCachedArtworkOverride({ preferences: PREFERENCES, cached: true, authenticated: true, ...title }), expected)
    assert.deepEqual(readPersistedArtworkOverride({ ...title, storage }), expected)
    assert.deepEqual(await fetchArtworkOverride(title), expected)
    assert.deepEqual(await fetchArtworkOverrides({ type: 'movie', kind: 'poster', ids: [7, 8] }), { 7: poster, 8: null })
  })
}

test('la instantánea completa conserva los dos idiomas', () => {
  setArtworkLanguageForTests('en')
  assert.deepEqual(readPersistedArtworkOverrides(storage), { 'movie:7': ENTRY })
})

test('elegir en inglés no toca lo elegido en español, y lo común va a la raíz', () => {
  setArtworkLanguageForTests('en')
  const next = applyArtworkOverrideChanges(PREFERENCES, {
    type: 'movie',
    id: 7,
    changes: [{ kind: 'logo', filePath: '/en.png' }, { kind: 'background', filePath: '/otro.jpg' }]
  })
  assert.deepEqual(next.uiSettings.artworkOverrides['movie:7'], {
    poster: '/es.jpg',
    background: '/otro.jpg',
    langs: { en: { poster: '/en.jpg', logo: '/en.png' } }
  })
  assert.deepEqual(PREFERENCES.uiSettings.artworkOverrides['movie:7'], ENTRY)
})

test('restablecer en inglés deja la española y no deja bloques vacíos', () => {
  setArtworkLanguageForTests('en')
  const changes = [{ kind: 'poster', filePath: null }]
  const next = applyArtworkOverrideChanges(PREFERENCES, { type: 'movie', id: 7, changes })
  assert.deepEqual(next.uiSettings.artworkOverrides['movie:7'], { poster: '/es.jpg', background: '/comun.jpg' })

  const onlyEnglish = { uiSettings: { artworkOverrides: { 'movie:7': { langs: { en: { poster: '/en.jpg' } } } } } }
  const empty = applyArtworkOverrideChanges(onlyEnglish, { type: 'movie', id: 7, changes })
  assert.deepEqual(empty.uiSettings.artworkOverrides, {})
})

test('al guardar se manda el idioma en el que se eligió', async () => {
  setArtworkLanguageForTests('en')
  const saving = saveArtworkOverrides({ type: 'show', id: 3, changes: [{ kind: 'poster', filePath: '/en.jpg' }] })
  setArtworkLanguageForTests('es')
  assert.equal(await saving, true)
  assert.deepEqual(requests[0].body.artworkChanges, [
    { type: 'tv', id: 3, kind: 'poster', filePath: '/en.jpg', language: 'en' }
  ])
})

test('la más votada y los votos se piden en el idioma de portadas', async () => {
  await fetchCommunityArtwork({ type: 'movie', id: 91 })
  await fetchArtworkVoteCounts({ type: 'movie', id: 91 })
  forgetCommunityArtwork({ type: 'movie', id: 91 })
  setArtworkLanguageForTests('en')
  await fetchCommunityArtwork({ type: 'movie', id: 91 })
  await fetchArtworkVoteCounts({ type: 'movie', id: 91 })
  assert.deepEqual(requests.map((request) => request.url), [
    '/api/community/movie/91/artwork',
    '/api/community/movie/91/artwork/votes',
    '/api/community/movie/91/artwork?art=en',
    '/api/community/movie/91/artwork/votes?art=en'
  ])
})
