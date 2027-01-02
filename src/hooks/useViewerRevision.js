'use client'

// Sube cuando CAMBIA el visitante (iniciar o cerrar sesión con la página
// abierta): lo leído era de otra cuenta y hay que volver a pedirlo. Que la
// sesión termine de restaurarse no cuenta; la petición ya iba con sus cookies.

import { useState } from 'react'

import { useAuth } from '@/context/AuthContext'

export default function useViewerRevision() {
    const { user = null, hydrated = true } = useAuth()
    const viewer = hydrated ? String(user?.id ?? user?.username ?? 'anon') : null
    const [known, setKnown] = useState({ viewer, revision: 0 })
    if (viewer !== null && viewer !== known.viewer) {
        const next = { viewer, revision: known.viewer === null ? known.revision : known.revision + 1 }
        setKnown(next)
        return next.revision
    }
    return known.revision
}
