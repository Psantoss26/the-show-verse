'use client'

// CUÁNDO ENTRA LA FILA DE BOTONES de los detalles de una lista o colección
// (móvil). Como en la ficha, entran todos a la vez: esperan a que la página
// sepa qué botones lleva la fila (`pending`: permisos, reparto, me gusta) y a
// que «Tu progreso» tenga su %, que lo avisa por este contexto.

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

// Tope desde que la portada está lista: con la red lenta o caída los botones
// salen con lo que haya en vez de dejar su hueco vacío.
export const LIST_ACTIONS_WAIT_CAP_MS = 1500

export const ListActionsPendingContext = createContext(null)

/** Desde un botón de la fila: avisa de que aún está calculando lo suyo. */
export function useReportListActionPending(pending) {
    const report = useContext(ListActionsPendingContext)
    useIsoLayoutEffect(() => {
        if (!report) return undefined
        report(pending)
        return () => report(false)
    }, [report, pending])
}

/**
 * `ready`: la fila ya puede entrar. Una vez lista no vuelve atrás (cargar más
 * títulos recalcula el progreso y la fila no debe esconderse otra vez).
 */
export function useListActionsReady({ pending, coverReady }) {
    const childPendingRef = useRef(false)
    const [childPending, setChildPending] = useState(false)
    const [ready, setReady] = useState(false)
    const report = useCallback((value) => {
        childPendingRef.current = Boolean(value)
        setChildPending(Boolean(value))
    }, [])

    // Los efectos de los botones corren antes que este: el ref ya trae su aviso
    // aunque el estado aún no se haya vuelto a pintar.
    useIsoLayoutEffect(() => {
        if (!ready && coverReady && !pending && !childPendingRef.current) setReady(true)
    }, [ready, coverReady, pending, childPending])

    useEffect(() => {
        if (ready || !coverReady) return undefined
        const timer = window.setTimeout(() => setReady(true), LIST_ACTIONS_WAIT_CAP_MS)
        return () => window.clearTimeout(timer)
    }, [ready, coverReady])

    return { ready: ready && coverReady, report }
}
