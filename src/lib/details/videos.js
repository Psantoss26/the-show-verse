// src/lib/details/videos.js

import { SPANISH } from "../language/spanish.js";
import { tr } from "../language/activeLanguage.js";
export const uniqBy = (arr, keyFn) => {
    const seen = new Set()
    const out = []
    for (const item of arr || []) {
        const k = keyFn(item)
        if (!k || seen.has(k)) continue
        seen.add(k)
        out.push(item)
    }
    return out
}

export const isPlayableVideo = (v) => v?.site === 'YouTube' || v?.site === 'Vimeo'

export const videoExternalUrl = (v) => {
    if (!v?.key) return null
    if (v.site === 'YouTube') return `https://www.youtube.com/watch?v=${v.key}`
    if (v.site === 'Vimeo') return `https://vimeo.com/${v.key}`
    return null
}

export const videoEmbedUrl = (v, autoplay = true) => {
    if (!v?.key) return null
    if (v.site === 'YouTube') {
        const ap = autoplay ? 1 : 0
        return `https://www.youtube.com/embed/${v.key}?autoplay=${ap}&rel=0&modestbranding=1&playsinline=1`
    }
    if (v.site === 'Vimeo') {
        const ap = autoplay ? 1 : 0
        return `https://player.vimeo.com/video/${v.key}?autoplay=${ap}`
    }
    return null
}

export const videoThumbUrl = (v) => {
    if (!v?.key) return null
    if (v.site === 'YouTube') return `https://img.youtube.com/vi/${v.key}/hqdefault.jpg`
    return null
}

export const rankVideo = (v) => {
    const typeRank = {
        Trailer: 0,
        Teaser: 1,
        Clip: 2,
        Featurette: 3,
        'Behind the Scenes': 4
    }
    const lang = (v?.iso_639_1 || '').toLowerCase()
    const langRank = lang === 'en' ? 0 : !lang ? 1 : lang === 'es' ? 3 : 2
    const siteRank = v?.site === 'YouTube' ? 0 : v?.site === 'Vimeo' ? 1 : 2
    const tRank = typeRank[v?.type] ?? 9
    const officialRank = v?.official ? 0 : 1

    return tRank * 1000 + langRank * 100 + officialRank * 10 + siteRank
}

export const pickPreferredVideo = (videos) => {
    const playable = (videos || []).filter(isPlayableVideo)
    if (!playable.length) return null
    const sorted = [...playable].sort((a, b) => rankVideo(a) - rankVideo(b))
    return sorted[0] || null
}

// Vídeos reproducibles, sin duplicados y ordenados por relevancia (`rankVideo`).
export const playableRankedVideos = (videos) => {
    const list = uniqBy(Array.isArray(videos) ? videos : [], (v) => `${v?.site}:${v?.key}`)
        .filter(isPlayableVideo)
    list.sort((a, b) => rankVideo(a) - rankVideo(b))
    return list
}

// Igual, aceptando también la respuesta de TMDb tal cual (`{ results: [...] }`).
export const normalizePlayableVideos = (rawVideos) =>
    playableRankedVideos(Array.isArray(rawVideos?.results) ? rawVideos.results : rawVideos)

// Nombre en español de cada tipo de vídeo de TMDb (los que no estén aquí se
// muestran tal cual).
export const VIDEO_TYPE_LABELS = {
    get Trailer() { return tr("Tráiler"); },
    Teaser: 'Teaser',
    Clip: 'Clip',
    Featurette: 'Featurette',
    get 'Behind the Scenes'() { return tr("Detrás de las cámaras"); },
    get Bloopers() { return tr("Tomas falsas"); },
    get 'Opening Credits'() { return tr("Créditos iniciales"); },
    get Recap() { return tr("Resumen"); }
}

export const videoTypeLabel = (type, { t } = SPANISH) => t(VIDEO_TYPE_LABELS[type] || type || 'Vídeo')

// Tipos presentes en una lista de vídeos, en el orden en que aparecen (la
// lista ya llega ordenada por relevancia, así que Tráiler va primero), con
// cuántos vídeos hay de cada uno.
export const videoTypeOptions = (videos, language = SPANISH) => {
    const counts = new Map()
    for (const v of videos || []) {
        const type = v?.type || 'Other'
        counts.set(type, (counts.get(type) || 0) + 1)
    }
    return [...counts].map(([type, count]) => ({ type, count, label: videoTypeLabel(type === 'Other' ? null : type, language) }))
}

// Miniatura de la tarjeta de un vídeo en la ficha: la del sitio (YouTube) o,
// si no tiene, el fondo o la portada del título; sin ninguno, el marcador.
export const videoCardImage = (v, fallbackPath) => {
    const thumb = videoThumbUrl(v)
    if (thumb) return thumb
    return fallbackPath ? `https://image.tmdb.org/t/p/w780${fallbackPath}` : '/placeholder.png'
}

// Los tráileres se marcan en rojo; el resto de tipos, en azul.
export const isTrailerVideo = (v) => String(v?.type || '').toLowerCase() === 'trailer'

// Fecha de publicación en formato español; vacía si falta o no es válida.
export const videoPublishedDate = (v, { tmdb } = SPANISH) => {
    if (!v?.published_at) return ''
    const date = new Date(v.published_at)
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(tmdb)
}
