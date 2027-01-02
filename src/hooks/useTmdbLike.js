'use client'

// Me gusta de UNA persona o colección de TMDb: recuento público y si el
// visitante ya se lo dio. `ready` solo es cierto con la respuesta del servidor
// para ese id y ese visitante; si falla se reintenta, como el estado de la
// ficha (antes se daba por leído y quedaba un corazón vacío con 0 me gusta).

import { useCallback, useEffect, useState } from 'react'

import useViewerRevision from '@/hooks/useViewerRevision'
import { httpError, loadWithRetry } from '@/lib/ui/viewerActionState'

/** `kind`: «actors» o «collections». `onValue(id, like)`: cada valor confirmado (estable). */
export default function useTmdbLike(kind, rawId, onValue = null) {
    const id = Number(rawId)
    const key = `${id}:${useViewerRevision()}`
    const [state, setState] = useState({ key: null, id: null, likes: 0, liked: false })

    const store = useCallback((entry) => {
        const like = { likes: Number(entry?.likes) || 0, liked: Boolean(entry?.liked) }
        onValue?.(id, like)
        setState({ key, id, ...like })
    }, [id, key, onValue])

    useEffect(() => {
        if (!Number.isInteger(id) || id <= 0) return undefined
        const controller = new AbortController()
        const { signal } = controller
        loadWithRetry(async () => {
            const res = await fetch(`/api/community/${kind}/likes?ids=${id}`, { signal, cache: 'no-store' })
            if (!res.ok) throw httpError(res.status)
            const entry = (await res.json())?.likes?.[id]
            if (!entry) throw new Error('likes')
            return entry
        }, { signal }).then(store, () => {})
        return () => controller.abort()
    }, [id, kind, store])

    const ready = state.key === key
    // Otra cuenta: el recuento sigue valiendo, el corazón no. Otro id: nada.
    return {
        ready,
        likes: state.id === id ? state.likes : 0,
        liked: ready && state.liked,
        // Lo que confirma el botón tras dar o quitar el me gusta.
        update: store,
    }
}
