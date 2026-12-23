import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

import {
    buildBackgroundCollageTargets,
    buildBackgroundCollageTiles,
    getBackgroundCollagePlacement,
    buildPosterCollageTargets,
    buildPosterCollageTiles,
    getPosterCollagePlacement,
    getStripCoverRatio,
    isStripCoverCount,
} from './posterCollage.js'

const listDetailsLayoutUrl = new URL('../../components/lists/UnifiedListDetailsLayout.jsx', import.meta.url)

test('buildPosterCollageTiles ignores empty values and duplicates', () => {
    assert.deepEqual(
        buildPosterCollageTiles(['', '/one.jpg', '/one.jpg', null, ' /two.jpg '], 2),
        ['/one.jpg', '/two.jpg'],
    )
})

test('buildPosterCollageTiles keeps short list covers unique', () => {
    assert.deepEqual(
        buildPosterCollageTiles(['/one.jpg', '/two.jpg']),
        ['/one.jpg', '/two.jpg'],
    )
})

test('buildPosterCollageTiles samples long lists across their full contents', () => {
    const posters = Array.from({ length: 30 }, (_, index) => `/${index + 1}.jpg`)
    const tiles = buildPosterCollageTiles(posters)

    assert.equal(tiles.length, 16)
    assert.equal(tiles[0], '/1.jpg')
    assert.equal(tiles.at(-1), '/30.jpg')
    assert.equal(new Set(tiles).size, 16)
})

const COMPLETE_COUNTS = Array.from({ length: 15 }, (_, index) => index + 2)

// Parte del póster (2:3) que se ve en una celda de la portada (también 2:3).
const visibleFraction = ({ colSpan, rowSpan }, { cols, rows }) => {
    const ratio = (colSpan / cols) / (rowSpan / rows)
    return Math.min(ratio, 1 / ratio)
}

test('cada reparto llena la portada sin huecos ni solapes', () => {
    for (const count of COMPLETE_COUNTS) {
        const placement = getPosterCollagePlacement(count)
        const taken = placement.cells.flatMap(({ col, row, colSpan, rowSpan }) =>
            Array.from({ length: colSpan * rowSpan }, (_, i) => `${col + (i % colSpan)}:${row + Math.floor(i / colSpan)}`))
        assert.equal(placement.cells.length, count)
        assert.equal(taken.length, placement.cols * placement.rows, `${count}: huecos`)
        assert.equal(new Set(taken).size, taken.length, `${count}: solapes`)
        assert.ok(placement.cells.every(({ row, rowSpan }) => row + rowSpan <= placement.rows))
    }
})

test('ningún póster domina la portada', () => {
    for (const count of COMPLETE_COUNTS) {
        const areas = getPosterCollagePlacement(count).cells.map(({ colSpan, rowSpan }) => colSpan * rowSpan)
        assert.ok(Math.max(...areas) / Math.min(...areas) <= 2.25, `${count} títulos`)
    }
})

test('las celdas enseñan al menos dos tercios del póster; la mitad si va solo en su fila', () => {
    for (const count of COMPLETE_COUNTS) {
        const placement = getPosterCollagePlacement(count)
        for (const cell of placement.cells) {
            const least = cell.colSpan === placement.cols ? 0.5 : 2 / 3
            assert.ok(visibleFraction(cell, placement) >= least - 1e-9, `${count} títulos`)
        }
    }
})

// Las uniones se funden hacia la izquierda y hacia arriba, sobre lo ya pintado.
test('ninguna celda queda a la izquierda ni encima de una anterior con la que linda', () => {
    for (const count of COMPLETE_COUNTS) {
        const { cells } = getPosterCollagePlacement(count)
        cells.forEach((cell, index) => {
            for (const before of cells.slice(0, index)) {
                const sameRows = cell.row < before.row + before.rowSpan && before.row < cell.row + cell.rowSpan
                const sameCols = cell.col < before.col + before.colSpan && before.col < cell.col + cell.colSpan
                assert.ok(!(sameRows && cell.col < before.col), `${count}: a la izquierda`)
                assert.ok(!(sameCols && cell.row < before.row), `${count}: encima`)
            }
        })
    }
})

test('con dos y tres títulos la portada va en franjas que enseñan casi toda la imagen horizontal', () => {
    assert.deepEqual([1, 2, 3, 4].map(isStripCoverCount), [false, true, true, false])
    for (const [count, least] of [[2, 1], [3, 0.88]]) {
        const { cols, rows, cells } = getPosterCollagePlacement(count, { strips: true })
        assert.equal(cols, 1)
        for (const { rowSpan } of cells) {
            // Portada de ancho 1 y alto 1,5; imagen 16:9.
            const ratio = (1 / ((1.5 * rowSpan) / rows)) / (16 / 9)
            assert.ok(Math.min(ratio, 1 / ratio) >= least - 1e-9, `${count} títulos`)
        }
        // Con `fit` la rejilla acaba en la última franja, con el mismo alto.
        const fit = getPosterCollagePlacement(count, { strips: true, fit: true })
        assert.equal(fit.rows, cells.reduce((sum, { rowSpan }) => sum + rowSpan, 0))
        // En escritorio la caja recorta un poco cada imagen, nunca más de un 12 %.
        const boxRatio = getStripCoverRatio(count)
        assert.ok(boxRatio <= 1.5)
        const strip = (count / boxRatio) / (16 / 9)
        const shown = Math.min(strip, 1 / strip)
        assert.ok(shown >= 0.88 && shown <= 0.9, `${count} títulos: ${shown}`)

        // El fondo móvil sigue justo debajo de la última franja.
        const background = getBackgroundCollagePlacement(count, rows * 2, { strips: true })
        assert.deepEqual(background.cells.slice(0, count), cells)
        assert.equal(background.coverRows, rows)
        background.cells.forEach(({ row, rowSpan }, index) => assert.equal(row, index * rowSpan))
        assert.ok(background.rows >= rows * 2)
    }
    // Desde cuatro, `strips` no cambia nada.
    assert.deepEqual(getPosterCollagePlacement(4, { strips: true }), getPosterCollagePlacement(4))
})

test('hasta dieciséis títulos salen todos en la portada', () => {
    for (let count = 1; count <= 40; count += 1) {
        const tiles = buildPosterCollageTiles(Array.from({ length: count }, (_, i) => `/${i}.jpg`))
        assert.equal(tiles.length, Math.min(count, 16))
    }
})

test('buildPosterCollageTiles returns no tile without usable posters', () => {
    assert.deepEqual(buildPosterCollageTiles([null, '', undefined]), [])
})

test('buildPosterCollageTargets keeps only unique TMDb identities for final artwork', () => {
    assert.deepEqual(
        buildPosterCollageTargets([
            { id: 10, media_type: 'movie', poster_path: '/spanish.jpg' },
            { tmdbId: 10, mediaType: 'movie', posterPath: '/duplicate.jpg' },
            { id: 20, media_type: 'tv', poster_path: '/other.jpg' },
            { id: null, media_type: 'movie', poster_path: '/without-id.jpg' },
        ]),
        [
            { key: 'movie:10', tmdbId: 10, mediaType: 'movie' },
            { key: 'tv:20', tmdbId: 20, mediaType: 'tv' },
        ],
    )
})

// La portada usa arte SIN texto (`coverPoster`, lib/tmdb/artworkPicks): el
// mosaico recorta cada imagen a su celda y con el póster inglés cortaba los
// títulos impresos.
test('the list detail header waits for preloaded textless cover artwork instead of rendering stored posters', async () => {
    const source = await readFile(listDetailsLayoutUrl, 'utf8')
    // La resolución del arte vive en el módulo compartido con la Actividad.
    const coverArt = await readFile(new URL('../../components/lists/listCoverArt.jsx', import.meta.url), 'utf8')

    assert.match(coverArt, /coverPoster/)
    assert.match(coverArt, /requestListArtwork/)
    assert.match(coverArt, /preloadPoster/)
    assert.match(source, /from '@\/components\/lists\/listCoverArt'/)
    // Portada (y fondo) de la primera página de títulos: no cambian al cargar más.
    assert.match(source, /posterItems\.slice\(0, LIST_ART_SOURCE_ITEMS\)/)
    assert.match(source, /useCoverArtImages\(artItems\)/)
    assert.doesNotMatch(source, /fallbackImage/)
    // En franjas, la portada se ensancha en vez de perder alto.
    assert.match(source, /'--cover-widen': 1\.5 \/ \(coverRatio \?\? 1\.5\)/)
    assert.match(source, /lg:max-w-\[calc\(320px\*var\(--cover-widen\)\)\]/)
})

test('el fondo móvil repite las celdas de la portada y sigue debajo sin huecos', () => {
    for (const count of COMPLETE_COUNTS) {
        const cover = getPosterCollagePlacement(count)
        const background = getBackgroundCollagePlacement(count, cover.rows * 2)
        assert.deepEqual(background.cells.slice(0, count), cover.cells)
        assert.equal(background.coverRows, cover.rows)
        assert.ok(background.rows >= cover.rows * 2, `${count}: no llega abajo`)
        assert.ok(background.cells.length <= 40)
        const area = background.cells.reduce((sum, { colSpan, rowSpan }) => sum + colSpan * rowSpan, 0)
        assert.equal(area, background.cols * background.rows)
    }
})

test('el fondo móvil toma los primeros títulos, en orden y sin repetir, hasta cuarenta', () => {
    const items = [
        { id: 1, media_type: 'movie' },
        { id: 1, media_type: 'movie' },
        { id: 2, media_type: 'tv' },
        ...Array.from({ length: 60 }, (_, index) => ({ id: 100 + index, media_type: 'movie' })),
    ]
    const targets = buildBackgroundCollageTargets(items, 99)
    assert.equal(targets.length, 40)
    assert.deepEqual(targets.slice(0, 3).map((target) => target.key), ['movie:1', 'tv:2', 'movie:100'])
})

test('el fondo móvil empieza por la portada, sigue con el resto y repite si faltan', () => {
    const cover = ['https://x/w342/a.jpg', 'https://x/w342/b.jpg']
    const extra = ['https://x/w185/b.jpg', 'https://x/w185/c.jpg']
    assert.deepEqual(buildBackgroundCollageTiles(cover, extra, 5), [
        'https://x/w342/a.jpg',
        'https://x/w342/b.jpg',
        'https://x/w185/c.jpg',
        'https://x/w342/a.jpg',
        'https://x/w342/b.jpg',
    ])
    assert.deepEqual(buildBackgroundCollageTiles([], [], 4), [])
})

test("fondo de escritorio: celdas 2:3 que llenan la ventana sin pasar del tope de imágenes", async () => {
    const { getDesktopBackgroundGrid, MAX_BACKGROUND_TILE_COUNT } = await import("./posterCollage.js")
    for (const [width, height] of [[1024, 768], [1440, 900], [1920, 1080], [2560, 1440], [1366, 1024]]) {
        const grid = getDesktopBackgroundGrid(width, height)
        assert.ok(grid.count <= MAX_BACKGROUND_TILE_COUNT, `${width}x${height}: ${grid.count} celdas`)
        assert.equal(grid.count, grid.cols * grid.rows)
        // Las filas cubren todo el alto de la ventana.
        assert.ok(grid.rows * (width / grid.cols) * 1.5 >= height, `${width}x${height} no llega abajo`)
        assert.ok(grid.cols >= 3)
    }
    // Más columnas cuanto más ancha (celdas pequeñas primero): 1440×900 → 9×4.
    assert.deepEqual(getDesktopBackgroundGrid(1440, 900), { cols: 9, rows: 4, count: 36, tileWidth: 160 })
    // Ventana altísima: tres columnas y las filas que quepan en el tope.
    const tall = getDesktopBackgroundGrid(700, 4000)
    assert.equal(tall.cols, 3)
    assert.ok(tall.count <= MAX_BACKGROUND_TILE_COUNT)
})

test('getPosterCollagePlacement coloca los títulos por filas', () => {
    // Ocho: dos arriba y dos filas de tres.
    const { cols, rows, cells } = getPosterCollagePlacement(8)
    assert.deepEqual([cols, rows], [6, 7])
    assert.deepEqual(cells.map(({ col, row }) => [col, row]), [[0, 0], [3, 0], [0, 3], [2, 3], [4, 3], [0, 5], [2, 5], [4, 5]])
    assert.deepEqual(cells[0], { col: 0, row: 0, colSpan: 3, rowSpan: 3 })
    assert.deepEqual(cells.at(-1), { col: 4, row: 5, colSpan: 2, rowSpan: 2 })
})
