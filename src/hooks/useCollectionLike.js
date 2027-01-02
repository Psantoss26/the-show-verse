'use client'

// Me gusta de UNA colección de TMDb (ficha de colección). Ver useTmdbLike.

import useTmdbLike from '@/hooks/useTmdbLike'
import { mergeCollectionLikes } from '@/lib/lists/collectionLikesCache'

// El índice de /lists lo reutiliza al volver (orden por likes).
const rememberLikes = (id, { likes }) => mergeCollectionLikes({ [id]: likes })

export default function useCollectionLike(collectionId) {
    return useTmdbLike('collections', collectionId, rememberLikes)
}
