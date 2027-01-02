import type { IAchievementDefinition, IAchievementUnlocked } from "./achievement.js"
import type { IMatch } from "./match.js"
import type { TotmJokeKey, TotmResult } from "../totm.js"
import type { LinkRequestKind, PlayerPosition } from "../constants.js"
import type { LevelKey } from "../levels.js"
import type { EndedStreak, Streak } from "../streaks.js"
import type { TitleRaceKey } from "../titles.js"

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
/** `totm.new`: el once de un mes. `closedAt`, cuándo se publicó (ISO) */
export interface ITotmEvent extends TotmResult { closedAt: string }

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
 * `account.update` (api y worker → notifier): algo ha cambiado en el jugador vinculado de una cuenta, para
 * avisar al dueño. Nunca sale a las webs (lleva el userId).
 * - `linked` / `unlinked`: un admin ha vinculado o desvinculado la cuenta (o ha aprobado la solicitud);
 * - `linkRejected`: han rechazado tu solicitud de vínculo;
 * - `hidden` / `hideRejected`: han aprobado o rechazado que tu jugador no salga en las webs;
 * - `photo`: te han cambiado la foto del jugador;
 * - `level` (worker): ha subido de nivel de CasePuntos, con `level` y `points`;
 * - `title` / `titleLost` / `titleWon` (worker): se ha llevado un título en juego del club, se lo han quitado
 *   (`rival`) o ha acabado el mes y es suyo para siempre, con `title`;
 * - `voteOpen` / `voteWon` (worker): se puede votar al jugador del mes, o lo has ganado tú (`votes`), con `month`.
 *   Son de todos los clubes, así que salen en la campana de cualquiera.
 */
export type AccountEventKind = "linked" | "unlinked" | "linkRejected" | "hidden" | "hideRejected" | "photo" | "level" | "firstSteps" | "title" | "titleLost" | "titleWon" | "voteOpen" | "voteWon"
/** De qué título va un aviso */
export interface IAccountEventTitle {
    race: TitleRaceKey
    /** YYYY-MM o la temporada (SEASON.key) */
    period: string
    /** «Pichichi de diciembre · City» */
    name: string
    /** los goles, asistencias… de quien lo tiene ahora */
    value: number
}
export interface IAccountEventPayload {
    kind: AccountEventKind
    userId: string
    playerId: string
    playerName: string
    /** solo en `level`: el nivel al que llega y sus CasePuntos */
    level?: LevelKey
    points?: number
    /** solo en `title`, `titleLost` y `titleWon` */
    title?: IAccountEventTitle
    /** solo en `titleLost`: quién se lo ha quitado */
    rival?: string
    /** solo en `voteOpen` y `voteWon`: el mes, YYYY-MM */
    month?: string
    /** solo en `voteWon` */
    votes?: number
    /** ISO */
    at: string
}

/**
 * api → notifier (`account.link.request`): alguien pide vincular su cuenta a un jugador, u ocultarlo. El notifier avisa a
 * los admins (los sabe el auth). Nunca sale a las webs: lleva el userId de quien lo pide.
 */
export interface ILinkRequestEvent {
    /** sin él, de vincular */
    kind?: LinkRequestKind
    /** quién lo pide */
    userId: string
    userName: string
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

/**
 * worker → notifier (`player.match`): un jugador **vinculado a una cuenta** ha jugado un partido que le
 * cuenta (no nulo, con los minutos mínimos), con sus rachas después de ese partido. Solo de partidos
 * recientes (como `match.new`). Nunca sale a las webs: lleva el userId.
 */
export interface IPlayerMatchEvent {
    userId: string
    playerId: string
    playerName: string
    match: Pick<IMatchAnnouncement, "matchId" | "timestamp" | "matchType" | "result" | "us" | "them">
    goals: number
    assists: number
    rating: number
    mvp: boolean
    /** en marcha (incluyen este partido) y las que este partido ha cortado */
    streaks: { active: Streak[]; ended: EndedStreak[] }
}

/**
 * worker → notifier (`team.streak`): rachas del equipo (victorias y sin perder) tras un partido
 * reciente, si hay alguna en marcha o cortada. `userIds`: las cuentas vinculadas a jugadores del club.
 */
export interface ITeamStreakEvent {
    matchId: number
    timestamp: number
    userIds: string[]
    active: Streak[]
    ended: EndedStreak[]
}

/** worker → notifier (`totm.player`): un jugador vinculado sale en el once del mes del derbi o se lleva un premio de la cara B */
export interface ITotmPlayerEvent {
    userId: string
    playerId: string
    playerName: string
    /** YYYY-MM */
    period: string
    /** sin él, en la cara B */
    position?: PlayerPosition
    /** nota media en ese puesto; en la cara B, en los derbis del mes */
    rating: number
    /** el mejor del once */
    star: boolean
    /** el premio de la cara B, si es lo que se lleva */
    joke?: TotmJokeKey
}
