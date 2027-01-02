'use client'

// Me gusta de UN actor/persona de TMDb (ficha de actor). Ver useTmdbLike.

import useTmdbLike from '@/hooks/useTmdbLike'

export default function useActorLike(personId) {
    return useTmdbLike('actors', personId)
}
