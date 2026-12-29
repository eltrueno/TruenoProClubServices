import type { LevelKey } from "../levels.js"
import type { FirstStepKey } from "../firstSteps.js"
import type { ISavedStyle } from "../playerStyle.js"

/** Desde cuándo es sub la cuenta. Lo lleva el worker con lo que dice el auth; de aquí salen los meses (subMonths) */
export interface ISubSpan {
    /** la cuenta a la que se refiere: si el jugador cambia de cuenta, no se hereda */
    userId: string
    /** inicio de la etapa actual; null si ahora no lo es */
    since: Date | string | null
    /** días de etapas anteriores */
    days: number
}

/**
 * Identidad global de un jugador de EA, común a todos los clubes (vive en la
 * base compartida, no en la de cada club). `playerId` es el personaId de EA,
 * el mismo juegue donde juegue, así que lo que es de la persona va aquí:
 * - la cuenta vinculada (una cuenta = un jugador, en todos los clubes)
 * - la foto por defecto (cada club puede taparla con la suya, ver IClubMember)
 */
export interface IPlayerIdentity {
    playerId: string
    /** id del user de Better Auth vinculado */
    userId: string | null
    /** foto por defecto del jugador */
    imageUrl: string | null
    /** marco, fondo y título, y la cuenta que los eligió: si el jugador cambia de cuenta, no se heredan */
    style?: (ISavedStyle & { userId: string }) | null
    /** primeros pasos hechos (firstSteps.ts), y la cuenta que los hizo */
    steps?: { userId: string; done: FirstStepKey[] } | null
    /** el nivel más alto del que ya se ha avisado a su cuenta (lo lleva el worker); el nivel real sale de sus CasePuntos */
    notifiedLevel?: LevelKey | null
    /** si es sub del canal y desde cuándo */
    sub?: ISubSpan | null
    /** no quiere salir en las webs (hiddenPlayers.ts). `by`: el admin que lo aprobó; `name`: para reconocerlo en el panel */
    hidden?: { at: Date | string; by: string | null; name: string } | null
    createdAt?: Date | string
    updatedAt?: Date | string
}
