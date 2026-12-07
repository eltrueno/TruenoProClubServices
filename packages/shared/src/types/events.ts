import type { IAchievementDefinition, IAchievementUnlocked } from "./achievement.js"
import type { IMatch } from "./match.js"
import type { ITOTW } from "./totw.js"

/** Payloads publicados por el worker en RabbitMQ y consumidos por el bot */
export interface IAchievementEventPayload extends IAchievementUnlocked, Omit<IAchievementDefinition, "_id"> {
    /** cuenta vinculada al jugador (para el push al dueño; el notifier no la reenvía a las webs) */
    userId?: string | null
}
export type IMilestoneEventPayload = IAchievementEventPayload
export type IMatchEventPayload = IMatch

/** Un momento del partido para el bot (lo calcula el worker al guardar el partido) */
export type MatchMomentKind = "debut" | "games" | "firstGoal" | "hatTrick" | "winStreak" | "loseStreak" | "unbeaten"
export interface IMatchMoment {
    kind: MatchMomentKind
    playerId?: string
    playerName?: string
    /** el número: partidos, goles, partidos de racha… */
    value?: number
}

/**
 * `match.new`: un partido nuevo, ya resumido para anunciarlo (el bot no lee la base). Solo los que
 * cuentan (no nulos) y recientes: tras días sin sincronizar no se anuncia el atasco entero.
 */
export interface IMatchAnnouncement {
    matchId: number
    timestamp: number
    matchType: IMatch["matchType"]
    result: IMatch["result"]
    /** contra el otro club de la comunidad */
    isDerby: boolean
    winnerByPen: boolean
    winnerByDnf: boolean
    us: { name: string; goals: number; penalties?: number }
    them: { name: string; goals: number; penalties?: number }
    /**
     * los nuestros que jugaron. `counts`: jugó lo mínimo y le cuenta (para sus stats, rachas…). Los
     * avisos de un worker antiguo no lo traen: entonces se da por bueno
     */
    players: { playerId: string; playerName: string; goals: number; assists: number; rating: number; manOfTheMatch: boolean; counts?: boolean }[]
    moments: IMatchMoment[]
}
export type ITotwEventPayload = ITOTW

/**
 * Del api al worker (exchange `events`, routing key `STATS_RECALCULATE_ROUTING_KEY`): un admin ha
 * cambiado algo que afecta a las stats (p. ej. ha marcado un partido como nulo) y el worker tiene
 * que recalcular stats, logros y medias. Si llegan varios seguidos basta con un recálculo.
 */
export interface IStatsRecalculatePayload {
    /** ISO: el worker se salta los avisos anteriores a su último recálculo */
    requestedAt: string
    requestedBy: string | null
    reason: string
    matchId?: number
}

/**
 * `account.update` (api → notifier): algo ha cambiado en el jugador vinculado de una cuenta, para
 * avisar al dueño por push. Nunca sale a las webs (lleva el userId).
 * - `linked` / `unlinked`: un admin ha vinculado o desvinculado la cuenta (o ha aprobado la solicitud);
 * - `linkRejected`: han rechazado tu solicitud de vínculo;
 * - `photo`: te han cambiado la foto del jugador.
 */
export type AccountEventKind = "linked" | "unlinked" | "linkRejected" | "photo"
export interface IAccountEventPayload {
    kind: AccountEventKind
    userId: string
    playerId: string
    playerName: string
    /** ISO */
    at: string
}

/**
 * ingest → worker (`match.ingested`): hay partidos guardados sin procesar. Solo despierta al worker:
 * él procesa todos los pendientes (`processedAt: null`) por orden de fecha, así que da igual que el
 * aviso se pierda, se repita o llegue desordenado.
 */
export interface IMatchIngestedEvent {
    matchIds: number[]
    at: string
}
