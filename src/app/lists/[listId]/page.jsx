// /src/app/lists/[listId]/page.jsx
'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from "next/navigation";
import { useRouter } from "@/lib/offline/useOfflineRouter";
import { useAuth } from '@/context/AuthContext'

import DropdownPresence from "@/components/ui/DropdownPresence";
import UnifiedListDetailsLayout from '@/components/lists/UnifiedListDetailsLayout'
import ListDetailsActionRow from '@/components/lists/ListDetailsActionRow'
import ListProgressAction from '@/components/lists/ListProgressAction'
import ListPosterCard, { listPosterGridClass } from '@/components/lists/ListPosterCard'
import FilterableListItems from '@/components/lists/ListDetailsTools'
import ListItemRemoveControl from '@/components/lists/ListItemRemoveControl'
import { ListCollaboratorsModal } from '@/components/lists/ListCollaboration'
import ListActionModal, { MODAL_FIELD_CLASS, MODAL_LABEL_CLASS, ModalButton, ModalToggleRow } from '@/components/lists/ListActionModal'
import { usePageTitle } from '@/lib/hooks/usePageTitle'
import {
    findListInIndexCache,
    getPersonalListDetailsCacheKey,
    personalListPreviewFromIndex,
    shouldRenderCachedListDuringAuthHydration,
} from '@/lib/lists/detailsInitialState'
import { waitListDetailsPrefetch } from '@/lib/lists/detailsPrefetch'
import { useIsHistoryNavigation } from '@/lib/hooks/useIsHistoryNavigation'
import { useRevealSkippedEffect, useRevealSkippedLayoutEffect } from '@/lib/navigation/useRevealSkippedEffect'
import { collaborationActionLabel } from '@/lib/lists/collaboration'
import { ratingSummaryBadge, reserveRatingSlot, summarizeListRatings } from '@/lib/lists/ratingSummary'
import useListImdbRatings from '@/hooks/useListImdbRatings'
import { buildListShareCard, buildListShareStory, normalizeListShareItem } from '@/lib/lists/shareList'

import {
    getListDetails,
    removeMovieFromList,
    clearList,
    deleteUserList,
    updateUserList,
    addMovieToList,
    acceptListInvitation,
    removeListCollaborator,
    searchTitles,
    fetchMovieCatalogList
} from '@/lib/api/backendLists'

import {
    Loader2,
    Trash2,
    Eraser,
    ListVideo,
    Check,
    Search,
    Plus,
    Flame,
    Star,
    Clapperboard,
    CalendarClock,
    ChevronDown,
    Save,
    Globe2,
    LockKeyhole,
    MonitorPlay,
    UserPlus,
    UsersRound,
} from 'lucide-react'
import { contentLocale, tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";


// --- COMPONENTES UI ---

function Segmented({ options, value, onChange }) {
    return (
        <div className="flex w-full items-center rounded-xl bg-gradient-to-br from-white/10 to-white/5 p-1 shadow-lg backdrop-blur-lg">
            {options.map((opt) => {
                const active = opt.id === value
                const Icon = opt.icon
                return (
                    <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChange(opt.id)}
                        className={`flex-1 px-4 py-2 text-xs sm:text-sm font-bold rounded-lg inline-flex items-center justify-center gap-2 transition-all
              ${active ? 'bg-white/15 text-white shadow-md' : 'text-zinc-400 hover:text-white hover:bg-white/10'}`}
                    >
                        {Icon && <Icon className="w-4 h-4" />}
                        <span>{opt.label}</span>
                    </button>
                )
            })}
        </div>
    )
}

const CATS = [
    { id: 'popular', get label() { return tr("Popular"); }, icon: Flame },
    { id: 'top_rated', get label() { return tr("Mejor Valoradas"); }, icon: Star },
    { id: 'now_playing', get label() { return tr("En Cartelera"); }, icon: Clapperboard },
    { id: 'upcoming', get label() { return tr("Próximamente"); }, icon: CalendarClock }
]

const TMDB_LIST_DETAILS_CACHE_TTL_MS = 20 * 60 * 1000

const getTmdbListDetailsCacheKey = getPersonalListDetailsCacheKey

function readTmdbListDetailsCache(listId) {
    const key = getTmdbListDetailsCacheKey(listId)
    if (!key || typeof window === 'undefined') return null
    try {
        const raw = window.sessionStorage.getItem(key)
        if (!raw) return null
        const parsed = JSON.parse(raw)
        if (Date.now() - Number(parsed?.t || 0) > TMDB_LIST_DETAILS_CACHE_TTL_MS) return null
        return parsed?.data || null
    } catch {
        return null
    }
}

function writeTmdbListDetailsCache(listId, data) {
    const key = getTmdbListDetailsCacheKey(listId)
    if (!key || typeof window === 'undefined') return
    try {
        window.sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), data }))
    } catch {
        // ignore
    }
}

function clearTmdbListDetailsCache(listId) {
    try {
        window.sessionStorage.removeItem(getTmdbListDetailsCacheKey(listId))
    } catch {
        // ignore
    }
}

function CatalogDropdown({ value, onChange }) {
    const { t } = useLanguage();
    const [open, setOpen] = useState(false)
    const wrapRef = useRef(null)
    const current = CATS.find((c) => c.id === value) || CATS[0]
    const Icon = current.icon

    useEffect(() => {
        const onDown = (e) => {
            if (!wrapRef.current) return
            if (!wrapRef.current.contains(e.target)) setOpen(false)
        }
        document.addEventListener('mousedown', onDown)
        return () => document.removeEventListener('mousedown', onDown)
    }, [])

    return (
        <div ref={wrapRef} className="relative z-[60] w-full">
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className="inline-flex h-10 w-full items-center justify-between rounded-xl bg-gradient-to-br from-white/10 to-white/5 px-3 text-sm text-zinc-200 shadow-lg backdrop-blur-lg transition hover:from-white/15 hover:to-white/10 hover:text-white"
            >
                <div className="flex items-center gap-2 overflow-hidden">
                    <span className="text-zinc-500 text-xs font-bold uppercase tracking-wider whitespace-nowrap">{t("Ver:")}</span>
                    <div className="w-[1px] h-3 bg-zinc-700 mx-1" />
                    <Icon className="w-4 h-4 text-purple-400 shrink-0" />
                    <span className="font-medium truncate">{current.label}</span>
                </div>
                <ChevronDown
                    className={`w-3.5 h-3.5 text-zinc-500 shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
                />
            </button>

            <DropdownPresence
              show={open}
              className="absolute left-0 right-0 top-full z-[100] mt-2 overflow-hidden rounded-2xl bg-black/40 bg-gradient-to-br from-white/10 to-white/5 p-2 shadow-2xl shadow-black backdrop-blur-2xl"
            >
                <div className="flex flex-col gap-0.5">
                    {CATS.map((opt) => {
                        const active = opt.id === value
                        const I = opt.icon
                        return (
                            <button
                                key={opt.id}
                                type="button"
                                onClick={() => {
                                    onChange(opt.id)
                                    setOpen(false)
                                }}
                                className={`w-full px-3 py-2.5 rounded-lg text-left text-xs sm:text-sm transition flex items-center gap-2
              ${active ? 'bg-white/15 text-white' : 'text-zinc-400 hover:bg-white/10 hover:text-white'}`}
                            >
                                <I className={`w-4 h-4 ${active ? 'text-purple-400' : 'text-zinc-500'}`} />
                                <span>{opt.label}</span>
                                {active && <Check className="w-3 h-3 text-purple-500 ml-auto" />}
                            </button>
                        )
                    })}
                </div>
            </DropdownPresence>
        </div>
    )
}

// --- PÁGINA PRINCIPAL ---

export default function ListDetailsPage() {
    const { t } = useLanguage();
    const params = useParams()
    const router = useRouter()

    const listIdRaw = params?.listId
    const listId = Array.isArray(listIdRaw) ? listIdRaw[0] : listIdRaw

    const { session, account, hydrated } = useAuth()
    const canUse = useMemo(() => !!session && !!account?.id, [session, account])
    const isBackNav = useIsHistoryNavigation()

    // El estado inicial no puede depender de sessionStorage: el servidor no lo
    // conoce. La caché de una vuelta atrás se aplica antes de pintar, para que
    // la restauración de scroll conserve su contenido y altura reales.
    const [data, setData] = useState(null)
    const [loading, setLoading] = useState(true)
    const [err, setErr] = useState('')
    const [busyId, setBusyId] = useState(null)
    const [clearing, setClearing] = useState(false)
    const [deleting, setDeleting] = useState(false)

    const [actionDialog, setActionDialog] = useState(null)

    // Edit
    const [editName, setEditName] = useState('')
    const [editDesc, setEditDesc] = useState('')
    const [editPublic, setEditPublic] = useState(true)
    const [editInCommunity, setEditInCommunity] = useState(false)
    const [editCollaborative, setEditCollaborative] = useState(false)
    // Desactivar la colaboración retira a los participantes: se confirma.
    const [confirmStopCollab, setConfirmStopCollab] = useState(false)
    const [savingEdit, setSavingEdit] = useState(false)
    // Aceptar, rechazar o salir de una lista ajena.
    const [membershipBusy, setMembershipBusy] = useState(false)
    const [membershipError, setMembershipError] = useState('')

    // Al volver de una ficha la página sigue montada (OverlayRouteHost) y React
    // repite sus efectos al revelarla: ni la caché ni la recarga deben
    // sustituir lo que ya estaba pintado.
    useRevealSkippedLayoutEffect(() => {
        if (!isBackNav) return
        const cached = readTmdbListDetailsCache(listId)
        if (!cached) return
        setData(cached)
        setLoading(false)
        setEditName(cached?.name || '')
        setEditDesc(cached?.description || '')
    }, [isBackNav, listId])

    // Entrada normal, también antes de pintar: la caché propia de la lista o,
    // si no la hay, su vista provisional desde el índice de /lists (nombre,
    // descripción, recuento, visibilidad). Antes la página se quedaba vacía
    // hasta tener sesión y datos. `loading` sigue en true: solo los títulos
    // esperan a la red.
    useRevealSkippedLayoutEffect(() => {
        if (isBackNav) return
        const cached = readTmdbListDetailsCache(listId)
        const seed = cached || personalListPreviewFromIndex(findListInIndexCache('personal', listId))
        if (!seed) return
        setData(seed)
        setEditName(seed?.name || '')
        setEditDesc(seed?.description || '')
    }, [isBackNav, listId])

    const items = Array.isArray(data?.items) ? data.items : []
    const { ratingsByKey: imdbRatings, summary: imdbSummary, requestRating: requestImdbRating, pending: imdbPending } = useListImdbRatings(items, { totalCount: items.length })
    // La edición solo se habilita cuando el backend confirma que esta lista
    // pertenece a la sesión actual. Así una caché antigua no expone controles
    // de gestión al abrir una lista desde otro perfil.
    const canManage = Boolean(canUse && data?.canEdit === true)
    // Un colaborador añade títulos, pero solo quita los suyos (`canRemove`).
    const canAdd = Boolean(canUse && data?.canAddItems === true)
    const canRemoveSome = canUse && items.some((item) => item.canRemove)
    // Clave por TIPO + id: en TMDb una película y una serie pueden compartir el
    // mismo id, así que con solo el id una serie recién buscada podía aparecer
    // marcada como "Añadido" por culpa de una película homónima.
    const listKeyOf = (item) =>
        `${item?.media_type === 'tv' ? 'tv' : 'movie'}:${item?.id}`
    const idsInList = useMemo(
        () => new Set(items.map((x) => listKeyOf(x))),
        [items]
    )
    const filterableItems = useMemo(
        () => items.map((item) => {
            const mediaType = item?.media_type === 'tv' ? 'tv' : 'movie'
            return {
                ...item,
                media_type: mediaType,
                imdbRating: imdbRatings[`${mediaType}:${item?.id}`]?.rating,
            }
        }),
        [items, imdbRatings]
    )

    // Add: search + catalog
    const [addMode, setAddMode] = useState('search')
    const [q, setQ] = useState('')
    const [searchLoading, setSearchLoading] = useState(false)
    const [searchRes, setSearchRes] = useState([])

    const [cat, setCat] = useState('popular')
    const [catLoading, setCatLoading] = useState(false)
    const [catRes, setCatRes] = useState([])

    const debounceRef = useRef(null)

    const load = async () => {
        if (!listId) return
        const cached = readTmdbListDetailsCache(listId)
        if (cached) {
            setData(cached)
            setEditName(cached?.name || '')
            setEditDesc(cached?.description || '')
        }
        setLoading(!cached)
        setErr('')
        try {
            // Si el toque en la tarjeta ya la está descargando, se usa esa.
            const prefetch = cached ? null : waitListDetailsPrefetch(`/lists/${listId}`)
            if (prefetch) await prefetch
            const json = (prefetch && readTmdbListDetailsCache(listId)) ||
                await getListDetails({ listId, page: 1, language: contentLocale(), sessionId: session })
            writeTmdbListDetailsCache(listId, json)
            setData(json)
            setEditName(json?.name || '')
            setEditDesc(json?.description || '')
        } catch (e) {
            setErr(e?.message || t("Error cargando lista"))
            if (!cached) setData(null)
        } finally {
            setLoading(false)
        }
    }

    useRevealSkippedEffect(() => {
        if (!listId) return
        load()
    }, [listId])

    usePageTitle(data?.name || t("Lista"))

    // Search debounce
    useEffect(() => {
        if (actionDialog !== 'add' || addMode !== 'search') return

        if (debounceRef.current) clearTimeout(debounceRef.current)
        const query = q.trim()
        if (!query) {
            setSearchRes([])
            setSearchLoading(false)
            return
        }

        debounceRef.current = setTimeout(async () => {
            setSearchLoading(true)
            try {
                // Películas Y series: las listas admiten ambas, pero el
                // buscador solo consultaba /search/movie y las series no
                // aparecían nunca.
                const json = await searchTitles({
                    query,
                    page: 1,
                    languages: [contentLocale(), 'en-US']
                })
                setSearchRes(Array.isArray(json?.results) ? json.results : [])
            } catch (e) {
                setErr(e?.message || tr("Error buscando títulos"))
            } finally {
                setSearchLoading(false)
            }
        }, 300)

        return () => {
            if (debounceRef.current) clearTimeout(debounceRef.current)
        }
    }, [q, actionDialog, addMode])

    // Catalog load
    useEffect(() => {
        if (actionDialog !== 'add' || addMode !== 'catalog') return
        let ignore = false

        const run = async () => {
            setCatLoading(true)
            try {
                const json = await fetchMovieCatalogList({
                    category: cat,
                    page: 1,
                    language: contentLocale(),
                    region: 'ES'
                })
                if (!ignore) setCatRes(Array.isArray(json?.results) ? json.results : [])
            } catch (e) {
                if (!ignore) setErr(e?.message || tr("Error cargando catálogo"))
            } finally {
                if (!ignore) setCatLoading(false)
            }
        }

        run()
        return () => {
            ignore = true
        }
    }, [cat, actionDialog, addMode])

    const handleRemove = async (movie) => {
        const movieId = typeof movie === 'object' ? movie?.id : movie
        const mediaType = typeof movie === 'object' && movie?.media_type === 'tv' ? 'tv' : 'movie'
        if (!canUse || !listId || !movieId) return
        setBusyId(movieId)
        setErr('')
        try {
            await removeMovieFromList({ listId, movieId, mediaType })
            setData((prev) => {
                if (!prev) return prev
                const nextItems = (prev.items || []).filter((x) => !(x?.id === movieId && (x?.media_type || 'movie') === mediaType))
                const next = {
                    ...prev,
                    items: nextItems,
                    item_count: Math.max(0, (prev.item_count || nextItems.length) - 1)
                }
                writeTmdbListDetailsCache(listId, next)
                return next
            })
        } catch (e) {
            setErr(e?.message || t("Error quitando película"))
            await load()
        } finally {
            setBusyId(null)
        }
    }

    const handleAdd = async (movie) => {
        if (!canAdd || !listId) return
        if (!movie?.id) return
        if (idsInList.has(listKeyOf(movie))) return

        setBusyId(movie.id)
        setErr('')
        try {
            await addMovieToList({
                listId,
                movieId: movie.id,
                mediaType: movie.media_type === 'tv' ? 'tv' : 'movie',
                title: movie.title || movie.name || null,
                posterPath: movie.poster_path || null,
                voteAverage: movie.vote_average,
            })
            setData((prev) => {
                if (!prev) return prev
                const nextItems = [{
                    ...movie,
                    media_type: movie.media_type === 'tv' ? 'tv' : 'movie',
                    canRemove: true,
                    addedByUser: [prev.owner, ...(prev.collaborators || [])].find((person) => person?.id === account?.id) || null,
                }, ...(prev.items || [])]
                const next = { ...prev, items: nextItems, item_count: (prev.item_count || 0) + 1 }
                writeTmdbListDetailsCache(listId, next)
                return next
            })
        } catch (e) {
            setErr(e?.message || t("Error añadiendo película"))
            await load()
        } finally {
            setBusyId(null)
        }
    }

    const handleClear = async () => {
        if (!canManage || !listId) return
        setClearing(true)
        setErr('')
        try {
            await clearList({ listId })
            await load()
            setActionDialog(null)
        } catch (e) {
            setErr(e?.message || t("Error vaciando lista"))
        } finally {
            setClearing(false)
        }
    }

    const handleDeleteList = async () => {
        if (!canManage || !listId) return
        setDeleting(true)
        setErr('')
        try {
            await deleteUserList({ listId })
            router.push('/lists')
        } catch (e) {
            setErr(e?.message || t("Error borrando lista"))
        } finally {
            setDeleting(false)
        }
    }

    // Al abrir «Editar» se parte de lo guardado (cerrar sin guardar descarta).
    useEffect(() => {
        if (actionDialog !== 'edit') return
        setEditName(data?.name || '')
        setEditDesc(data?.description || '')
        setEditPublic(Boolean(data?.public))
        setEditInCommunity(Boolean(data?.public && data?.inCommunity))
        setEditCollaborative(Boolean(data?.isCollaborative))
        setConfirmStopCollab(false)
        // Solo al abrir: `data` puede refrescarse en segundo plano mientras se edita.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [actionDialog])

    const handleSaveEdit = async () => {
        if (!canManage || !listId) return
        const n = editName.trim()
        if (!n) return
        if (data?.isCollaborative && !editCollaborative && data.collaborators?.length && !confirmStopCollab) {
            setConfirmStopCollab(true)
            return
        }

        setSavingEdit(true)
        setErr('')
        try {
            const res = await updateUserList({
                listId,
                name: n,
                description: editDesc,
                isPublic: editPublic,
                // Solo una lista pública puede estar en la comunidad.
                inCommunity: editPublic && editInCommunity,
                isCollaborative: editCollaborative,
                language: data?.iso_639_1 || 'es',
                items
            })

            // Recién activada, lo siguiente es invitar.
            setActionDialog(editCollaborative && !data?.isCollaborative ? 'people' : null)

            // Si tu update recrea lista y cambia el id
            if (res?.recreated && res?.listId && String(res.listId) !== String(listId)) {
                router.replace(`/lists/${res.listId}`)
                return
            }

            await load()
        } catch (e) {
            setErr(e?.message || t("Error guardando cambios"))
        } finally {
            setSavingEdit(false)
        }
    }

    const updateCollaborators = (change) => setData((prev) => {
        if (!prev) return prev
        const next = { ...prev, collaborators: change(prev.collaborators || []) }
        writeTmdbListDetailsCache(listId, next)
        return next
    })

    const handleAcceptInvitation = async () => {
        setMembershipBusy(true)
        setMembershipError('')
        try {
            await acceptListInvitation({ listId })
            await load()
        } catch (e) {
            setMembershipError(e?.message || t("Error aceptando la invitación"))
        } finally {
            setMembershipBusy(false)
        }
    }

    // Rechazar la invitación y salir de la lista son lo mismo: dejar de
    // participar. Si es privada ya no se puede ver, así que se vuelve a Listas.
    const handleLeave = async () => {
        if (!account?.id) return
        setMembershipBusy(true)
        setMembershipError('')
        try {
            await removeListCollaborator({ listId, userId: account.id })
            clearTmdbListDetailsCache(listId)
            router.push('/lists')
        } catch (e) {
            setMembershipError(e?.message || t("Error saliendo de la lista"))
        } finally {
            setMembershipBusy(false)
        }
    }

    // Si no hay sesión, no renderizamos (como ya hacías)
    if (!shouldRenderCachedListDuringAuthHydration({
        canUse,
        hydrated,
        hasCachedData: Boolean(data),
    })) return null
    if (loading && !data) return null

    const addCandidates = addMode === 'search' ? searchRes : catRes
    const coverItem = items.find((item) => item?.poster_path || item?.backdrop_path)
    const backdropPath = coverItem?.backdrop_path || coverItem?.poster_path || null
    const movieCount = items.filter((item) => item?.media_type !== 'tv').length
    const tvCount = items.filter((item) => item?.media_type === 'tv').length
    const visibility = data?.public ? t("Pública") : t("Privada")
    const averageRating = summarizeListRatings(items)

    // IMAGEN Y VÍDEO COMPARTIBLES: mosaico con los pósters de la lista, vista
    // previa de sus títulos y medias; en el vídeo, el contenido, las mejor
    // valoradas y las mismas cifras que la fila de stats.
    const shareItems = items.map((item) => normalizeListShareItem(item, imdbRatings))
    const share = {
        title: data?.name || t("Lista"),
        card: buildListShareCard({
            title: data?.name || t("Lista"),
            label: t("Lista de usuario"),
            items: shareItems,
            count: items.length,
            tmdb: averageRating,
            imdb: imdbSummary,
        }),
        story: buildListShareStory({
            items: shareItems,
            count: items.length,
            description: data?.description || '',
            facts: [
                { icon: 'layers', label: t("Elementos"), value: String(items.length) },
                ...(movieCount ? [{ icon: 'film', label: t("Películas"), value: String(movieCount) }] : []),
                ...(tvCount ? [{ icon: 'tv', label: t("Series"), value: String(tvCount) }] : []),
                { icon: 'eye', label: t("Visibilidad"), value: visibility },
            ],
        }),
    }

    return (
        <UnifiedListDetailsLayout
            title={data?.name || t("Lista")}
            description={data ? data.description || '' : undefined}
            descriptionPending={loading}
            sourceLabel={t("Lista de usuario")}
            posterItems={items}
            // Con la vista provisional los títulos aún no han llegado: portada
            // en carga, no la de una lista vacía. Y los botones de gestión
            // dependen de la sesión y de los permisos del servidor.
            itemsPending={loading && items.length === 0}
            actionsPending={loading || !hydrated}
            backdropImage={backdropPath ? `https://image.tmdb.org/t/p/original${backdropPath}` : null}
            scoreboardStats={[
                { icon: ListVideo, label: t("ELEMENTOS"), value: items.length || Number(data?.item_count) || 0, tooltip: t("Títulos de la lista") },
                ...(movieCount ? [{ icon: Clapperboard, label: t("PELÍCULAS"), value: movieCount, tooltip: t("Películas en la lista") }] : []),
                ...(tvCount ? [{ icon: MonitorPlay, label: t("SERIES"), value: tvCount, tooltip: t("Series en la lista") }] : []),
                data?.inCommunity
                    ? { icon: UsersRound, label: t("VISIBILIDAD"), value: t("Comunidad"), tooltip: t("Publicada en Listas de la comunidad") }
                    : { icon: data?.public ? Globe2 : LockKeyhole, label: t("VISIBILIDAD"), value: visibility, tooltip: t("Lista {value}", { value: visibility.toLowerCase() }) },
            ]}
            scoreboardRatings={{
                tmdb: reserveRatingSlot(ratingSummaryBadge(averageRating), loading),
                imdb: reserveRatingSlot(ratingSummaryBadge(imdbSummary), loading || imdbPending),
            }}
            showTopBar={false}
            heroActions={(
                <ListDetailsActionRow
                    share={share}
                    onAdd={canAdd ? () => setActionDialog('add') : null}
                    onCollaborators={() => {
                        setMembershipError('')
                        setActionDialog('people')
                    }}
                    collaboratorsLabel={collaborationActionLabel(data)}
                    onEdit={canManage ? () => setActionDialog('edit') : null}
                    onClear={canManage ? () => setActionDialog('clear') : null}
                    onDelete={canManage ? () => setActionDialog('delete') : null}
                    clearDisabled={items.length === 0}
                    progressAction={<ListProgressAction items={items} />}
                    clearing={clearing}
                    deleting={deleting}
                />
            )}
        >
            {/* Error */}
            {err ? (
                <div className="mb-6 flex items-center gap-2 rounded-xl bg-red-500/10 p-4 text-sm font-medium text-red-200 shadow-lg backdrop-blur-[28px]">
                    <div className="w-1.5 h-1.5 rounded-full bg-red-500" />
                    {err}
                </div>
            ) : null}

            {/* Títulos de la lista */}
            {items.length === 0 && !loading ? (
                <div className="flex flex-col items-center justify-center rounded-3xl bg-black/[0.08] bg-gradient-to-br from-white/10 via-transparent to-black/15 py-20 text-center shadow-none backdrop-blur-[28px]">
                    <ListVideo className="w-12 h-12 text-zinc-700 mb-4" />
                    <h3 className="text-lg font-bold text-zinc-300">{t("Lista vacía")}</h3>
                    <p className="text-zinc-500 mt-1 text-sm">
                        {canAdd ? <>{t("Usa la acción")} <b>{t("Añadir títulos")}</b> {t("para agregar contenido.")}</> : t("Esta lista todavía no tiene títulos.")}
                    </p>
                </div>
            ) : items.length > 0 || loading ? (
                <FilterableListItems
                    items={filterableItems}
                    // Mientras llegan los títulos, tarjetas en carga (como las
                    // colecciones y las listas de la comunidad), no un hueco.
                    loading={loading}
                    loadingCount={data?.item_count}
                    editable={canRemoveSome}
                    onTitleHover={requestImdbRating}
                    renderCard={(it, meta, viewMode, editMode) => {
                        const id = it?.id
                        const posterPath = it?.poster_path || it?.backdrop_path || null
                        const mediaType = it?.media_type || 'movie'
                        const title = it?.title || it?.name || 'Poster'
                        const year = (it?.release_date || it?.first_air_date || '').slice(0, 4)

                        return (
                            <div key={`items-${id}`} className="group relative">
                                <ListPosterCard
                                    href={`/details/${mediaType}/${id}`}
                                    title={title}
                                    year={year}
                                    mediaType={mediaType}
                                    posterPath={posterPath}
                                    voteAverage={it?.vote_average}
                                    imdbRating={meta.imdbRating}
                                    posterLoading={meta.posterLoading}
                                    disableHover={viewMode === 'compact'}
                                />
                                {/* Modo borrar (botón de la barra), como en
                                    Continuar viendo: papelera solo en ese
                                    modo y confirmación antes de quitar. */}
                                {it.canRemove ? (
                                    <ListItemRemoveControl
                                        editMode={editMode}
                                        busy={busyId === id}
                                        onRemove={() => handleRemove(it)}
                                        rounded="rounded-2xl"
                                    />
                                ) : null}
                            </div>
                        )
                    }}
                    renderAction={(it, meta, editMode) => {
                        if (!it.canRemove) return null
                        const id = it?.id
                        return (
                            <ListItemRemoveControl
                                variant="row"
                                editMode={editMode}
                                busy={busyId === id}
                                onRemove={() => handleRemove(it)}
                            />
                        )
                    }}
                    emptyTitle={t("Sin resultados")}
                    emptyText={t("No hay títulos que coincidan con los filtros.")}
                />
            ) : null}

            <ListActionModal open={actionDialog === 'add'} onClose={() => setActionDialog(null)} title={t("Añadir títulos")} subtitle={data?.name} size="lg">
                <div className="space-y-4">
                    <Segmented
                        value={addMode}
                        onChange={setAddMode}
                        options={[
                            { id: 'search', label: t("Buscar"), icon: Search },
                            { id: 'catalog', label: t("Catálogo"), icon: Flame }
                        ]}
                    />

                    {addMode === 'search' ? (
                        <div className="relative">
                            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-purple-400" />
                            <input
                                value={q}
                                onChange={(event) => setQ(event.target.value)}
                                placeholder={t("Buscar película o serie...")}
                                className="h-11 w-full rounded-xl bg-white/10 pl-9 pr-10 text-sm text-white placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                                autoFocus
                            />
                            {searchLoading ? <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-purple-400" /> : null}
                        </div>
                    ) : (
                        <div className="relative">
                            {catLoading ? <Loader2 className="pointer-events-none absolute right-10 top-1/2 z-[70] h-4 w-4 -translate-y-1/2 animate-spin text-purple-400" /> : null}
                            <CatalogDropdown value={cat} onChange={setCat} />
                        </div>
                    )}

                    <div className="max-h-[52vh] overflow-y-auto pr-1">
                        {addCandidates.length ? (
                            <div className={listPosterGridClass}>
                                {addCandidates.map((item) => {
                                    const id = item?.id
                                    const inList = idsInList.has(listKeyOf(item))
                                    const mediaType = item?.media_type || 'movie'
                                    const title = item?.title || item?.name || 'Poster'
                                    const year = (item?.release_date || item?.first_air_date || '').slice(0, 4)
                                    return (
                                        <div key={`${addMode}-${mediaType}-${id}`} className="relative">
                                            <ListPosterCard href={`/details/${mediaType}/${id}`} title={title} year={year} mediaType={mediaType} posterPath={item?.poster_path || item?.backdrop_path || null} voteAverage={item?.vote_average} disableHover />
                                            <button data-online-only="true"
                                                type="button"
                                                aria-label={inList ? t("{title}: añadido", { title }) : t("Añadir {title}", { title })}
                                                disabled={busyId === id || inList}
                                                onClick={() => handleAdd(item)}
                                                className={`absolute right-2 top-2 z-20 flex h-8 w-8 items-center justify-center rounded-full text-white shadow-lg backdrop-blur transition disabled:cursor-not-allowed ${inList ? 'bg-emerald-500/90' : 'bg-black/40 hover:bg-purple-600 disabled:opacity-50'}`}
                                            >
                                                {busyId === id ? <Loader2 className="h-4 w-4 animate-spin" /> : inList ? <Check className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
                                            </button>
                                        </div>
                                    )
                                })}
                            </div>
                        ) : !searchLoading && !catLoading ? <p className="py-12 text-center text-sm text-zinc-500">{addMode === 'search' ? t("Busca un título para añadirlo a la lista.") : t("No hay títulos disponibles.")}</p> : null}
                    </div>
                </div>
            </ListActionModal>

            <ListActionModal
                open={actionDialog === 'edit'}
                onClose={() => setActionDialog(null)}
                title={confirmStopCollab ? t("¿Dejar de colaborar?") : t("Editar lista")}
                subtitle={data?.name}
                busy={savingEdit}
                footer={confirmStopCollab ? (
                    <>
                        <ModalButton onClick={() => setConfirmStopCollab(false)} disabled={savingEdit}>{t("Volver")}</ModalButton>
                        <ModalButton tone="warning" loading={savingEdit} disabled={savingEdit} onClick={handleSaveEdit}>{t("Desactivar y guardar")}</ModalButton>
                    </>
                ) : (
                    <>
                        <ModalButton onClick={() => setActionDialog(null)} disabled={savingEdit}>{t("Cancelar")}</ModalButton>
                        <ModalButton type="submit" form="list-edit-form" tone="primary" icon={Save} loading={savingEdit} disabled={savingEdit || !editName.trim()}>
                            {savingEdit ? t("Guardando…") : t("Guardar cambios")}
                        </ModalButton>
                    </>
                )}
            >
                {confirmStopCollab ? (
                    <p className="text-sm leading-6 text-zinc-300">{t("Los colaboradores perderán el acceso para añadir títulos y se cancelarán las invitaciones pendientes. Los títulos que añadieron se quedan en la lista.")}</p>
                ) : null}
                <form id="list-edit-form" hidden={confirmStopCollab} className="space-y-6" onSubmit={(event) => { event.preventDefault(); handleSaveEdit() }}>
                    <fieldset disabled={savingEdit} className="min-w-0 space-y-6">
                        <label className={MODAL_LABEL_CLASS}>
                            {t("Nombre")}
                            <input required value={editName} onChange={(event) => setEditName(event.target.value)} maxLength={60} autoFocus className={MODAL_FIELD_CLASS} />
                        </label>
                        <label className={MODAL_LABEL_CLASS}>
                            {t("Descripción")}
                            <textarea rows={3} value={editDesc} onChange={(event) => setEditDesc(event.target.value)} maxLength={200} className={`${MODAL_FIELD_CLASS} resize-none`} />
                        </label>
                        <ModalToggleRow
                            icon={editPublic ? Globe2 : LockKeyhole}
                            title={t("Lista pública")}
                            description={editPublic
                                ? t("Otros usuarios pueden verla en tu perfil.")
                                : editCollaborative ? t("Solo la veis tú y quienes participan.") : t("Solo tú puedes verla.")}
                            checked={editPublic}
                            onChange={setEditPublic}
                        />
                        <ModalToggleRow
                            icon={UsersRound}
                            title={t("Publicar en Listas de la comunidad")}
                            description={!editPublic
                                ? t("Hazla pública para poder compartirla con la comunidad.")
                                : editInCommunity
                                    ? t("Aparece en Listas → Comunidad para todos los usuarios, y se actualiza al cambiarla.")
                                    : t("Añádela a Listas → Comunidad para que cualquiera pueda descubrirla.")}
                            checked={editPublic && editInCommunity}
                            onChange={setEditInCommunity}
                            disabled={!editPublic}
                        />
                        <ModalToggleRow
                            icon={UserPlus}
                            title={t("Lista colaborativa")}
                            description={editCollaborative
                                ? data?.isCollaborative
                                    ? t("Las personas que invites pueden añadir títulos.")
                                    : t("Al guardar podrás invitar a tus seguidores a añadir títulos.")
                                : t("Invita a tus seguidores para que añadan títulos contigo.")}
                            checked={editCollaborative}
                            onChange={setEditCollaborative}
                        />
                    </fieldset>
                </form>
            </ListActionModal>

            <ListCollaboratorsModal
                open={actionDialog === 'people'}
                onClose={() => setActionDialog(null)}
                list={data}
                items={items}
                listId={listId}
                accountId={account?.id}
                onChange={updateCollaborators}
                onAccept={handleAcceptInvitation}
                onLeave={handleLeave}
                busy={membershipBusy}
                membershipError={membershipError}
            />

            <ListActionModal
                open={actionDialog === 'clear'}
                onClose={() => setActionDialog(null)}
                title={t("¿Vaciar la lista?")}
                subtitle={data?.name}
                size="sm"
                busy={clearing}
                footer={(
                    <>
                        <ModalButton onClick={() => setActionDialog(null)} disabled={clearing}>{t("Cancelar")}</ModalButton>
                        <ModalButton tone="warning" icon={Eraser} loading={clearing} onClick={handleClear} disabled={clearing}>{t("Vaciar lista")}</ModalButton>
                    </>
                )}
            >
                <p className="text-sm leading-6 text-zinc-300">{t("Se eliminarán los {n} títulos de esta lista. La lista y sus detalles se conservarán.", { n: items.length })}</p>
            </ListActionModal>

            <ListActionModal
                open={actionDialog === 'delete'}
                onClose={() => setActionDialog(null)}
                title={t("¿Borrar la lista?")}
                subtitle={data?.name}
                size="sm"
                busy={deleting}
                footer={(
                    <>
                        <ModalButton onClick={() => setActionDialog(null)} disabled={deleting}>{t("Cancelar")}</ModalButton>
                        <ModalButton tone="danger" icon={Trash2} loading={deleting} onClick={handleDeleteList} disabled={deleting}>{t("Borrar definitivamente")}</ModalButton>
                    </>
                )}
            >
                <p className="text-sm leading-6 text-zinc-300">{t("Esta acción elimina la lista y todos sus títulos de forma permanente. No se puede deshacer.")}</p>
            </ListActionModal>
        </UnifiedListDetailsLayout>
    )
}
