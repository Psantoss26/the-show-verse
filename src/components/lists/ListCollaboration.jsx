'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Check, Loader2, LogOut, Search, UserPlus, UsersRound, X } from 'lucide-react'

import Avatar from '@/components/ui/Avatar'
import ListActionModal, { MODAL_LABEL_CLASS, ModalButton } from '@/components/lists/ListActionModal'
import { useServerOnline } from '@/context/ServerStatusContext'
import { fetchListCandidates, inviteListCollaborator, removeListCollaborator } from '@/lib/api/backendLists'
import { collaborationSummary, personName } from '@/lib/lists/collaboration'

const AVATAR_CLASS = 'flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-zinc-700 font-bold uppercase text-white'

function PersonAvatar({ person, className = 'h-10 w-10 text-sm' }) {
    return (
        <span className={`${AVATAR_CLASS} ${className}`}>
            <Avatar src={person?.avatarUrl} name={personName(person)} alt="" />
        </span>
    )
}

function PersonRow({ person, detail, children = null }) {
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

/** Quién añadió un título: avatar en la esquina de su tarjeta. */
export function AddedByBadge({ person }) {
    if (!person) return null
    const label = `Añadido por ${personName(person)}`
    return (
        <span
            role="img"
            aria-label={label}
            title={label}
            className="absolute bottom-2 left-2 z-20 rounded-full ring-2 ring-black/60"
        >
            <PersonAvatar person={person} className="h-7 w-7 text-[11px]" />
        </span>
    )
}

/** Invitaciones sin responder, sobre Mis listas: cada una abre su lista, donde se acepta o rechaza. */
export function ListInvitations({ invitations }) {
    if (!invitations?.length) return null
    return (
        <section aria-label="Invitaciones a listas" className="mb-6">
            <h2 className="mb-2 text-sm font-bold text-zinc-300">Invitaciones a listas</h2>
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
                                <span className="block truncate text-xs text-zinc-400">{personName(list.owner)} te invita a colaborar</span>
                            </span>
                            <span className="shrink-0 text-xs font-bold text-purple-300">Ver</span>
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    )
}

/**
 * Franja sobre los títulos: la invitación pendiente de quien mira o, si ya
 * participa, con quién comparte la lista.
 */
export function ListCollaborationBanner({ list, busy, onAccept, onReject, onOpen }) {
    const online = useServerOnline()
    const surface = 'mb-6 flex flex-wrap items-center gap-3 rounded-2xl bg-black/[0.08] bg-gradient-to-br from-white/10 via-transparent to-black/15 p-4 backdrop-blur-[28px]'

    if (list?.role === 'invited') {
        return (
            <section aria-label="Invitación a colaborar" className={surface}>
                <PersonAvatar person={list.owner} />
                <div className="min-w-0 flex-1 basis-52">
                    <p className="text-sm font-bold text-white">{personName(list.owner)} te invita a colaborar</p>
                    <p className="text-xs text-zinc-400">Podrás añadir títulos y quitar los que añadas.</p>
                </div>
                <div className="flex gap-2">
                    <ModalButton onClick={onReject} disabled={busy || !online}>Rechazar</ModalButton>
                    <ModalButton tone="primary" icon={Check} loading={busy} onClick={onAccept} disabled={busy || !online}>Aceptar</ModalButton>
                </div>
            </section>
        )
    }

    const summary = collaborationSummary(list)
    if (!summary) return null
    const accepted = (list.collaborators || []).filter((person) => person.status === 'accepted')
    const people = [list.owner, ...accepted].filter(Boolean)
    const isOwner = list.role === 'owner'
    return (
        <section aria-label="Lista colaborativa" className={surface}>
            <div className="flex -space-x-2" aria-hidden="true">
                {people.slice(0, 4).map((person) => (
                    <PersonAvatar key={person.id} person={person} className="h-9 w-9 text-xs ring-2 ring-black/60" />
                ))}
            </div>
            <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-white">{summary}</p>
                <p className="text-xs text-zinc-400">Lista colaborativa</p>
            </div>
            <ModalButton icon={isOwner ? UserPlus : UsersRound} onClick={onOpen}>
                {isOwner ? 'Invitar' : 'Participantes'}
            </ModalButton>
        </section>
    )
}

function InviteSearch({ listId, onInvited }) {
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
                setError(e?.message || 'No se han podido cargar tus seguidores')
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
            setError(e?.message || 'No se ha podido enviar la invitación')
        } finally {
            setBusyId(null)
        }
    }

    return (
        <section className="space-y-3">
            <h3 className={MODAL_LABEL_CLASS}>Invitar a un seguidor</h3>
            <div className="relative">
                <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    maxLength={50}
                    aria-label="Buscar entre tus seguidores"
                    placeholder="Buscar entre tus seguidores"
                    className="h-11 w-full rounded-xl bg-white/10 pl-9 pr-3 text-sm text-white placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-yellow-500/50"
                />
            </div>
            {error ? <p role="alert" className="text-sm text-red-300">{error}</p> : null}
            {candidates === null ? (
                <Loader2 className="mx-auto h-5 w-5 animate-spin text-zinc-400" aria-label="Cargando seguidores" />
            ) : candidates.length ? (
                <ul className="space-y-2">
                    {candidates.map((person) => (
                        <PersonRow key={person.id} person={person} detail={`@${person.username}${person.isMutual ? ' · Amigos' : ''}`}>
                            <ModalButton
                                icon={UserPlus}
                                loading={busyId === person.id}
                                disabled={busyId !== null}
                                onClick={() => invite(person)}
                                aria-label={`Invitar a ${personName(person)}`}
                            >
                                Invitar
                            </ModalButton>
                        </PersonRow>
                    ))}
                </ul>
            ) : !error ? (
                <p className="text-sm text-zinc-400">
                    {query.trim() ? 'Ningún seguidor coincide con la búsqueda.' : 'No tienes más seguidores a los que invitar.'}
                </p>
            ) : null}
        </section>
    )
}

/**
 * Participantes de la lista. El dueño invita y retira; un colaborador solo los
 * ve y puede salir (`onLeave`).
 */
export function ListCollaboratorsModal({ open, onClose, list, listId, accountId, onChange, onLeave, leaving = false }) {
    const [busyId, setBusyId] = useState(null)
    const [confirmLeave, setConfirmLeave] = useState(false)
    const [error, setError] = useState('')
    const isOwner = list?.role === 'owner'
    const people = list?.collaborators || []

    useEffect(() => {
        if (!open) return
        setConfirmLeave(false)
        setError('')
    }, [open])

    const remove = async (person) => {
        setBusyId(person.id)
        setError('')
        try {
            await removeListCollaborator({ listId, userId: person.id })
            onChange((prev) => prev.filter((item) => item.id !== person.id))
        } catch (e) {
            setError(e?.message || 'No se ha podido retirar a esta persona')
        } finally {
            setBusyId(null)
        }
    }

    const detailOf = (person) => {
        if (person.status === 'pending') return 'Invitación pendiente'
        return person.id === accountId ? 'Tú · Colabora' : 'Colabora'
    }

    return (
        <ListActionModal
            open={open}
            onClose={onClose}
            title={confirmLeave ? '¿Salir de la lista?' : 'Participantes'}
            subtitle={list?.name}
            busy={leaving}
            footer={isOwner ? null : confirmLeave ? (
                <>
                    <ModalButton onClick={() => setConfirmLeave(false)} disabled={leaving}>Cancelar</ModalButton>
                    <ModalButton tone="danger" icon={LogOut} loading={leaving} disabled={leaving} onClick={onLeave}>Salir de la lista</ModalButton>
                </>
            ) : (
                <ModalButton icon={LogOut} onClick={() => setConfirmLeave(true)}>Salir de la lista</ModalButton>
            )}
        >
            {confirmLeave ? (
                <p className="text-sm leading-6 text-zinc-300">Dejarás de poder añadir títulos. Los que ya añadiste se quedan en la lista.</p>
            ) : (
                <div className="space-y-6">
                    {error ? <p role="alert" className="text-sm text-red-300">{error}</p> : null}
                    <ul className="space-y-2">
                        {list?.owner ? <PersonRow person={list.owner} detail={isOwner ? 'Tú · Dueño' : 'Dueño'} /> : null}
                        {people.map((person) => (
                            <PersonRow key={person.id} person={person} detail={detailOf(person)}>
                                {isOwner ? (
                                    <ModalButton
                                        icon={X}
                                        loading={busyId === person.id}
                                        disabled={busyId !== null}
                                        onClick={() => remove(person)}
                                        aria-label={person.status === 'pending'
                                            ? `Cancelar la invitación de ${personName(person)}`
                                            : `Quitar a ${personName(person)}`}
                                    >
                                        {person.status === 'pending' ? 'Cancelar' : 'Quitar'}
                                    </ModalButton>
                                ) : null}
                            </PersonRow>
                        ))}
                    </ul>
                    {isOwner ? (
                        // Al cambiar los participantes se vuelve a pedir: quien se
                        // retira vuelve a poder ser invitado.
                        <InviteSearch
                            key={people.length}
                            listId={listId}
                            onInvited={(person) => onChange((prev) => [...prev.filter((item) => item.id !== person.id), person])}
                        />
                    ) : null}
                </div>
            )}
        </ListActionModal>
    )
}
