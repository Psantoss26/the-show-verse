'use client'

import { useState } from 'react'
import { Users } from 'lucide-react'
import SectionSheet, { SectionSheetEmpty } from '@/components/details/sectionSheet/SectionSheet'
import { PersonRow } from '@/components/details/sectionSheet/SectionSheetRows'
import { activeLocale } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

const plural = (count, one, many) => `${Number(count).toLocaleString(activeLocale())} ${count === 1 ? one : many}`

const matches = (query, ...values) => {
    if (!query) return true
    const needle = query.toLocaleLowerCase(activeLocale())
    return values.some((value) => String(value || '').toLocaleLowerCase(activeLocale()).includes(needle))
}

/**
 * Reparto destacado de una colección en la vista lateral de las secciones de
 * la ficha (details/sectionSheet): lista de arriba abajo con buscador. Cada
 * fila dice en cuántas películas de la saga sale; el `title` las detalla.
 */
export default function CollectionCastModal({ open, onClose, cast, collectionName }) {
    const { t } = useLanguage();
    const [query, setQuery] = useState('')
    const items = Array.isArray(cast) ? cast : []
    const filtered = items.filter((actor) => matches(
        query,
        actor.name,
        actor.character,
        ...(actor.appearances || []).flatMap((item) => [item.title, item.character]),
    ))

    const close = () => {
        setQuery('')
        onClose?.()
    }

    return (
        <SectionSheet
            open={open}
            onClose={close}
            title={t("Reparto destacado")}
            icon={Users}
            subtitle={[collectionName || t("Colección"), plural(items.length, t("persona"), t("personas"))].join(' · ')}
            search={items.length ? { value: query, onChange: setQuery, placeholder: t("Buscar nombre, personaje o película…") } : null}
        >
            {filtered.length ? (
                <ul className="space-y-2">
                    {filtered.map((actor) => {
                        const appearances = actor.appearances || []
                        return (
                            <li key={actor.id}>
                                <PersonRow
                                    person={actor}
                                    role={actor.character}
                                    badge={appearances.length ? plural(appearances.length, t("película"), t("películas")) : null}
                                    title={appearances
                                        .map((item) => `${item.title}${item.year ? ` (${item.year})` : ''}${item.character ? ` — ${item.character}` : ''}`)
                                        .join('\n')}
                                    onNavigate={close}
                                />
                            </li>
                        )
                    })}
                </ul>
            ) : (
                <SectionSheetEmpty>
                    {query ? t("Nadie coincide con la búsqueda.") : t("No hay reparto disponible para esta colección.")}
                </SectionSheetEmpty>
            )}
        </SectionSheet>
    )
}
