import type { LinkRequestKind, LinkRequestStatus } from "../constants.js"
import type { IClubMember } from "./member.js"

/**
 * Solicitud de un usuario para vincular su cuenta a un jugador del club.
 * La crea el propio usuario desde "Mi cuenta" y la aprueba/rechaza un admin
 * desde el panel (aprobarla equivale a `PATCH /admin/members/:playerId { userId }`).
 * Con `kind: "hide"`, la de ocultar en las webs el jugador que ya tiene vinculado.
 */
export interface ILinkRequest {
    id: string
    /** las de antes de poder ocultarse no lo llevan: son de vincular */
    kind?: LinkRequestKind
    userId: string
    /** snapshot del usuario para mostrar en el panel sin ir al auth */
    userName: string
    userImage?: string | null
    playerId: string
    playerName: string
    status: LinkRequestStatus
    createdAt: Date | string
    resolvedAt?: Date | string | null
    /** id del admin que la resolvió */
    resolvedBy?: string | null
}

/** `GET|PUT /members/me/visibility`: si mi jugador está oculto, y la solicitud pendiente de ocultarlo */
export interface IMyVisibility {
    hidden: boolean
    request: ILinkRequest | null
}

/** Un jugador oculto, para el panel (`GET /admin/hidden-players`) */
export interface IHiddenPlayer {
    playerId: string
    playerName: string
    hiddenAt: Date | string
    /** sus datos en este club sin ocultar; null si no juega en él (un rival, o es del otro club) */
    member: IClubMember | null
}

/** Alguien visto en los partidos del club, también los rivales (`GET /admin/players/search`) */
export interface IFoundPlayer {
    playerId: string
    playerName: string
    games: number
    hidden: boolean
}
