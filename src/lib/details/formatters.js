// src/lib/details/formatters.js
import { activeLanguage, tr } from "../language/activeLanguage.js";

export const formatShortNumber = (num) => {
    if (!num) return null
    const n = Number(num)
    if (isNaN(n)) return null
    if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M'
    if (n >= 1000) return (n / 1000).toFixed(1) + 'k'
    return n.toString()
}

export const slugifyForSeriesGraph = (name) => {
    if (!name) return ''
    return name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)+/g, '')
}

export const formatDateEs = (iso, { tmdb } = activeLanguage()) => {
    if (!iso) return null
    try {
        return new Date(iso).toLocaleDateString(tmdb, {
            day: '2-digit',
            month: 'short',
            year: 'numeric'
        })
    } catch {
        return iso
    }
}

export const formatVoteCount = (v, { tmdb } = activeLanguage()) => {
    const n =
        typeof v === 'number'
            ? v
            : Number(String(v || '').replace(/,/g, '').trim())

    if (!Number.isFinite(n) || n <= 0) return null

    return new Intl.NumberFormat(tmdb, {
        notation: 'compact',
        maximumFractionDigits: 1
    }).format(n)
}

export function formatCountShort(input, { lang } = activeLanguage()) {
    if (input == null) return null

    let n = input
    // Acepta "2,5M" no, pero acepta strings de OMDb tipo "2,498,190"
    if (typeof n === 'string') {
        const digits = n.replace(/[^\d]/g, '')
        n = digits ? Number(digits) : NaN
    }

    if (!Number.isFinite(n) || n <= 0) return null

    const fmt1 = (x) => x.toFixed(1).replace(/\.0$/, '').replace('.', lang === 'en' ? '.' : ',')

    if (n >= 1_000_000) {
        const v = n / 1_000_000
        return `${v >= 10 ? Math.round(v) : fmt1(v)}M`
    }
    if (n >= 1_000) {
        const v = n / 1_000
        return `${v >= 10 ? Math.round(v) : fmt1(v)}K`
    }
    return String(n)
}

export const stripHtml = (s) => String(s || '').replace(/<[^>]*>?/gm, '').trim()

export const formatDateTimeEs = (iso, { tmdb } = activeLanguage()) => {
    if (!iso) return ''
    try {
        return new Date(iso).toLocaleString(tmdb, { dateStyle: 'medium', timeStyle: 'short' })
    } catch {
        return iso
    }
}

export const mixedCount = (a, b) => {
    const A = Number(a || 0)
    const B = Number(b || 0)
    if (A > 0 && B > 0) return `${A}+${B}`
    if (A > 0) return A
    if (B > 0) return B
    return null
}

export const sumCount = (...vals) => vals.reduce((acc, v) => acc + (Number(v || 0) || 0), 0)

const GENRE_TRANSLATIONS = {
  get "action"() { return tr("Acción"); },
  get "accion"() { return tr("Acción"); },
  get "adventure"() { return tr("Aventura"); },
  get "aventura"() { return tr("Aventura"); },
  get "animation"() { return tr("Animación"); },
  get "animacion"() { return tr("Animación"); },
  get "comedy"() { return tr("Comedia"); },
  get "comedia"() { return tr("Comedia"); },
  get "crime"() { return tr("Crimen"); },
  get "crimen"() { return tr("Crimen"); },
  get "documentary"() { return tr("Documental"); },
  get "documental"() { return tr("Documental"); },
  "drama": "Drama",
  get "family"() { return tr("Familiar"); },
  get "familiar"() { return tr("Familiar"); },
  get "familia"() { return tr("Familiar"); },
  get "fantasy"() { return tr("Fantasía"); },
  get "fantasia"() { return tr("Fantasía"); },
  get "history"() { return tr("Historia"); },
  get "historia"() { return tr("Historia"); },
  get "horror"() { return tr("Terror"); },
  get "terror"() { return tr("Terror"); },
  get "music"() { return tr("Música"); },
  get "musica"() { return tr("Música"); },
  get "mystery"() { return tr("Misterio"); },
  get "misterio"() { return tr("Misterio"); },
  "romance": "Romance",
  get "science fiction"() { return tr("Ciencia ficción"); },
  get "ciencia ficción"() { return tr("Ciencia ficción"); },
  get "ciencia ficcion"() { return tr("Ciencia ficción"); },
  get "sci-fi"() { return tr("Ciencia ficción"); },
  get "tv movie"() { return tr("Película de TV"); },
  get "película de tv"() { return tr("Película de TV"); },
  get "pelicula de tv"() { return tr("Película de TV"); },
  get "thriller"() { return tr("Suspense"); },
  get "suspense"() { return tr("Suspense"); },
  get "war"() { return tr("Bélica"); },
  get "belica"() { return tr("Bélica"); },
  "western": "Western",
  
  // TV specific and variations
  get "action & adventure"() { return tr("Acción y aventura"); },
  get "action and adventure"() { return tr("Acción y aventura"); },
  get "acción y aventura"() { return tr("Acción y aventura"); },
  get "accion y aventura"() { return tr("Acción y aventura"); },
  get "kids"() { return tr("Infantil"); },
  get "infantil"() { return tr("Infantil"); },
  get "news"() { return tr("Noticias"); },
  get "noticias"() { return tr("Noticias"); },
  "reality": "Reality",
  get "sci-fi & fantasy"() { return tr("Ciencia ficción y fantasía"); },
  get "sci-fi and fantasy"() { return tr("Ciencia ficción y fantasía"); },
  get "science fiction & fantasy"() { return tr("Ciencia ficción y fantasía"); },
  get "science fiction and fantasy"() { return tr("Ciencia ficción y fantasía"); },
  get "ciencia ficción y fantasía"() { return tr("Ciencia ficción y fantasía"); },
  get "ciencia ficcion y fantasia"() { return tr("Ciencia ficción y fantasía"); },
  get "soap"() { return tr("Telenovela"); },
  get "telenovela"() { return tr("Telenovela"); },
  "talk": "Talk show",
  "talk show": "Talk show",
  get "war & politics"() { return tr("Bélica y política"); },
  get "war and politics"() { return tr("Bélica y política"); },
  get "guerra y política"() { return tr("Bélica y política"); },
  get "guerra y politica"() { return tr("Bélica y política"); },
  get "bélica y política"() { return tr("Bélica y política"); },
  get "belica y politica"() { return tr("Bélica y política"); }
};

export function translateGenre(name, { lang } = activeLanguage()) {
  // En inglés TMDb ya da el nombre en inglés.
  if (lang === 'en') return name;
  if (!name || typeof name !== 'string') return name;
  const clean = name.trim().toLowerCase().replace(/\s+/g, ' ');
  
  if (GENRE_TRANSLATIONS[clean] !== undefined) {
    return GENRE_TRANSLATIONS[clean];
  }
  
  // Try mapping by replacing '&' with 'and' or vice versa, or removing accents
  const cleanNorm = clean
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace('&', 'and')
    .replace(/\s+/g, ' ')
    .trim();
    
  if (GENRE_TRANSLATIONS[cleanNorm] !== undefined) {
    return GENRE_TRANSLATIONS[cleanNorm];
  }

  // Also replace 'and' with '&'
  const cleanAmp = clean
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\band\b/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

  if (GENRE_TRANSLATIONS[cleanAmp] !== undefined) {
    return GENRE_TRANSLATIONS[cleanAmp];
  }

  return name;
}
