'use client'


import OptimizedImage from "@/components/ui/OptimizedImage";
import Link from 'next/link'
import { useRouter } from "@/lib/offline/useOfflineRouter";
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, ChevronLeft, ChevronRight, Film, ListVideo } from 'lucide-react'
import { useIsHistoryNavigation } from '@/lib/hooks/useIsHistoryNavigation'
import DetailsScoreboardPanel from '@/components/details/DetailsScoreboardPanel'
import DetailsInfoTabs from '@/components/details/DetailsInfoTabs'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
    LIST_ART_SOURCE_ITEMS,
    MAX_BACKGROUND_TILE_COUNT,
    buildBackgroundCollageTargets,
    buildBackgroundCollageTiles,
    buildPosterCollageTargets,
    buildPosterCollageTiles,
    getBackgroundCollagePlacement,
    getDesktopBackgroundGrid,
    getPosterCollagePlacement,
    getStripCoverRatio,
    isStripCoverCount,
} from '@/lib/lists/posterCollage'
import useImageLoadReady from '@/lib/hooks/useImageLoadReady'
import usePosterViewMode from '@/lib/hooks/usePosterViewMode'
import { useMediaQuery } from '@/lib/hooks/useMediaQuery'
// Capa con fundido de cada modo: la misma que usa DetailsClient.
import { CoverLayer } from '@/components/details/CoverCrossfade'
import {
    POSTER_FRAME_VISUAL,
    PosterCover,
    PosterShelf,
    peekCoverArt,
    resolveCoverArt,
    useCoverArtImages,
} from '@/components/lists/listCoverArt'
import { ListActionsPendingContext, useListActionsReady } from '@/components/lists/listActionsReady'
import {
    MOBILE_ACTIONS_ENTRY_ANIMATION,
    MOBILE_POSTER_OVERSCAN,
    MOBILE_REVEAL_BASE,
    MOBILE_STATS_REVEAL_BASE,
    MOBILE_STATS_REVEAL_WIDEN,
    MOBILE_SCOREBOARD_ENTRY_ANIMATION,
    MOBILE_SCOREBOARD_REVEAL_ANIMATION,
    MobileHeroCover,
    MobileHeroRevealContext,
    useMobileDetailsHero,
} from '@/components/details/MobileDetailsHero'
import { tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

// Arte sin texto de los primeros títulos de la lista para el FONDO móvil (ver
// MobileCollageBackground). Mismo lote y misma caché que la portada; sin
// precarga: es un fondo difuminado que aparece con el scroll.
const BACKGROUND_ART_WAIT_CAP_MS = 1200

function useBackgroundCoverArt(items, enabled) {
    const targets = useMemo(
        () => (enabled ? buildBackgroundCollageTargets(items, MAX_BACKGROUND_TILE_COUNT) : []),
        [items, enabled],
    )
    const targetKey = targets.map((target) => target.key).join('|')
    const [state, setState] = useState({ key: '', paths: [] })

    useEffect(() => {
        if (!targets.length) return undefined
        let cancelled = false
        let settled = false
        const settle = (paths) => {
            if (cancelled || settled) return
            settled = true
            setState({ key: targetKey, paths })
        }
        void Promise.all(targets.map((target) => resolveCoverArt(target, 'normal'))).then((paths) => {
            settle(paths.filter(Boolean))
        })
        // TOPE DE ESPERA: con muchos títulos (hasta 40) y el lote lento o
        // fallando, cada uno acaba en su /images y el fondo tardaba segundos en
        // salir. Mientras, la página era #101010 liso y la barra superior y la
        // lateral se veían sobre negro. Pasado el tope, el mosaico sale con lo
        // ya resuelto (como mínimo, las imágenes de la portada) y se queda así:
        // lo que llegue después no cambia las celdas.
        const timer = window.setTimeout(() => {
            settle(targets.map((target) => peekCoverArt(target.key)).filter((value) => typeof value === 'string'))
        }, BACKGROUND_ART_WAIT_CAP_MS)
        return () => {
            cancelled = true
            window.clearTimeout(timer)
        }
        // `targetKey` identifica la lista de títulos.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [targetKey])

    if (state.key === targetKey) return state.paths
    const cached = targets.map((target) => peekCoverArt(target.key))
    // `null` = aún resolviéndose (distinto de «resuelto, sin arte»): el fondo
    // de escritorio espera a tenerlo todo para no cambiar de imágenes después.
    return cached.every((value) => value === null || typeof value === 'string') ? cached.filter(Boolean) : null
}

// Rejilla del fondo de escritorio para la ventana actual (ver
// getDesktopBackgroundGrid). `null` hasta medir, y sin escuchar si no se usa.
function useDesktopBackgroundGrid(enabled) {
    const [grid, setGrid] = useState(null)
    useEffect(() => {
        if (!enabled) return undefined
        let frame = 0
        const measure = () => {
            frame = 0
            const next = getDesktopBackgroundGrid(window.innerWidth, window.innerHeight)
            setGrid((current) => (
                current
                && current.cols === next.cols
                && current.rows === next.rows
                && Math.round(current.tileWidth) === Math.round(next.tileWidth)
                    ? current
                    : next
            ))
        }
        const onResize = () => {
            if (!frame) frame = window.requestAnimationFrame(measure)
        }
        measure()
        window.addEventListener('resize', onResize)
        return () => {
            window.removeEventListener('resize', onResize)
            if (frame) window.cancelAnimationFrame(frame)
        }
    }, [enabled])
    return enabled ? grid : null
}

const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

// Fondo a pantalla completa con el mismo reparto que DetailsClient: backdrop
// horizontal en escritorio y póster vertical en móvil. Con <picture> el
// navegador descarga solo la imagen que corresponde al viewport (dos capas con
// `background-image` y `hidden` dejarían a Safari bajar las dos).
//
// En móvil se desenfoca y escala el póster con los valores de `.hero-bg-base`
// (la capa de fondo de la ficha) para que no compita con la portada nítida de
// la cabecera; en escritorio el backdrop va nítido, como la capa de detalle de
// DetailsClient. No se usa la clase: su brillo 0.75 también se aplica en
// escritorio, donde la ficha lo tapa con otra capa.
function HeroBackground({ desktop, mobile, animate }) {
    const imgRef = useRef(null)
    const [loaded, setLoaded] = useState(false)

    // Si la imagen ya estaba en caché (vuelta atrás), `load` puede haberse
    // disparado antes de montar: se da por cargada sin fundido.
    useClientLayoutEffect(() => {
        const img = imgRef.current
        if (img?.complete && img.naturalWidth > 0) setLoaded(true)
    }, [])

    return (
        <picture>
            {desktop ? <source media="(min-width: 640px)" srcSet={desktop} /> : null}
            {/* Fondo decorativo a pantalla completa: next/image no aporta nada y
                su contenedor rompería el <picture>. */}
            <img
                ref={imgRef}
                src={mobile || desktop}
                alt=""
                aria-hidden="true"
                decoding="async"
                fetchPriority="low"
                onLoad={() => setLoaded(true)}
                className={`absolute inset-0 max-sm:scale-[1.12] max-sm:blur-[4px] max-sm:brightness-90 max-sm:saturate-[1.03] h-full w-full object-cover object-center sm:object-top ${
                    animate ? 'transition-opacity duration-500 motion-reduce:transition-none' : ''
                } ${loaded ? 'opacity-100' : 'opacity-0'}`}
            />
        </picture>
    )
}

function TabButton({ active, disabled, onClick, icon: Icon, children }) {
    return (
        <button
            type="button"
            disabled={disabled}
            onClick={onClick}
            className={[
                'flex-1 py-2.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-all',
                disabled ? 'opacity-40 cursor-not-allowed' : '',
                active
                    ? 'bg-white/15 text-white shadow-lg'
                    : 'text-zinc-400 hover:text-white hover:bg-white/10'
            ].join(' ')}
        >
            {Icon ? <Icon className="w-4 h-4" /> : null}
            {children}
        </button>
    )
}


// Caja de la portada: póster 2:3 o backdrop 16:9, con el mismo morph de 500 ms
// que la ficha (`.poster-aspect-box`: `padding-bottom` desde `--poster-pb`,
// solo a partir de `sm`; en móvil el modo es siempre póster y manda
// `aspect-[2/3]`). Los hijos van en `absolute inset-0`.
// `ratio`: alto/ancho del modo póster (menos de 1,5 en las portadas en franjas).
function CoverShape({ backdrop, ratio = 1.5, animate, children, ...props }) {
    return (
        <div
            {...props}
            className="group/cover relative w-full aspect-[2/3] sm:aspect-auto sm:h-0 poster-aspect-box"
            style={{
                '--poster-pb': backdrop ? '56.25%' : `${ratio * 100}%`,
                // La preferencia guardada se aplica sin animar al abrir.
                ...(animate ? {} : { transition: 'none' }),
            }}
        >
            {children}
        </div>
    )
}

// Zona lateral para alternar póster ↔ backdrop, como en la ficha: un tercio
// del marco con degradado y chevron, visible al pasar el ratón (o con el foco
// del teclado). Póster: a la derecha, «Ver imagen de fondo»; backdrop: a la
// izquierda, «Ver póster».
function CoverModeToggle({ backdrop, onToggle }) {
    const { t } = useLanguage();
    const label = backdrop ? t("Ver póster") : t("Ver imagen de fondo")
    const Icon = backdrop ? ChevronLeft : ChevronRight
    return (
        <button
            type="button"
            onClick={onToggle}
            aria-label={label}
            title={label}
            className={`sv-optical absolute inset-y-0 z-30 flex w-1/3 cursor-pointer items-center from-black/70 to-transparent opacity-0 transition-opacity duration-200 group-hover/cover:opacity-100 focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-400 motion-reduce:transition-none ${
                backdrop
                    ? 'left-0 justify-start rounded-l-2xl bg-gradient-to-r pl-4'
                    : 'right-0 justify-end rounded-r-2xl bg-gradient-to-l pr-4'
            }`}
        >
            <Icon className="h-8 w-8 text-white drop-shadow-lg" aria-hidden="true" />
        </button>
    )
}

// Portada oficial (colecciones) con la carga de la portada de DetailsClient:
// una versión ligera (`lowSrc`, w342) que llega antes y la grande (`src`)
// encima con fundido cuando está decodificada.
//
// El marco NO se pinta hasta que hay imagen: antes se veía un recuadro negro
// vacío mientras se descargaba. Entra con un fundido sin otro zoom sobre la entrada del hero; si
// la imagen ya estaba en caché (volver atrás, segunda visita) aparece tal cual,
// sin animación (useImageLoadReady). Si no se puede cargar, se muestra el
// marco con el icono de respaldo en vez de quedarse invisible.
function RevealPoster({ src, lowSrc, alt }) {
    const firstSrc = lowSrc || src
    const { imgRef: lowRef, onLoad: onLowLoad, ready: lowReady, instant } = useImageLoadReady(firstSrc)
    const highRef = useRef(null)
    const [highSrc, setHighSrc] = useState(null)
    const [failedSrc, setFailedSrc] = useState(null)
    const hasHigh = Boolean(src && src !== firstSrc)
    const highReady = hasHigh && highSrc === src
    const failed = failedSrc === firstSrc
    const visible = lowReady || highReady || failed

    useLayoutEffect(() => {
        const img = highRef.current
        if (img?.complete && img.naturalWidth > 0) setHighSrc(src)
    }, [src])

    const markHigh = (event) => {
        const img = event.currentTarget
        const done = () => setHighSrc(img.getAttribute('src'))
        if (typeof img.decode === 'function') img.decode().then(done, done)
        else done()
    }

    return (
        <div
            className={`absolute inset-0 ${POSTER_FRAME_VISUAL} ${
                instant ? '' : 'transition-opacity duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none'
            } ${visible ? 'opacity-100' : 'opacity-0'}`}
        >
            <div className="pointer-events-none absolute inset-0 z-20 rounded-[inherit] bg-gradient-to-br from-white/10 via-transparent to-white/[0.02]" />
            <div className="absolute inset-0 z-10">
                {failed ? (
                    <div className="flex h-full w-full items-center justify-center bg-neutral-950 text-zinc-700">
                        <ListVideo className="h-16 w-16" />
                    </div>
                ) : (
                    <>
                        {/* Portada decorativa de cabecera: <img> directo para
                            controlar `load`/`decode` de cada capa. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                            ref={lowRef}
                            src={firstSrc}
                            alt={alt}
                            onLoad={onLowLoad}
                            onError={() => setFailedSrc(firstSrc)}
                            fetchPriority="high"
                            decoding="async"
                            className="absolute inset-0 h-full w-full object-cover"
                        />
                        {hasHigh ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                                ref={highRef}
                                src={src}
                                alt=""
                                aria-hidden="true"
                                onLoad={markHigh}
                                decoding="async"
                                className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 motion-reduce:transition-none ${
                                    highReady ? 'opacity-100' : 'opacity-0'
                                }`}
                            />
                        ) : null}
                    </>
                )}
            </div>
        </div>
    )
}

// UNIONES DEL MOSAICO: en vez de una línea entre celdas, cada imagen se
// prolonga por fuera de su celda y en esa prolongación se desvanece. Las celdas
// posteriores se pintan encima de las anteriores, así que en cada unión la
// imagen de un lado empieza opaca justo en el borde y se funde sobre la del
// otro: un fundido sin línea y sin banda oscura (si las dos se desvanecieran a
// la vez, asomaría el fondo en medio).
//
// PORTADA (y su fondo móvil): solo hacia la izquierda y hacia arriba, y solo si
// allí hay otra celda. Prolongar los cuatro lados ampliaba cada póster para
// nada (lo que sobraba quedaba tapado o fuera del marco) y lo recortaba.
const COVER_FEATHER_PX = 8
const featherStart = (direction, px) => `linear-gradient(${direction},
    transparent 0px,
    rgba(0, 0, 0, 0.104) ${px * 0.2}px,
    rgba(0, 0, 0, 0.352) ${px * 0.4}px,
    rgba(0, 0, 0, 0.648) ${px * 0.6}px,
    rgba(0, 0, 0, 0.896) ${px * 0.8}px,
    #000 ${px}px)`
const coverTileStyle = (left, top) => {
    const masks = [
        left && featherStart('to right', COVER_FEATHER_PX),
        top && featherStart('to bottom', COVER_FEATHER_PX),
    ].filter(Boolean)
    return {
        inset: `${top ? -COVER_FEATHER_PX : 0}px 0px 0px ${left ? -COVER_FEATHER_PX : 0}px`,
        ...(masks.length
            ? {
                WebkitMaskImage: masks.join(', '),
                maskImage: masks.join(', '),
                WebkitMaskComposite: 'source-in',
                maskComposite: 'intersect',
            }
            : null),
    }
}
const COVER_TILE_STYLES = {
    corner: coverTileStyle(false, false),
    left: coverTileStyle(true, false),
    top: coverTileStyle(false, true),
    both: coverTileStyle(true, true),
}
// Rejilla y sitio de cada celda (getPosterCollagePlacement).
const collageGridStyle = ({ cols, rows }) => ({
    gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
    gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
})
const collageCellStyle = ({ col, row, colSpan, rowSpan }) => ({
    gridColumn: `${col + 1} / span ${colSpan}`,
    gridRow: `${row + 1} / span ${rowSpan}`,
})
const getCoverTileStyle = ({ col, row }) =>
    COVER_TILE_STYLES[col > 0 ? (row > 0 ? 'both' : 'left') : row > 0 ? 'top' : 'corner']

// FONDO DE ESCRITORIO: celdas prolongadas por los cuatro lados.
const COLLAGE_FEATHER_PX = 12
// Rampa suave (smoothstep) de opaco a transparente sobre la prolongación.
const featherRamp = (direction, px = COLLAGE_FEATHER_PX) => `linear-gradient(${direction},
    transparent 0px,
    rgba(0, 0, 0, 0.104) ${px * 0.2}px,
    rgba(0, 0, 0, 0.352) ${px * 0.4}px,
    rgba(0, 0, 0, 0.648) ${px * 0.6}px,
    rgba(0, 0, 0, 0.896) ${px * 0.8}px,
    #000 ${px}px,
    #000 calc(100% - ${px}px),
    rgba(0, 0, 0, 0.896) calc(100% - ${px * 0.8}px),
    rgba(0, 0, 0, 0.648) calc(100% - ${px * 0.6}px),
    rgba(0, 0, 0, 0.352) calc(100% - ${px * 0.4}px),
    rgba(0, 0, 0, 0.104) calc(100% - ${px * 0.2}px),
    transparent 100%)`
const collageTileStyle = (px = COLLAGE_FEATHER_PX) => ({
    inset: -px,
    WebkitMaskImage: `${featherRamp('to right', px)}, ${featherRamp('to bottom', px)}`,
    maskImage: `${featherRamp('to right', px)}, ${featherRamp('to bottom', px)}`,
    WebkitMaskComposite: 'source-in',
    maskComposite: 'intersect',
})
// Fundido en proporción a la celda: con las del fondo (160-260 px), 12 px se
// quedaban en una línea casi recta.
const DESKTOP_COLLAGE_FEATHER_RATIO = 0.15

// FONDO MÓVIL DE UNA LISTA: el mosaico de la portada, AMPLIADO. Misma rejilla
// (las mismas celdas, con el alto de la portada), mismo sobrebarrido y
// mismas imágenes arriba, así que coincide celda a celda con la portada; debajo
// sigue con más títulos hasta llenar la pantalla. Al hacer scroll la portada se
// desvanece sobre él (relevo `.sv-hero-scroll-out` / `-in`), y se lee como si el
// mosaico creciera y se quedara de fondo. Va difuminado con los valores de
// `.hero-bg-base` en móvil (sin su escala, que lo descuadraría de la portada).
function MobileCollageGrid({ tiles, placement }) {
    return (
        <div
            className="grid bg-neutral-950"
            style={{
                gridTemplateColumns: `repeat(${placement.cols}, minmax(0, 1fr))`,
                gridAutoRows: `calc(var(--mobile-cover-h) / ${placement.coverRows})`,
            }}
        >
            {tiles.map((src, index) => {
                const cell = placement.cells[index]
                return (
                    <div
                        key={`${index}-${src}`}
                        className="relative min-h-0"
                        style={collageCellStyle(cell)}
                    >
                        <div className="absolute" style={getCoverTileStyle(cell)}>
                            {/* Fondo decorativo difuminado: <img> directo. */}
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                                src={src}
                                alt=""
                                decoding="async"
                                fetchPriority="low"
                                className="h-full w-full object-cover"
                            />
                        </div>
                    </div>
                )
            })}
        </div>
    )
}

function MobileCollageBackground({ tiles, placement }) {
    return (
        <div
            className="absolute inset-x-0 sm:hidden"
            style={{
                top: 'var(--mobile-cover-top, 0px)',
                height: 'var(--mobile-cover-h)',
                // Mismo sobrebarrido y desde el mismo punto que la portada.
                transform: `scale(${MOBILE_POSTER_OVERSCAN})`,
                transformOrigin: 'top center',
                filter: 'brightness(0.9) saturate(1.03) blur(4px)',
            }}
        >
            <MobileCollageGrid tiles={tiles} placement={placement} />
        </div>
    )
}

// PROLONGACIÓN DEL MOSAICO bajo la portada de una lista, en la vista inicial:
// la misma rejilla del fondo (sus primeras filas coinciden con la portada y
// sigue con más títulos), MUY difuminada y oscurecida, detrás de la portada
// nítida. Aparece donde la portada empieza a fundirse, así que esta no acaba
// en negro: se deshace en el resto del mosaico, y bajo los botones y el
// marcador queda una sugerencia de color en vez de un fondo plano. Va en la
// capa de la portada (`MobileHeroCover`), así que con el scroll se desvanece
// con ella mientras entra el fondo, menos difuminado: el relevo sigue igual.
// Estirada en horizontal para que el desenfoque no oscurezca los laterales.
const MOBILE_COLLAGE_EXTENSION_MASK = `linear-gradient(to bottom,
    transparent calc(var(--mobile-cover-h) * 0.5),
    rgba(0, 0, 0, 0.35) calc(var(--mobile-cover-h) * 0.62),
    rgba(0, 0, 0, 0.8) calc(var(--mobile-cover-h) * 0.76),
    #000 calc(var(--mobile-cover-h) * 0.9))`

function MobileCollageExtension({ tiles, placement }) {
    return (
        <div
            className="pointer-events-none absolute inset-x-0 top-0 overflow-hidden"
            style={{
                height: 'calc(var(--mobile-cover-h) * 2)',
                WebkitMaskImage: MOBILE_COLLAGE_EXTENSION_MASK,
                maskImage: MOBILE_COLLAGE_EXTENSION_MASK,
            }}
        >
            <div style={{ transform: 'scaleX(1.15)', filter: 'blur(24px) brightness(0.48) saturate(1.1)' }}>
                <MobileCollageGrid tiles={tiles} placement={placement} />
            </div>
        </div>
    )
}

// FONDO DE ESCRITORIO DE UNA LISTA: el mismo mosaico que el fondo móvil (las
// imágenes sin texto de la portada primero, después más títulos de la lista),
// a pantalla completa en celdas 2:3 con las uniones fundidas de la portada.
// Difuminado y oscurecido como un fondo; encima siguen el fundido a #101010 y
// los tintes de siempre. Aparece de una vez cuando sus imágenes han llegado
// (o pasado un tope), no celda a celda; al volver atrás, sin fundido.
const DESKTOP_COLLAGE_REVEAL_CAP_MS = 2500

function DesktopCollageBackground({ tiles, cols, tileWidth, animate }) {
    const unique = useMemo(() => [...new Set(tiles)], [tiles])
    const tileStyle = useMemo(
        () => collageTileStyle(Math.max(COLLAGE_FEATHER_PX, Math.round(tileWidth * DESKTOP_COLLAGE_FEATHER_RATIO))),
        [tileWidth],
    )
    const [settled, setSettled] = useState(() => new Set())
    const [capped, setCapped] = useState(false)
    useEffect(() => {
        const timer = window.setTimeout(() => setCapped(true), DESKTOP_COLLAGE_REVEAL_CAP_MS)
        return () => window.clearTimeout(timer)
    }, [])
    const settle = (src) => setSettled((current) => {
        if (current.has(src)) return current
        const next = new Set(current)
        next.add(src)
        return next
    })
    const ready = capped || unique.every((src) => settled.has(src))

    return (
        <div
            className={`absolute inset-0 overflow-hidden max-sm:hidden ${
                animate ? 'transition-opacity duration-700 ease-out motion-reduce:transition-none' : ''
            } ${ready ? 'opacity-100' : 'opacity-0'}`}
            aria-hidden="true"
        >
            <div
                className="grid bg-neutral-950"
                style={{
                    gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                    // Sobrebarrido: el desenfoque no deja bordes claros.
                    transform: 'scale(1.06)',
                    transformOrigin: 'top center',
                    filter: 'blur(6px) brightness(0.55) saturate(1.1)',
                }}
            >
                {tiles.map((src, index) => (
                    <div key={`${index}-${src}`} className="relative aspect-[2/3] min-h-0">
                        <div className="absolute" style={tileStyle}>
                            {/* Fondo decorativo difuminado: <img> directo. */}
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                                src={src}
                                alt=""
                                decoding="async"
                                fetchPriority="low"
                                onLoad={() => settle(src)}
                                onError={() => settle(src)}
                                className="h-full w-full object-cover"
                            />
                        </div>
                    </div>
                ))}
            </div>
        </div>
    )
}

// Dos franjas llegan al 75 % de la portada del móvil: se funden al final de la
// segunda, sobre la prolongación del mosaico (en la imagen compartible,
// STRIPS_FADE de lib/share/listCollage).
const TWO_STRIPS_MASK = 'linear-gradient(to bottom, #000 64%, rgba(0, 0, 0, 0.5) 69.5%, transparent 75%)'

// Celdas de al menos media portada: w342 se queda corto en pantallas densas.
const isLargeCell = ({ colSpan }, cols) => colSpan * 2 >= cols

// `strips`: imágenes horizontales en franjas; `fit`, la caja tiene su forma.
function PosterCollage({ tiles, strips = false, fit = false, pending }) {
    const placement = getPosterCollagePlacement(tiles.length, { strips, fit })
    const { cells, cols } = placement

    if (pending) {
        return <div className="h-full w-full animate-pulse bg-zinc-900" aria-hidden="true" />
    }

    if (tiles.length > 1) {
        return (
            <div
                className="grid h-full w-full overflow-hidden bg-neutral-950"
                style={collageGridStyle(placement)}
                aria-hidden="true"
            >
                {tiles.map((src, index) => (
                    <div
                        key={src}
                        className="relative min-h-0"
                        style={collageCellStyle(cells[index])}
                    >
                        <div className="absolute" style={getCoverTileStyle(cells[index])}>
                            <PosterCover src={src} priority={index === 0} />
                            {!strips && isLargeCell(cells[index], cols) ? (
                                // Celda grande: la misma imagen con más resolución, encima
                                // de la que ya se ve; al llegar solo la enfoca.
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                    src={src.replace('/t/p/w342/', '/t/p/w780/')}
                                    alt=""
                                    decoding="async"
                                    className="absolute inset-0 h-full w-full object-cover"
                                />
                            ) : null}
                        </div>
                    </div>
                ))}
            </div>
        )
    }

    if (tiles[0]) {
        return <PosterCover src={tiles[0]} priority />
    }

    return (
        <div className="flex h-full w-full items-center justify-center text-zinc-700">
            <ListVideo className="h-16 w-16" />
        </div>
    )
}

// Mosaico para la FRANJA DE LA BARRA DE ESTADO de la app de Android con la
// barra visible (`topEdge` de MobileHeroCover): la misma rejilla que
// PosterCollage con <img> directos (decorativo, se refleja y difumina). Sin
// ella la franja quedaba negra en las listas, que no tienen póster único.
function StatusStripCollage({ tiles, strips }) {
    const placement = getPosterCollagePlacement(tiles.length, { strips })
    const { cells } = placement
    return (
        <div className="grid h-full w-full overflow-hidden bg-neutral-950" style={collageGridStyle(placement)}>
            {tiles.map((src, index) => (
                <div key={src} className="relative min-h-0" style={collageCellStyle(cells[index])}>
                    <div className="absolute" style={getCoverTileStyle(cells[index])}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={src} alt="" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
                    </div>
                </div>
            ))}
        </div>
    )
}

/**
 * Layout único para detalles de listas (Trakt / TMDb / Colecciones / Mis listas)
 *
 * Props:
 * - title, description
 * - posterImage?: string (portada oficial; tiene prioridad sobre el mosaico)
 * - posterLowImage?: string (versión ligera de la portada oficial, se pinta antes)
 * - coverBackdrop?: { src, lowSrc } (backdrop con idioma para el modo de portada
 *   backdrop de una colección; sin él, con portada oficial, el modo no se ofrece.
 *   Sin portada oficial —listas— el modo usa la estantería de pósters)
 * - coverBackdropPending?: boolean (aún se está buscando ese backdrop)
 * - posterItems?: Array (títulos TMDb para el mosaico de portada, con su arte SIN
 *   texto: ver `resolveCoverArt`)
 * - itemsPending?: boolean (aún no han llegado los títulos: portada pendiente,
 *   no vacía)
 * - actionsPending?: boolean (aún no se sabe qué botones lleva la fila: en móvil
 *   espera, con tope, para que entren todos a la vez)
 * - heroBackground?: { desktop?: string, mobile?: string } (fondo estilo
 *   DetailsClient: backdrop en escritorio, póster en móvil; sustituye al
 *   `backdropImage` tenue)
 * - backHref?: string (si lo pasas, usa Link; si no, router.back())
 * - rightActions?: ReactNode (botones arriba a la derecha)
 * - showTopBar?: boolean (oculta la barra superior cuando la navegación vive en las acciones)
 * - heroActions?: ReactNode (fila de acciones estilo DetailsClient bajo el título)
 * - tabs?: [{ id, label, icon, disabled? }]
 * - activeTab?: string
 * - onTabChange?: (id) => void
 * - topControls?: ReactNode (bloque de controles bajo tabs, a la derecha)
 * - children: contenido principal (grid, empty state, etc)
 */
export default function UnifiedListDetailsLayout({
    title,
    description,
    descriptionPending = false,
    posterItems = [],
    posterImage,
    posterLowImage,
    coverBackdrop = null,
    coverBackdropPending = false,
    posterPending = false,
    itemsPending = false,
    actionsPending = false,
    backdropImage,
    heroBackground,
    sourceLabel = tr("Lista"),
    stats = [],
    scoreboardStats = [],
    scoreboardRatings = {},
    backHref,
    rightActions,
    showTopBar = true,
    heroActions,
    tabs,
    activeTab,
    onTabChange,
    topControls,
    children
}) {
    const { t } = useLanguage();
    const router = useRouter()
    // Al VOLVER (atrás/adelante) el header se pinta estático, sin animación de entrada.
    const isBackNav = useIsHistoryNavigation()
    const hasTabs = Array.isArray(tabs) && tabs.length > 0 && !!activeTab && typeof onTabChange === 'function'
    // El recuadro de la descripción sale SIEMPRE que haya lista, también sin
    // texto (avisa de que no hay): sin él quedaba un hueco vacío. Solo falta en
    // las pantallas de error, que no pasan `description`.
    const hasInfoTabs = typeof description === 'string'
    const descriptionText = hasInfoTabs ? description.trim() : ''
    // ARTE FIJO DE LA LISTA: portada y fondo salen SOLO de la primera página
    // de títulos. La portada muestrea a lo largo de los títulos que recibe, y
    // al cargar más páginas cambiaba de imágenes (y con ella el fondo). Con la
    // primera página es la misma en cada visita, cargues lo que cargues.
    const artItems = useMemo(
        () => (Array.isArray(posterItems) ? posterItems.slice(0, LIST_ART_SOURCE_ITEMS) : []),
        [posterItems],
    )
    const finalPosterArtwork = useCoverArtImages(artItems)
    // Sin títulos AÚN (`itemsPending`: la página los está trayendo, p. ej. con
    // la vista provisional del índice) la portada también está pendiente. Si
    // no, salía el icono de lista vacía y, en móvil, la cabecera entraba, se
    // ocultaba al llegar los títulos (su arte pasaba a pendiente) y volvía a
    // entrar: el parpadeo de «lista vacía».
    const coverArtPending = finalPosterArtwork.pending || (itemsPending && artItems.length === 0)

    // MODO DE PORTADA póster ↔ backdrop, como en DetailsClient (misma
    // preferencia global, solo escritorio). Disponible con un backdrop con
    // idioma (colecciones) o, en listas, con pósters para la estantería.
    const coverMode = usePosterViewMode()
    const posterTargetCount = useMemo(() => buildPosterCollageTargets(artItems).length, [artItems])
    // Listas: disponible en cuanto hay títulos (la estantería enseña huecos
    // mientras llegan sus pósters). Colecciones: con su backdrop con idioma.
    const backdropAvailable = posterImage ? Boolean(coverBackdrop?.src) : posterTargetCount > 0
    // Mientras se busca el backdrop de la colección, si la preferencia es
    // backdrop la caja ya sale en 16:9 (vacía) en vez de enseñar el póster y
    // transformarse al llegar; si al final no hay, vuelve al póster.
    const backdropPending = Boolean(posterImage) && coverBackdropPending
    const canToggleCover = coverMode.enabled && backdropAvailable
    const isBackdropCover =
        coverMode.enabled && coverMode.mode === 'preview' && (backdropAvailable || backdropPending)
    // El cambio de forma solo se anima cuando lo pide el usuario; los que
    // llegan con la carga (preferencia guardada, backdrop encontrado) son
    // instantáneos.
    const [animateCover, setAnimateCover] = useState(false)
    // La capa backdrop se monta al acercar el ratón (así ya está cargada al
    // pulsar) o cuando el modo es backdrop.
    const [backdropWanted, setBackdropWanted] = useState(false)
    const mountBackdrop = backdropAvailable && (isBackdropCover || (canToggleCover && backdropWanted))
    const toggleCover = () => {
        setAnimateCover(true)
        coverMode.setMode(isBackdropCover ? 'poster' : 'preview')
    }

    // ---- MÓVIL: cabecera inmersiva de DetailsClient ----
    // Solo en las páginas de verdad (con su fila de acciones); los estados de
    // error conservan la cabecera simple.
    const mobileHero = Boolean(heroActions)
    // Con portada oficial el título ya va impreso en la imagen (colecciones);
    // con el mosaico (listas) se pinta encima, donde la ficha pone el logo.
    // `posterPending`: la página aún elige la portada (colecciones: la inglesa
    // de su galería); no se enseña otra para cambiarla después.
    const showMobileTitle = !posterImage && !posterPending
    const mobileCoverFirstSrc = posterLowImage || posterImage || null
    const mobileCoverLoad = useImageLoadReady(mobileCoverFirstSrc)
    const [mobileCoverFailedSrc, setMobileCoverFailedSrc] = useState(null)
    const mobileCoverFailed = Boolean(mobileCoverFirstSrc) && mobileCoverFailedSrc === mobileCoverFirstSrc
    const mobileCoverReady = mobileCoverFirstSrc
        ? mobileCoverLoad.ready || mobileCoverFailed
        : !posterPending && !coverArtPending
    const { ready: mobileActionsReady, report: reportActionPending } = useListActionsReady({
        pending: actionsPending,
        coverReady: mobileCoverReady,
    })
    // Al volver atrás todo se pinta tal cual, sin entrada.
    const animateMobileEntry = !isBackNav

    // Medidas, relevo con el scroll y revelados de la cabecera inmersiva
    // (compartidos con las temporadas, ver details/MobileDetailsHero).
    const {
        rootRef: heroRootRef,
        coverSpacerRef: heroCoverSpacerRef,
        actionRowRef: heroActionRowRef,
        scoreboardRef: heroScoreboardRef,
        secondaryTriggerRef: heroSecondaryTriggerRef,
        isPhone,
        scoreboardMode: heroScoreboardMode,
        revealProps: heroRevealProps,
        statsRevealProps: heroStatsRevealProps,
        rootStyle: heroRootStyle,
    } = useMobileDetailsHero(mobileHero, {
        lock: mobileCoverReady,
        // Ventanas bajas: como la ficha, botones a 20px del navbar inferior
        // (nunca detrás) y el marcador, si no cabe, sale con el scroll. El
        // póster de las colecciones lleva el título impreso al pie: nada
        // encima, se recorta por arriba; el mosaico de las listas sigue 2:3
        // por detrás del título y los botones.
        fitCoverWhenShort: true,
        fitGap: 20,
        fitCoverPosterRatio: 1.5,
        fitCoverScoreboardOptional: true,
        fitCoverOverlap: !posterImage,
    })
    // Qué cabe bajo los botones sin recortar la portada (solo teléfono).
    const mobileScoreboardMode = mobileHero && isPhone ? heroScoreboardMode : 'full'

    // FONDO MÓVIL DE LAS LISTAS (sin portada oficial): el mosaico ampliado de
    // la portada (MobileCollageBackground). Solo en teléfono y cuando hay
    // mosaico de verdad; sus imágenes se piden cuando la portada ya está lista.
    // Con dos o tres títulos la portada va en franjas con sus imágenes
    // horizontales; el fondo de escritorio sigue con los pósters.
    const posterTiles = useMemo(() => buildPosterCollageTiles(finalPosterArtwork.images), [finalPosterArtwork.images])
    const coverStrips = finalPosterArtwork.strips.length > 1
    const coverTiles = coverStrips ? finalPosterArtwork.strips : posterTiles
    // Mientras carga, la caja ya sale con la forma prevista: así no cambia de
    // alto al llegar las imágenes.
    const stripCount = coverStrips ? coverTiles.length : coverArtPending ? posterTargetCount : 0
    const coverRatio = !posterImage && isStripCoverCount(stripCount) ? getStripCoverRatio(stripCount) : undefined
    const collageBackground = mobileHero && isPhone && !posterImage && coverTiles.length > 1
    // FONDO DE ESCRITORIO (desde `sm`): el mismo mosaico a pantalla completa
    // (DesktopCollageBackground) en lugar del póster tenue. En un teléfono no
    // se monta ni pide nada.
    const phoneViewport = useMediaQuery('(max-width: 639px)')
    const desktopCollage = !phoneViewport && !heroBackground && !posterImage && posterTiles.length > 1
    const backgroundArt = useBackgroundCoverArt(
        artItems,
        (collageBackground && mobileCoverReady) || (desktopCollage && !coverArtPending),
    )
    const backgroundArtUrls = (backgroundArt || []).map((path) => `https://image.tmdb.org/t/p/w185${path}`)
    // Dos portadas de alto llenan siempre la pantalla (la portada mide al
    // menos 125vw y la pantalla, menos de dos veces eso).
    const collagePlacement = useMemo(() => {
        const options = { strips: coverStrips }
        const { rows } = getPosterCollagePlacement(coverTiles.length, options)
        return getBackgroundCollagePlacement(coverTiles.length, rows * 2, options)
    }, [coverTiles.length, coverStrips])
    const backgroundTiles = collageBackground
        ? buildBackgroundCollageTiles(
            coverTiles,
            // En franjas no entran pósters: se repiten sus imágenes.
            coverStrips ? [] : backgroundArtUrls,
            collagePlacement.cells.length,
        )
        : []
    const desktopGrid = useDesktopBackgroundGrid(desktopCollage)
    // Con todo el arte ya resuelto: si no, las celdas cambiarían de imagen.
    const desktopTiles = desktopCollage && desktopGrid && backgroundArt
        ? buildBackgroundCollageTiles(posterTiles, backgroundArtUrls, desktopGrid.count)
        : []
    // Identidad del mosaico por sus IMÁGENES, no por el número de celdas: al
    // cambiar el tamaño de la ventana se recoloca sin volver a aparecer.
    const desktopCollageKey = desktopTiles.length ? [...new Set(desktopTiles)].join('|') : ''
    // Mientras se resuelve la portada aún no se sabe si habrá mosaico: el
    // póster tenue de antes no se enseña para no cambiarlo después por él.
    const desktopCollageMaybe = !phoneViewport && !heroBackground && !posterImage
        && (coverArtPending || coverTiles.length > 1)

    const infoTabs = hasInfoTabs ? (
        <DetailsInfoTabs
            key={title}
            layoutId={`listDetailsTabs-${title || 'list'}`}
            mediaType="movie"
            // Mientras carga, el recuadro va en blanco: aún no se sabe si
            // la lista tiene descripción.
            overview={descriptionText || (descriptionPending ? '\u00a0' : '')}
            showAwardsTab={false}
            showDetailsTab={false}
            showProductionTab={false}
            showTabsMenu={false}
            expandableSynopsis
        />
    ) : null

    return (
        <div
            ref={heroRootRef}
            className="min-h-screen bg-[#101010] text-gray-100 font-sans selection:bg-purple-500/30"
            style={heroRootStyle}
        >
            {/* El fondo lleva SIEMPRE su color base. Su imagen es translúcida
                (`opacity-40`) y la página empieza bajo la barra superior: sin
                base, detrás de la barra se mezclaba con el negro del <body> y
                debajo con el #101010 de la página, y la barra transparente se
                veía como una franja oscura. Con la base, la imagen llega igual
                hasta arriba, como el fondo de la ficha (DetailsClient). */}
            <div className={`fixed inset-0 pointer-events-none overflow-hidden ${heroBackground ? 'bg-[#0a0a0a]' : mobileHero ? 'bg-[#101010] max-sm:bg-[#0a0a0a]' : 'bg-[#101010]'}`}>
                {/* Fondo de la página. MÓVIL con cabecera inmersiva: aparece con
                    el scroll (`--sv-hero-scroll`), detrás de la portada fija,
                    como la capa base de la ficha. */}
                <div
                    className={`absolute inset-0 ${
                        mobileHero ? 'sv-hero-scroll-in max-sm:[opacity:var(--sv-hero-scroll,0)] sm:opacity-100' : ''
                    }`}
                >
                    {heroBackground ? (
                        heroBackground.desktop || heroBackground.mobile ? <HeroBackground
                            key={`${heroBackground.desktop || ''}|${heroBackground.mobile || ''}`}
                            desktop={heroBackground.desktop}
                            mobile={heroBackground.mobile}
                            animate={!isBackNav}
                        /> : null
                    ) : (
                        <>
                            {/* Con el mosaico ampliado de fondo (teléfono), el
                                fondo tenue de escritorio sobra: se queda solo
                                desde `sm`. */}
                            <div className={`absolute inset-0 ${backgroundTiles.length ? 'max-sm:hidden' : ''}`}>
                                {desktopTiles.length ? (
                                    <DesktopCollageBackground
                                        key={desktopCollageKey}
                                        tiles={desktopTiles}
                                        cols={desktopGrid.cols}
                                        tileWidth={desktopGrid.tileWidth}
                                        animate={!isBackNav}
                                    />
                                ) : desktopCollageMaybe ? null : backdropImage ? (
                                    // Lista sin mosaico (0-1 títulos con arte):
                                    // el backdrop del título. En escritorio,
                                    // entero y nítido como el fondo de la ficha
                                    // (DetailsClient), para que la barra superior
                                    // transparente y la lateral lo tengan detrás
                                    // y no un velo casi negro; en el móvil sigue
                                    // tenue y desenfocado bajo la cabecera.
                                    <OptimizedImage
                                        src={backdropImage}
                                        alt=""
                                        fetchPriority="low"
                                        className="h-full w-full object-cover max-sm:scale-105 max-sm:opacity-40 max-sm:blur-sm sm:object-top"
                                    />
                                ) : null}
                                <div className="absolute inset-0 bg-[linear-gradient(to_bottom,transparent_0%,transparent_20%,rgba(16,16,16,0.75)_70%,#101010_100%)]" />
                                <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_0%,rgba(168,85,247,0.16),transparent_35%),radial-gradient(circle_at_80%_15%,rgba(234,179,8,0.11),transparent_32%)]" />
                            </div>
                            {backgroundTiles.length ? (
                                <MobileCollageBackground
                                    tiles={backgroundTiles}
                                    placement={collagePlacement}
                                />
                            ) : null}
                        </>
                    )}
                </div>

                {mobileHero ? (
                    <MobileHeroCover
                        src={posterImage}
                        lowSrc={posterLowImage}
                        imgRef={mobileCoverLoad.imgRef}
                        onLoad={mobileCoverLoad.onLoad}
                        onError={() => setMobileCoverFailedSrc(mobileCoverFirstSrc)}
                        failed={mobileCoverFailed}
                        ready={mobileCoverReady}
                        animate={animateMobileEntry}
                        collage={(
                            <PosterCollage
                                tiles={coverTiles}
                                strips={coverStrips}
                                pending={coverArtPending}
                            />
                        )}
                        collageMask={coverStrips && coverTiles.length === 2 ? TWO_STRIPS_MASK : undefined}
                        topEdge={coverArtPending || !coverTiles.length
                            ? null
                            : coverTiles.length > 1
                                ? { node: <StatusStripCollage tiles={coverTiles} strips={coverStrips} />, height: 'var(--mobile-cover-h)' }
                                : { src: coverTiles[0], height: 'var(--mobile-cover-h)' }}
                        collageUnderlay={backgroundTiles.length ? (
                            <MobileCollageExtension
                                tiles={backgroundTiles}
                                placement={collagePlacement}
                            />
                        ) : null}
                    />
                ) : null}

                {/* Sombreados de legibilidad de la ficha (DetailsClient). En
                    MÓVIL con cabecera inmersiva siguen al scroll hasta el 60%,
                    como en la ficha: la portada entra limpia. Sin `heroBackground`
                    (listas) solo existen en móvil, sobre su portada. */}
                {heroBackground || mobileHero ? (
                    <div
                        className={`absolute inset-0 ${
                            mobileHero
                                ? 'sv-hero-scroll-shade max-sm:[opacity:calc(var(--sv-hero-scroll,0)*0.6)] sm:opacity-100'
                                : 'max-sm:opacity-60'
                        } ${heroBackground ? '' : 'sm:hidden'}`}
                    >
                        {heroBackground ? (
                            // Los MISMOS velos que la ficha (DetailsClient):
                            // superior, laterales y el inferior hasta `black/20`
                            // arriba. Con solo el inferior (transparente arriba)
                            // la cabecera quedaba sobre el backdrop sin oscurecer.
                            <>
                                <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-transparent" />
                                <div className="absolute inset-0 bg-gradient-to-r from-[#101010]/60 via-transparent to-transparent" />
                                <div className="absolute inset-0 bg-gradient-to-l from-[#101010]/60 via-transparent to-transparent" />
                                <div className="absolute inset-0 bg-gradient-to-t from-[#101010] via-[#101010]/60 to-black/20" />
                                <div className="absolute inset-0 bg-gradient-to-r from-[#101010] via-transparent to-transparent opacity-30" />
                            </>
                        ) : (
                            <div className="absolute inset-0 bg-gradient-to-t from-[#101010] via-[#101010]/60 to-transparent" />
                        )}
                    </div>
                ) : null}
            </div>

            <div className="relative z-10 mx-auto max-w-7xl px-4 py-8 lg:py-12">
                {/* --- TOP BAR --- */}
                {showTopBar ? <div className="mb-6 flex items-center gap-2">
                    {backHref ? (
                        <Link
                            href={backHref}
                            className="sv-optical inline-flex items-center justify-center rounded-full bg-black/40 bg-gradient-to-br from-white/10 to-white/5 shadow-lg backdrop-blur-md p-2 text-zinc-200 hover:bg-white/10 transition"
                        >
                            <ArrowLeft className="w-4 h-4" />
                        </Link>
                    ) : (
                        <button
                            type="button"
                            onClick={() => router.back()}
                            className="sv-optical inline-flex items-center justify-center rounded-full bg-black/40 bg-gradient-to-br from-white/10 to-white/5 shadow-lg backdrop-blur-md p-2 text-zinc-200 hover:bg-white/10 transition"
                            aria-label={t("Volver")}
                        >
                            <ArrowLeft className="w-4 h-4" />
                        </button>
                    )}

                    <div className="h-6 w-[1px] bg-white/35 shrink-0" />

                    <div className="ml-auto flex gap-2 [&>a]:!inline-flex [&>a]:!items-center [&>a]:!justify-center [&>a]:!rounded-full [&>a]:!border-0 [&>a]:!bg-black/40 [&>a]:!bg-gradient-to-br [&>a]:!from-white/10 [&>a]:!to-white/5 [&>a]:!shadow-lg [&>a]:!backdrop-blur-md [&>a]:!p-2 [&>a]:!text-zinc-200 hover:[&>a]:!bg-white/10 [&>a]:!transition [&>button]:!inline-flex [&>button]:!items-center [&>button]:!justify-center [&>button]:!rounded-full [&>button]:!border-0 [&>button]:!bg-black/40 [&>button]:!bg-gradient-to-br [&>button]:!from-white/10 [&>button]:!to-white/5 [&>button]:!shadow-lg [&>button]:!backdrop-blur-md [&>button]:!p-2 [&>button]:!text-zinc-200 hover:[&>button]:!bg-white/10 [&>button]:!transition [&_svg]:!w-4 [&_svg]:!h-4">{rightActions}</div>
                </div> : null}

                {/* --- HERO, misma base visual que ActorDetails --- */}
                <div
                    // ENTRADA (escritorio): la de la ficha, `sv-details-entry`,
                    // solo `transform` en CSS (compositor) y relleno
                    // `backwards`. Antes era un `motion.div` con `opacity` e
                    // `y`: el fundido en el ancestro dejaba planos el marcador,
                    // la sinopsis y las pestañas (su cristal «encendía» de
                    // golpe al acabar) y la `y` iba en JS, a tirones con la
                    // carga de la página. En móvil no hay entrada de bloque:
                    // portada, título y botones traen las suyas.
                    // Backdrop con sinopsis debajo: 24 px hasta ella, la misma
                    // separación que entre los botones y el marcador.
                    // MÓVIL inmersivo: sube hasta el borde superior (los 2rem
                    // del `py-8` + los 3rem del navbar) para que el espaciador
                    // de la portada coincida con la portada fija; y sin la
                    // entrada de Framer (su `opacity` apagaría el cristal de los
                    // botones): allí entran portada y botones con las clases de
                    // la ficha.
                    // MÓVIL inmersivo: 32 px hasta la barra de búsqueda y menú
                    // (48 px parecían despegarla). Sin sinopsis, el marcador
                    // ya trae su `mb-6`: solo faltan 8 px.
                    // Y como mínimo el alto de la pantalla: sin sinopsis la
                    // cabecera es más corta y la parrilla empezaba antes del
                    // borde inferior, con la fila de arriba asomando bajo el
                    // navbar inferior. Así el contenido entra con el scroll.
                    // El bloque empieza en la zona segura superior (barra de
                    // estado), así que esta se descuenta: su borde inferior cae
                    // justo en el de la pantalla.
                    className={`${isBackNav ? '' : 'sv-details-entry'} ${isBackdropCover && hasInfoTabs ? 'mb-6' : 'mb-12'} flex flex-col items-start lg:flex-row lg:gap-12 ${
                        mobileHero
                            ? `-mt-[calc(5rem+var(--sv-cover-raise,0px))] max-sm:min-h-[calc(100svh-var(--sv-safe-top,0px)+var(--sv-cover-raise,0px))] gap-5 sm:mt-0 sm:gap-8 max-sm:![animation:none] ${infoTabs && !isBackdropCover ? 'max-sm:mb-8' : 'max-sm:mb-2'}`
                            : 'gap-8'
                    }`}
                >
                    {/* MÓVIL: hueco del alto de la portada fija (que va en el
                        fondo de la página) y, en listas, el título encima, donde
                        la ficha pone el logo y con su misma entrada. */}
                    {mobileHero ? (
                        <div
                            ref={heroCoverSpacerRef}
                            className="relative -mx-4 w-[calc(100%+2rem)] max-w-none flex-shrink-0 sm:hidden"
                            // Solo la portada: los botones van justo debajo.
                            // En ventanas bajas el hueco es más corto que la
                            // imagen (ver `fitCoverWhenShort`).
                            style={{ height: 'var(--mobile-cover-flow-h, var(--mobile-cover-h))' }}
                        >
                            {showMobileTitle && mobileCoverReady ? (
                                <div
                                    // Al pie de la portada (4px de relleno abajo):
                                    // con el `p-4` y `bottom-2` de antes quedaban
                                    // 36px hasta los botones; así, ~16px.
                                    // Entra como el logo de la ficha
                                    // (`sv-mobile-logo-reveal`, CSS en el
                                    // compositor, con el primer botón). Con
                                    // Framer la `y`/`scale` iban en JS y en la
                                    // app Android se arrastraban con la carga.
                                    className={`pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center px-4 pb-1 pt-4 text-center ${animateMobileEntry ? 'sv-mobile-logo-reveal' : ''}`}
                                >
                                    <div className="mb-2 inline-flex items-center gap-2 text-xs font-black uppercase tracking-[0.18em] text-yellow-300 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                                        <Film className="h-4 w-4" />
                                        {sourceLabel}
                                    </div>
                                    <h1 className="max-w-[90%] text-4xl font-black leading-[1] tracking-tight text-white text-balance drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]">
                                        {title || t("Lista")}
                                    </h1>
                                </div>
                            ) : null}
                        </div>
                    ) : null}

                    {/* Columna de la portada: 320 px en póster, 600 px en
                        backdrop (los anchos de la ficha), con su transición.
                        Una portada en franjas menos alta que 2:3 se ensancha
                        (`--cover-widen`) hasta medir de alto lo mismo que
                        las demás.
                        En móvil inmersivo la portada es la fija del fondo. */}
                    <div
                        className={`relative z-10 mx-auto w-full max-w-[280px] flex-shrink-0 flex-col gap-5 lg:mx-0 ${
                            mobileHero ? 'hidden sm:flex' : 'flex'
                        } ${
                            isBackdropCover
                                ? 'sm:max-w-full lg:max-w-[600px]'
                                : 'sm:max-w-[calc(280px*var(--cover-widen))] lg:max-w-[calc(320px*var(--cover-widen))]'
                        }`}
                        style={{
                            '--cover-widen': 1.5 / (coverRatio ?? 1.5),
                            ...(animateCover ? { transition: 'max-width 500ms cubic-bezier(0.25, 1, 0.5, 1)' } : {}),
                        }}
                    >
                        <CoverShape
                            backdrop={isBackdropCover}
                            ratio={coverRatio}
                            animate={animateCover}
                            onPointerEnter={canToggleCover ? () => setBackdropWanted(true) : undefined}
                        >
                            {posterPending && !posterImage ? null : posterImage ? (
                                <CoverLayer active={!isBackdropCover}>
                                    <RevealPoster
                                        key={posterLowImage || posterImage}
                                        src={posterImage}
                                        lowSrc={posterLowImage}
                                        alt={title || t("Colección")}
                                    />
                                </CoverLayer>
                            ) : (
                                <CoverLayer active={!isBackdropCover}>
                                    <div className={`absolute inset-0 ${POSTER_FRAME_VISUAL}`}>
                                        <div className="pointer-events-none absolute inset-0 z-20 rounded-[inherit] bg-gradient-to-br from-white/10 via-transparent to-white/[0.02]" />
                                        <div className="absolute inset-0 z-10 bg-neutral-950">
                                            <PosterCollage
                                                tiles={coverTiles}
                                                strips={coverStrips}
                                                fit
                                                pending={coverArtPending}
                                            />
                                        </div>
                                    </div>
                                </CoverLayer>
                            )}
                            {mountBackdrop ? (
                                <CoverLayer active={isBackdropCover}>
                                    {posterImage ? (
                                        <RevealPoster
                                            key={coverBackdrop.src}
                                            src={coverBackdrop.src}
                                            lowSrc={coverBackdrop.lowSrc}
                                            alt={title || t("Colección")}
                                        />
                                    ) : (
                                        <PosterShelf
                                            images={finalPosterArtwork.images}
                                            pending={coverArtPending}
                                            count={posterTargetCount}
                                        />
                                    )}
                                </CoverLayer>
                            ) : null}
                            {canToggleCover ? (
                                <CoverModeToggle backdrop={isBackdropCover} onToggle={toggleCover} />
                            ) : null}
                        </CoverShape>
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col w-full">
                        {/* MÓVIL inmersivo: el título va sobre la portada (o
                            impreso en ella, en colecciones). */}
                        <div className={`mb-5 px-1 flex-col items-center md:items-start text-center md:text-left w-full ${mobileHero ? 'hidden sm:flex' : 'flex'}`}>
                            <div className="mb-2 inline-flex items-center gap-2 text-xs font-black uppercase tracking-[0.18em] text-yellow-300">
                                <Film className="h-4 w-4" />
                                {sourceLabel}
                            </div>
                            <h1 className="text-center text-4xl font-black leading-[1] tracking-tight text-white drop-shadow-xl text-balance md:text-left md:text-5xl lg:text-6xl">
                                {title || t("Lista")}
                            </h1>
                        </div>

                        {/* MÓVIL: fila de acciones como la de la ficha, pegada
                            a la portada (`-top-2`) y con su entrada (la fila
                            sube y los botones caen en cascada) cuando la
                            portada está lista y se sabe qué botones lleva
                            (listActionsReady: entran todos a la vez); hasta entonces, invisible pero
                            ocupando su sitio. */}
                        {heroActions ? (
                            <div className={`relative mb-6 px-1 ${mobileHero ? 'max-sm:-top-2 max-sm:mb-4' : ''}`}>
                                <div
                                    ref={heroActionRowRef}
                                    className={
                                        !mobileHero || !animateMobileEntry
                                            ? ''
                                            : mobileActionsReady
                                                ? MOBILE_ACTIONS_ENTRY_ANIMATION
                                                : 'max-sm:invisible'
                                    }
                                >
                                    <ListActionsPendingContext.Provider value={reportActionPending}>
                                        {heroActions}
                                    </ListActionsPendingContext.Provider>
                                </div>
                            </div>
                        ) : null}

                        {/* Móvil: el marcador de teléfono de la ficha
                            (`mobileScoresOnly`, el mismo de DetailsClient):
                            puntuaciones y stats repartidas a todo el ancho. Con
                            la cabecera inmersiva va bajo los botones según el
                            sitio que deja la portada, que NUNCA se recorta:
                            completo o solo puntuaciones ('compact', la barra de
                            stats se revela con el scroll). Entra con la
                            animación del marcador de la ficha justo después de
                            los botones. */}
                        <div
                            ref={heroScoreboardRef}
                            // El margen va en este envoltorio y no en el panel:
                            // la cabecera móvil mide su alto (sin márgenes).
                            // Es para la sinopsis que va debajo en la columna;
                            // en backdrop baja bajo la cabecera y se sumaba al de
                            // la cabecera (56 px en total).
                            className={`${isBackdropCover && hasInfoTabs ? '' : 'mb-6'} ${
                                !mobileHero
                                    ? ''
                                    // Centrado entre los botones y el navbar
                                    // inferior (`--mobile-scoreboard-shift`).
                                    // Solo lleva dos puntuaciones (TMDb e
                                    // IMDb): tan ancho como la fila de botones
                                    // o el navbar (`--mobile-actions-w`), no
                                    // de borde a borde con hueco a los lados.
                                    // En 'compact', al desplegarse con el
                                    // scroll, crece también a lo ancho.
                                    : `max-sm:mt-[var(--mobile-scoreboard-shift,0px)] max-sm:mx-auto max-sm:w-[var(--mobile-actions-w,100%)] max-sm:max-w-full ${mobileScoreboardMode === 'compact' ? `${MOBILE_STATS_REVEAL_BASE} ${MOBILE_STATS_REVEAL_WIDEN}` : ''} ${
                                        // 'hidden' (ventanas bajas): entra con
                                        // el scroll, ya completo.
                                        mobileScoreboardMode === 'hidden'
                                            ? `${MOBILE_REVEAL_BASE} ${animateMobileEntry ? MOBILE_SCOREBOARD_REVEAL_ANIMATION : ''}`
                                            : !animateMobileEntry
                                            ? ''
                                            : mobileActionsReady
                                                ? MOBILE_SCOREBOARD_ENTRY_ANIMATION
                                                : 'max-sm:invisible'
                                    }`
                            }`}
                            {...(mobileScoreboardMode === 'compact' ? heroStatsRevealProps : {})}
                            {...(mobileScoreboardMode === 'hidden' ? heroRevealProps : {})}
                        >
                            <DetailsScoreboardPanel
                                mobileScoresOnly
                                {...scoreboardRatings}
                                // En móvil, solo la media: sin el recuento de
                                // títulos que cuentan («146/162») debajo.
                                tmdb={scoreboardRatings.tmdb ? { ...scoreboardRatings.tmdb, hideSubOnMobile: true } : scoreboardRatings.tmdb}
                                imdb={scoreboardRatings.imdb ? { ...scoreboardRatings.imdb, hideSubOnMobile: true } : scoreboardRatings.imdb}
                                statItems={scoreboardStats.length ? scoreboardStats : stats.map((stat) => ({
                                    icon: stat.icon,
                                    label: stat.label,
                                    value: stat.value,
                                }))}
                            />
                        </div>

                        {mobileHero ? (
                            <span
                                ref={heroSecondaryTriggerRef}
                                aria-hidden="true"
                                className="block h-px sm:hidden"
                            />
                        ) : null}

                        {/* En backdrop la descripción baja bajo la cabecera, a
                            todo el ancho, como las pestañas de la ficha. En
                            móvil aparece al hacer scroll. */}
                        {isBackdropCover || !infoTabs ? null : mobileHero ? (
                            <div className={MOBILE_REVEAL_BASE} {...heroRevealProps}>
                                {infoTabs}
                            </div>
                        ) : infoTabs}

                        {(hasTabs || topControls) && (
                            <div className="flex w-full flex-col gap-4">
                                {hasTabs && (
                                    <div className="w-full rounded-2xl bg-black/20 bg-gradient-to-br from-white/10 via-transparent to-black/30 p-1.5 shadow-lg backdrop-blur-[28px]">
                                        <div className="flex w-full gap-1">
                                            {tabs.map((t) => (
                                                <TabButton
                                                    key={t.id}
                                                    active={activeTab === t.id}
                                                    disabled={!!t.disabled}
                                                    onClick={() => onTabChange(t.id)}
                                                    icon={t.icon}
                                                >
                                                    {t.label}
                                                </TabButton>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                <AnimatePresence initial={false}>
                                    {topControls ? (
                                        <motion.div
                                            key="topControls"
                                            initial={{ opacity: 0, y: 8 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            exit={{ opacity: 0, y: 8 }}
                                            transition={{ duration: 0.15 }}
                                            className="space-y-3"
                                        >
                                            {topControls}
                                        </motion.div>
                                    ) : null}
                                </AnimatePresence>
                            </div>
                        )}
                    </div>
                </div>

                {isBackdropCover && infoTabs ? <div className="mb-12">{infoTabs}</div> : null}

                {/* --- BODY --- La barra de búsqueda de la lista
                    (FilterableListItems) se revela con el scroll como la
                    sinopsis: sin sinopsis queda pegada al marcador y asomaba
                    detrás del navbar inferior. */}
                <MobileHeroRevealContext.Provider value={mobileHero ? heroRevealProps : null}>
                    <div className="relative z-0">{children}</div>
                </MobileHeroRevealContext.Provider>
            </div>
        </div>
    )
}
