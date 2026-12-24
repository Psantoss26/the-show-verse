'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Image as ImageIcon } from 'lucide-react'
import { ImagesSheet } from '@/components/details/sectionSheet/DetailsSectionSheets'
import { useAuth } from '@/context/AuthContext'
import { saveArtworkOverrides } from '@/lib/artworkApi'
import { SEASON_ARTWORK_TYPE, buildSeasonCoverChanges } from '@/lib/details/seasonArtwork'
import { forgetCommunitySeasonPoster, retractCommunitySeasonPoster } from '@/lib/details/communitySeasonPosters'
import { tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

const META = { get title() { return tr("Portadas"); }, icon: ImageIcon }

// Solo pósters en español o inglés (con el título impreso que se espera ver):
// el filtro de idioma de la vista ofrece así solo estos dos.
const SPANISH_OR_ENGLISH = new Set(['es', 'en'])
const isSpanishOrEnglish = (img) => SPANISH_OR_ENGLISH.has(String(img?.iso_639_1 || '').toLowerCase())

// Pósters de la temporada (TMDb devuelve todos los idiomas).
async function requestSeasonPosters(showId, seasonNumber) {
  const key = process.env.NEXT_PUBLIC_TMDB_API_KEY
  if (!key) return null
  try {
    const res = await fetch(`https://api.themoviedb.org/3/tv/${showId}/season/${seasonNumber}/images?api_key=${key}`)
    if (!res.ok) return null
    const json = await res.json()
    return Array.isArray(json?.posters) ? json.posters : []
  } catch {
    return null
  }
}

// Pósters ya pedidos en esta sesión, por temporada. La página los pide antes
// de abrir la vista (`prefetchSeasonPosters`), así que abre ya con ellos, como
// «Portadas y fondos» en la ficha.
const postersCache = new Map()
const postersKey = (showId, seasonNumber) => `${showId}:${seasonNumber}`
function fetchSeasonPosters(showId, seasonNumber) {
  const key = postersKey(showId, seasonNumber)
  const entry = postersCache.get(key)
  if (entry) return entry.promise
  const next = { promise: null, posters: null }
  next.promise = requestSeasonPosters(showId, seasonNumber).then((result) => {
    // Un fallo no se guarda: la próxima vez se vuelve a pedir.
    if (result) next.posters = result
    else postersCache.delete(key)
    return result
  })
  postersCache.set(key, next)
  return next.promise
}
export function prefetchSeasonPosters(showId, seasonNumber) {
  if (showId != null && seasonNumber != null) fetchSeasonPosters(showId, seasonNumber)
}
const cachedSeasonPosters = (showId, seasonNumber) => postersCache.get(postersKey(showId, seasonNumber))?.posters || null

/**
 * «Editar portada» de una temporada: elegir su póster entre los de TMDb. Es
 * la MISMA vista lateral que «Portadas y fondos» de la ficha (ImagesSheet):
 * resolución en cada imagen, orden e idioma en la hoja de filtros y Restaurar
 * en la cabecera. Sin botón de guardar: elegir una imagen la aplica al
 * momento. Solo pósters en español o inglés.
 *
 * Como en la ficha, cada elección es también un VOTO y la más votada es la
 * portada por defecto de la temporada para todos (en su ficha, las tarjetas
 * de «Temporadas» y la vista previa). Restaurar borra la elección propia y
 * retira el voto: se vuelve a ver la por defecto.
 *
 * `defaultPoster`: la que se ve sin elección propia (la más votada o la
 * automática); `criterionPoster`: la automática, sin votos (indicador «Por
 * defecto»); `ownPoster`: la elección propia guardada (o `null`).
 */
export default function SeasonCoverEditModal({ seasonId, showId, seasonNumber, defaultPoster, criterionPoster, ownPoster, onClose }) {
  const { t } = useLanguage();
  const { authenticated, cacheArtworkOverrides } = useAuth()
  const [posters, setPosters] = useState(() => cachedSeasonPosters(showId, seasonNumber))
  const [tab, setTab] = useState(null)
  // La elección propia guardada: cada cambio se calcula contra ella (no contra
  // `ownPoster`, que ya refleja la instantánea local antes de guardar).
  const savedRef = useRef(ownPoster || null)
  // La elección propia en la vista, al instante; sin ella se marca la por defecto.
  const [own, setOwn] = useState(ownPoster || null)
  const active = own || defaultPoster || null

  useEffect(() => {
    let cancelled = false
    fetchSeasonPosters(showId, seasonNumber).then((result) => {
      if (!cancelled) setPosters(result || [])
    })
    return () => { cancelled = true }
  }, [showId, seasonNumber])

  async function apply(path) {
    if (!authenticated) return
    const previous = savedRef.current
    const changes = buildSeasonCoverChanges(previous, path)
    setOwn(path)
    if (!changes.length) return
    const target = { type: SEASON_ARTWORK_TYPE, id: seasonId }
    savedRef.current = path
    cacheArtworkOverrides?.({ ...target, changes })
    // El voto anterior se retira ya: al restablecer, la portada de la página
    // no debe caer en esa misma imagen como «la más votada».
    if (previous) retractCommunitySeasonPoster(seasonId, previous)
    const saved = await saveArtworkOverrides({ ...target, changes }).catch(() => false)
    if (saved) {
      // El voto cambia la más votada: las tarjetas vuelven a preguntar.
      forgetCommunitySeasonPoster(seasonId)
    } else if (savedRef.current === path) {
      // Se devuelve la instantánea local a lo que hay guardado de verdad.
      savedRef.current = previous
      setOwn(previous)
      cacheArtworkOverrides?.({ ...target, changes: buildSeasonCoverChanges(path, previous) })
    }
  }

  // La elegida va primero, como en la ficha.
  const tabs = useMemo(() => {
    if (!posters) return []
    const list = posters.filter((img) => img?.file_path && isSpanishOrEnglish(img))
    const index = list.findIndex((img) => img.file_path === active)
    const images = index > 0 ? [list[index], ...list.slice(0, index), ...list.slice(index + 1)] : list
    return [{ id: 'posters', label: t("Portada"), kind: 'poster', aspect: 'poster', images, activePath: active, defaultPath: criterionPoster || null, count: images.length }]
  }, [posters, active, criterionPoster, t])

  const data = {
    images: {
      tabs,
      loading: !posters,
      voteTarget: { type: SEASON_ARTWORK_TYPE, id: seasonId },
      notice: authenticated ? null : t("Inicia sesión para guardar tu personalización."),
      onSelect: authenticated ? (_, path) => apply(path) : undefined,
      onReset: authenticated && own ? () => apply(null) : undefined,
    },
  }

  return <ImagesSheet meta={META} data={data} onClose={onClose} tab={tab} setTab={setTab} />
}
