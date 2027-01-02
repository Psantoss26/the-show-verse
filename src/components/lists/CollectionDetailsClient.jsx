'use client'

import { useEffect, useRef, useState, useMemo } from 'react'
import { useRevealSkippedEffect, useRevealSkippedLayoutEffect } from '@/lib/navigation/useRevealSkippedEffect'
import { Banknote, Clock3, ExternalLink, Film, Heart } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import CollectionEditModal, { prefetchCollectionEditImages } from '@/components/lists/CollectionEditModal'
import CollectionCastModal from '@/components/lists/CollectionCastModal'
import { formatCollectionRevenue } from '@/lib/lists/collectionStats'
import {
    applyCollectionCustomization,
    collectionCommunityArtwork,
    collectionOwnArtwork,
    readCollectionArtworkOverride,
} from '@/lib/lists/collectionCustomization'
import { readClientLanguage } from '@/lib/language/languageCookiesClient'
import { fetchCommunityArtwork, subscribeCommunityArtwork, withoutArtworkVotes } from '@/lib/artworkApi'
import ListPosterCard from '@/components/lists/ListPosterCard'
import FilterableListItems from '@/components/lists/ListDetailsTools'
import UnifiedListDetailsLayout from '@/components/lists/UnifiedListDetailsLayout'
import ListDetailsActionRow from '@/components/lists/ListDetailsActionRow'
import ListProgressAction from '@/components/lists/ListProgressAction'
import ListLikeButton from '@/components/community/ListLikeButton'
import useCollectionLike from '@/hooks/useCollectionLike'
import { likeButtonState } from '@/lib/ui/viewerActionState'
import { clientLanguageQuery } from '@/lib/language/languageCookiesClient'
import { usePageTitle } from '@/lib/hooks/usePageTitle'
import {
    collectionPreviewFromIndex,
    findListInIndexCache,
    getCollectionDetailsCacheKey,
    resolveCollectionDetailsInitialState,
} from '@/lib/lists/detailsInitialState'
import { ratingSummaryBadge, reserveRatingSlot, summarizeListRatings } from '@/lib/lists/ratingSummary'
import useListImdbRatings from '@/hooks/useListImdbRatings'
import { useIsHistoryNavigation } from '@/lib/hooks/useIsHistoryNavigation'
import { fetchTmdbImages } from '@/lib/tmdb/imageRequests'
import { pickLadderPoster, pickBestNeutralPosterByResVotes, pickHeroBackdropPath } from '@/lib/details/tmdbImages'
import { pickCollectionCoverBackdrop } from '@/lib/lists/coverBackdrop'
import { buildListShareCard, buildListShareStory, listYearSpan, normalizeListShareItem } from '@/lib/lists/shareList'
import { waitListDetailsPrefetch } from '@/lib/lists/detailsPrefetch'
import { useLanguage } from "@/lib/language/LanguageProvider";

const COLLECTION_DETAILS_CACHE_TTL_MS = 30 * 60 * 1000


function readCollectionDetailsCache(collectionId) {
    const key = getCollectionDetailsCacheKey(collectionId)
    if (!key || typeof window === 'undefined') return null
    try {
        const raw = window.sessionStorage.getItem(key)
        if (!raw) return null
        const parsed = JSON.parse(raw)
        if (Date.now() - Number(parsed?.t || 0) > COLLECTION_DETAILS_CACHE_TTL_MS) return null
        return parsed?.data || null
    } catch {
        return null
    }
}

function writeCollectionDetailsCache(collectionId, data) {
    const key = getCollectionDetailsCacheKey(collectionId)
    if (!key || typeof window === 'undefined') return
    try {
        window.sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), data }))
    } catch {
        // ignore
    }
}

// Galería /images de cada colección ya resuelta en esta sesión: al volver a la
// página el fondo sale en el primer render, sin esperar a la red ni fundirse.
const collectionGalleryCache = new Map()

// Galería de la colección para elegir el fondo con el criterio de la ficha.
// `done` distingue "aún no se sabe" (no se pinta nada, para no enseñar la
// portada principal y sustituirla después) de "no hay galería" (se usa la
// principal).
function useCollectionGallery(collectionId) {
    const [state, setState] = useState(() => ({
        id: collectionId,
        done: collectionGalleryCache.has(collectionId),
        images: collectionGalleryCache.get(collectionId) || null,
    }))

    useEffect(() => {
        if (!collectionId || collectionGalleryCache.has(collectionId)) return undefined
        let cancelled = false
        fetchTmdbImages('collection', collectionId, { priority: 'high' }).then((images) => {
            if (images) collectionGalleryCache.set(collectionId, images)
            if (!cancelled) setState({ id: collectionId, done: true, images })
        })
        return () => {
            cancelled = true
        }
    }, [collectionId])

    if (state.id === collectionId) return state
    const cached = collectionGalleryCache.get(collectionId)
    return { id: collectionId, done: Boolean(cached), images: cached || null }
}

// Imagen SIN idioma de TMDb: `iso_639_1` nulo, vacío o "xx" (así marca TMDb
// las imágenes sin texto en algunos casos).
const isTextlessImage = (image) => {
    const lang = String(image?.iso_639_1 || '').toLowerCase()
    return !lang || lang === 'xx'
}
const textlessOnly = (list) =>
    (Array.isArray(list) ? list : [])
        .filter((image) => image?.file_path && isTextlessImage(image))
        // El selector solo reconoce `null` como neutro.
        .map((image) => ({ ...image, iso_639_1: null }))

// Fondo MÓVIL automático: SIEMPRE sin idioma. El mejor póster sin texto de la
// galería y, si la colección no tiene ninguno (Spider-Man (MCU): 34 pósters,
// todos con título), un backdrop sin texto, que de fondo se recorta en
// vertical sin problema. Antes se caía al póster con título.
function pickTextlessMobileBackground(images) {
    return (
        pickBestNeutralPosterByResVotes(textlessOnly(images?.posters))?.file_path ||
        pickBestNeutralPosterByResVotes(textlessOnly(images?.backdrops))?.file_path ||
        null
    )
}

function MovieCard({ movie, imdbRating, disableHover = false, posterLoading = false }) {
    const { t } = useLanguage();
    const href = `/details/movie/${movie.id}`
    const poster = movie.poster_path || movie.backdrop_path || null
    const title = movie.title || t("Película sin título")
    const year = movie.release_date ? String(new Date(movie.release_date).getFullYear()) : null

    // La entrada la anima FilterableListItems (ListCardEntrance), como en las
    // listas: solo las que caben en pantalla y nunca al volver atrás.
    return (
        <ListPosterCard
            href={href}
            title={title}
            year={year}
            mediaType="movie"
            posterPath={poster}
            voteAverage={movie.vote_average}
            imdbRating={imdbRating}
            posterLoading={posterLoading}
            disableHover={disableHover}
        />
    )
}

const COMMUNITY_ARTWORK_TIMEOUT_MS = 1500

export default function CollectionDetailsClient({ collectionId }) {
    const { t } = useLanguage();
    const { preferences, authenticated = false, hydrated = true } = useAuth()
    const like = useCollectionLike(collectionId)
    const [editing, setEditing] = useState(false)
    // Las imágenes de «Editar colección» se piden ya, en un hueco libre: la
    // vista abre con ellas, como «Portadas y fondos» en la ficha.
    useEffect(() => {
        const run = () => prefetchCollectionEditImages(collectionId)
        if (typeof window.requestIdleCallback !== 'function') {
            const timer = window.setTimeout(run, 300)
            return () => window.clearTimeout(timer)
        }
        const handle = window.requestIdleCallback(run, { timeout: 2000 })
        return () => window.cancelIdleCallback(handle)
    }, [collectionId])
    const [castOpen, setCastOpen] = useState(false)
    const isBackNav = useIsHistoryNavigation()
    const gallery = useCollectionGallery(collectionId)
    // Conserva el mismo primer árbol que el servidor. Al regresar, la caché se
    // incorpora antes del primer repintado para que el scroll siga teniendo la
    // altura completa de la colección.
    const [state, setState] = useState(() => resolveCollectionDetailsInitialState(null))

    // Al volver de una ficha la página sigue montada (OverlayRouteHost) y React
    // repite sus efectos al revelarla: ni la caché ni la respuesta nueva deben
    // sustituir lo que ya estaba pintado.
    useRevealSkippedLayoutEffect(() => {
        if (!isBackNav) return
        const cached = readCollectionDetailsCache(collectionId)
        if (cached) setState(resolveCollectionDetailsInitialState(cached))
    }, [isBackNav, collectionId])

    // Entrada normal, también antes de pintar: la caché propia de la colección
    // o, si no la hay, su vista provisional desde el índice de /lists (nombre,
    // póster, recuento). Antes la página se quedaba vacía hasta que llegaban
    // los datos (2-3 s sin caché).
    useRevealSkippedLayoutEffect(() => {
        if (isBackNav) return
        const cached = readCollectionDetailsCache(collectionId)
        if (cached) {
            setState(resolveCollectionDetailsInitialState(cached))
            return
        }
        const preview = collectionPreviewFromIndex(findListInIndexCache('collections', collectionId))
        setState(preview
            ? { loading: true, error: null, collection: preview, parts: [] }
            : resolveCollectionDetailsInitialState(null))
    }, [isBackNav, collectionId])

    // Imágenes MÁS VOTADAS de la colección: cada elección de «Editar colección»
    // es un voto y la ganadora de cada imagen es la de por defecto para todos
    // (backend/src/lib/artworkVotes.js), siempre por detrás de la propia.
    // Mientras se consulta, las imágenes esperan como esperan a la galería,
    // para no enseñar la automática y cambiarla; si tarda, valen las
    // automáticas.
    const [communityState, setCommunityState] = useState({ id: null, artwork: null })
    useEffect(() => {
        if (!collectionId) return undefined
        let cancelled = false
        Promise.race([
            fetchCommunityArtwork({ type: 'collection', id: collectionId }),
            new Promise((resolve) => setTimeout(() => resolve(null), COMMUNITY_ARTWORK_TIMEOUT_MS)),
        ]).then((artwork) => {
            if (!cancelled) setCommunityState({ id: collectionId, artwork })
        })
        return () => {
            cancelled = true
        }
    }, [collectionId])
    // Restaurar en «Editar colección» retira el voto propio: se quita ya de la
    // copia (leída al entrar, con el voto de visitas anteriores) y, guardado,
    // se vuelve a preguntar al servidor.
    useEffect(() => {
        if (!collectionId) return undefined
        let cancelled = false
        const unsubscribe = subscribeCommunityArtwork({ type: 'collection', id: collectionId }, (event) => {
            if (event.retract) {
                setCommunityState((current) =>
                    current.id === collectionId
                        ? { ...current, artwork: withoutArtworkVotes(current.artwork, event.retract) }
                        : current
                )
            }
            if (event.refresh) {
                fetchCommunityArtwork({ type: 'collection', id: collectionId }).then((artwork) => {
                    if (!cancelled && artwork) setCommunityState({ id: collectionId, artwork })
                })
            }
        })
        return () => {
            cancelled = true
            unsubscribe()
        }
    }, [collectionId])
    const communityPending = communityState.id !== collectionId
    const community = collectionCommunityArtwork(communityPending ? null : communityState.artwork)

    const artworkOverride = readCollectionArtworkOverride(preferences, collectionId)
    // Solo las imágenes son personalizables; nombre y descripción, los de TMDb.
    const collection = applyCollectionCustomization(state.collection, artworkOverride)
    usePageTitle(collection?.name || t("Colección"))

    const loadDoneRef = useRef(false)
    useRevealSkippedEffect(() => {
        let cancelled = false
        loadDoneRef.current = false
        if (!collectionId) return
        // Sin caché se conserva lo sembrado antes de pintar (vista provisional);
        // volver a un estado vacío dejaba la pantalla en blanco hasta la red.
        const cached = readCollectionDetailsCache(collectionId)
        if (cached) setState(resolveCollectionDetailsInitialState(cached))

        // Sin caché, primero la versión ligera (nombre, imágenes y películas,
        // una sola petición a TMDb): la parrilla no espera a la taquilla y el
        // reparto, que el servidor saca película a película. Si la completa
        // llega antes, esta se descarta.
        if (!cached) {
            fetch(`/api/tmdb/collection?id=${collectionId}&lite=1${clientLanguageQuery()}`)
                .then((res) => (res.ok ? res.json() : null))
                .then((json) => {
                    if (cancelled || loadDoneRef.current || !json?.collection) return
                    setState({
                        loading: false,
                        detailsPending: true,
                        error: null,
                        collection: json.collection,
                        parts: Array.isArray(json.items) ? json.items : [],
                    })
                })
                .catch(() => {})
        }

        ; (async () => {
            try {
                // Si el toque en /lists ya la está descargando, se usa esa.
                const prefetch = cached ? null : waitListDetailsPrefetch(`/lists/collection/${collectionId}`)
                if (prefetch) {
                    await prefetch
                    if (cancelled) return
                    const fresh = readCollectionDetailsCache(collectionId)
                    if (fresh && !fresh.loading && fresh.collection) {
                        loadDoneRef.current = true
                        setState(resolveCollectionDetailsInitialState(fresh))
                        return
                    }
                }
                const res = await fetch(`/api/tmdb/collection?id=${collectionId}${clientLanguageQuery()}`, { cache: 'no-store' })
                const json = await res.json().catch(() => ({}))
                
                if (!res.ok) {
                    throw new Error(json?.error || t("No se pudo cargar la colección"))
                }
                
                if (cancelled) return
                const nextState = {
                    loading: false,
                    error: null,
                    collection: json?.collection || null,
                    parts: Array.isArray(json?.items) ? json.items : [],
                }

                writeCollectionDetailsCache(collectionId, nextState)
                loadDoneRef.current = true
                setState(nextState)
            } catch (e) {
                if (cancelled) return
                loadDoneRef.current = true
                setState((p) => ({
                    loading: false,
                    error: e?.message || t("Error al cargar la colección"),
                    collection: p.collection,
                    parts: p.parts,
                }))
            }
        })()

        return () => {
            cancelled = true
        }
    }, [collectionId], loadDoneRef.current)

    const { parts } = state
    const tmdbUrl = useMemo(
        () => collectionId ? `https://www.themoviedb.org/collection/${collectionId}` : null,
        [collectionId]
    )

    const totalRuntime = useMemo(() => {
        if (!parts.length) return 0
        return parts.reduce((sum, movie) => sum + (movie.runtime || 0), 0)
    }, [parts])
    const averageRating = useMemo(() => summarizeListRatings(parts), [parts])
    const { ratingsByKey: imdbRatings, summary: imdbSummary, requestRating: requestImdbRating, pending: imdbPending } = useListImdbRatings(parts, {
        totalCount: parts.length,
    })

    const filterableParts = useMemo(
        () =>
            parts.map((movie) => ({
                ...movie,
                media_type: 'movie',
                imdbRating: imdbRatings[`movie:${movie.id}`]?.rating,
            })),
        [parts, imdbRatings]
    )

    if (state.loading && !collection && parts.length === 0) {
        return null
    }

    if (state.error && !collection && parts.length === 0) {
        return (
            <UnifiedListDetailsLayout title={t("Colección")} sourceLabel={t("Colección TMDb")} backHref="/lists">
                <div className="rounded-2xl border border-red-500/20 bg-red-950/20 p-6 text-zinc-300">
                    <p className="font-bold text-red-300 text-lg">{t("Error al cargar la colección")}</p>
                    <p className="mt-1 text-sm text-zinc-400">{t(state.error)}</p>
                </div>
            </UnifiedListDetailsLayout>
        )
    }

    // Portada: la elegida en «Editar colección» o, por defecto, la mejor de
    // la galería en el idioma de portadas (inglés si no se ha elegido; TMDb sirve la principal en español, «VENGADORES
    // COLECCIÓN»); sin ninguna, la principal. Hasta tener la galería
    // la portada espera en vez de enseñar la española y cambiarla.
    const customPoster = artworkOverride.poster ? collection?.poster_path || null : null
    const autoPoster = gallery.done
        ? pickLadderPoster(gallery.images?.posters, { artLanguage: readClientLanguage().art })?.file_path || state.collection?.poster_path || null
        : null
    const posterPending = !customPoster && (communityPending || (!community.poster_path && !gallery.done))
    // Mientras espera, ninguna: la galería suele llegar antes que los votos y
    // la automática se veía un instante antes de la más votada (al recargar).
    const collectionPoster = posterPending ? null : customPoster || community.poster_path || autoPoster
    const revenueLabel = formatCollectionRevenue(collection?.revenue)
    // Con la versión ligera pintada, la cifra de ingresos guarda su sitio.
    const revenueStat = revenueLabel || (state.detailsPending ? '…' : null)
    const castMembers = Array.isArray(collection?.cast) ? collection.cast : []
    // Fondo como en DetailsClient: backdrop en escritorio y póster textless en
    // móvil, sacados de la galería de la colección. Lo que el usuario eligió al
    // editar la colección (fondo de escritorio y fondo móvil, por separado)
    // manda sobre la elección automática.
    const original = state.collection
    const customBackdrop = artworkOverride.backdrop ? collection?.backdrop_path : null
    const autoBackdrop = gallery.done
        ? pickHeroBackdropPath({ backdropPath: original?.backdrop_path, backdrops: gallery.images?.backdrops }) ||
            parts.find((movie) => movie?.backdrop_path)?.backdrop_path ||
            null
        : null
    const autoMobileBackground = gallery.done ? pickTextlessMobileBackground(gallery.images) : null
    const backgroundBackdrop = communityPending && !customBackdrop
        ? null
        : customBackdrop || community.backdrop_path || autoBackdrop
    const customMobileBackground = artworkOverride.mobilePoster ? collection?.mobile_background_path : null
    const backgroundPoster = communityPending && !customMobileBackground
        ? null
        : customMobileBackground || community.mobile_background_path || autoMobileBackground
    // Modo de portada BACKDROP: la imagen elegida en «Editar colección» o, si
    // no, una CON IDIOMA (inglés → español) de la galería; sin ninguna, el modo
    // no se ofrece. Con una elegida no hace falta esperar a la galería.
    const customCoverBackdrop = artworkOverride.background ? collection?.cover_backdrop_path : null
    const autoCoverBackdrop = gallery.done 
        ? pickCollectionCoverBackdrop(gallery.images?.backdrops, { artLanguage: readClientLanguage().art })
        : null
    const coverBackdropPath = communityPending && !customCoverBackdrop
        ? null
        : customCoverBackdrop || community.cover_backdrop_path || autoCoverBackdrop

    // IMAGEN Y VÍDEO COMPARTIBLES: la portada es el póster oficial CON idioma
    // (el del marco de la página, incluida la elección de «Editar colección»),
    // entero y sin texto encima: ya lleva el título impreso. El fondo del vídeo
    // es el fondo móvil sin texto. El reparto destacado tiene su propia sección.
    const shareItems = parts.map((movie) => normalizeListShareItem(movie, imdbRatings))
    const yearSpan = listYearSpan(shareItems)
    const share = {
        title: collection?.name || t("Colección"),
        card: buildListShareCard({
            kind: 'collection',
            title: collection?.name || t("Colección"),
            label: t("Colección TMDb"),
            layout: 'poster',
            coverPath: collectionPoster || backgroundPoster,
            backdropPath: backgroundPoster || collectionPoster,
            items: shareItems,
            count: parts.length,
            noun: 'movie',
            meta: [yearSpan],
            tmdb: averageRating,
            imdb: imdbSummary,
        }),
        story: buildListShareStory({
            items: shareItems,
            count: parts.length,
            noun: 'movie',
            description: collection?.description || '',
            cast: castMembers,
            facts: [
                { icon: 'film', label: t("Películas"), value: String(parts.length) },
                ...(yearSpan ? [{ icon: 'calendar', label: t("Años"), value: yearSpan }] : []),
                ...(totalRuntime > 0 ? [{ icon: 'clock', label: t("Duración"), value: `${Math.round(totalRuntime / 60)} h` }] : []),
                ...(revenueLabel ? [{ icon: 'trending', label: t("Ingresos"), value: revenueLabel }] : []),
            ],
        }),
    }

    return (
        <>
        <UnifiedListDetailsLayout
            title={collection?.name || t("Colección")}
            description={collection ? collection.description || '' : undefined}
            descriptionPending={state.loading}
            sourceLabel={t("Colección TMDb")}
            posterImage={collectionPoster ? `https://image.tmdb.org/t/p/w780${collectionPoster}` : null}
            posterLowImage={collectionPoster ? `https://image.tmdb.org/t/p/w342${collectionPoster}` : null}
            posterPending={posterPending}
            coverBackdrop={coverBackdropPath ? {
                src: `https://image.tmdb.org/t/p/w1280${coverBackdropPath}`,
                lowSrc: `https://image.tmdb.org/t/p/w780${coverBackdropPath}`,
            } : null}
            coverBackdropPending={(communityPending || !gallery.done) && !customCoverBackdrop}
            actionsPending={state.loading || state.detailsPending || !like.ready}
            heroBackground={{
                desktop: backgroundBackdrop ? `https://image.tmdb.org/t/p/original${backgroundBackdrop}` : null,
                mobile: backgroundPoster ? `https://image.tmdb.org/t/p/w780${backgroundPoster}` : null,
            }}
            scoreboardStats={[
                { icon: Film, label: t("PELÍCULAS"), value: parts.length || Number(collection?.item_count) || 0, tooltip: t("Películas de la colección") },
                ...(totalRuntime > 0 ? [{ icon: Clock3, label: t("DURACIÓN"), value: `${Math.round(totalRuntime / 60)} h`, tooltip: t("Duración total aproximada") }] : []),
                ...(revenueStat ? [{ icon: Banknote, label: t("INGRESOS"), value: revenueStat, tooltip: t("Recaudación total en taquilla de las películas con dato en TMDb") }] : []),
                { icon: Heart, label: t("LIKES"), value: like.likes, tooltip: t("Me gusta de la comunidad") },
                { icon: ExternalLink, label: t("FUENTE"), value: 'TMDb', tooltip: t("Datos de TMDb"), hideOnPhone: true },
            ]}
            scoreboardRatings={{
                tmdb: reserveRatingSlot(ratingSummaryBadge(averageRating), state.loading),
                imdb: reserveRatingSlot(ratingSummaryBadge(imdbSummary), state.loading || imdbPending),
            }}
            showTopBar={false}
            heroActions={<ListDetailsActionRow onEdit={() => setEditing(true)} editLabel={t("Editar colección")} externalHref={tmdbUrl} externalLabel={t("Ver colección en TMDb")} favoriteAction={(
                <ListLikeButton
                    endpoint={`/api/community/collections/${encodeURIComponent(collectionId)}/like`}
                    likes={like.likes}
                    liked={like.liked}
                    likeState={likeButtonState({ hydrated, authenticated, ready: like.ready })}
                    onChange={like.update}
                    confirmSubject={t("esta colección")}
                    confirmTitle={collection?.name || ''}
                    liquidGlass
                />
            )} progressAction={<ListProgressAction items={parts} complete={!state.loading} noun={t("colección")} />} onCast={castMembers.length ? () => setCastOpen(true) : null} share={share} />}
        >
            {parts.length > 0 || state.loading ? (
                <FilterableListItems
                    items={filterableParts}
                    // Mientras llegan las películas, tarjetas en carga (antes la
                    // parrilla quedaba vacía y luego aparecía de golpe).
                    loading={state.loading}
                    loadingCount={collection?.item_count}
                    // Ajustes propios: solo películas, el filtro de tipo de
                    // una lista («Series») las dejaría vacías.
                    prefsKey="collection"
                    onTitleHover={requestImdbRating}
                    renderCard={(movie, meta, viewMode) => (
                        <MovieCard
                            key={`collection-${movie.id}`}
                            movie={movie}
                            imdbRating={meta.imdbRating}
                            posterLoading={meta.posterLoading}
                            disableHover={viewMode === 'compact'}
                        />
                    )}
                    emptyTitle={t("Sin resultados")}
                    emptyText={t("No hay películas que coincidan con los filtros.")}
                />
            ) : !state.loading ? (
                <div className="py-20 text-center text-zinc-500">
                    <div className="mb-4 inline-flex h-20 w-20 items-center justify-center rounded-full bg-black/20 bg-gradient-to-br from-white/10 via-transparent to-black/30 shadow-lg backdrop-blur-[28px]">
                        <Film className="h-10 w-10 opacity-40" />
                    </div>
                    <p className="text-sm font-medium">{t("No hay películas en esta colección")}</p>
                </div>
            ) : null}
        </UnifiedListDetailsLayout>
        <CollectionCastModal open={castOpen} onClose={() => setCastOpen(false)} cast={castMembers} collectionName={collection?.name} />
        {editing && collection && (
            <CollectionEditModal
                key={collectionId}
                collectionId={collectionId}
                // Lo que se ve sin elección propia: la más votada o, sin votos,
                // la automática de la galería (no la portada principal de TMDb).
                defaults={{
                    poster_path: community.poster_path || autoPoster || original?.poster_path || null,
                    backdrop_path: community.backdrop_path || autoBackdrop || original?.backdrop_path || null,
                    mobile_background_path: community.mobile_background_path || autoMobileBackground,
                    cover_backdrop_path: community.cover_backdrop_path || autoCoverBackdrop,
                }}
                // Las automáticas, sin votos: el indicador «Por defecto».
                criterionDefaults={{
                    poster_path: autoPoster || original?.poster_path || null,
                    backdrop_path: autoBackdrop || original?.backdrop_path || null,
                    mobile_background_path: autoMobileBackground || null,
                    cover_backdrop_path: autoCoverBackdrop || null,
                }}
                own={collectionOwnArtwork(artworkOverride)}
                onClose={() => setEditing(false)}
            />
        )}
        </>
    )

}
