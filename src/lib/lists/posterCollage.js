const DEFAULT_TILE_COUNT = 16
const MAX_TILE_COUNT = 16

// REPARTOS DE LA PORTADA: filas de pósters del mismo tamaño, `[pósters, alto]`,
// de arriba abajo. Ningún póster domina: el mayor ocupa como mucho 2,25 veces lo
// que el menor. La portada es 2:3, como un póster, así que una fila de n lo
// enseña entero si mide 1/n del alto; los altos guardan esa proporción entre
// filas y, donde no suman la portada exacta, todas recortan lo mismo (se ve
// entre el 67 y el 100 %). Con dos y tres títulos un póster se quedaría en la
// mitad: la portada usa entonces imágenes horizontales (STRIP_ROWS) y estos
// repartos solo valen si a algún título le falta la suya.
const COLLAGE_ROWS = {
    2: [[1, 1], [1, 1]],
    3: [[1, 1], [2, 1]],
    4: [[2, 1], [2, 1]],
    5: [[2, 3], [3, 2]],
    6: [[2, 1], [2, 1], [2, 1]],
    7: [[2, 3], [2, 3], [3, 2]],
    8: [[2, 3], [3, 2], [3, 2]],
    9: [[3, 1], [3, 1], [3, 1]],
    10: [[3, 4], [3, 4], [4, 3]],
    11: [[3, 4], [4, 3], [4, 3]],
    12: [[3, 1], [3, 1], [3, 1], [3, 1]],
    13: [[3, 4], [3, 4], [3, 4], [4, 3]],
    14: [[3, 4], [3, 4], [4, 3], [4, 3]],
    15: [[3, 4], [4, 3], [4, 3], [4, 3]],
    16: [[4, 1], [4, 1], [4, 1], [4, 1]],
}

// PORTADA EN FRANJAS (dos y tres títulos): el backdrop sin idioma de cada uno, a
// todo el ancho. `frame` son las filas de la portada 2:3 y `span`, las de cada
// franja. Con dos, cada franja es 16:9 exacto (3/8 del alto) y juntas llegan al
// 75 % de la portada; con tres la llenan y se ve el 89 % de cada imagen.
const STRIP_ROWS = {
    2: { frame: 8, span: 3 },
    3: { frame: 3, span: 1 },
}

/** Si una portada con esta cantidad de títulos va en franjas horizontales. */
export const isStripCoverCount = (count) => Object.hasOwn(STRIP_ROWS, count)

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
    const count = Math.min(posters.length, requestedCount)
    const representativePosters = posters.length <= count || count === 1
        ? posters.slice(0, count)
        : Array.from(
            { length: count },
            (_, index) => posters[Math.round((index * (posters.length - 1)) / (count - 1))],
        )

    return representativePosters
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

// Celdas de una fila de `count` pósters a lo ancho de la rejilla.
const rowCells = (count, row, rowSpan, cols) =>
    Array.from({ length: count }, (_, index) => ({
        col: (index * cols) / count,
        row,
        colSpan: cols / count,
        rowSpan,
    }))

/**
 * Celdas de la portada como posiciones de rejilla (columna, fila y tramos,
 * desde 0), en orden de lectura: las uniones se funden hacia la izquierda y
 * hacia arriba, sobre lo ya pintado. Las usan la página y su imagen compartible
 * (lib/share/listCollage).
 *
 * `strips`: franjas horizontales (STRIP_ROWS). Las de dos títulos dejan libre el
 * pie de la portada 2:3; con `fit`, la rejilla acaba en la última franja y es
 * la caja la que toma su forma (`getStripCoverRatio`).
 */
export function getPosterCollagePlacement(tileCount, { strips = false, fit = false } = {}) {
    if (strips && isStripCoverCount(tileCount)) {
        const { frame, span } = STRIP_ROWS[tileCount]
        return {
            cols: 1,
            rows: fit ? span * tileCount : frame,
            cells: Array.from({ length: tileCount }, (_, index) => ({
                col: 0, row: index * span, colSpan: 1, rowSpan: span,
            })),
        }
    }
    const layout = COLLAGE_ROWS[Math.max(2, Math.min(Number(tileCount) || 2, MAX_TILE_COUNT))]
    // Columnas divisibles entre los pósters de cualquiera de sus filas.
    const widest = Math.max(...layout.map(([count]) => count))
    let cols = widest
    while (layout.some(([count]) => cols % count)) cols += widest
    const cells = []
    let rows = 0
    for (const [count, height] of layout) {
        cells.push(...rowCells(count, rows, height, cols))
        rows += height
    }
    return { cols, rows, cells }
}

/**
 * Parte del ancho de cada imagen que enseña la caja de dos franjas en
 * escritorio: con 1 salen enteras, pero la tarjeta queda demasiado ancha.
 */
const STRIP_COVER_SHOWN = 8 / 9

/** Alto de una portada en franjas respecto a su ancho (2:3 = 1,5, el máximo). */
export function getStripCoverRatio(tileCount) {
    const { frame, span } = STRIP_ROWS[tileCount]
    return Math.min(1.5, (1.5 * span * tileCount) / frame / STRIP_COVER_SHOWN)
}

/**
 * Celdas del fondo móvil: las de la portada, en su sitio, y debajo filas como
 * la última, con más títulos, hasta cubrir `minRows` filas de la rejilla.
 */
export function getBackgroundCollagePlacement(tileCount, minRows, { strips = false } = {}) {
    const { cols, rows, cells } = getPosterCollagePlacement(tileCount, { strips })
    const { row: lastRow, colSpan, rowSpan } = cells.at(-1)
    const count = cols / colSpan
    const out = [...cells]
    let row = lastRow + rowSpan
    for (; row < minRows && out.length + count <= MAX_BACKGROUND_TILE_COUNT; row += rowSpan) {
        out.push(...rowCells(count, row, rowSpan, cols))
    }
    return { cols, rows: row, coverRows: rows, cells: out }
}
