const DEFAULT_TILE_COUNT = 16
const MAX_TILE_COUNT = 16

const repeat = (count, className = '') => Array.from({ length: count }, () => className)
const BIG = 'col-span-2 row-span-2'

// REPARTOS DE LA PORTADA. La portada es 2:3, como un póster, así que toda celda
// que ocupa las mismas columnas que filas de una rejilla N×N también es 2:3 y
// enseña su póster ENTERO. Por eso las rejillas son cuadradas y las celdas
// grandes, de 2×2 o 3×3. Con dos, tres y cinco títulos no existe un encaje
// exacto: se usa el que menos recorta (se ve el 50, el 67 y el 83 %).
//
// Las celdas van en orden de lectura y ninguna queda a la izquierda ni encima
// de otra anterior: las uniones se funden hacia esos dos lados (ver
// UnifiedListDetailsLayout). Las clases son estáticas para que Tailwind genere
// los estilos en compilación.
const COLLAGE_LAYOUTS = {
    2: { gridClassName: 'grid-cols-1 grid-rows-2', tileClassNames: repeat(2) },
    3: { gridClassName: 'grid-cols-2 grid-rows-3', tileClassNames: [BIG, ...repeat(2)] },
    4: { gridClassName: 'grid-cols-2 grid-rows-2', tileClassNames: repeat(4) },
    5: {
        gridClassName: 'grid-cols-6 grid-rows-5',
        tileClassNames: [...repeat(2, 'col-span-3 row-span-3'), ...repeat(3, BIG)],
    },
    6: { gridClassName: 'grid-cols-3 grid-rows-3', tileClassNames: [BIG, ...repeat(5)] },
    7: { gridClassName: 'grid-cols-4 grid-rows-4', tileClassNames: [...repeat(3, BIG), ...repeat(4)] },
    8: { gridClassName: 'grid-cols-4 grid-rows-4', tileClassNames: ['col-span-3 row-span-3', ...repeat(7)] },
    9: { gridClassName: 'grid-cols-3 grid-rows-3', tileClassNames: repeat(9) },
    10: { gridClassName: 'grid-cols-4 grid-rows-4', tileClassNames: [...repeat(2, BIG), ...repeat(8)] },
    13: { gridClassName: 'grid-cols-4 grid-rows-4', tileClassNames: [BIG, ...repeat(12)] },
    16: { gridClassName: 'grid-cols-4 grid-rows-4', tileClassNames: repeat(16) },
}
const COLLAGE_COUNTS = Object.keys(COLLAGE_LAYOUTS).map(Number).sort((x, y) => y - x)

// Títulos que enseña la portada: el mayor reparto completo que se puede llenar
// (con 11, 12, 14 o 15 sobran uno o dos, en vez de dejar huecos o recortar).
export function getCompletePosterCollageTileCount(tileCount) {
    const count = Math.max(1, Math.min(Number(tileCount) || 1, MAX_TILE_COUNT))
    return COLLAGE_COUNTS.find((complete) => complete <= count) || 1
}

function posterTargetIdentity(item) {
    const rawId = item?.tmdbId ?? item?.tmdb_id ?? item?.id
    const tmdbId = Number(rawId)
    if (!Number.isFinite(tmdbId) || tmdbId <= 0) return null

    const rawType = item?.mediaType ?? item?.media_type
    const mediaType = rawType === 'tv' || rawType === 'show' || rawType === 'episode'
        ? 'tv'
        : 'movie'

    return {
        key: `${mediaType}:${tmdbId}`,
        tmdbId,
        mediaType,
    }
}

/**
 * Elige los títulos cuyo arte se resolverá para la portada. No usa las rutas
 * persistidas: así la cabecera nunca tiene que montar un póster provisional.
 */
export function buildPosterCollageTargets(items, targetCount = DEFAULT_TILE_COUNT) {
    const targets = []
    const seen = new Set()

    for (const item of Array.isArray(items) ? items : []) {
        const target = posterTargetIdentity(item)
        if (!target || seen.has(target.key)) continue
        seen.add(target.key)
        targets.push(target)
    }

    const count = Math.max(1, Math.min(Number(targetCount) || DEFAULT_TILE_COUNT, MAX_TILE_COUNT))
    if (targets.length <= count || count === 1) return targets.slice(0, count)

    return Array.from(
        { length: count },
        (_, index) => targets[Math.round((index * (targets.length - 1)) / (count - 1))],
    )
}

/**
 * Normaliza las portadas disponibles para un collage de hasta dieciséis imágenes.
 *
 * El origen solo aporta URLs que ya están presentes en los datos de la lista:
 * no realiza peticiones adicionales. Cada resultado es único: las listas
 * pequeñas dejan huecos deliberadamente en vez de duplicar una carátula.
 */
export function buildPosterCollageTiles(images, tileCount = DEFAULT_TILE_COUNT) {
    const posters = [...new Set(
        (Array.isArray(images) ? images : [])
            .filter((image) => typeof image === 'string' && image.trim())
            .map((image) => image.trim()),
    )]

    if (posters.length === 0) return []

    const requestedCount = Math.max(1, Math.min(Number(tileCount) || DEFAULT_TILE_COUNT, MAX_TILE_COUNT))
    const count = getCompletePosterCollageTileCount(Math.min(posters.length, requestedCount))
    const representativePosters = posters.length <= count || count === 1
        ? posters.slice(0, count)
        : Array.from(
            { length: count },
            (_, index) => posters[Math.round((index * (posters.length - 1)) / (count - 1))],
        )

    return representativePosters
}

export function getPosterCollageLayout(tileCount) {
    const count = Math.max(2, getCompletePosterCollageTileCount(tileCount))
    return COLLAGE_LAYOUTS[count]
}

// ---- Fondo móvil de una lista: el mosaico de la portada, AMPLIADO ----
// Al hacer scroll, la portada da paso a un fondo con el mismo mosaico (las
// mismas celdas arriba, con las mismas imágenes) que sigue con más títulos
// hasta llenar la pantalla. Ver UnifiedListDetailsLayout.

export const MAX_BACKGROUND_TILE_COUNT = 40

/**
 * Títulos para el fondo: los primeros de la lista, en su orden y sin repetir,
 * hasta `count` (sin el muestreo ni el tope de dieciséis de la portada).
 */
export function buildBackgroundCollageTargets(items, count = MAX_BACKGROUND_TILE_COUNT) {
    const limit = Math.max(0, Math.min(Number(count) || 0, MAX_BACKGROUND_TILE_COUNT))
    const targets = []
    const seen = new Set()
    for (const item of Array.isArray(items) ? items : []) {
        if (targets.length >= limit) break
        const target = posterTargetIdentity(item)
        if (!target || seen.has(target.key)) continue
        seen.add(target.key)
        targets.push(target)
    }
    return targets
}

// Columnas y filas de la rejilla de la portada (de sus clases estáticas).
function getPosterCollageGrid(tileCount) {
    const { gridClassName } = getPosterCollageLayout(tileCount)
    return {
        cols: Number(gridClassName.match(/grid-cols-(\d+)/)?.[1]) || 4,
        rows: Number(gridClassName.match(/grid-rows-(\d+)/)?.[1]) || 1,
    }
}

// Mismo póster aunque llegue en otro tamaño de TMDb (w342 / w185).
const imageIdentity = (src) => String(src).split('/').pop()

/**
 * Celdas del fondo: primero las de la portada EN SU ORDEN (así las primeras
 * filas coinciden con ella), después el resto de títulos sin repetir y, si la
 * lista no da para llenar la pantalla, se vuelve a empezar.
 */
export function buildBackgroundCollageTiles(coverTiles, extraImages, count) {
    const total = Math.max(0, Math.min(Number(count) || 0, MAX_BACKGROUND_TILE_COUNT))
    const unique = []
    const seen = new Set()
    for (const src of [...(coverTiles || []), ...(extraImages || [])]) {
        if (typeof src !== 'string' || !src.trim()) continue
        const id = imageIdentity(src)
        if (seen.has(id)) continue
        seen.add(id)
        unique.push(src)
    }
    if (!unique.length) return []
    return Array.from({ length: total }, (_, index) => unique[index % unique.length])
}

// FONDO DE ESCRITORIO de una lista: el mosaico de sus títulos a pantalla
// completa, como el de móvil. Celdas 2:3 de al menos este ancho.
export const DESKTOP_BACKGROUND_MIN_TILE_WIDTH = 150
const DESKTOP_BACKGROUND_MIN_COLS = 3
const DESKTOP_BACKGROUND_MAX_COLS = 12

/**
 * Rejilla del fondo de escritorio para una ventana de `width`×`height` (con
 * el ancho de cada celda, `tileWidth`, para fundir sus uniones): celdas
 * 2:3 que la llenan sin pasar de `maxTiles` (las imágenes que se piden). Se
 * prueban de más a menos columnas —celdas más pequeñas primero, más títulos a
 * la vista— y se queda la primera que cabe. En ventanas muy altas, si ni con
 * tres columnas caben, las filas que falten quedan bajo el fundido a #101010.
 */
export function getDesktopBackgroundGrid(width, height, maxTiles = MAX_BACKGROUND_TILE_COUNT) {
    const w = Math.max(1, Number(width) || 0)
    const h = Math.max(1, Number(height) || 0)
    const limit = Math.max(1, Math.min(Number(maxTiles) || 0, MAX_BACKGROUND_TILE_COUNT))
    const widest = Math.min(
        DESKTOP_BACKGROUND_MAX_COLS,
        Math.max(DESKTOP_BACKGROUND_MIN_COLS, Math.floor(w / DESKTOP_BACKGROUND_MIN_TILE_WIDTH)),
    )
    for (let cols = widest; cols >= DESKTOP_BACKGROUND_MIN_COLS; cols -= 1) {
        const rows = Math.max(1, Math.ceil(h / ((w / cols) * 1.5)))
        if (cols * rows <= limit) return { cols, rows, count: cols * rows, tileWidth: w / cols }
    }
    const cols = DESKTOP_BACKGROUND_MIN_COLS
    const rows = Math.max(1, Math.floor(limit / cols))
    return { cols, rows, count: cols * rows, tileWidth: w / cols }
}

// Títulos de los que salen la portada y el fondo de una lista: la primera
// página de una lista de la comunidad (TraktListDetailsClient pide de 48 en
// 48). Las listas propias y las colecciones llegan enteras; también se toman
// sus primeros. Lo usan la página (UnifiedListDetailsLayout) y su imagen
// compartible (lib/lists/shareList), para que salgan los mismos títulos.
export const LIST_ART_SOURCE_ITEMS = 48

/**
 * Celdas de la portada como posiciones de rejilla (columna, fila y tramos,
 * desde 0), con la colocación automática de CSS grid (`grid-auto-flow: row`)
 * sobre las clases de `getPosterCollageLayout`. Para pintar la misma portada
 * fuera del navegador (la imagen compartible, lib/share/listCollage).
 */
export function getPosterCollagePlacement(tileCount) {
    const { tileClassNames } = getPosterCollageLayout(tileCount)
    const { cols, rows } = getPosterCollageGrid(tileCount)
    const taken = new Set()
    const cells = []
    let cursor = 0
    for (const className of tileClassNames) {
        const colSpan = Math.min(cols, Number(className.match(/col-span-(\d+)/)?.[1]) || 1)
        const rowSpan = Number(className.match(/row-span-(\d+)/)?.[1]) || 1
        const fits = (col, row) => {
            if (col + colSpan > cols) return false
            for (let r = row; r < row + rowSpan; r += 1) {
                for (let c = col; c < col + colSpan; c += 1) if (taken.has(`${c}:${r}`)) return false
            }
            return true
        }
        while (!fits(cursor % cols, Math.floor(cursor / cols))) cursor += 1
        const col = cursor % cols
        const row = Math.floor(cursor / cols)
        for (let r = row; r < row + rowSpan; r += 1) {
            for (let c = col; c < col + colSpan; c += 1) taken.add(`${c}:${r}`)
        }
        cells.push({ col, row, colSpan, rowSpan })
        cursor += colSpan
    }
    return { cols, rows, cells }
}

/**
 * Celdas del fondo móvil: las de la portada, en su sitio, y debajo filas
 * completas de más títulos hasta cubrir `minRows` filas de la rejilla.
 */
export function getBackgroundCollagePlacement(tileCount, minRows) {
    const { cols, rows, cells } = getPosterCollagePlacement(tileCount)
    // En la rejilla de seis columnas (cinco títulos) la celda suelta es de 2×2.
    const span = cols === 6 ? 2 : 1
    const out = [...cells]
    let row = rows
    for (; row < minRows && out.length + cols / span <= MAX_BACKGROUND_TILE_COUNT; row += span) {
        for (let col = 0; col < cols; col += span) out.push({ col, row, colSpan: span, rowSpan: span })
    }
    return { cols, rows: row, coverRows: rows, cells: out }
}
