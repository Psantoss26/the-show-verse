import assert from 'node:assert/strict'
import test from 'node:test'

import {
    isTrailerVideo,
    pickPreferredVideo,
    videoCardImage,
    videoPublishedDate,
    videoTypeOptions
} from './videos.js'

test('a trailer wins over official featurettes and teasers', () => {
    const videos = [
        {
            key: 'featurette',
            site: 'YouTube',
            type: 'Featurette',
            iso_639_1: 'en',
            official: true
        },
        {
            key: 'official-teaser',
            site: 'YouTube',
            type: 'Teaser',
            iso_639_1: 'en',
            official: true
        },
        {
            key: 'trailer',
            site: 'YouTube',
            type: 'Trailer',
            iso_639_1: 'en',
            official: false
        }
    ]

    assert.equal(pickPreferredVideo(videos)?.key, 'trailer')
})

test('an English trailer wins over a Spanish trailer', () => {
    const videos = [
        {
            key: 'spanish-trailer',
            site: 'YouTube',
            type: 'Trailer',
            iso_639_1: 'es',
            official: true
        },
        {
            key: 'english-trailer',
            site: 'YouTube',
            type: 'Trailer',
            iso_639_1: 'en',
            official: false
        }
    ]

    assert.equal(pickPreferredVideo(videos)?.key, 'english-trailer')
})

test('official status breaks ties after type and language', () => {
    const videos = [
        {
            key: 'unofficial-trailer',
            site: 'YouTube',
            type: 'Trailer',
            iso_639_1: 'en',
            official: false
        },
        {
            key: 'official-trailer',
            site: 'YouTube',
            type: 'Trailer',
            iso_639_1: 'en',
            official: true
        }
    ]

    assert.equal(pickPreferredVideo(videos)?.key, 'official-trailer')
})

test('videoTypeOptions keeps the list order and counts each type', () => {
    const options = videoTypeOptions([
        { key: 'a', type: 'Trailer' },
        { key: 'b', type: 'Teaser' },
        { key: 'c', type: 'Trailer' },
        { key: 'd', type: 'Behind the Scenes' },
        { key: 'e' }
    ])
    assert.deepEqual(options, [
        { type: 'Trailer', count: 2, label: 'Tráiler' },
        { type: 'Teaser', count: 1, label: 'Teaser' },
        { type: 'Behind the Scenes', count: 1, label: 'Detrás de las cámaras' },
        { type: 'Other', count: 1, label: 'Vídeo' }
    ])
})

test('tarjeta de vídeo: miniatura de YouTube, si no el fondo del título y si no el marcador', () => {
    assert.equal(
        videoCardImage({ site: 'YouTube', key: 'abc' }, '/fondo.jpg'),
        'https://img.youtube.com/vi/abc/hqdefault.jpg'
    )
    assert.equal(
        videoCardImage({ site: 'Vimeo', key: '1' }, '/fondo.jpg'),
        'https://image.tmdb.org/t/p/w780/fondo.jpg'
    )
    assert.equal(videoCardImage({ site: 'Vimeo', key: '1' }, null), '/placeholder.png')
})

test('tráiler sin distinguir mayúsculas; sin tipo no lo es', () => {
    assert.equal(isTrailerVideo({ type: 'Trailer' }), true)
    assert.equal(isTrailerVideo({ type: 'TRAILER' }), true)
    assert.equal(isTrailerVideo({ type: 'Teaser' }), false)
    assert.equal(isTrailerVideo({}), false)
})

test('fecha de publicación en español; vacía si falta o no es válida', () => {
    assert.equal(
        videoPublishedDate({ published_at: '2024-03-05T12:00:00.000Z' }),
        new Date('2024-03-05T12:00:00.000Z').toLocaleDateString('es-ES')
    )
    assert.equal(videoPublishedDate({}), '')
    assert.equal(videoPublishedDate({ published_at: 'no-fecha' }), '')
})
