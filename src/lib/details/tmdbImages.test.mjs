import test from 'node:test'
import assert from 'node:assert/strict'
import {
  pickBestBackdropForPreview,
  pickLadderBackdrop,
  pickLadderPoster,
  pickPosterByLanguage,
} from './tmdbImages.js'

test('pickLadderPoster: el primer inglés de TMDb; sin inglés, español; luego original y sin idioma', () => {
  const selected = pickLadderPoster([
    { file_path: '/spanish.jpg', iso_639_1: 'es', vote_count: 1000 },
    { file_path: '/english-low.jpg', iso_639_1: 'en', vote_count: 4, width: 1000 },
    { file_path: '/english-best.jpg', iso_639_1: 'en-US', vote_count: 12, vote_average: 5, width: 500 },
    { file_path: '/english-tie.jpg', iso_639_1: 'en', vote_count: 12, vote_average: 5, width: 600 },
  ])

  assert.equal(selected?.file_path, '/english-low.jpg')
  assert.equal(pickLadderPoster([{ file_path: '/es.jpg', iso_639_1: 'es' }])?.file_path, '/es.jpg')
  const korean = [{ file_path: '/none.jpg', iso_639_1: null }, { file_path: '/ko.jpg', iso_639_1: 'ko' }]
  assert.equal(pickLadderPoster(korean, { originalLanguage: 'ko' })?.file_path, '/ko.jpg')
  assert.equal(pickLadderPoster(korean)?.file_path, '/none.jpg')
  assert.equal(pickLadderPoster([{ file_path: '/fr.jpg', iso_639_1: 'fr' }]), null)
})

test('pickLadderBackdrop: sin inglés usa el español antes que el sin idioma', () => {
  const selected = pickLadderBackdrop([
    { file_path: '/none.jpg', iso_639_1: null, width: 1920, height: 1080 },
    { file_path: '/es.jpg', iso_639_1: 'es', width: 1280, height: 720 },
  ])
  assert.equal(selected?.file_path, '/es.jpg')
})

test('pickBestBackdropForPreview keeps an English backdrop when it is below the preferred resolution', () => {
  const selected = pickBestBackdropForPreview([
    { file_path: '/spanish-1920.jpg', iso_639_1: 'es', width: 1920, height: 1080 },
    { file_path: '/english-1000.jpg', iso_639_1: 'en', width: 1000, height: 563 },
  ])

  assert.equal(selected, '/english-1000.jpg')
})

test('pickPosterByLanguage elige por posición entre los del idioma, en el orden de TMDb', () => {
  const posters = [
    { file_path: '/es.jpg', iso_639_1: 'es', vote_average: 9 },
    { file_path: '/en-1.jpg', iso_639_1: 'en', vote_average: 4 },
    { file_path: '/none.jpg', iso_639_1: null },
    { file_path: '/en-2.jpg', iso_639_1: 'en', vote_average: 8 },
  ]
  assert.equal(pickPosterByLanguage(posters, 'en')?.file_path, '/en-1.jpg')
  assert.equal(pickPosterByLanguage(posters, 'en', 1)?.file_path, '/en-2.jpg')
  // Con menos de los pedidos, el último que haya.
  assert.equal(pickPosterByLanguage(posters.slice(0, 2), 'en', 1)?.file_path, '/en-1.jpg')
  assert.equal(pickPosterByLanguage(posters, 'fr', 1), null)
  assert.equal(pickPosterByLanguage(null, 'en'), null)
})

test('el idioma de portadas elegido manda en póster y backdrop', () => {
    const list = [
        { file_path: '/en.jpg', iso_639_1: 'en', width: 1920, height: 1080 },
        { file_path: '/es.jpg', iso_639_1: 'es', width: 1920, height: 1080 },
        { file_path: '/none.jpg', iso_639_1: null, width: 1920, height: 1080 },
    ]
    for (const pick of [pickLadderPoster, pickLadderBackdrop]) {
        assert.equal(pick(list, { artLanguage: 'es' }).file_path, '/es.jpg')
        assert.equal(pick(list, { artLanguage: 'en' }).file_path, '/en.jpg')
        assert.equal(pick(list.slice(1), { artLanguage: 'en' }).file_path, '/none.jpg')
        assert.equal(pick(list).file_path, '/en.jpg')
    }
})

test('pickBestBackdropForPreview en español prefiere el de España', () => {
  const mx = { file_path: '/mx.jpg', iso_639_1: 'es', iso_3166_1: 'MX', width: 1920, height: 1080 }
  const spain = { file_path: '/spain.jpg', iso_639_1: 'es', iso_3166_1: 'ES', width: 1000, height: 562 }
  assert.equal(pickBestBackdropForPreview([mx, spain], { preferLangs: ['es'] }), '/spain.jpg')
})
