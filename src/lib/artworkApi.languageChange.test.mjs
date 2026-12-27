// Entrar en una cuenta cambia el idioma de las portadas SIN recargar la página.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'

import {
  fetchCommunityArtwork,
  getCommunityCardArtwork,
  resolveCardArtwork,
  saveArtworkOverrides
} from './artworkApi.js'
import { requestCommunitySeasonPoster } from './details/communitySeasonPosters.js'
import { artworkLanguage } from './language/artworkLanguage.js'
import { syncLanguageCookies } from './language/languageCookiesClient.js'

const ENGLISH = { language: 'en-US', uiSettings: {} }
const SPANISH = { language: 'es-ES', uiSettings: {} }
const originalFetch = globalThis.fetch
let requests = []
let hold = null // promesa que retiene las respuestas

function fakeDocument() {
  const jar = new Map()
  return {
    get cookie() {
      return [...jar].map(([name, value]) => `${name}=${value}`).join('; ')
    },
    set cookie(text) {
      const [, name, value] = text.match(/^([^=]+)=([^;]*)/)
      if (/max-age=0/.test(text)) jar.delete(name)
      else jar.set(name, value)
    }
  }
}

beforeEach(() => {
  requests = []
  hold = null
  globalThis.document = fakeDocument()
  const store = new Map()
  const localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key)
  }
  globalThis.window = Object.assign(new EventTarget(), { localStorage, sessionStorage: localStorage })
  globalThis.fetch = async (url, options) => {
    requests.push({ url, body: options?.body ? JSON.parse(options.body) : null })
    const poster = url.includes('art=en') ? '/en.jpg' : '/es.jpg'
    if (hold) await hold
    const ids = new URL(url, 'http://x').searchParams.get('ids')?.split(',')
    const artwork = ids ? Object.fromEntries(ids.map((id) => [id, { poster }])) : { poster }
    const posters = Object.fromEntries((ids || []).map((id) => [id, poster]))
    return { ok: true, status: 200, json: async () => ({ preferences: {}, artwork, posters }) }
  }
})

afterEach(() => {
  syncLanguageCookies(null)
  globalThis.fetch = originalFetch
  delete globalThis.window
  delete globalThis.document
})

test('el idioma de portadas sigue a la cuenta al entrar y al salir', () => {
  assert.equal(artworkLanguage(), 'en')
  syncLanguageCookies(SPANISH)
  assert.equal(artworkLanguage(), 'es')
  syncLanguageCookies(null)
  assert.equal(artworkLanguage(), 'en')
})

test('tras entrar en una cuenta en inglés, elegir portada no pisa la española', async () => {
  syncLanguageCookies(SPANISH)
  artworkLanguage()
  syncLanguageCookies(ENGLISH)
  await saveArtworkOverrides({ type: 'movie', id: 3, changes: [{ kind: 'poster', filePath: '/x.jpg' }] })
  assert.equal(requests[0].body.artworkChanges[0].language, 'en')
})

test('lo votado en el idioma anterior no se reutiliza', async () => {
  syncLanguageCookies(SPANISH)
  const refs = [{ id: 11, mediaType: 'movie' }]
  assert.equal((await fetchCommunityArtwork({ type: 'movie', id: 10 })).poster, '/es.jpg')
  assert.equal((await resolveCardArtwork(refs, 'poster')).get('movie:11'), '/es.jpg')
  assert.equal(await requestCommunitySeasonPoster(12), '/es.jpg')

  syncLanguageCookies(ENGLISH)
  assert.equal((await fetchCommunityArtwork({ type: 'movie', id: 10 })).poster, '/en.jpg')
  assert.equal((await resolveCardArtwork(refs, 'poster')).get('movie:11'), '/en.jpg')
  assert.equal(await requestCommunitySeasonPoster(12), '/en.jpg')
})

test('una respuesta pedida antes del cambio no se guarda como del idioma nuevo', async () => {
  syncLanguageCookies(SPANISH)
  let release
  hold = new Promise((resolve) => { release = resolve })
  const pending = [
    fetchCommunityArtwork({ type: 'movie', id: 20 }),
    resolveCardArtwork([{ id: 21, mediaType: 'movie' }], 'poster'),
    requestCommunitySeasonPoster(22)
  ]
  await new Promise((resolve) => setTimeout(resolve, 40)) // sale el lote de temporadas
  assert.equal(requests.length, 3)

  syncLanguageCookies(ENGLISH)
  release()
  await Promise.all(pending)
  hold = null

  assert.equal(getCommunityCardArtwork('movie', 20, 'poster'), null)
  assert.equal(getCommunityCardArtwork('movie', 21, 'poster'), null)
  assert.equal(await requestCommunitySeasonPoster(22), '/en.jpg')
})
