'use client'


import OptimizedImage from "@/components/ui/OptimizedImage";
import { useEffect, useMemo, useState, useCallback, useRef } from 'react'
import { Heart, Loader2, ExternalLink, ChevronDown, UserRound, ListVideo } from 'lucide-react'
import UnifiedListDetailsLayout from '@/components/lists/UnifiedListDetailsLayout'
import ListDetailsActionRow from '@/components/lists/ListDetailsActionRow'
import ListProgressAction from '@/components/lists/ListProgressAction'
import FilterableListItems from '@/components/lists/ListDetailsTools'
import ListLikeButton from '@/components/community/ListLikeButton'
import { useAuth } from '@/context/AuthContext'
import { likeButtonState, loadWithRetry } from '@/lib/ui/viewerActionState'
import { usePageTitle } from '@/lib/hooks/usePageTitle'
import { ratingSummaryBadge, reserveRatingSlot } from '@/lib/lists/ratingSummary'
import useListImdbRatings from '@/hooks/useListImdbRatings'
import {
    communityListPreviewFromIndex,
    findListInIndexCache,
    getCommunityListDetailsCacheKey,
    resolveCommunityListDetailsInitialState,
    updateListInIndexCache,
} from '@/lib/lists/detailsInitialState'
import { waitListDetailsPrefetch } from '@/lib/lists/detailsPrefetch'
import { useRevealSkippedEffect, useRevealSkippedLayoutEffect } from '@/lib/navigation/useRevealSkippedEffect'
import { useIsHistoryNavigation } from '@/lib/hooks/useIsHistoryNavigation'
import { requestListArtwork } from '@/lib/tmdb/artworkBatch'
import { buildListShareCard, buildListShareStory, listNoun, normalizeListShareItem } from '@/lib/lists/shareList'
import { tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

const PAGE_SIZE = 48
// Títulos de la primera pantalla cuyo arte se espera antes de pedir las notas
// de IMDb (ver `imdbReady`).
const IMDB_AFTER_ARTWORK_ITEMS = 24
const TRAKT_LIST_DETAILS_CACHE_TTL_MS = 20 * 60 * 1000

function getDetailsCacheKey(listId) {
    return getCommunityListDetailsCacheKey(listId)
}

function readDetailsCache(listId) {
    const key = getDetailsCacheKey(listId)
    if (!key || typeof window === 'undefined') return null
    try {
        const raw = window.sessionStorage.getItem(key)
        if (!raw) return null
        const parsed = JSON.parse(raw)
        if (Date.now() - Number(parsed?.t || 0) > TRAKT_LIST_DETAILS_CACHE_TTL_MS) return null
        return parsed?.data || null
    } catch {
        return null
    }
}

function writeDetailsCache(listId, data) {
    const key = getDetailsCacheKey(listId)
    if (!key || typeof window === 'undefined') return
    try {
        window.sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), data }))
    } catch {
        // ignore
    }
}

function Poster({ posterPath, alt }) {
    const [failed, setFailed] = useState(false)
    if (!posterPath || failed) {
        return (
            <div className="w-full h-full bg-zinc-900 flex items-center justify-center text-zinc-700">
                <ListVideo className="w-8 h-8 opacity-40" />
            </div>
        )
    }

    return (
        <OptimizedImage
            src={`https://image.tmdb.org/t/p/w500${posterPath}`}
            alt={alt}
            className="w-full h-full object-cover"
            loading="lazy"
            onError={() => setFailed(true)}
        />
    )
}

// Items ahora vienen tal cual de community_list_items (fila de la tabla, ya
// deduplicada en BD por (listId, tmdbId, mediaType)): { tmdbId, mediaType,
// title, posterPath, position, addedAt }. Ya no son objetos Trakt con
// .movie/.show/.episode/.season/._tmdb.
function dedupeItems(items) {
    const seen = new Set()
    const out = []

    for (const item of Array.isArray(items) ? items : []) {
        const key = `${item?.mediaType || 'item'}:${item?.tmdbId ?? ''}`
        if (seen.has(key)) continue
        seen.add(key)
        out.push(item)
    }

    return out
}

// ¿Queda otra página? Lo dice el backend (`hasMore`, leyendo una fila de
// más). `item_count` es el recuento de Trakt y puede superar con mucho lo
// guardado: solo se usa si la respuesta no trae `hasMore`, y una página vacía
// cierra la lista en cualquier caso (antes el botón «Cargar más» seguía ahí
// sin hacer nada).
function computeHasMore(json, list, loadedCount) {
    const pageItems = Array.isArray(json?.items) ? json.items.length : 0
    if (!pageItems) return false
    if (typeof json?.hasMore === 'boolean') return json.hasMore
    const total = Number(list?.item_count || 0)
    return total > 0 && Number(loadedCount || 0) < total
}

const tmdbImg = (path, size = 'w500') => path ? `https://image.tmdb.org/t/p/${size}${path}` : null

// Con el estado HTTP, para saber si merece la pena repetir la petición.
function listLoadError(res, json) {
    return Object.assign(new Error(json?.error || tr("No se pudo cargar la lista")), { status: res.status })
}

export default function TraktListDetailsClient({ username, listId }) {
    const { t } = useLanguage();
    const { authenticated = false, hydrated = true } = useAuth()
    const isBackNav = useIsHistoryNavigation()
    const loadMoreRef = useRef(null)
    const stateRef = useRef(null)
    const loadingMoreRef = useRef(false)

    // El primer render debe ser idéntico al HTML del servidor. La instantánea
    // se recupera en layout effect: antes del primer repintado y antes de que
    // ScrollRestoration recupere la posición, sin romper la hidratación.
    const [state, setState] = useState(() => resolveCommunityListDetailsInitialState(null))

    // Al volver de una ficha la página sigue montada (OverlayRouteHost) y React
    // repite sus efectos al revelarla: ni la caché ni la primera página deben
    // sustituir lo que ya estaba pintado (todas las tandas cargadas al
    // desplazarse se cambiaban por la primera y el scroll perdía su sitio).
    useRevealSkippedLayoutEffect(() => {
        if (!isBackNav) return
        const cached = readDetailsCache(listId)
        if (cached) setState(resolveCommunityListDetailsInitialState(cached))
    }, [isBackNav, listId])

    // Entrada normal, también antes de pintar: la caché propia de la lista o,
    // si no la hay, su vista provisional desde el índice de /lists (nombre,
    // descripción, recuento, likes, creador). Antes la página se quedaba vacía
    // hasta que llegaban los datos (2-3 s sin caché).
    useRevealSkippedLayoutEffect(() => {
        if (isBackNav) return
        const cached = readDetailsCache(listId)
        if (cached) {
            setState(resolveCommunityListDetailsInitialState(cached))
            return
        }
        const preview = communityListPreviewFromIndex(findListInIndexCache('trakt', listId))
        setState(preview
            ? { ...resolveCommunityListDetailsInitialState(null), list: preview }
            : resolveCommunityListDetailsInitialState(null))
    }, [isBackNav, listId])

    useEffect(() => {
        stateRef.current = state
    }, [state])

    // ¿El me gusta que se ve es el del SERVIDOR para este usuario? Lo que se
    // pinta primero sale de la caché de la ficha o del índice de /lists (el
    // índice ni siquiera lo trae), y el botón solo leía su estado al montarse:
    // al volver o recargar, el corazón salía vacío aunque el me gusta estuviera
    // guardado. Como en la ficha de colección, el botón espera a la respuesta;
    // sigue sus props, así que no hay que montarlo de nuevo.
    const [likeReady, setLikeReady] = useState(false)

    // `listId` ahora es el uuid interno de community_lists (lo llevan las
    // tarjetas de discover vía list.id — ver useTraktLists.js). `username` ya
    // no participa en la ruta del backend; se conserva como prop solo para
    // fallback de visualización (creatorUsername) y para el enlace "Ver en Trakt".
    const baseApiUrl = useMemo(() => {
        if (!listId) return null
        return `/api/community/lists/${encodeURIComponent(listId)}`
    }, [listId])

    usePageTitle(state.list?.name || t("Lista"))

    const fetchPage = useCallback(
        async (pageToLoad) => {
            if (!baseApiUrl) return null
            const url = `${baseApiUrl}?page=${pageToLoad}&limit=${PAGE_SIZE}`
            const res = await fetch(url, { cache: 'no-store' })
            const json = await res.json().catch(() => ({}))
            if (!res.ok) throw listLoadError(res, json)
            return json
        },
        [baseApiUrl, t]
    )

    // La lista entera para el % exacto de «Tu progreso» cuando la página solo
    // tiene un tramo: páginas del máximo del backend (150), con tope.
    const loadAllProgressItems = useCallback(async () => {
        if (!baseApiUrl) return []
        const all = []
        for (let pageToLoad = 1; pageToLoad <= 40; pageToLoad += 1) {
            const res = await fetch(`${baseApiUrl}?page=${pageToLoad}&limit=150`, { cache: 'no-store' })
            const json = await res.json().catch(() => ({}))
            if (!res.ok) throw listLoadError(res, json)
            const pageItems = Array.isArray(json?.items) ? json.items : []
            all.push(...pageItems)
            if (!pageItems.length || json?.hasMore === false) break
        }
        return all
    }, [baseApiUrl])

    // Load inicial (page 1). Si se ocultó a medias, se repite al revelar.
    const initialLoadDoneRef = useRef(false)
    useRevealSkippedEffect(() => {
        const controller = new AbortController()
        const { signal } = controller
        initialLoadDoneRef.current = false
        setLikeReady(false)
        if (!baseApiUrl) return
        // Sin caché se conserva lo sembrado antes de pintar (vista provisional).
        const cached = readDetailsCache(listId)
        if (cached) setState(resolveCommunityListDetailsInitialState(cached))

            ; (async () => {
                try {
                    // Si el toque en la tarjeta ya la está descargando, se usa esa.
                    const prefetch = cached ? null : waitListDetailsPrefetch(`/lists/community/${listId}`)
                    if (prefetch) {
                        await prefetch.catch(() => {})
                        if (signal.aborted) return
                        const fresh = readDetailsCache(listId)
                        if (fresh?.list) {
                            initialLoadDoneRef.current = true
                            setState(resolveCommunityListDetailsInitialState(fresh))
                            setLikeReady(true)
                            return
                        }
                    }
                    // El primer fallo se enseña ya, pero se sigue pidiendo:
                    // sin la respuesta no se sabe si el corazón está dado.
                    const json = await loadWithRetry(async () => {
                        try {
                            return await fetchPage(1)
                        } catch (e) {
                            if (!signal.aborted) {
                                initialLoadDoneRef.current = true
                                setState((p) => ({ ...p, loading: false, error: e?.message || 'Error', page: p.page || 1 }))
                            }
                            throw e
                        }
                    }, { signal })
                    const items = dedupeItems(json?.items)
                    const nextState = {
                        loading: false,
                        loadingMore: false,
                        error: null,
                        list: json?.list || null,
                        ratingSummary: json?.ratingSummary || null,
                        imdbRatingItems: Array.isArray(json?.imdbRatingItems) ? json.imdbRatingItems : [],
                        items,
                        page: 1,
                        // El endpoint {list, items} no trae paginación: la
                        // derivamos de list.item_count vs. lo ya cargado.
                        hasMore: computeHasMore(json, json?.list, items.length),
                    }

                    initialLoadDoneRef.current = true
                    setState((p) => {
                        // Las tandas ya cargadas al desplazarse no se pierden.
                        const next = p.page > 1
                            ? { ...p, loading: false, error: null, list: nextState.list || p.list }
                            : nextState
                        writeDetailsCache(listId, next)
                        return next
                    })
                    setLikeReady(true)
                } catch {
                    // Abortada, o un error que no cambia por repetir: ya está en pantalla.
                }
            })()

        return () => controller.abort()
    }, [baseApiUrl, fetchPage, username, listId], initialLoadDoneRef.current)

    // Lo que confirma el servidor al dar o quitar el me gusta se guarda en la
    // lista, en su caché (para volver) y en el índice de /lists (recuento).
    const handleLikeChange = useCallback((confirmed) => {
        setState((p) => {
            if (!p?.list) return p
            const next = { ...p, list: { ...p.list, liked: confirmed.liked, likes: confirmed.likes } }
            writeDetailsCache(listId, next)
            return next
        })
        updateListInIndexCache('trakt', listId, { likes: confirmed.likes })
    }, [listId])

    const handleLoadMore = useCallback(async () => {
        const current = stateRef.current
        if (
            loadingMoreRef.current ||
            current?.loadingMore ||
            current?.loading ||
            !current?.hasMore
        ) {
            return
        }

        loadingMoreRef.current = true
        try {
            setState((p) => ({ ...p, loadingMore: true, error: null }))
            const nextPage = (current?.page || 1) + 1
            const json = await fetchPage(nextPage)

            setState((p) => {
                const items = dedupeItems([...(p.items || []), ...(Array.isArray(json?.items) ? json.items : [])])
                const nextState = {
                    ...p,
                    loadingMore: false,
                    error: null,
                        list: json?.list || p.list,
                        ratingSummary: json?.ratingSummary || p.ratingSummary,
                        imdbRatingItems: Array.isArray(json?.imdbRatingItems)
                            ? json.imdbRatingItems
                            : p.imdbRatingItems,
                    items,
                    page: nextPage,
                    hasMore: computeHasMore(json, json?.list || p.list, items.length),
                }
                writeDetailsCache(listId, nextState)
                return nextState
            })
        } catch (e) {
            setState((p) => ({ ...p, loadingMore: false, error: e?.message || 'Error' }))
        } finally {
            loadingMoreRef.current = false
        }
    }, [fetchPage])

    useEffect(() => {
        const node = loadMoreRef.current
        if (!node || state.loading || !state.hasMore) return

        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) {
                    void handleLoadMore()
                }
            },
            {
                root: null,
                rootMargin: '900px 0px',
                threshold: 0.01,
            }
        )

        observer.observe(node)
        return () => observer.disconnect()
    }, [handleLoadMore, state.hasMore, state.loading, state.items.length])

    const list = state.list
    const items = Array.isArray(state.items) ? state.items : []
    const itemsPending = state.loading && items.length === 0
    const creatorUsername = list?.user?.username || username || t("Usuario")
    const listItemCount = Number(list?.item_count || items.length)
    // Las notas de IMDb (120 títulos de muestra, sin id de IMDb: el servidor
    // consulta TMDb por cada uno) esperan al arte de la primera pantalla.
    // Salían a la vez y competían en el servidor y con el límite de ráfagas de
    // TMDb: las tarjetas, que esperan a su póster, tardaban ~5 s en frío por
    // algo que solo da la media del marcador. La espera se engancha a las
    // MISMAS peticiones del lote de arte (no añade ninguna).
    const [imdbReady, setImdbReady] = useState(false)
    const firstScreenKey = items
        .slice(0, IMDB_AFTER_ARTWORK_ITEMS)
        .map((item) => `${item?.mediaType}:${item?.tmdbId}`)
        .join('|')
    useEffect(() => {
        if (imdbReady || !firstScreenKey) return undefined
        let cancelled = false
        const firstScreen = firstScreenKey.split('|').map((key) => key.split(':'))
        Promise.all(
            firstScreen.map(([mediaType, tmdbId]) => requestListArtwork(mediaType === 'tv' ? 'tv' : 'movie', tmdbId)),
        ).finally(() => {
            if (!cancelled) setImdbReady(true)
        })
        return () => {
            cancelled = true
        }
    }, [firstScreenKey, imdbReady])
    const imdbRatingItems = !imdbReady
        ? []
        : state.imdbRatingItems.length > 0
            ? state.imdbRatingItems
            : items
    const { ratingsByKey: imdbRatings, summary: imdbSummary, requestRating: requestImdbRating, pending: imdbPending } = useListImdbRatings(imdbRatingItems, { totalCount: listItemCount })

    const firstPoster = items.find((item) => item?.posterPath)?.posterPath
    const firstBackdrop = firstPoster

    // Item shape nuevo (community_list_items): { tmdbId, mediaType, title, posterPath, addedAt }.
    const getTraktMeta = useCallback((it, index) => {
        const tmdbId = it?.tmdbId ?? null
        const mediaType = it?.mediaType || null
        return {
            id: tmdbId || index,
            title: it?.title || tr("Elemento"),
            mediaType,
            year: '',
            posterPath: it?.posterPath || null,
            href: tmdbId && mediaType ? `/details/${mediaType}/${tmdbId}` : null,
            voteAverage: it?.voteAverage ?? null,
            imdbRating: imdbRatings[`${mediaType === 'tv' ? 'tv' : 'movie'}:${tmdbId}`]?.rating,
            addedAt: it?.addedAt || '',
            posterLoading: Boolean(it?._englishPosterPending),
        }
    }, [imdbRatings, t])

    if (state.loading && !list && items.length === 0) {
        return null
    }

    if (state.error && !list && items.length === 0) {
        return (
            <UnifiedListDetailsLayout title={t("Lista")} sourceLabel={t("Comunidad")} backHref="/lists">
                <div className="rounded-2xl bg-black/[0.08] bg-gradient-to-br from-white/10 via-transparent to-black/15 p-6 text-zinc-300 shadow-none backdrop-blur-[28px]">
                    <p className="font-bold text-red-300">{t("Error")}</p>
                    <p className="mt-2 text-sm text-zinc-400">{t(state.error)}</p>
                </div>
            </UnifiedListDetailsLayout>
        )
    }

    // IMAGEN Y VÍDEO COMPARTIBLES con lo cargado (la primera página basta para
    // la vista previa y las mejor valoradas); los recuentos, del total.
    const shareItems = items.map((item) => normalizeListShareItem(item, imdbRatings))
    const allLoaded = items.length >= listItemCount
    const shareNoun = allLoaded ? listNoun(shareItems) : 'title'
    const movieCount = shareItems.filter((item) => item.mediaType === 'movie').length
    const tvCount = shareItems.length - movieCount
    const share = {
        title: list?.name || t("Lista"),
        card: buildListShareCard({
            title: list?.name || t("Lista"),
            label: t("Lista de la comunidad"),
            items: shareItems,
            count: listItemCount,
            noun: shareNoun,
            meta: [`@${creatorUsername}`],
            tmdb: state.ratingSummary,
            imdb: imdbSummary,
        }),
        story: buildListShareStory({
            items: shareItems,
            count: listItemCount,
            noun: shareNoun,
            description: list?.description || '',
            facts: [
                { icon: 'layers', label: t("Elementos"), value: String(listItemCount) },
                { icon: 'users', label: t("Creador"), value: `@${creatorUsername}` },
                { icon: 'heart', label: t("Me gusta"), value: String(Number(list?.likes || 0)) },
                ...(allLoaded && movieCount && tvCount
                    ? [
                        { icon: 'film', label: t("Películas"), value: String(movieCount) },
                        { icon: 'tv', label: t("Series"), value: String(tvCount) },
                    ]
                    : []),
            ],
        }),
    }

    return (
        <UnifiedListDetailsLayout
            title={list?.name || t("Lista")}
            description={list ? list.description || '' : undefined}
            descriptionPending={state.loading}
            sourceLabel={t("Lista de la comunidad")}
            posterItems={items}
            itemsPending={itemsPending}
            actionsPending={!likeReady}
            backdropImage={tmdbImg(firstBackdrop, 'original')}
            scoreboardStats={[
                { icon: ListVideo, label: t("ELEMENTOS"), value: listItemCount, tooltip: t("Títulos de la lista") },
                { icon: UserRound, label: t("USUARIO"), value: `@${creatorUsername}`, tooltip: t("Creador de la lista") },
                { icon: Heart, label: t("LIKES"), value: Number(list?.likes || 0), tooltip: t("Me gusta de la comunidad") },
                { icon: ExternalLink, label: t("FUENTE"), value: t("Comunidad"), tooltip: t("Lista de la comunidad"), hideOnPhone: true },
            ]}
            scoreboardRatings={{
                tmdb: reserveRatingSlot(ratingSummaryBadge(state.ratingSummary), itemsPending),
                imdb: reserveRatingSlot(ratingSummaryBadge(imdbSummary), itemsPending || imdbPending),
            }}
            showTopBar={false}
            heroActions={
                <ListDetailsActionRow
                    externalHref={list?.traktUrl || null}
                    externalLabel={t("Abrir lista en Trakt")}
                    share={share}
                    favoriteAction={list?.id ? (
                    <ListLikeButton
                        listId={list.id}
                        likes={Number(list?.likes || 0)}
                        liked={Boolean(list?.liked)}
                        likeState={likeButtonState({ hydrated, authenticated, ready: likeReady })}
                        onChange={handleLikeChange}
                        confirmSubject={t("esta lista")}
                        confirmTitle={list?.name || ''}
                        liquidGlass
                    />
                    ) : null}
                    progressAction={(
                        <ListProgressAction
                            items={items}
                            complete={!state.loading && !state.hasMore}
                            loadAllItems={loadAllProgressItems}
                        />
                    )}
                />
            }
        >
            {/* Con la vista provisional del índice los títulos aún no han
                llegado: tarjetas en carga en vez de un hueco que se leía
                como una lista vacía. */}
            <FilterableListItems
                items={items}
                getMeta={getTraktMeta}
                hideMissingPosters
                loading={itemsPending}
                loadingCount={list?.item_count}
                onTitleHover={requestImdbRating}
                emptyTitle={t("Lista vacía")}
                emptyText={t("No hay títulos disponibles en esta lista.")}
            />

            {state.hasMore && (
                <div ref={loadMoreRef} className="mt-10 flex min-h-14 justify-center">
                    <button
                        onClick={handleLoadMore}
                        disabled={state.loadingMore}
                        className="group relative inline-flex items-center justify-center overflow-hidden rounded-full p-0.5 font-bold focus:outline-none disabled:opacity-70"
                    >
                        <span className="absolute h-full w-full bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
                        <span className="relative flex items-center gap-2 rounded-full bg-black px-6 py-2.5 transition-all duration-300 group-hover:bg-opacity-0">
                            {state.loadingMore ? (
                                <>
                                    <Loader2 className="h-4 w-4 animate-spin text-indigo-300" />
                                    <span className="text-white">{t("Cargando más...")}</span>
                                </>
                            ) : (
                                <>
                                    <span className="bg-gradient-to-r from-indigo-200 to-white bg-clip-text text-transparent group-hover:text-white">
                                        {t("Cargar más")}
                                    </span>
                                    <ChevronDown className="h-4 w-4 text-indigo-300 group-hover:text-white" />
                                </>
                            )}
                        </span>
                    </button>
                </div>
            )}
        </UnifiedListDetailsLayout>
    )
}
