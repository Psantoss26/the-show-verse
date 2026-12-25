'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Check, Loader2, LogOut, Search, UserPlus, X } from 'lucide-react'

import Avatar from '@/components/ui/Avatar'
import ListActionModal, { MODAL_LABEL_CLASS, ModalButton } from '@/components/lists/ListActionModal'
import { useServerOnline } from '@/context/ServerStatusContext'
import { fetchListCandidates, inviteListCollaborator, removeListCollaborator } from '@/lib/api/backendLists'
import { addedCountLabel, collaborationActionLabel, personName, splitCollaborators } from '@/lib/lists/collaboration'
import { tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

const AVATAR_CLASS = 'flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-zinc-700 font-bold uppercase text-white'

function PersonAvatar({ person, className = 'h-10 w-10 text-sm' }) {
  useLanguage();
    return (
        <span className={`${AVATAR_CLASS} ${className}`}>
            <Avatar src={person?.avatarUrl} name={personName(person)} alt="" />
        </span>
    )
}

function PersonRow({ person, detail, children = null }) {
  useLanguage();
    return (
        <li className="flex items-center gap-3 rounded-2xl bg-white/[0.04] p-3">
            <PersonAvatar person={person} />
            <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-white">{personName(person)}</p>
                <p className="truncate text-xs text-zinc-400">{detail}</p>
            </div>
            {children}
        </li>
    )
}

/** Invitaciones sin responder, sobre Mis listas: cada una abre su lista, donde se acepta o rechaza. */
export function ListInvitations({ invitations }) {
    const { t } = useLanguage();
    if (!invitations?.length) return null
    return (
        <section aria-label={t("Invitaciones a listas")} className="mb-6">
            <h2 className="mb-2 text-sm font-bold text-zinc-300">{t("Invitaciones a listas")}</h2>
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {invitations.map((list) => (
                    <li key={list.id}>
                        <Link
                            href={`/lists/${encodeURIComponent(list.id)}`}
                            className="flex items-center gap-3 rounded-2xl bg-white/[0.06] p-3 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
                        >
                            <PersonAvatar person={list.owner} />
                            <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-bold text-white">{list.name}</span>
                                <span className="block truncate text-xs text-zinc-400">{personName(list.owner)} {t("te invita a colaborar")}</span>
                            </span>
                            <span className="shrink-0 text-xs font-bold text-purple-300">{t("Ver")}</span>
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    )
}

function InviteSearch({ listId, onInvited }) {
    const { t } = useLanguage();
    const [query, setQuery] = useState('')
    const [candidates, setCandidates] = useState(null)
    const [busyId, setBusyId] = useState(null)
    const [error, setError] = useState('')

    useEffect(() => {
        const controller = new AbortController()
        const timer = setTimeout(async () => {
            try {
                const users = await fetchListCandidates({ listId, query: query.trim(), signal: controller.signal })
                if (controller.signal.aborted) return
                setCandidates(users)
                setError('')
            } catch (e) {
                if (controller.signal.aborted) return
                setCandidates([])
                setError(e?.message || tr("No se han podido cargar tus seguidores"))
            }
        }, query.trim() ? 250 : 0)
        return () => {
            clearTimeout(timer)
            controller.abort()
        }
    }, [listId, query])

    const invite = async (person) => {
        setBusyId(person.id)
        setError('')
        try {
            const collaborator = await inviteListCollaborator({ listId, userId: person.id })
            setCandidates((prev) => (prev || []).filter((item) => item.id !== person.id))
            onInvited(collaborator || { ...person, status: 'pending' })
        } catch (e) {
            setError(e?.message || t("No se ha podido enviar la invitación"))
        } finally {
            setBusyId(null)
        }
    }

    return (
        <section className="space-y-3">
            <h3 className={MODAL_LABEL_CLASS}>{t("Invitar a un seguidor")}</h3>
            <div className="relative">
                <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    maxLength={50}
                    aria-label={t("Buscar entre tus seguidores")}
                    placeholder={t("Buscar entre tus seguidores")}
                    className="h-11 w-full rounded-xl bg-white/10 pl-9 pr-3 text-sm text-white placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-yellow-500/50"
                />
            </div>
            {error ? <p role="alert" className="text-sm text-red-300">{t(error)}</p> : null}
            {candidates === null ? (
                <Loader2 className="mx-auto h-5 w-5 animate-spin text-zinc-400" aria-label={t("Cargando seguidores")} />
            ) : candidates.length ? (
                <ul className="space-y-2">
                    {candidates.map((person) => (
                        <PersonRow key={person.id} person={person} detail={`@${person.username}${person.isMutual ? (" " + t("· Amigos")) : ''}`}>
                            <ModalButton
                                icon={UserPlus}
                                loading={busyId === person.id}
                                disabled={busyId !== null}
                                onClick={() => invite(person)}
                                aria-label={t("Invitar a {value}", { value: personName(person) })}
                            >
                                {t("Invitar")}
                            </ModalButton>
                        </PersonRow>
                    ))}
                </ul>
            ) : !error ? (
                <p className="text-sm text-zinc-400">
                    {query.trim() ? t("Ningún seguidor coincide con la búsqueda.") : t("No tienes más seguidores a los que invitar.")}
                </p>
            ) : null}
        </section>
    )
}

function PeopleSection({ title, children }) {
    return (
        <section className="space-y-3">
            <h3 className={MODAL_LABEL_CLASS}>{title}</h3>
            <ul className="space-y-2">{children}</ul>
        </section>
    )
}

/**
 * Todo lo de la colaboración, tras su botón de acción. El dueño invita y
 * retira; un colaborador ve quién participa y puede salir; quien está invitado
 * acepta o rechaza. `onLeave` sirve para salir y para rechazar.
 */
export function ListCollaboratorsModal({ open, onClose, list, items, listId, accountId, onChange, onAccept, onLeave, busy = false, membershipError = '' }) {
    const { t } = useLanguage();
    const online = useServerOnline()
    const [busyId, setBusyId] = useState(null)
    const [confirmLeave, setConfirmLeave] = useState(false)
    const [removeError, setRemoveError] = useState('')
    const isOwner = list?.role === 'owner'
    const isInvited = list?.role === 'invited'
    const people = list?.collaborators || []
    const { accepted, pending } = splitCollaborators(people)
    const error = membershipError || removeError

    useEffect(() => {
        if (!open) return
        setConfirmLeave(false)
        setRemoveError('')
    }, [open])

    const remove = async (person) => {
        setBusyId(person.id)
        setRemoveError('')
        try {
            await removeListCollaborator({ listId, userId: person.id })
            onChange((prev) => prev.filter((item) => item.id !== person.id))
        } catch (e) {
            setRemoveError(e?.message || t("No se ha podido retirar a esta persona"))
        } finally {
            setBusyId(null)
        }
    }

    const removeButton = (person, label, ariaLabel) => (isOwner ? (
        <ModalButton
            icon={X}
            loading={busyId === person.id}
            disabled={busyId !== null || !online}
            onClick={() => remove(person)}
            aria-label={ariaLabel}
        >
            {label}
        </ModalButton>
    ) : null)

    const detailOf = (person, role) => [
        person.id === accountId ? t("Tú") : null,
        role,
        addedCountLabel(items, person.id),
    ].filter(Boolean).join(' · ')

    let footer = null
    if (isInvited) {
        footer = (
            <>
                <ModalButton onClick={onLeave} disabled={busy || !online}>{t("Rechazar")}</ModalButton>
                <ModalButton tone="primary" icon={Check} loading={busy} onClick={onAccept} disabled={busy || !online}>{t("Aceptar")}</ModalButton>
            </>
        )
    } else if (!isOwner) {
        footer = confirmLeave ? (
            <>
                <ModalButton onClick={() => setConfirmLeave(false)} disabled={busy}>{t("Cancelar")}</ModalButton>
                <ModalButton tone="danger" icon={LogOut} loading={busy} disabled={busy || !online} onClick={onLeave}>{t("Salir de la lista")}</ModalButton>
            </>
        ) : (
            <ModalButton icon={LogOut} onClick={() => setConfirmLeave(true)}>{t("Salir de la lista")}</ModalButton>
        )
    }

    return (
        <ListActionModal
            open={open}
            onClose={onClose}
            title={confirmLeave ? t("¿Salir de la lista?") : collaborationActionLabel(list) || t("Colaboradores")}
            subtitle={list?.name}
            busy={busy}
            footer={footer}
        >
            <div className="space-y-6">
                {error ? <p role="alert" className="text-sm text-red-300">{t(error)}</p> : null}
                {confirmLeave ? (
                    <p className="text-sm leading-6 text-zinc-300">{t("Dejarás de poder añadir títulos. Los que ya añadiste se quedan en la lista.")}</p>
                ) : isInvited ? (
                    <>
                        <ul><PersonRow person={list.owner} detail={t("Te invita a colaborar")} /></ul>
                        <p className="text-sm leading-6 text-zinc-300">{t("Si aceptas, podrás añadir títulos y quitar los que añadas.")}</p>
                    </>
                ) : (
                    <>
                        <PeopleSection title={t("Participantes")}>
                            {list?.owner ? <PersonRow person={list.owner} detail={detailOf(list.owner, t("Dueño"))} /> : null}
                            {accepted.map((person) => (
                                <PersonRow key={person.id} person={person} detail={detailOf(person, t("Colabora"))}>
                                    {removeButton(person, t("Quitar"), t("Quitar a {value}", { value: personName(person) }))}
                                </PersonRow>
                            ))}
                        </PeopleSection>
                        {pending.length ? (
                            <PeopleSection title={t("Invitaciones pendientes")}>
                                {pending.map((person) => (
                                    <PersonRow key={person.id} person={person} detail={t("Sin responder")}>
                                        {removeButton(person, t("Cancelar"), t("Cancelar la invitación de {value}", { value: personName(person) }))}
                                    </PersonRow>
                                ))}
                            </PeopleSection>
                        ) : null}
                        {isOwner ? (
                            // Al cambiar los participantes se vuelve a pedir: quien se
                            // retira vuelve a poder ser invitado.
                            <InviteSearch
                                key={people.length}
                                listId={listId}
                                onInvited={(person) => onChange((prev) => [...prev.filter((item) => item.id !== person.id), person])}
                            />
                        ) : null}
                    </>
                )}
            </div>
        </ListActionModal>
    )
}
