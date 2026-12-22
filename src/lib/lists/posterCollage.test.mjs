import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

import {
    buildBackgroundCollageTargets,
    buildBackgroundCollageTiles,
    getBackgroundCollagePlacement,
    buildPosterCollageTargets,
    buildPosterCollageTiles,
    getCompletePosterCollageTileCount,
    getPosterCollageLayout,
    getPosterCollagePlacement,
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

const COMPLETE_COUNTS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 13, 16]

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
        assert.equal(getPosterCollageLayout(count).tileClassNames.length, count)
        assert.equal(taken.length, placement.cols * placement.rows, `${count}: huecos`)
        assert.equal(new Set(taken).size, taken.length, `${count}: solapes`)
        assert.ok(placement.cells.every(({ row, rowSpan }) => row + rowSpan <= placement.rows))
    }
})

test('las celdas enseñan el póster entero, salvo donde no hay encaje exacto', () => {
    const least = { 2: 0.5, 3: 2 / 3, 5: 5 / 6 }
    for (const count of COMPLETE_COUNTS) {
        const placement = getPosterCollagePlacement(count)
        for (const cell of placement.cells) {
            assert.ok(visibleFraction(cell, placement) >= (least[count] ?? 1) - 1e-9, `${count} títulos`)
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

test('sin un reparto exacto se usa el inmediatamente menor', () => {
    const expected = { 1: 1, 11: 10, 12: 10, 14: 13, 15: 13, 16: 16, 17: 16, 40: 16 }
    for (const [count, complete] of Object.entries(expected)) {
        assert.equal(getCompletePosterCollageTileCount(Number(count)), complete)
        assert.equal(buildPosterCollageTiles(Array.from({ length: Number(count) }, (_, i) => `/${i}.jpg`)).length, complete)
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

test('getPosterCollagePlacement coloca las celdas como el grid de la portada', () => {
    // Uno grande arriba y dos debajo (2×2 en una rejilla de 2×3).
    assert.deepEqual(getPosterCollagePlacement(3), {
        cols: 2,
        rows: 3,
        cells: [
            { col: 0, row: 0, colSpan: 2, rowSpan: 2 },
            { col: 0, row: 2, colSpan: 1, rowSpan: 1 },
            { col: 1, row: 2, colSpan: 1, rowSpan: 1 },
        ],
    })
    // Uno de 3×3 en 4×4: los otros siete lo rodean por la derecha y por debajo.
    const eight = getPosterCollagePlacement(8)
    assert.deepEqual(eight.cells.slice(1).map(({ col, row }) => [col, row]), [[3, 0], [3, 1], [3, 2], [0, 3], [1, 3], [2, 3], [3, 3]])
})
