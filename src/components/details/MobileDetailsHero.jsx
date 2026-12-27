'use client'

// CABECERA MÓVIL INMERSIVA (<640) compartida por las páginas de detalle que no
// son la ficha principal: listas y colecciones (UnifiedListDetailsLayout) y
// temporadas (SeasonDetailsClient). Reproduce la composición de DetailsClient:
//   - portada FIJA pegada arriba: el póster ENTERO, a todo el ancho y en 2:3
//     (150vw). NUNCA se recorta para que quepa otra cosa; con su borde
//     inferior prolongado y difuminado;
//   - fila de acciones justo debajo, con la cascada de entrada de la ficha;
//   - debajo, en el sitio que queda hasta el navbar inferior
//     (`scoreboardMode`): el marcador completo ('full') si cabe y, si no, solo
//     sus puntuaciones con la barra de stats revelada al hacer scroll
//     ('compact'). Siempre hay marcador: nunca quedan los botones solos;
//   - los botones van SIEMPRE justo debajo de la portada, sin hueco entre
//     ambos: el sitio que sobre queda bajo el marcador;
//   - relevo con el scroll: la portada se desvanece mientras aparece el fondo
//     de la página (`.sv-hero-scroll-out` / `.sv-hero-scroll-in` en
//     globals.css), con un recorrido que se acorta en páginas cortas.
//
// La página pone `rootStyle` y `rootRef` en su contenedor (de ahí salen
// `--mobile-cover-h`, el alto de la portada, y `--mobile-cover-top`, dónde
// empieza), `coverSpacerRef` en el hueco en flujo que reserva la portada (se
// mide dónde cae: la portada fija se coloca ahí; 0 cuando la página sube el
// hueco hasta detrás del navbar, como la ficha, y el alto del navbar cuando lo
// deja debajo, como las temporadas), `actionRowRef` en la fila de
// acciones, `scoreboardRef` en el envoltorio del marcador (SIN márgenes
// propios: se mide su alto) y `secondaryTriggerRef` en un centinela antes de
// lo que se revela con el scroll, que lleva `revealProps` + MOBILE_REVEAL_BASE
// (cada bloque aparece al pasar SU borde superior el navbar inferior).
// En modo 'compact' el envoltorio del marcador lleva MOBILE_STATS_REVEAL_BASE +
// `statsRevealProps`: su fila de estadísticas (la marca `data-scoreboard-stats`
// de DetailsStatsRow, que aquí se mide) queda oculta hasta hacer scroll. El
// hueco de la portada mide `var(--mobile-cover-h)`.
//
// Las clases de revelado son copia de las de DetailsClient (allí son
// constantes locales que sus tests leen del propio fichero); si cambian allí,
// hay que cambiarlas aquí.

import { createHeroScrollRange } from '@/lib/ui/heroScrollRange'
import { createContext, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'

import { PEEK_HANDOFF_TARGET_ATTR, isPeekHandoffTarget } from '@/lib/navigation/peekHandoff'
import { isDetailsTapShellTarget } from '@/lib/navigation/detailsTapShell'
import { knownCoverContrastScrim, readCoverContrastScrim } from '@/lib/details/coverContrast'

// Modo 'compact': la barra de stats del marcador se oculta hasta el scroll
// (con el mismo disparador que lo secundario). No con `display: none`: la
// rejilla de la fila pasa de una pista `minmax(0, 0fr)` (mide 0 aunque el
// scroller de dentro tenga relleno; lo que sobresale lo recorta la propia
// fila, `overflow-hidden`) a `minmax(0, 1fr)`. Sin `opacity`: anularía el
// cristal (backdrop root).
//
// La fila cambia de alto DE GOLPE (un solo layout) y lo que se ve crecer es el
// recorte del panel (`clip-path: inset(0 0 Npx 0 round …)`, ver
// foldStatsPanel), que no recoloca nada. Antes se animaba `grid-template-rows`:
// un layout de toda la ficha por fotograma, la capa compartida de cristal
// midiéndose otra vez en cada uno y el compositor repartiendo memoria a las
// teselas de ~300 capas que bajaban con él. Medido en la app (Android,
// /details/movie/438631, un deslizamiento desde arriba): 4-6 LoAF de 52-66 ms
// por pasada con la transición, 0 con el recorte.
//
// Desplegar y plegar NO van con la misma curva. Al desplegarse (520ms, curva
// de hoja de iOS) la velocidad inicial es la mitad que con la de antes
// (`0.22,1,0.36,1`): el borde inferior del panel no da un tirón hacia abajo
// con el dedo subiendo la página a la vez. Al plegarse (volver arriba del
// todo) se queda en 420ms, lo que dura la salida de los bloques animados
// (`sv-mobile-reveal-out`); mientras, la fila sigue abierta
// (`data-mobile-stats-folding`) y se pliega al acabar el recorte. Las
// insignias de dentro entran en cascada mientras se abre el hueco
// (`.sv-stats-unfold` en globals.css).
const MOBILE_STATS_REVEAL_ATTR = 'data-mobile-reveal-stats'
export const MOBILE_STATS_REVEAL_BASE = [
    'max-sm:[&_[data-scoreboard-stats]]:grid max-sm:[&_[data-scoreboard-stats]]:grid-rows-[minmax(0,1fr)]',
    'max-sm:[&_[data-scoreboard-stats]]:overflow-hidden max-sm:[&_[data-scoreboard-stats]>*]:min-h-0',
    // El scroller es `overflow-x-auto`, que hace `auto` también el eje
    // vertical: a medio plegar/desplegar es más bajo que su contenido y
    // pintaba una barra de scroll vertical. Solo se desplaza en horizontal.
    'max-sm:[&_[data-scoreboard-stats]>*]:overflow-y-hidden max-sm:[&_[data-scoreboard-stats]>*]:[scrollbar-width:none]',
    // Solo el contenido (cada insignia, en cascada): el cristal del panel se
    // conserva. Ver `.sv-stats-unfold` en globals.css.
    'sv-stats-unfold',
    'max-sm:[&[data-mobile-reveal-stats=hidden]:not([data-mobile-stats-folding])_[data-scoreboard-stats]]:grid-rows-[minmax(0,0fr)]',
    'max-sm:[&[data-mobile-reveal-stats=hidden]:not([data-mobile-stats-folding])_[data-scoreboard-stats]]:border-transparent',
].join(' ')
// La MISMA barra plegable, sin `max-sm:`, para la ficha de teléfono del drawer
// (DetailModal en vista "mobile"): allí el viewport es el de un escritorio o
// una tablet y las variantes de teléfono no aplican. Lo que va DETRÁS del
// marcador en esa ficha (`data-panel-reveal`, la fila de píldoras) tampoco se
// ve mientras la barra está plegada: en la ficha móvil lo tapa el navbar
// inferior, y el drawer no tiene ninguno (ver `usePanelHeroFit`).
export const PANEL_STATS_REVEAL_ATTR = 'data-mobile-reveal-stats'
export const PANEL_STATS_REVEAL_BASE = [
    '[&_[data-scoreboard-stats]]:grid [&_[data-scoreboard-stats]]:grid-rows-[minmax(0,1fr)]',
    '[&_[data-scoreboard-stats]]:overflow-hidden [&_[data-scoreboard-stats]>*]:min-h-0',
    '[&_[data-scoreboard-stats]>*]:overflow-y-hidden [&_[data-scoreboard-stats]>*]:[scrollbar-width:none]',
    '[&_[data-scoreboard-stats]]:transition-[grid-template-rows,border-color]',
    '[&_[data-scoreboard-stats]]:duration-[420ms] [&_[data-scoreboard-stats]]:ease-[cubic-bezier(0.22,1,0.36,1)]',
    'motion-reduce:[&_[data-scoreboard-stats]]:transition-none',
    '[&[data-mobile-reveal-stats=hidden]_[data-scoreboard-stats]]:grid-rows-[minmax(0,0fr)]',
    '[&[data-mobile-reveal-stats=hidden]_[data-scoreboard-stats]]:border-transparent',
    '[&[data-mobile-reveal-stats=hidden]_[data-panel-reveal]]:invisible',
].join(' ')
// Lo que aún le falta por crecer a la barra de stats del modo compacto
// mientras se despliega (su contenido menos lo que ya enseña): lo que va
// debajo bajará eso.
const MOBILE_STATS_PENDING_SLACK_PX = 2
function readStatsPendingGrowth(target) {
    let pending = 0
    for (const row of target.querySelectorAll('[data-scoreboard-stats]')) {
        for (const child of row.children) {
            pending = Math.max(pending, child.scrollHeight - child.clientHeight)
        }
    }
    return pending
}
// Despliegue y pliegue de la barra de stats del marcador. La fila toma su alto
// final de golpe (ver MOBILE_STATS_REVEAL_BASE), así que lo que va debajo ya
// está en su sitio y entra con su propia animación. Lo que se ve crecer (o
// encoger) son dos animaciones con la misma duración, curva y `startTime`:
//   - la ALTURA REAL de la placa de cristal del panel (`.sv-score-plate`, ver
//     globals.css): desenfoque, tinte, canto, luz y sombra van en ella, así
//     que el cristal entero sigue al mismo borde inferior. Antes se recortaba
//     el panel con un `clip-path` sobre su caja final y el desenfoque (la capa
//     compartida de la app) y la sombra iban aparte: se desacompasaban;
//   - un `clip-path` en la FILA, para que su contenido no asome bajo la placa.
//     Va en la fila, hermana de la placa: no es backdrop root de su cristal.
// La placa es pequeña y lleva `contain: strict`: animar su altura solo
// recoloca su interior.
const MOBILE_STATS_FOLDING_ATTR = 'data-mobile-stats-folding'
const MOBILE_STATS_UNFOLD_TIMING = { duration: 520, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }
const MOBILE_STATS_FOLD_TIMING = { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
const statsFoldAnimations = new WeakMap()
// Alto de la cara del marcador (el panel sin la fila de stats), en
// `--sv-score-face-h`: el degradado del cristal y su luz superior se miden con
// él y no con la placa entera (`.sv-stats-unfold .sv-score-plate` en
// globals.css): crecían con ella y la cara se aclaraba al desplegar. Panel −
// fila vale en cualquier estado, también a medio plegar o desplegar.
function syncScoreFaceHeight(el) {
    const row = el.querySelector('[data-scoreboard-stats]')
    const panel = row?.closest('.sv-score-panel')
    if (!panel) return
    const face = `${Math.max(0, panel.offsetHeight - row.offsetHeight)}px`
    if (panel.style.getPropertyValue('--sv-score-face-h') !== face) panel.style.setProperty('--sv-score-face-h', face)
}
function foldStatsPanel(el, shown) {
    const row = el.querySelector('[data-scoreboard-stats]')
    const panel = row?.closest('.sv-score-panel')
    const plate = panel?.querySelector(':scope > .sv-score-plate')
    const previous = panel ? statsFoldAnimations.get(panel) : null
    // Lo que se ve ahora de la fila (a medio plegar o desplegar), antes de
    // cancelar las animaciones que lo ponen.
    const from = previous ? Math.max(0, plate.getBoundingClientRect().height - panel.offsetHeight + row.offsetHeight) : null
    previous?.forEach((animation) => animation.cancel())
    if (panel) statsFoldAnimations.delete(panel)
    el.removeAttribute(MOBILE_STATS_FOLDING_ATTR)
    if (!panel || !plate || typeof plate.animate !== 'function') return
    if (getComputedStyle(plate).display === 'none') return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // Alto de la fila desplegada (plegada, su contenido sigue midiendo eso).
    const growth = Math.max(0, ...[...row.children].map((child) => child.scrollHeight))
    if (!growth) return
    // Plegar solo lo que se vio: sin animación previa ni fila abierta, nada.
    if (!shown && previous == null && row.getBoundingClientRect().height < 1) return
    // Cara del marcador: el panel sin la fila (abierta o cerrada).
    const face = panel.offsetHeight - row.offsetHeight
    const radius = getComputedStyle(panel).borderBottomLeftRadius || '0px'
    const start = from ?? (shown ? 0 : growth)
    const end = shown ? growth : 0
    const timing = {
        ...(shown ? MOBILE_STATS_UNFOLD_TIMING : MOBILE_STATS_FOLD_TIMING),
        fill: shown ? 'none' : 'forwards',
    }
    if (!shown) el.setAttribute(MOBILE_STATS_FOLDING_ATTR, '')
    const clip = (visible) => `inset(0px 0px ${Math.max(0, growth - visible)}px 0px round 0px 0px ${radius} ${radius})`
    const animations = [
        plate.animate({ height: [`${face + start}px`, `${face + end}px`] }, timing),
        row.animate({ clipPath: [clip(start), clip(end)] }, timing),
    ]
    // Las dos en este fotograma y con el mismo `startTime`: ni una por
    // detrás de la otra.
    const now = document.timeline?.currentTime
    if (now != null) animations.forEach((animation) => { animation.startTime = now })
    statsFoldAnimations.set(panel, animations)
    Promise.all(animations.map((animation) => animation.finished)).then(() => {
        if (statsFoldAnimations.get(panel) !== animations) return
        statsFoldAnimations.delete(panel)
        // Plegado: la fila se cierra y el panel ya mide lo que enseñaba la
        // placa; en el mismo fotograma se quitan las animaciones.
        if (!shown) el.removeAttribute(MOBILE_STATS_FOLDING_ATTR)
        animations.forEach((animation) => animation.cancel())
    }, () => {})
}
// Envoltorio del marcador ESTRECHO (listas y colecciones, `--mobile-actions-w`)
// en modo 'compact': al desplegarse la barra de stats crece también a los
// lados hasta todo el ancho, a la vez y con la misma curva. La transición solo
// existe desde la primera apertura (`data-mobile-stats-animated`, lo pone el
// revelado): antes animaba también el ancho inicial al publicarse
// `--mobile-actions-w` y el marcador entraba encogiendo. Al desplegarse lleva
// la duración y la curva del alto (520ms, ver arriba). Duración y curva van
// en la misma variante: un `transition-duration` suelto anima TODO
// (`transition-property` vale `all` por defecto).
const MOBILE_STATS_ANIMATED_ATTR = 'data-mobile-stats-animated'
export const MOBILE_STATS_REVEAL_WIDEN =
    'max-sm:data-[mobile-reveal-stats=shown]:w-full max-sm:motion-safe:data-[mobile-stats-animated]:transition-[width] max-sm:motion-safe:data-[mobile-stats-animated]:duration-[420ms] max-sm:motion-safe:data-[mobile-stats-animated]:ease-[cubic-bezier(0.22,1,0.36,1)] max-sm:motion-safe:data-[mobile-stats-animated]:data-[mobile-reveal-stats=shown]:duration-[520ms] max-sm:motion-safe:data-[mobile-stats-animated]:data-[mobile-reveal-stats=shown]:ease-[cubic-bezier(0.32,0.72,0,1)]'
export const MOBILE_REVEAL_BASE =
    'max-sm:transform-gpu max-sm:data-[mobile-reveal=hidden]:invisible max-sm:data-[mobile-reveal=hidden]:pointer-events-none max-sm:data-[mobile-reveal=hidden]:**:!transition-none'
const MOBILE_REVEAL_ATTR = 'data-mobile-reveal'
// Bloques revelados que ENTRAN y SALEN animados como el marcador (la barra de
// búsqueda de las listas), además de MOBILE_REVEAL_BASE. Llevan
// `data-mobile-reveal-animated` y la animación va en sus piezas de cristal
// (`data-mobile-reveal-piece`), NUNCA en el bloque: la `opacity` en un
// ancestro deja el cristal plano.
//   - Al revelarse ('shown'): la entrada del marcador, más corta (sube 20px y
//     se funde en 320ms, `sv-mobile-reveal-in`): con la del marcador (40px,
//     600ms) la barra tardaba en verse al deslizar.
//   - Al ocultarse tras haberse visto ('out', lo pone el revelado en vez de
//     'hidden'): la inversa en 420ms, lo que tarda en plegarse la barra de
//     stats, y el bloque pasa a `invisible` al acabar (visibilidad con
//     retardo). Mientras, sin `pointer-events` y sin transiciones dentro.
const MOBILE_REVEAL_ANIMATED_ATTR = 'data-mobile-reveal-animated'
export const MOBILE_REVEAL_ANIMATED_PROPS = { [MOBILE_REVEAL_ANIMATED_ATTR]: '' }
export const MOBILE_REVEAL_PIECE_PROPS = { 'data-mobile-reveal-piece': '' }
export const MOBILE_REVEAL_ANIMATED = [
    'max-sm:motion-safe:[&[data-mobile-reveal=shown]_[data-mobile-reveal-piece]]:animate-sv-mobile-reveal-in',
    'max-sm:motion-safe:[&[data-mobile-reveal=out]_[data-mobile-reveal-piece]]:animate-sv-mobile-reveal-out',
    'max-sm:data-[mobile-reveal=out]:invisible max-sm:data-[mobile-reveal=out]:pointer-events-none max-sm:data-[mobile-reveal=out]:**:!transition-none',
    'max-sm:motion-safe:data-[mobile-reveal=out]:![transition:visibility_0s_linear_420ms]',
    'max-sm:motion-reduce:data-[mobile-reveal=out]:!transition-none',
].join(' ')
// `revealProps` de la cabecera para bloques que pinta un hijo de la página
// (la barra de búsqueda de FilterableListItems); null fuera de ella.
export const MobileHeroRevealContext = createContext(null)
const MOBILE_REVEAL_SHOW_AT_PX = 16
// Hueco mínimo encima y debajo del marcador (botones → marcador → navbar
// inferior). Con más sitio, el sobrante se reparte A PARTES IGUALES entre los
// dos huecos (`--mobile-scoreboard-shift`).
const MOBILE_SCOREBOARD_MIN_GAP_PX = 16
// Entrada del marcador visible al cargar: la misma animación, justo después
// de los botones.
export const MOBILE_SCOREBOARD_ENTRY_ANIMATION =
    'sv-mobile-reveal-children max-sm:motion-safe:*:animate-sv-mobile-scoreboard-reveal max-sm:*:[animation-delay:140ms]'
// Marcador en modo 'hidden' (con `revealProps`): entra al revelarse. Copia de
// la de DetailsClient.
export const MOBILE_SCOREBOARD_REVEAL_ANIMATION =
    'sv-mobile-reveal-children max-sm:motion-safe:data-[mobile-reveal=shown]:*:animate-sv-mobile-scoreboard-reveal max-sm:*:[animation-duration:280ms]'
// Cascada de entrada de la fila de acciones (globals.css).
export const MOBILE_ACTIONS_ENTRY_ANIMATION = 'sv-mobile-actions-reveal sv-mobile-actions-rise'
const HERO_SCROLL_TIMELINE_QUERY = '(animation-timeline: scroll()) and (animation-range: 0% 100%)'
const PHONE_QUERY = '(width < 40rem)'
// Mismo sobrebarrido que la portada móvil de la ficha.
export const MOBILE_POSTER_OVERSCAN = 1.02

const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

// Borde superior de la navegación inferior flotante, en la ventana (incluye su
// margen y la zona segura de la barra de gestos). Sin ella en el DOM, la
// reserva de la ficha (6rem).
const MOBILE_BOTTOM_NAV_SELECTOR = '.sv-navbar-bottom-shift'
// Ancho de lo que se ve en la fila de acciones: de su primer botón al último
// (la fila ocupa todo el ancho, pero los botones tienen un tope y se centran).
function readActionsSpan(row) {
    let flex = row
    while (flex && flex.children.length === 1) flex = flex.firstElementChild
    // Cajas de maquetación (`offset*`), no rectángulos: estos incluyen los
    // `transform` de los botones (`active:scale-95`, hover, su entrada) y un
    // dedo que pasaba por la fila al deslizar cambiaba el ancho 2px, con un
    // render de la página entera a mitad de la apertura de la barra de stats.
    const boxes = [...(flex?.children || [])]
        .filter((child) => child.offsetWidth > 0)
        .map((child) => ({ left: child.offsetLeft, right: child.offsetLeft + child.offsetWidth }))
    if (!boxes.length) return 0
    return Math.max(...boxes.map((box) => box.right)) - Math.min(...boxes.map((box) => box.left))
}

// Rectángulo vertical del elemento en su sitio, sin su propio `transform`: la
// fila de botones entra subiendo (`sv-mobile-actions-rise`, 20px → 0) y una
// medida tomada a medio camino (llegan las puntuaciones o el botón de «me
// gusta» durante la entrada) descentraba el marcador hasta el siguiente cambio.
function readUntransformedRect(el) {
    const rect = el.getBoundingClientRect()
    const transform = getComputedStyle(el).transform
    if (!transform || transform === 'none' || typeof DOMMatrixReadOnly === 'undefined') return rect
    const dy = new DOMMatrixReadOnly(transform).m42
    return { top: rect.top - dy, bottom: rect.bottom - dy, height: rect.height }
}

// Alto interior (sin bordes) con decimales: `clientHeight` va redondeado.
function readInnerHeight(el) {
    if (!el) return 0
    const style = getComputedStyle(el)
    const borders = (Number.parseFloat(style.borderTopWidth) || 0) + (Number.parseFloat(style.borderBottomWidth) || 0)
    return Math.max(0, el.getBoundingClientRect().height - borders)
}

export function readBottomNavTop() {
    // Embedded phone panels have no bottom navbar: use the full panel height.
    if (document.querySelector("[data-embedded-details]")) return window.innerHeight
    const nav = document.querySelector(MOBILE_BOTTOM_NAV_SELECTOR)
    // `offsetTop` (fijo: respecto a la ventana) y no el rectángulo: el navbar
    // se esconde con un `transform` al hacer scroll y eso no debe contar.
    const top = nav?.offsetTop
    if (!Number.isFinite(top) || top <= 0) return window.innerHeight - 96
    return top
}

/**
 * Estado y medidas de la cabecera inmersiva. `enabled`: la página la usa (en
 * teléfono; desde `sm` nada de esto aplica). `lock`: la portada ya se ve; desde
 * entonces el alto de la ventana deja de contar (la barra de direcciones lo
 * cambia al hacer scroll) salvo que cambie también el ancho. Los cambios de
 * alto del marcador o de la fila de botones (datos que llegan) se recolocan
 * siempre.
 *
 * `fitCover` (la ficha): en vez de fijar la portada en 150vw y ver qué cabe
 * debajo, se fija lo de debajo y la portada ocupa el resto. Desde el navbar
 * inferior hacia arriba, con el MISMO margen (`fitGap`) entre cada pieza: el
 * marcador SIEMPRE compacto, la fila de botones y el pie de la portada (donde
 * la página pone el logo). Así esas piezas quedan en la misma posición en
 * cualquier móvil: en los altos la portada crece y se recorta por los lados;
 * en los bajos, se recorta por arriba (`object-bottom`).
 *
 * `fitCoverPosterRatio` (la ficha: 1.5, el póster 2:3): en los bajos la
 * portada NO se recorta por arriba. El hueco en flujo sigue midiendo lo que
 * sobra (`--mobile-cover-flow-h`, donde la página pone el logo), pero la
 * imagen (`--mobile-cover-h`) nunca baja de ese múltiplo del ancho y sigue por
 * detrás del logo, los botones y el marcador.
 *
 * `fitCoverScoreboardOptional` (ficha, temporadas y episodios): si con el marcador
 * la portada quedara por debajo de `fitCoverPosterRatio` (con un margen:
 * MOBILE_FIT_POSTER_MAX_CROP, un recorte pequeño por arriba vale más que
 * esconder el marcador en móviles normales), el marcador deja de
 * verse de entrada (`scoreboardMode` 'hidden': la página le pone `revealProps`
 * y aparece con el scroll, como lo secundario) y la portada llega hasta los
 * botones, que quedan a `fitGap` del navbar inferior.
 *
 * `fitCoverOverlap` (por defecto; la ficha: póster sin idioma con el logo
 * encima): la imagen sigue sin bajar de `fitCoverPosterRatio` por detrás del
 * logo y los botones. Temporadas y episodios lo apagan (su póster lleva el
 * título impreso al pie y nada puede ir encima): la imagen mide lo que el
 * hueco y, si ni así cabe, se recorta por arriba.
 *
 * `fitCoverWhenShort` (listas y colecciones): la portada sigue en 150vw con el
 * marcador centrado debajo mientras quepa al menos el compacto a `fitGap` del
 * navbar inferior; si no (ventanas bajas), se ajusta como con `fitCover` y
 * las mismas opciones, para que los botones nunca queden tras el navbar. La
 * decisión se toma con la portada a 150vw, no con el alto ya ajustado, así
 * que no oscila.
 */
const HERO_SCROLL_END_SETTLE_MS = 150
const MOBILE_FIT_POSTER_MAX_CROP = 0.1

const HERO_ROOT_START_STYLE = {
    '--mobile-cover-top': '0px',
    '--mobile-cover-h': '150vw',
    '--mobile-scoreboard-shift': '0px',
}

export function useMobileDetailsHero(enabled, { lock = false, fitCover = false, fitGap = 20, fitCoverMinRatio = 0.75, fitCoverPosterRatio = 0, fitCoverScoreboardOptional = false, fitCoverOverlap = true, fitCoverWhenShort = false } = {}) {
    const rootRef = useRef(null)
    const coverSpacerRef = useRef(null)
    const actionRowRef = useRef(null)
    const scoreboardRef = useRef(null)
    const secondaryTriggerRef = useRef(null)
    const heroScrollEndRef = useRef(0)
    const lockRef = useRef(lock)
    // Borde superior del navbar inferior con el que se hizo la última medida
    // (ver `lock`).
    const navTopRef = useRef(null)
    // Alto de la fila de estadísticas del marcador, recordado de cuando se
    // pintó completo (en modo 'compact' no está en el DOM).
    const statsRowHeightRef = useRef(0)
    const [isPhone, setIsPhone] = useState(false)
    // Qué cabe bajo los botones sin tocar la portada (ver arriba). Arranca en
    // 'full' para pintar y medir el marcador completo; todo esto ocurre antes
    // de que se vean portada y marcador (esperan a que cargue la imagen).
    const [scoreboardMode, setScoreboardMode] = useState(fitCover ? 'compact' : 'full')
    // LAS MEDIDAS SE ESCRIBEN EN EL DOM, NO EN EL ESTADO: posición y alto de la
    // portada (`--mobile-cover-top`, `--mobile-cover-h`), margen que centra el
    // marcador (`--mobile-scoreboard-shift`) y ancho de referencia de un
    // marcador estrecho (`--mobile-actions-w`). Como estado, cada cambio de
    // tamaño de la ventana volvía a renderizar la ficha ENTERA y la nueva
    // medida llegaba un fotograma tarde: en el panel lateral de temporadas y
    // episodios (la ficha en un iframe que cambia de tamaño al arrastrar el
    // tirador) cada fotograma del arrastre costaba un render completo y el
    // marcador saltaba arriba y abajo. Igual que `usePanelHeroFit` en el panel
    // de títulos. `rootStyle` solo trae los valores de partida.
    const heroVarsRef = useRef({ el: null, values: {} })
    const writeHeroVar = useCallback((name, value) => {
        const el = rootRef.current
        if (!el) return
        const applied = heroVarsRef.current
        if (applied.el !== el) heroVarsRef.current = { el, values: {} }
        if (heroVarsRef.current.values[name] === value) return
        heroVarsRef.current.values[name] = value
        el.style.setProperty(name, value)
    }, [])

    useClientLayoutEffect(() => {
        lockRef.current = lock
    }, [lock])

    useClientLayoutEffect(() => {
        const media = window.matchMedia(PHONE_QUERY)
        const update = () => setIsPhone(media.matches)
        update()
        media.addEventListener('change', update)
        return () => media.removeEventListener('change', update)
    }, [])

    // Qué cabe bajo los botones. La portada mide siempre 150vw (el póster
    // entero): lo que queda entre el pie de los botones y el navbar inferior
    // decide si va el marcador completo o solo sus puntuaciones (en pantallas
    // muy bajas, aunque no quepa entero: queda a un scroll). El marcador se
    // CENTRA en ese hueco: el mismo margen de los botones a él que de él al
    // navbar. La página pone `margin-top: var(--mobile-scoreboard-shift)` en
    // su envoltorio; lo que ya hay entre botones y marcador sin ese margen
    // (su `mb-4` y el `-top-2` de la fila) se mide y se descuenta.
    //
    // SOLO TELÉFONO: lo que se mide aquí solo lo leen variantes `max-sm:` y
    // capas `sm:hidden`. En escritorio el morph póster ↔ backdrop de la ficha
    // cambia el ancho de la columna en cada fotograma; con el observador
    // activo, cada uno movía `coverTop` y volvía a renderizar la ficha entera,
    // y la transición avanzaba a tirones.
    useClientLayoutEffect(() => {
        const row = actionRowRef.current
        const scoreboard = scoreboardRef.current
        if (!enabled || !isPhone || !row) return undefined
        let lastWidth = window.innerWidth
        // PRIMERO SE MIDE TODO Y LUEGO SE ESCRIBE. Estas variables se heredan:
        // cada escritura recalcula el estilo de la ficha entera en la lectura
        // siguiente, y alternarlas costaba cuatro pasadas en vez de una.
        const update = () => {
            const vars = {}
            measure(vars)
            Object.entries(vars).forEach(([name, value]) => writeHeroVar(name, value))
        }
        const measure = (vars) => {
            // El ancho no mueve nada en vertical: se mide siempre, también
            // con la portada ya visible (p. ej. si cambia el número de botones).
            const nav = document.querySelector(MOBILE_BOTTOM_NAV_SELECTOR)
            const span = Math.round(Math.max(readActionsSpan(row), nav?.offsetWidth || 0))
            // La excepción: el marcador estrecho de listas y colecciones toma de
            // aquí su ancho, y con él puede cambiar el alto que se mide abajo.
            if (span && fitCover) vars['--mobile-actions-w'] = `${span}px`
            else if (span) writeHeroVar('--mobile-actions-w', `${span}px`)
            const widthChanged = window.innerWidth !== lastWidth
            lastWidth = window.innerWidth
            // Posición del hueco en el documento (no en pantalla), así no
            // depende del scroll.
            const spacer = coverSpacerRef.current
            const top = spacer ? Math.max(0, Math.round(spacer.getBoundingClientRect().top + window.scrollY)) : 0
            vars['--mobile-cover-top'] = `${top}px`
            if (!scoreboard) return
            const rowRect = readUntransformedRect(row)
            const scoreboardRect = readUntransformedRect(scoreboard)
            // Sin redondear: con `ceil`/`floor` el hueco de arriba salía ~2px
            // más corto que el de abajo.
            const total = scoreboardRect.height
            const statsRow = scoreboard.querySelector('[data-scoreboard-stats]')
            const statsHeight = statsRow ? statsRow.getBoundingClientRect().height : 0
            // Su alto completo solo se recuerda en modo 'full' (sin el
            // atributo de revelado): en 'compact' la fila está plegada o a
            // medio desplegar.
            if (statsHeight && !scoreboard.hasAttribute(MOBILE_STATS_REVEAL_ATTR)) {
                statsRowHeightRef.current = statsHeight
            }
            const compactHeight = total - statsHeight
            const fullHeight = compactHeight + statsRowHeightRef.current
            // Sitio entre el pie de los botones (con el desplazamiento
            // `-top-2` de su fila) y el navbar, tal como se ve sin scroll.
            // Con la portada ya visible (`lock`), el navbar se toma de la
            // medida anterior: la barra de direcciones cambia el alto de la
            // ventana al hacer scroll y el marcador no debe moverse por eso.
            // Lo demás (alto del marcador, botones) se mide SIEMPRE: con la
            // portada en caché `lock` llega desde el primer render, antes que
            // las puntuaciones, y congelar esa primera medida dejaba el
            // marcador descentrado o en 'full' bajo el navbar inferior.
            if (navTopRef.current == null || !lockRef.current || widthChanged) {
                navTopRef.current = readBottomNavTop()
            }
            const appliedShift = Number.parseFloat(getComputedStyle(scoreboard).marginTop) || 0
            const baseGap = scoreboardRect.top - rowRect.bottom - appliedShift
            // Pie de los botones con la portada a 150vw (ver `fitCoverWhenShort`).
            let rowBottom = rowRect.bottom + window.scrollY
            let fitNow = fitCover
            if (!fitCover && fitCoverWhenShort && spacer) {
                const spacerRect = readUntransformedRect(spacer)
                rowBottom = spacerRect.top + window.scrollY + window.innerWidth * 1.5 + rowRect.bottom - spacerRect.bottom
                fitNow = navTopRef.current - rowBottom < compactHeight + fitGap * 2
                if (!fitNow) {
                    vars['--mobile-cover-flow-h'] = '150vw'
                    vars['--mobile-cover-h'] = '150vw'
                }
            }
            if (fitNow && spacer) {
                // Lo que hay del pie de la portada al pie de los botones (el
                // hueco de la columna, su `-top-2` y la barra «Viendo» si la
                // hay) no depende del alto de la portada: con él se despeja
                // el alto que deja `fitGap` entre botones, marcador y navbar.
                const spacerRect = readUntransformedRect(spacer)
                const belowCover = rowRect.bottom - spacerRect.bottom
                // Alto visible del marcador compacto: sin el interior de la
                // barra de stats (sin bordes: su borde superior sigue ahí
                // plegada y antes faltaba ese píxel abajo). Con decimales,
                // como `total`: `clientHeight` va redondeado y, mientras la
                // barra se despliega, la resta bailaba unas décimas y el alto
                // de la portada saltaba 613 → 612 → 613 px, cada salto un
                // render de la página entera a mitad de la animación.
                const visibleCompact = total - readInnerHeight(statsRow)
                const coverDocTop = spacerRect.top + window.scrollY
                const posterHeight = window.innerWidth * fitCoverPosterRatio
                const withBoard = navTopRef.current - fitGap * 2 - visibleCompact - belowCover - coverDocTop
                // Sin sitio para el marcador sin recortar el póster: solo los
                // botones, a `fitGap` del navbar. `visibleCompact` se mide
                // igual con el marcador oculto (sigue en flujo), así que la
                // decisión no oscila.
                const mode = fitCoverScoreboardOptional && withBoard < posterHeight * (1 - MOBILE_FIT_POSTER_MAX_CROP) ? 'hidden' : 'compact'
                const available = mode === 'hidden'
                    ? navTopRef.current - fitGap - belowCover - coverDocTop
                    : withBoard
                // Hacia abajo: con `round` el último hueco salía 1px corto.
                const height = Math.floor(Math.max(window.innerWidth * fitCoverMinRatio, available))
                vars['--mobile-cover-flow-h'] = `${height}px`
                vars['--mobile-cover-h'] = fitCoverOverlap
                    ? `${Math.max(height, Math.ceil(posterHeight))}px`
                    : `${height}px`
                setScoreboardMode((current) => (current === mode ? current : mode))
                const fitShift = Math.round((fitGap - baseGap) * 2) / 2
                vars['--mobile-scoreboard-shift'] = `${fitShift}px`
                return
            }
            const space = navTopRef.current - rowBottom
            const mode = space - fullHeight >= MOBILE_SCOREBOARD_MIN_GAP_PX * 2 ? 'full' : 'compact'
            setScoreboardMode((current) => (current === mode ? current : mode))
            // Hueco igual arriba y abajo; si ni así cabe (pantallas muy
            // bajas), el mínimo arriba y el marcador queda a un scroll.
            const visibleHeight = mode === 'full' ? fullHeight : compactHeight
            const gap = Math.max(MOBILE_SCOREBOARD_MIN_GAP_PX, (space - visibleHeight) / 2)
            const shift = Math.round((gap - baseGap) * 2) / 2
            vars['--mobile-scoreboard-shift'] = `${shift}px`
        }
        update()
        window.addEventListener('resize', update, { passive: true })
        if (typeof ResizeObserver === 'undefined') {
            return () => window.removeEventListener('resize', update)
        }
        const observer = new ResizeObserver(update)
        observer.observe(row)
        // In fitCover mode only the ratings determine the cover height.
        // Watching the expanding stats remeasures the whole hero every frame.
        let observedScores = null
        const observeScores = () => {
            const scores = scoreboard?.querySelector('[data-scoreboard-toolbar]')
            if (scores === observedScores) return
            if (observedScores) observer.unobserve(observedScores)
            observedScores = scores
            if (scores) observer.observe(scores)
        }
        if (fitCover) observeScores()
        else if (scoreboard) observer.observe(scoreboard)
        // Botones que aparecen o desaparecen no cambian el tamaño de la fila.
        const mutations = new MutationObserver(update)
        mutations.observe(row, { childList: true, subtree: true })
        // Con `fitCover`, lo que se monta entre la portada y los botones (la
        // barra «Viendo», que llega con /api/progress) los mueve sin cambiar
        // su tamaño: se vigila el contenedor común (un fotograma como mucho).
        let raf = 0
        let fitMutations = null
        const spacer = coverSpacerRef.current
        if (fitCover && spacer) {
            let common = spacer.parentElement
            while (common && !common.contains(row)) common = common.parentElement
            if (common) {
                fitMutations = new MutationObserver(() => {
                    observeScores()
                    if (!raf) {
                        raf = window.requestAnimationFrame(() => {
                            raf = 0
                            update()
                        })
                    }
                })
                fitMutations.observe(common, { childList: true, subtree: true })
            }
        }
        return () => {
            window.removeEventListener('resize', update)
            observer.disconnect()
            mutations.disconnect()
            fitMutations?.disconnect()
            if (raf) window.cancelAnimationFrame(raf)
        }
    }, [enabled, isPhone, fitCover, fitGap, fitCoverMinRatio, fitCoverPosterRatio, fitCoverScoreboardOptional, fitCoverOverlap, fitCoverWhenShort, writeHeroVar])

    // Recorrido del relevo portada → fondo: 55vh, como en la ficha, salvo que
    // la página no dé para tanto (p. ej. colecciones de una sola fila de
    // títulos): entonces el 85% de lo que se puede desplazar, para que el
    // relevo termine ANTES de llegar al tope. Se publica en
    // `--sv-hero-scroll-end` (lo leen las animaciones ligadas al scroll de
    // globals.css, también el cristal del navbar; ver lib/ui/heroScrollRange:
    // en <html> recalculaba el documento entero) solo cuando cambia el alto
    // de la página o de la ventana.
    useEffect(() => {
        const root = document.documentElement
        if (!enabled || !isPhone) return undefined
        const range = createHeroScrollRange()
        let applied = 0
        let viewportWidth = window.innerWidth
        let viewportHeight = window.innerHeight
        const update = () => {
            // Browser chrome changes height during a gesture. Keep the fade
            // distance stable once the cover is visible; rotation still refits.
            if (!lockRef.current || window.innerWidth !== viewportWidth) {
                viewportWidth = window.innerWidth
                viewportHeight = window.innerHeight
            }
            // Short pages must still finish the fade before the actual scroll limit.
            const maxScroll = Math.max(0, root.scrollHeight - window.innerHeight)
            const end = Math.max(1, Math.round(Math.min(viewportHeight * 0.55, maxScroll * 0.85)))
            heroScrollEndRef.current = end
            if (end === applied) return
            applied = end
            range.set(end)
        }
        // Los cambios de tamaño se recogen al ASENTARSE, no en cada evento:
        // leer el alto de la página justo después de que el ajuste de la
        // portada la cambie fuerza otra maquetación. Al arrastrar el
        // tirador del panel lateral (la ficha en un iframe) eran dos pasadas
        // extra por fotograma. El recorrido solo importa al desplazar.
        let timer = 0
        const schedule = () => {
            window.clearTimeout(timer)
            timer = window.setTimeout(update, HERO_SCROLL_END_SETTLE_MS)
        }
        update()
        window.addEventListener('resize', schedule, { passive: true })
        const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)
        if (rootRef.current) observer?.observe(rootRef.current)
        return () => {
            window.clearTimeout(timer)
            window.removeEventListener('resize', schedule)
            observer?.disconnect()
            heroScrollEndRef.current = 0
            range.remove()
        }
    }, [enabled, isPhone])

    // Baseline 2024 fallback: update only the opacity of the four visual
    // layers. An inherited custom property on <html> invalidates styles for
    // the entire details tree on every frame (notably Firefox/older Safari).
    useEffect(() => {
        if (!enabled || !isPhone || CSS.supports?.(HERO_SCROLL_TIMELINE_QUERY)) return undefined
        let raf = 0
        let targetsDirty = true
        let targets = []
        const originalOpacity = new Map()
        const apply = () => {
            raf = 0
            if (targetsDirty) {
                targetsDirty = false
                targets = [...document.querySelectorAll(
                    '.sv-hero-scroll-in, .sv-hero-scroll-out, .sv-hero-scroll-shade, .sv-details-nav-glass',
                )]
                targets.forEach((el) => {
                    if (!originalOpacity.has(el)) originalOpacity.set(el, el.style.opacity)
                })
            }
            const dist = heroScrollEndRef.current || Math.max(1, window.innerHeight * 0.55)
            const p = Math.min(1, Math.max(0, window.scrollY / dist))
            targets.forEach((el) => {
                const opacity = (el.classList.contains('sv-hero-scroll-out') ? 1 - p
                    : el.classList.contains('sv-hero-scroll-shade') ? p * 0.6 : p).toFixed(4)
                if (Number(el.style.opacity) !== Number(opacity) || el.style.opacity === '') {
                    el.style.opacity = opacity
                }
            })
        }
        const onScroll = () => {
            if (!raf) raf = window.requestAnimationFrame(apply)
        }
        // Artwork and navbar layers can arrive after hydration. Child changes
        // refresh the small target list; scrolling never searches the DOM.
        const mutations = new MutationObserver(() => {
            targetsDirty = true
            onScroll()
        })
        mutations.observe(document.body, { childList: true, subtree: true })
        const resize = new ResizeObserver(onScroll)
        if (rootRef.current) resize.observe(rootRef.current)
        apply()
        window.addEventListener('scroll', onScroll, { passive: true })
        window.addEventListener('resize', onScroll, { passive: true })
        return () => {
            mutations.disconnect()
            resize.disconnect()
            if (raf) window.cancelAnimationFrame(raf)
            window.removeEventListener('scroll', onScroll)
            window.removeEventListener('resize', onScroll)
            originalOpacity.forEach((opacity, el) => { el.style.opacity = opacity })
        }
    }, [enabled, isPhone])

    // Revelado con el scroll, en DOS PASOS, y todo FIJO una vez revelado hasta
    // volver a la posición inicial (arriba del todo):
    //   1. La barra de stats del modo compacto, cuando el centinela (bajo el
    //      marcador) cruza el navbar inferior. Volver a mirar el centinela para
    //      ocultarla hacía parpadear el marcador: al desplegarse, el centinela
    //      baja ese alto, vuelve a quedar bajo el navbar, se oculta, sube…
    //   2. Cada bloque secundario (sinopsis, píldoras, barra de búsqueda de la
    //      lista…) por SEPARADO, cuando SU borde superior pasa el navbar
    //      inferior: nunca se ve uno asomando detrás del navbar. Mientras el
    //      marcador se despliega, cuenta dónde QUEDARÁ el bloque: al abrirse
    //      empuja hacia abajo lo que va debajo, y un bloque revelado a la vez
    //      que él acababa otra vez detrás del navbar. Antes se esperaba a que
    //      terminara (~460ms) y la barra de búsqueda tardaba en salir.
    // Los eventos se agrupan por fotograma; primero se mide y luego se escribe.
    // El DOM gestiona tanto los bloques como las stats. React solo proporciona
    // el atributo inicial: abrir el marcador no vuelve a renderizar la ficha.
    useEffect(() => {
        const trigger = secondaryTriggerRef.current
        const container = rootRef.current
        if (!enabled || !isPhone || !trigger || !container) {
            return undefined
        }
        let statsApplied = null
        let raf = 0
        let targetsDirty = true
        let statsTargets = []
        let revealTargets = []
        let settled = false
        let wasAtTop = null
        const sync = () => {
            const atTop = window.scrollY <= MOBILE_REVEAL_SHOW_AT_PX
            if (!targetsDirty && settled && atTop === wasAtTop) return
            if (targetsDirty) {
                statsTargets = [...container.querySelectorAll(`[${MOBILE_STATS_REVEAL_ATTR}]`)]
                revealTargets = [...container.querySelectorAll(`[${MOBILE_REVEAL_ATTR}]`)]
                targetsDirty = false
            }
            wasAtTop = atTop
            // La barra inferior no tiene siempre 88px: cambia con la zona
            // segura, el modelo de teléfono y su estado compacto. Usar su
            // borde real para el disparador evita abrir las stats antes de
            // que el centinela llegue a la zona visible (o tarde, dejando un
            // salto detrás de la barra). Esta lectura comparte la misma línea
            // que el resto de bloques secundarios justo después del marcador.
            const revealLine = readBottomNavTop()
            const statsVisible =
                !atTop &&
                (statsApplied === true ||
                    trigger.getBoundingClientRect().top <= revealLine)
            // Read every position before changing attributes; otherwise each
            // reveal can force layout again for the next block.
            const updates = []
            let secondaryRevealLine = null
            let statsPending = null
            revealTargets.forEach((el) => {
                let visible = false
                if (!atTop) {
                    if (el.getAttribute(MOBILE_REVEAL_ATTR) === 'shown') visible = true
                    else {
                        secondaryRevealLine ??= revealLine
                        // Lo que el marcador aún va a empujar hacia abajo (y
                        // 2px de margen: los altos de la fila no son enteros).
                        if (statsPending == null) {
                            const growth = statsVisible
                                ? Math.max(0, ...[...statsTargets].map(readStatsPendingGrowth))
                                : 0
                            statsPending = growth > 0 ? growth + MOBILE_STATS_PENDING_SLACK_PX : 0
                        }
                        visible = el.getBoundingClientRect().top + statsPending <= secondaryRevealLine
                    }
                }
                const current = el.getAttribute(MOBILE_REVEAL_ATTR)
                // Los animados que ya se vieron salen con su animación ('out').
                const value = visible
                    ? 'shown'
                    : (current === 'shown' || current === 'out') && el.hasAttribute(MOBILE_REVEAL_ANIMATED_ATTR)
                        ? 'out'
                        : 'hidden'
                updates.push({ el, current, value, visible })
            })
            // Also initialize rows mounted after the first sync (async data).
            statsTargets.forEach((el) => {
                const value = statsVisible ? 'shown' : 'hidden'
                if (statsVisible && !el.hasAttribute(MOBILE_STATS_ANIMATED_ATTR)) el.setAttribute(MOBILE_STATS_ANIMATED_ATTR, '')
                const current = el.getAttribute(MOBILE_STATS_REVEAL_ATTR)
                if (current !== value) {
                    syncScoreFaceHeight(el)
                    // Antes de cambiar el atributo: al plegar, la fila sigue
                    // abierta (y su recorte en marcha) en el mismo fotograma.
                    if (current) foldStatsPanel(el, statsVisible)
                    el.setAttribute(MOBILE_STATS_REVEAL_ATTR, value)
                }
                const row = el.querySelector('[data-scoreboard-stats]')
                if (row && row.inert === statsVisible) row.inert = !statsVisible
            })
            statsApplied = statsVisible
            settled = atTop || (statsVisible && updates.every(({ visible }) => visible))
            updates.forEach(({ el, current, value, visible }) => {
                if (current !== value) {
                    el.setAttribute(MOBILE_REVEAL_ATTR, value)
                }
                if (el.inert === visible) el.inert = !visible
            })
        }
        const scheduleSync = () => {
            if (!raf) {
                raf = window.requestAnimationFrame(() => {
                    raf = 0
                    sync()
                })
            }
        }
        // El scroll ya se agrupa por fotograma abajo. El observador solo
        // despierta el cálculo cuando cambia la intersección; no debe llevar
        // un margen fijo porque la línea de revelado es el borde real de la
        // navegación inferior, que puede variar durante la sesión.
        const observer = new IntersectionObserver(scheduleSync, { threshold: 0 })
        observer.observe(trigger)
        // Bloques que se montan después (la barra de búsqueda llega con los
        // títulos): nacen ocultos y se miran en el siguiente fotograma.
        const mutations = new MutationObserver(() => {
            targetsDirty = true
            scheduleSync()
        })
        // También bloques que pasan a revelarse sin montarse de nuevo (el
        // marcador en modo 'hidden'): React les pone el atributo.
        mutations.observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: [MOBILE_REVEAL_ATTR] })
        sync()
        window.addEventListener('scroll', scheduleSync, { passive: true })
        window.addEventListener('resize', scheduleSync, { passive: true })
        return () => {
            observer.disconnect()
            mutations.disconnect()
            if (raf) window.cancelAnimationFrame(raf)
            window.removeEventListener('scroll', scheduleSync)
            window.removeEventListener('resize', scheduleSync)
            container.querySelectorAll('[data-scoreboard-stats]').forEach((row) => { row.inert = false })
        }
    }, [enabled, isPhone])

    // Los bloques nacen ocultos y desde ahí manda el DOM (ver arriba); el
    // objeto no cambia para que React no reescriba lo que puso el scroll. Solo
    // `inert` en teléfono: en tablet/escritorio las variantes `max-sm:` no
    // aplican, pero `inert` sí bloquearía el foco.
    const revealProps = useMemo(
        () => (enabled ? { [MOBILE_REVEAL_ATTR]: 'hidden', inert: isPhone } : {}),
        [enabled, isPhone],
    )

    return {
        rootRef,
        coverSpacerRef,
        actionRowRef,
        scoreboardRef,
        secondaryTriggerRef,
        isPhone,
        scoreboardMode,
        revealProps,
        statsRevealProps: enabled
            ? { [MOBILE_STATS_REVEAL_ATTR]: 'hidden' }
            : {},
        // Valores de PARTIDA (la portada: el póster entero, 2:3 a todo el
        // ancho); las medidas los sustituyen directamente en el DOM. Siempre
        // los mismos: React no vuelve a escribirlos encima de una medida.
        rootStyle: enabled ? HERO_ROOT_START_STYLE : undefined,
    }
}

// FICHA DE TELÉFONO DEL DRAWER (DetailModal en vista "mobile", escritorio y
// tablet): la cabecera de la ficha móvil con `fitCover`, dentro de un panel
// con scroll PROPIO. Allí no aplica nada de lo de arriba: el viewport no es el
// de un teléfono y lo que se desplaza es el panel, no la ventana.
//
// - Ajuste: desde el borde inferior del panel (no hay navbar inferior) hacia
//   arriba, `gap`, el marcador SIEMPRE compacto, `gap`, la fila de botones y
//   `actionsLead` hasta el pie de la portada; la portada ocupa el resto (como
//   mínimo 3:4 del ancho). Se escribe en `--mobile-cover-h` del panel
//   directamente: el drawer se redimensiona arrastrando y un estado de React
//   volvería a renderizar la ficha en cada movimiento.
// - Revelado: al empezar a desplazar se despliega la barra de stats del
//   marcador y aparece lo que va detrás de él (`PANEL_STATS_REVEAL_BASE`), y
//   se recoge al volver arriba del todo, como en la ficha móvil.
//
// `scoreboardRef` va en el envoltorio del marcador: su primer hijo es el
// marcador (se mide sin la barra de stats) y en él se escribe el atributo de
// revelado. `resetKey` vuelve a enganchar las medidas si cambia el contenido.
export function usePanelHeroFit(enabled, { panelRef, scrollerRef, actionsRef, scoreboardRef, gap = 20, actionsLead = 12, resetKey }) {
    useClientLayoutEffect(() => {
        const panel = panelRef.current
        const scroller = scrollerRef.current
        if (!enabled || !panel || !scroller) return undefined
        let applied = ''
        const update = () => {
            const height = scroller.clientHeight
            const width = scroller.clientWidth
            if (!height || !width) return
            const actions = actionsRef.current
            const board = scoreboardRef.current?.firstElementChild
            const actionsHeight = actions ? actions.getBoundingClientRect().height : 0
            const boardHeight = board
                ? board.getBoundingClientRect().height - readInnerHeight(board.querySelector('[data-scoreboard-stats]'))
                : 0
            // Hacia abajo, como en la ficha: con `round` el último hueco salía 1px corto.
            const cover = Math.floor(
                Math.max(width * 0.75, height - gap - boardHeight - gap - actionsHeight - actionsLead),
            )
            const value = `${cover}px`
            if (value === applied) return
            applied = value
            panel.style.setProperty('--mobile-cover-h', value)
        }
        update()
        if (typeof ResizeObserver === 'undefined') return undefined
        const observer = new ResizeObserver(update)
        observer.observe(scroller)
        if (actionsRef.current) observer.observe(actionsRef.current)
        if (scoreboardRef.current) observer.observe(scoreboardRef.current)
        return () => {
            observer.disconnect()
            panel.style.removeProperty('--mobile-cover-h')
        }
    }, [enabled, gap, actionsLead, resetKey])

    useEffect(() => {
        const scroller = scrollerRef.current
        if (!enabled || !scroller) return undefined
        let applied = null
        let raf = 0
        const sync = () => {
            raf = 0
            const atTop = scroller.scrollTop <= MOBILE_REVEAL_SHOW_AT_PX
            if (atTop === applied) return
            applied = atTop
            const target = scoreboardRef.current
            if (!target) return
            target.setAttribute(PANEL_STATS_REVEAL_ATTR, atTop ? 'hidden' : 'shown')
            const stats = target.querySelector('[data-scoreboard-stats]')
            if (stats) stats.inert = atTop
            target.querySelectorAll('[data-panel-reveal]').forEach((el) => {
                el.inert = atTop
            })
        }
        const onScroll = () => {
            if (!raf) raf = window.requestAnimationFrame(sync)
        }
        sync()
        scroller.addEventListener('scroll', onScroll, { passive: true })
        return () => {
            if (raf) window.cancelAnimationFrame(raf)
            scroller.removeEventListener('scroll', onScroll)
        }
    }, [enabled, resetKey])
}

// MÓVIL: portada FIJA pegada arriba, como la de DetailsClient (mismo `cover`
// con sobrebarrido), pero como mucho 2:3 a todo el ancho para no recortar los
// lados (ver `--mobile-cover-h`). Va en el fondo fijo de la página; el contenido en flujo pasa por
// encima al hacer scroll y su opacidad sigue a `--sv-hero-scroll` (el mismo
// relevo nítido → difuminado de la ficha). Con portada oficial (colecciones)
// se pinta la ligera y la grande encima al decodificarse; sin ella (listas),
// el mosaico de pósters de sus títulos.
//
// Borde inferior. Con mosaico (listas), el fundido largo de la ficha (60% →
// 100%), porque encima va el título como el logo de la ficha. Con portada
// oficial (colecciones) el título viene IMPRESO y un fundido sobre la imagen
// lo apagaba; uno corto dejaba un escalón contra el fondo. Así que la imagen
// se PROLONGA hacia abajo: una capa DIFUMINADA con el póster y, debajo, su
// última fila de píxeles estirada, que se desvanece hasta el fondo.
//
// Esa capa no empieza en el borde: aparece poco a poco en los últimos
// MOBILE_COVER_BLUR_BAND_PX del póster. Si empezara en seco, el paso de imagen
// con detalle (tramas, texturas) a imagen lisa se leía como una línea aunque
// el color fuera el mismo; así el póster se va desenfocando antes de llegar
// al borde y no hay ningún punto donde cambie de golpe.
const MOBILE_COVER_EXTEND_PX = 200
const MOBILE_COVER_BLUR_BAND_PX = 64
// Curva suave (smoothstep) para la entrada de la capa difuminada.
const buildCoverExtendMask = (extendPx, bandPx = MOBILE_COVER_BLUR_BAND_PX) => `linear-gradient(to bottom,
    transparent calc(var(--mobile-cover-h) - ${bandPx}px),
    rgba(0, 0, 0, 0.104) calc(var(--mobile-cover-h) - ${bandPx * 0.8}px),
    rgba(0, 0, 0, 0.352) calc(var(--mobile-cover-h) - ${bandPx * 0.6}px),
    rgba(0, 0, 0, 0.648) calc(var(--mobile-cover-h) - ${bandPx * 0.4}px),
    rgba(0, 0, 0, 0.896) calc(var(--mobile-cover-h) - ${bandPx * 0.2}px),
    #000 var(--mobile-cover-h),
    #000 calc(var(--mobile-cover-h) + 16px),
    rgba(0, 0, 0, 0.784) calc(var(--mobile-cover-h) + ${extendPx * 0.35}px),
    rgba(0, 0, 0, 0.5) calc(var(--mobile-cover-h) + ${extendPx * 0.55}px),
    rgba(0, 0, 0, 0.216) calc(var(--mobile-cover-h) + ${extendPx * 0.75}px),
    rgba(0, 0, 0, 0.058) calc(var(--mobile-cover-h) + ${extendPx * 0.9}px),
    transparent calc(var(--mobile-cover-h) + ${extendPx}px))`
const MOBILE_COVER_EXTEND_MASK = buildCoverExtendMask(MOBILE_COVER_EXTEND_PX)
// Variante de franja corta (temporadas, `edgeBandPx` propio): entrada con
// smootherstep en 10 tramos. Arranca más plana que smoothstep, así el
// desenfoque apenas toca la parte alta de la franja (donde puede haber texto
// impreso) y llega al borde sin que se lea ningún escalón.
const smootherstep = (t) => t * t * t * (t * (t * 6 - 15) + 10)
const buildCoverExtendMaskSmooth = (extendPx, bandPx) => {
    const stops = Array.from({ length: 9 }, (_, i) => {
        const t = (i + 1) / 10
        return `rgba(0, 0, 0, ${smootherstep(t).toFixed(3)}) calc(var(--mobile-cover-h) - ${(bandPx * (1 - t)).toFixed(1)}px)`
    }).join(',\n    ')
    return buildCoverExtendMask(extendPx, bandPx).replace(
        /transparent calc\(var\(--mobile-cover-h\) - [^)]*\),[\s\S]*?#000 var\(--mobile-cover-h\),/,
        `transparent calc(var(--mobile-cover-h) - ${bandPx}px),\n    ${stops},\n    #000 var(--mobile-cover-h),`,
    )
}
// Con el fondo difuminado debajo (`blurredUnderlay`) la prolongación es más
// corta: es la última fila del póster, casi siempre oscura, y en 200px tapaba
// el color del fondo justo donde van los botones.
const MOBILE_COVER_EXTEND_SHORT_PX = 100
const MOBILE_COVER_EXTEND_SHORT_MASK = buildCoverExtendMask(MOBILE_COVER_EXTEND_SHORT_PX)
// Estirado horizontal de la capa difuminada: lleva fuera de la pantalla los
// laterales, donde el desenfoque mezcla con transparente y oscurecía los
// bordes. Solo en horizontal, así las filas siguen alineadas con el póster.
const MOBILE_COVER_EXTEND_SCALE_X = 1.12
// VELO bajo la portada: la prolongación conserva el color del borde, y en
// pósters claros (arena, cielo) los botones de cristal y su texto blanco se
// quedaban sin contraste. Este velo oscurece de forma progresiva la zona de
// los botones, como el fundido a oscuro de la portada de la ficha. Empieza
// transparente por encima del borde, así que no marca ninguna línea.
const MOBILE_COVER_SHADE_LEAD_PX = 48
const buildCoverShade = (leadPx) => `linear-gradient(to bottom,
    rgba(10, 10, 10, 0) 0px,
    rgba(10, 10, 10, 0.08) ${leadPx * 0.5}px,
    rgba(10, 10, 10, 0.24) ${leadPx}px,
    rgba(10, 10, 10, 0.5) ${leadPx + 60}px,
    rgba(10, 10, 10, 0.72) ${leadPx + 130}px,
    rgba(10, 10, 10, 0.86) 100%)`
const MOBILE_COVER_SHADE = buildCoverShade(MOBILE_COVER_SHADE_LEAD_PX)

// REFLEJO DIFUMINADO bajo la portada (`blurredUnderlay`, la ficha): sin él, lo
// que queda bajo el póster (botones y marcador) es el fondo casi negro de la
// página. Debajo de todo va el MISMO póster, su parte central (caras, cielo:
// donde está el color; un reflejo del borde inferior repetía su franja
// oscura), muy difuminado y algo oscurecido, hasta el pie de la pantalla. La
// prolongación del borde, más corta, hace de transición entre los dos. El velo de los botones pasa a ser más suave y llega también hasta
// abajo (`MOBILE_COVER_SHADE_SOFT`): con el de siempre, que acaba al 86% a
// 200px del borde, el reflejo apenas se veía y quedaba un escalón donde acaba.
const MOBILE_COVER_UNDERLAY_MASK = `linear-gradient(to bottom,
    transparent calc(var(--mobile-cover-h) - 48px),
    #000 calc(var(--mobile-cover-h) + 8px))`
const buildCoverShadeSoft = (leadPx) => `linear-gradient(to bottom,
    rgba(10, 10, 10, 0) 0px,
    rgba(10, 10, 10, 0.08) ${leadPx * 0.5}px,
    rgba(10, 10, 10, 0.2) ${leadPx}px,
    rgba(10, 10, 10, 0.36) ${leadPx + 90}px,
    rgba(10, 10, 10, 0.46) ${leadPx + 220}px,
    rgba(10, 10, 10, 0.52) 100%)`
const MOBILE_COVER_SHADE_SOFT = buildCoverShadeSoft(MOBILE_COVER_SHADE_LEAD_PX)

// PROLONGACIÓN HASTA EL PIE (`edgeFill`, el hero destacado del dashboard): sin
// reflejo de otro color debajo, la última fila del póster, estirada y
// difuminada, sigue sin desvanecerse hasta el final del contenedor; solo el
// velo la oscurece poco a poco. Así todo lo que hay bajo el póster es un mismo
// difuminado que continúa su borde. El largo es fijo (el estirado de la franja
// necesita un número) y sobra para cualquier pantalla: el contenedor recorta.
const MOBILE_COVER_EDGE_FILL_PX = 1400
const buildCoverEdgeFillMask = (bandPx) =>
    (bandPx === MOBILE_COVER_BLUR_BAND_PX
        ? buildCoverExtendMask(MOBILE_COVER_EDGE_FILL_PX, bandPx)
        : buildCoverExtendMaskSmooth(MOBILE_COVER_EDGE_FILL_PX, bandPx)
    ).replace(
        /#000 calc\(var\(--mobile-cover-h\) \+ 16px\),[\s\S]*\)$/,
        '#000 100%)',
    )

// FRANJA DE LA BARRA DE ESTADO en la app de Android con la barra VISIBLE
// (`data-android-statusbar`, `--sv-cover-strip`): la portada empieza justo
// debajo y la franja lleva el póster prolongado hacia arriba (reflejado),
// difuminado. Pasar de golpe de difuminado a nítido en el borde de la portada
// marcaba un corte horizontal, así que el DESENFOQUE ES PROGRESIVO: pleno solo
// en la parte de arriba de la barra (hasta MOBILE_STATUS_STRIP_FULL_FRACTION de
// su alto) y, desde ahí hasta MOBILE_STATUS_STRIP_BAND_PX dentro del póster,
// capas con cada vez menos desenfoque (MOBILE_STATUS_STRIP_LAYERS) que se
// relevan con smootherstep sobre una copia NÍTIDA del reflejo: al llegar al
// póster ya casi no queda desenfoque y no se ve ni borde ni corte. Por arriba
// sobra MOBILE_STATUS_STRIP_PAD_PX fuera de la pantalla, y las capas bajan
// MOBILE_STATUS_STRIP_LAYER_PX (ocultas por su máscara): el desenfoque no
// mezcla con transparente en ningún canto visible.
const MOBILE_STATUS_STRIP_PAD_PX = 40
const MOBILE_STATUS_STRIP_FULL_FRACTION = 0.2
const MOBILE_STATUS_STRIP_BAND_PX = 10
const MOBILE_STATUS_STRIP_LAYER_PX = 56
// Posición (desde arriba de la capa) del punto `t` de la transición: 0 = fin
// del desenfoque pleno, 1 = MOBILE_STATUS_STRIP_BAND_PX dentro del póster.
const statusStripPos = (t) => {
    const px = MOBILE_STATUS_STRIP_PAD_PX + MOBILE_STATUS_STRIP_BAND_PX * t
    const f = MOBILE_STATUS_STRIP_FULL_FRACTION + (1 - MOBILE_STATUS_STRIP_FULL_FRACTION) * t
    return `calc(${px.toFixed(2)}px + var(--sv-cover-strip, 0px) * ${f.toFixed(4)})`
}
const buildStatusStripMask = (from, to) => {
    const stops = Array.from({ length: 9 }, (_, i) => {
        const t = (i + 1) / 10
        return `rgba(0, 0, 0, ${(1 - smootherstep(t)).toFixed(3)}) ${statusStripPos(from + (to - from) * t)}`
    }).join(',\n    ')
    return `linear-gradient(to bottom,
    #000 ${statusStripPos(from)},
    ${stops},
    transparent ${statusStripPos(to)})`
}
// De más a menos desenfoque (se pintan en orden inverso: la más fuerte encima).
// Los tramos de fundido se solapan para que el relevo no tenga escalones. La
// primera prolonga además la imagen a lo ancho (`wide`): con 12 px de
// desenfoque, a ras de pantalla oscurecería los laterales.
const MOBILE_STATUS_STRIP_LAYERS = [
    { blur: 12, saturate: 1.1, wide: true, mask: buildStatusStripMask(0, 0.35) },
    { blur: 6, saturate: 1.05, wide: false, mask: buildStatusStripMask(0.2, 0.6) },
    { blur: 3, saturate: 1, wide: false, mask: buildStatusStripMask(0.45, 0.85) },
    { blur: 1.5, saturate: 1, wide: false, mask: buildStatusStripMask(0.7, 1) },
]

// Cuánto oscurecer bajo el logo y los botones (0…1), o null mientras se mide.
// Si la portada ya se midió (la capa instantánea al tocar la tarjeta, ver
// lib/details/coverContrast), sale en el primer render: sin fundido del velo.
export function useCoverContrastScrim(src, enabled) {
    const [state, setState] = useState(() => ({ src, scrim: enabled && src ? knownCoverContrastScrim(src) : null }))
    useEffect(() => {
        if (!enabled || !src) return undefined
        if (state.src === src && state.scrim != null) return undefined
        let cancelled = false
        readCoverContrastScrim(src).then((scrim) => {
            if (!cancelled) setState({ src, scrim })
        })
        return () => {
            cancelled = true
        }
    }, [src, enabled, state])
    return enabled && state.src === src ? state.scrim : null
}

// La capa: transparente en la mitad superior del póster, crece hacia la franja
// del logo y sigue plena bajo los botones hasta el pie de la pantalla. Su
// opacidad es la medida (con fundido por si la medida llega con la portada ya
// visible).
const MOBILE_COVER_CONTRAST_SCRIM = `linear-gradient(to bottom,
    rgba(10, 10, 10, 0) calc(var(--mobile-cover-h) * 0.5),
    rgba(10, 10, 10, 0.22) calc(var(--mobile-cover-h) * 0.62),
    rgba(10, 10, 10, 0.62) calc(var(--mobile-cover-h) * 0.74),
    rgba(10, 10, 10, 0.9) calc(var(--mobile-cover-h) * 0.86),
    rgb(10, 10, 10) calc(var(--mobile-cover-h) * 0.95))`

// Pie del póster de la FICHA en móvil (DetailsClient), compartido con el hero
// destacado del dashboard (FeaturedHero) para que ambos se vean igual: reflejo
// difuminado debajo, oscurecido medido bajo el logo y los botones, y un poco
// menos que lo común a las portadas con logo encima (franja de 64 px, velo
// desde 48 px, oscurecido entero), sin llegar a lo de las temporadas (44/32 y
// sin oscurecido), que dejaría el logo sin contraste.
export const DETAILS_MOBILE_COVER_PROPS = Object.freeze({
    blurredUnderlay: true,
    adaptiveContrast: true,
    contrastScale: 0.8,
    edgeBandPx: 56,
    shadeLeadPx: 40,
})

// Pie del póster de una temporada en móvil: franja de difuminado más corta que
// la de la ficha (56 px) y velo de los botones que sube menos sobre la imagen.
// Con 12/8 px se veía el corte horizontal en pósters claros; la franja entra con
// smootherstep (ver MobileHeroCover), casi nada en su parte alta, para que se
// integre sin desenfocar el texto impreso del póster. Sin oscurecido adaptativo:
// el póster es la imagen entera y no lleva el logo encima. Lo comparten
// SeasonDetailsClient y la capa de toque (navigation/DetailsTapShellCover).
export const SEASON_MOBILE_COVER_PROPS = Object.freeze({
    blurredUnderlay: true,
    edgeBandPx: 44,
    shadeLeadPx: 32,
})

// `contrastScale` (0…1): rebaja el oscurecido medido. La ficha lo usa algo por
// debajo de 1: con pósters claros el máximo dejaba un pie oscuro muy intenso.
// `contrastFade`: si el velo medido entra con fundido. La vista previa de
// temporada espera a la medida para enseñarse y lo pone de golpe, aún oculta:
// con el fundido, la portada salía clara y se oscurecía ya a la vista.
// `highFade`: si la w780 entra con fundido sobre la w342. La vista previa la
// pone de golpe (es la misma imagen): si el fundido seguía en marcha al acabar
// de crecer la tarjeta, la WebView dejaba de pintar la portada un fotograma.
// `inPanel`: la portada de la ficha de teléfono del drawer (`usePanelHeroFit`).
// Llena su contenedor (una capa fija del panel, detrás del contenido con
// scroll) en vez de colgar de la ventana, y no lleva nada atado al viewport ni
// al scroll del documento: el relevo con el fondo lo anima el panel.
// `detached`: la copia que pinta la capa instantánea al tocar una tarjeta
// (navigation/DetailsTapShellCover), encima de la página de origen: el mismo
// sitio y las mismas capas que la de la ficha, pero sin atarse al scroll de
// esa página, sin entrada y sin la marca de destino de los relevos.
// `edgeBandPx`: alto de la entrada de la capa difuminada sobre el pie del
// póster (por defecto MOBILE_COVER_BLUR_BAND_PX). `shadeLeadPx`: cuánto sube el
// velo de los botones por encima del borde (por defecto
// MOBILE_COVER_SHADE_LEAD_PX). Las temporadas acortan los dos: su póster es la
// imagen entera, con el título impreso abajo y sin logo encima, y el
// difuminado y el velo, pensados para el logo de la ficha, lo apagaban.
// Lo que va ENCIMA de la portada (alto `above`): SOLO la franja de arriba del
// póster, tan alta como la barra (`--sv-cover-strip`), reflejada; y por
// encima, en el relleno fuera de pantalla, su última fila estirada. Antes el
// reflejo seguía MOBILE_STATUS_STRIP_PAD_PX más abajo y el desenfoque de
// 12 px traía a la barra colores de dentro del póster (el copo de Frozen) que
// no casaban con lo que asoma bajo la barra superior.
// `insetX`: margen lateral de la capa respecto a la portada. La imagen va con
// el ANCHO DE LA PORTADA y se ensancha después con `scaleX`: si llenase la
// capa ancha, `object-cover` la recortaría por otro sitio (unos 70 px más
// abajo) y la franja pintaría otra zona del póster.
// Con `node` (mosaico de las listas) en vez de `src`, se refleja ese nodo con
// el mismo marco que tendría la imagen.
const statusStripImg = ({ src, node, imgHeight, objectPosition, insetX, style }) => node ? (
    <div
        className="absolute overflow-hidden"
        style={{ left: insetX, width: `calc(100% - ${insetX * 2}px)`, height: imgHeight, ...style }}
    >
        {node}
    </div>
) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img
        src={src}
        alt=""
        decoding="async"
        className="absolute object-cover"
        style={{ left: insetX, width: `calc(100% - ${insetX * 2}px)`, height: imgHeight, objectPosition, ...style }}
    />
)

function StatusStripMirror({ src, node, imgHeight, objectPosition, above, scaleX = 1, insetX = 0 }) {
    const strip = 'var(--sv-cover-strip, 0px)'
    const img = (style) => statusStripImg({ src, node, imgHeight, objectPosition, insetX, style })
    return (
        <div className="absolute inset-x-0 top-0 overflow-hidden" style={{ height: above }}>
            {/* El borde de arriba reflejado, así la prolongación sigue el
                color de esa fila. */}
            <div className="absolute inset-x-0 bottom-0 overflow-hidden" style={{ height: strip }}>
                {img({ bottom: 0, transform: `scale(${scaleX}, -1)` })}
            </div>
            {/* Relleno: la fila más honda del reflejo (la que toca su borde
                de arriba), estirada. 2 px escalados desde abajo. */}
            <div
                className="absolute inset-x-0 overflow-hidden"
                style={{
                    bottom: `calc(${strip} - 1px)`,
                    height: 2,
                    transformOrigin: 'bottom',
                    transform: `scaleY(${(MOBILE_STATUS_STRIP_PAD_PX + 2) / 2})`,
                }}
            >
                {img({ top: `calc(2px - ${strip})`, transform: scaleX === 1 ? undefined : `scaleX(${scaleX})` })}
            </div>
        </div>
    )
}

function StatusStripImages({ src, node, imgHeight, objectPosition, above, scaleX = 1, insetX = 0 }) {
    return (
        <div className="absolute inset-0 overflow-hidden">
            <StatusStripMirror src={src} node={node} imgHeight={imgHeight} objectPosition={objectPosition} above={above} scaleX={scaleX} insetX={insetX} />
            {/* La banda de arriba de la portada, en su sitio. */}
            <div className="absolute inset-x-0 bottom-0 overflow-hidden" style={{ top: above }}>
                {statusStripImg({ src, node, imgHeight, objectPosition, insetX, style: { top: 0, transform: scaleX === 1 ? undefined : `scaleX(${scaleX})` } })}
            </div>
        </div>
    )
}

// Franja de la barra de estado VISIBLE en la app de Android
// (`data-android-statusbar`, ver MOBILE_STATUS_STRIP_LAYERS): la imagen de
// arriba de la portada (`src`, con el alto `imgHeight` y el encuadre con que
// se pinta en ella) reflejada hacia arriba, nítida, y encima las capas de
// desenfoque progresivo. Sobresale 24 px por cada lado (la capa ancha). Las
// capas finas y la copia nítida van alineadas con la portada (`inset-x-6`
// dentro de ese margen) para que el reflejo case con ella. Solo existe en ese
// modo.
// Lo que sobresale se RECORTA (`clipPath`): solo sirve para que el desenfoque
// ancho no oscurezca los bordes. Sin recorte ensanchaba la capa del póster más
// allá de la pantalla y en móviles de mucha densidad (Note 10+, 3,5×) la
// WebView dejaba en negro una zona bajo la portada al entrar en la ficha.
// `overflow: hidden` aquí NO lo arregla (medido).
function StatusStripExtension({ src, node, imgHeight, objectPosition }) {
    const strip = 'var(--sv-cover-strip, 0px)'
    const above = `calc(${strip} + ${MOBILE_STATUS_STRIP_PAD_PX}px)`
    const images = { src, node, imgHeight, objectPosition, above }
    return (
        <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-x-6 hidden [html[data-android-statusbar]_&]:block"
            style={{
                top: `calc(-1 * ${above})`,
                height: `calc(${strip} + ${MOBILE_STATUS_STRIP_PAD_PX + MOBILE_STATUS_STRIP_LAYER_PX}px)`,
                clipPath: 'inset(0 24px)',
            }}
        >
            {/* Base nítida: solo el reflejo sobre la portada (debajo ya está
                la portada de verdad). */}
            <div className="absolute inset-x-6 top-0" style={{ height: above }}>
                <StatusStripMirror {...images} />
            </div>
            {[...MOBILE_STATUS_STRIP_LAYERS].reverse().map((layer) => (
                <div
                    key={layer.blur}
                    className={`absolute top-0 bottom-0 ${layer.wide ? 'inset-x-0' : 'inset-x-6'}`}
                    style={{
                        filter: `blur(${layer.blur}px)${layer.saturate === 1 ? '' : ` saturate(${layer.saturate})`}`,
                        WebkitMaskImage: layer.mask,
                        maskImage: layer.mask,
                    }}
                >
                    <StatusStripImages {...images} scaleX={layer.wide ? MOBILE_COVER_EXTEND_SCALE_X : 1} insetX={layer.wide ? 24 : 0} />
                </div>
            ))}
            {/* Algo más oscuro bajo la hora y los iconos, que se apaga antes
                de llegar a la portada. */}
            <div
                className="absolute inset-x-0 top-0"
                style={{ height: above, background: 'linear-gradient(to bottom, rgba(0, 0, 0, 0.18) 60%, rgba(0, 0, 0, 0))' }}
            />
        </div>
    )
}

export function MobileHeroCover({ src, lowSrc, topEdge, imgRef, onLoad, onError, failed, collage, collageMask = 'var(--sv-poster-fade)', collageUnderlay, blurredUnderlay = false, edgeFill = false, adaptiveContrast = false, contrastFade = true, highFade = true, contrastScale = 1, edgeBandPx = MOBILE_COVER_BLUR_BAND_PX, shadeLeadPx = MOBILE_COVER_SHADE_LEAD_PX, ready, animate, inPanel = false, detached = false, objectPosition = 'center bottom' }) {
    const highRef = useRef(null)
    const [highSrc, setHighSrc] = useState(null)
    const firstSrc = lowSrc || src
    const hasImage = Boolean(firstSrc) && !failed
    const hasHigh = hasImage && Boolean(src && src !== firstSrc)
    const contrastScrim = useCoverContrastScrim(hasImage ? firstSrc : null, adaptiveContrast)
    const highReady = hasHigh && highSrc === src
    // Llegada desde la vista previa de pulsación larga (MobileTitlePeek): la
    // tarjeta flotante ya está enseñando esta portada encima, en este mismo
    // sitio, y se desvanece sobre ella. Sin entrada ni fundido propios: si
    // no, durante el relevo se vería la portada a medio entrar debajo. Igual
    // al llegar tocando una tarjeta: la capa instantánea (detailsTapShell)
    // enseña el póster de la tarjeta encima y se funde sobre esta portada.
    const pathname = usePathname()
    const [peekHandoff] = useState(() => !inPanel && !detached && (isPeekHandoffTarget(pathname) || isDetailsTapShellTarget(pathname)))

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

    const mask = hasImage ? undefined : collageMask
    const extendPx = edgeFill ? MOBILE_COVER_EDGE_FILL_PX : MOBILE_COVER_EXTEND_PX
    const extendMask = edgeFill
        ? buildCoverEdgeFillMask(edgeBandPx)
        : edgeBandPx === MOBILE_COVER_BLUR_BAND_PX
            ? (blurredUnderlay ? MOBILE_COVER_EXTEND_SHORT_MASK : MOBILE_COVER_EXTEND_MASK)
            : buildCoverExtendMaskSmooth(blurredUnderlay ? MOBILE_COVER_EXTEND_SHORT_PX : MOBILE_COVER_EXTEND_PX, edgeBandPx)

    return (
        // Relevo con el scroll: la portada se desvanece mientras aparece el
        // fondo de la página (`.sv-hero-scroll-in`), con el mismo recorrido.
        // En un envoltorio propio porque la entrada de dentro
        // (`sv-mobile-poster-reveal`, relleno `both`) fija su opacidad a 1 al
        // terminar y anulaba cualquier fundido puesto en la misma capa. Donde
        // no hay animaciones ligadas al scroll, el hook actualiza solo
        // la opacidad de esta capa, sin invalidar estilos del documento.
        <div
            aria-hidden="true"
            className={
                inPanel
                    ? 'absolute inset-0'
                    : detached
                        ? 'absolute inset-x-0'
                        : 'sv-hero-scroll-out absolute inset-x-0 sm:hidden max-sm:[opacity:calc(1_-_var(--sv-hero-scroll,0))]'
            }
            style={inPanel ? undefined : { top: 'var(--mobile-cover-top, 0px)' }}
        >
        <div
            className={`absolute inset-x-0 top-0 ${
                inPanel
                    // La entrada de la ficha móvil (`sv-mobile-poster-reveal`)
                    // solo existe en la media query de teléfono: aquí, un
                    // fundido (o nada si ya estaba en caché, `animate`).
                    ? `${animate ? 'transition-opacity duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none' : ''} ${ready ? 'opacity-100' : 'opacity-0'}`
                    : detached
                        ? ''
                        : `sv-mobile-poster-entry ${ready ? (animate && !peekHandoff ? 'sv-mobile-poster-reveal' : '') : 'opacity-0'}`
            }`}
            // Sobrebarrido escalando DESDE ARRIBA: el borde superior se queda
            // en su sitio y no se pierde la franja de arriba del póster (en la
            // temporada, bajo el navbar, se cortaba el título).
            style={{
                transform: `scale(${MOBILE_POSTER_OVERSCAN})`,
                transformOrigin: 'top center',
                ...(peekHandoff ? { transition: 'none' } : null),
            }}
        >
            {/* Con mosaico (listas): lo que va DETRÁS de la portada y asoma
                por su fundido inferior (la prolongación difuminada del
                mosaico, ver UnifiedListDetailsLayout). */}
            {hasImage ? null : collageUnderlay}
            {hasImage && blurredUnderlay ? (
                <div
                    className="pointer-events-none absolute inset-x-0 top-0 overflow-hidden"
                    style={{
                        height: 'calc(var(--mobile-cover-h) + 100lvh)',
                        WebkitMaskImage: MOBILE_COVER_UNDERLAY_MASK,
                        maskImage: MOBILE_COVER_UNDERLAY_MASK,
                    }}
                >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                        src={firstSrc}
                        alt=""
                        decoding="async"
                        className="absolute inset-x-0 w-full object-cover object-center"
                        style={{
                            top: 'calc(var(--mobile-cover-h) - 48px)',
                            height: 'calc(100lvh - var(--mobile-cover-h) + 96px)',
                            // Estirado a lo ancho para que el desenfoque no
                            // oscurezca los laterales.
                            transform: `scaleX(${MOBILE_COVER_EXTEND_SCALE_X})`,
                            filter: 'blur(32px) brightness(0.7) saturate(1.15)',
                        }}
                    />
                </div>
            ) : null}
            <div
                className="relative overflow-hidden"
                style={{ height: 'var(--mobile-cover-h)', WebkitMaskImage: mask, maskImage: mask }}
                {...(inPanel || detached ? null : { [PEEK_HANDOFF_TARGET_ATTR]: '' })}
            >
                {hasImage ? (
                    <>
                        {/* Portada decorativa: <img> directo para controlar
                            `load`/`decode` de cada capa, como RevealPoster.
                            Ambas resoluciones comparten el mismo encuadre. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                            ref={imgRef}
                            src={firstSrc}
                            alt=""
                            onLoad={onLoad}
                            onError={onError}
                            fetchPriority="high"
                            decoding="async"
                            className="absolute inset-0 h-full w-full object-cover object-bottom"
                            style={{ objectPosition }}
                        />
                        {hasHigh ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                                ref={highRef}
                                src={src}
                                alt=""
                                onLoad={markHigh}
                                decoding="async"
                                style={{ objectPosition }}
                                className={`absolute inset-0 h-full w-full object-cover object-bottom ${
                                    highFade ? 'transition-opacity duration-500 motion-reduce:transition-none' : ''
                                } ${
                                    highReady ? 'opacity-100' : 'opacity-0'
                                }`}
                            />
                        ) : null}
                    </>
                ) : (
                    <div className="absolute inset-0 bg-neutral-950">{collage}</div>
                )}
            </div>

            {/* Prolongación del borde inferior (ver arriba): el póster y su
                última fila estirada, en una sola capa difuminada para que el
                desenfoque no deje costura entre los dos. La franja de 2 px
                muestra la última fila con el mismo encaje que el `<img>`
                (ancho completo, alineada abajo) y se estira en vertical. */}
            {hasImage ? (
                <div
                    className="pointer-events-none absolute inset-x-0 top-0 blur-[12px]"
                    style={{
                        height: `calc(var(--mobile-cover-h) + ${extendPx}px)`,
                        WebkitMaskImage: extendMask,
                        maskImage: extendMask,
                    }}
                >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                        src={firstSrc}
                        alt=""
                        decoding="async"
                        className="absolute inset-x-0 top-0 w-full object-cover object-bottom"
                        style={{
                            height: 'var(--mobile-cover-h)',
                            objectPosition,
                            transform: `scaleX(${MOBILE_COVER_EXTEND_SCALE_X})`,
                        }}
                    />
                    <div
                        className="absolute inset-x-0 h-[2px] origin-top overflow-hidden"
                        style={{
                            // 1px por encima del borde: sin hueco entre ambas.
                            top: 'calc(var(--mobile-cover-h) - 1px)',
                            transform: `scale(${MOBILE_COVER_EXTEND_SCALE_X}, ${(extendPx + 1) / 2})`,
                        }}
                    >
                        {/* Prolonga el borde VISIBLE del recorte, que al
                            centrarlo ya no coincide con el pie del archivo. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                            src={firstSrc}
                            alt=""
                            decoding="async"
                            className="absolute inset-x-0 bottom-0 w-full object-cover"
                            style={{ height: 'var(--mobile-cover-h)', objectPosition }}
                        />
                    </div>
                </div>
            ) : null}
            {/* App de Android con la barra de estado VISIBLE: la franja de
                la barra con la imagen de arriba prolongada y difuminada (ver
                StatusStripExtension). Con mosaico, `topEdge`: su primera
                imagen (episodios) o el mosaico entero como nodo (listas). */}
            {!inPanel && (hasImage || topEdge?.src || topEdge?.node) ? (
                <StatusStripExtension
                    src={hasImage ? firstSrc : topEdge.src}
                    node={hasImage ? null : topEdge.node}
                    imgHeight={hasImage ? 'var(--mobile-cover-h)' : topEdge.height}
                    objectPosition={hasImage ? objectPosition : 'center'}
                />
            ) : null}
            {hasImage ? (
                <div
                    className="pointer-events-none absolute inset-x-0"
                    style={{
                        top: `calc(var(--mobile-cover-h) - ${shadeLeadPx}px)`,
                        // Con el reflejo, hasta el pie de la pantalla.
                        height: blurredUnderlay || edgeFill
                            ? `calc(100lvh + ${shadeLeadPx}px)`
                            : MOBILE_COVER_EXTEND_PX + shadeLeadPx,
                        backgroundImage: shadeLeadPx === MOBILE_COVER_SHADE_LEAD_PX
                            ? (blurredUnderlay ? MOBILE_COVER_SHADE_SOFT : MOBILE_COVER_SHADE)
                            : (blurredUnderlay ? buildCoverShadeSoft(shadeLeadPx) : buildCoverShade(shadeLeadPx)),
                    }}
                />
            ) : null}
            {hasImage && adaptiveContrast ? (
                <div
                    className={`pointer-events-none absolute inset-x-0 top-0 ${
                        contrastFade ? 'transition-opacity duration-500 motion-reduce:transition-none' : ''
                    }`}
                    // Para el velo de los modales con cristal ligero (useActionModalMotion).
                    data-sv-cover-src={firstSrc}
                    style={{
                        height: 'calc(var(--mobile-cover-h) + 100lvh)',
                        backgroundImage: MOBILE_COVER_CONTRAST_SCRIM,
                        opacity: (contrastScrim ?? 0) * contrastScale,
                    }}
                />
            ) : null}
        </div>
        </div>
    )
}
