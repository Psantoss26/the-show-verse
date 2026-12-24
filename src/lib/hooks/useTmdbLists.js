'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/context/AuthContext'
import {
    fetchUserLists,
    createUserList,
    deleteUserList,
} from '@/lib/api/backendLists'
import { tr } from "../language/activeLanguage.js";
import { useLanguage } from "../language/LanguageProvider.jsx";

function uniqById(arr) {
    const map = new Map()
    for (const x of arr || []) {
        if (!x?.id) continue
        map.set(x.id, x)
    }
    return Array.from(map.values())
}

export default function useTmdbLists() {
    const { t } = useLanguage();
    const { authenticated } = useAuth()

    // Aunque el nombre se conserva temporalmente para no romper imports, estas
    // listas no dependen de TMDb: pertenecen al usuario autenticado en nuestro
    // backend y usan su cookie de sesión propia.
    const canUse = useMemo(() => Boolean(authenticated), [authenticated])

    const [lists, setLists] = useState([])
    // Listas ajenas en las que colabora e invitaciones sin responder.
    const [shared, setShared] = useState([])
    const [invitations, setInvitations] = useState([])
    const [loading, setLoading] = useState(false)
    const [initialized, setInitialized] = useState(false)
    const [error, setError] = useState('')

    // paginación
    const [page, setPage] = useState(1)
    const [hasMore, setHasMore] = useState(false)

    const refresh = useCallback(async () => {
        if (!canUse) {
            setInitialized(true)
            setLoading(false)
            return
        }
        setLoading(true)
        setError('')
        try {
            const json = await fetchUserLists()
            const results = Array.isArray(json?.results) ? json.results : []
            setLists(results)
            setShared(Array.isArray(json?.shared) ? json.shared : [])
            setInvitations(Array.isArray(json?.invitations) ? json.invitations : [])
            setPage(1)
            setHasMore((json?.page || 1) < (json?.total_pages || 1))
        } catch (e) {
            setError(e?.message || tr("Error cargando listas"))
            setLists([])
            setShared([])
            setInvitations([])
            setPage(1)
            setHasMore(false)
        } finally {
            setInitialized(true)
            setLoading(false)
        }
    }, [canUse, t])

    useEffect(() => {
        if (!canUse) {
            setInitialized(true)
            return
        }
        setInitialized(false)
    }, [canUse])

    const loadMore = useCallback(async () => {
        if (!canUse || loading || !hasMore) return
        const nextPage = page + 1
        setLoading(true)
        setError('')
        try {
            const json = await fetchUserLists()
            const results = Array.isArray(json?.results) ? json.results : []
            setLists((prev) => uniqById([...(prev || []), ...(results || [])]))
            setPage(nextPage)
            setHasMore((json?.page || nextPage) < (json?.total_pages || nextPage))
        } catch (e) {
            setError(e?.message || tr("Error cargando más listas"))
        } finally {
            setLoading(false)
        }
    }, [canUse, loading, hasMore, page, t])

    useEffect(() => {
        refresh()
    }, [refresh])

    return {
        canUse,
        lists,
        shared,
        invitations,
        loading,
        initialized,
        error,
        refresh,
        loadMore,
        hasMore,

        async create({ name, description }) {
            if (!canUse) throw new Error(t("Login requerido"))
            await createUserList({ name, description })
            await refresh()
        },

        async del(listId) {
            if (!canUse) throw new Error(t("Login requerido"))
            await deleteUserList({ listId })
            await refresh()
        }
    }
}
