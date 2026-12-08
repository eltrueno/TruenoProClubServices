import type { AchievementCategory, AchievementRarity, PlayerPosition } from "../constants.js"
import type { Streak } from "../streaks.js"
import type { AccountEventKind, IMatchAnnouncement } from "./events.js"

/**
 * Notificaciones de una cuenta (la campana de las webs y el push). Las guarda el notifier en la base
 * compartida (`notifications`) a partir de los eventos de cada club, según lo que la cuenta tenga
 * encendido (`INotifyPrefs`, en el auth). Ver docs/RABBITMQ.md › Notificaciones.
 */

/** De qué es una notificación: cada tipo se enciende o apaga por separado en la web y por push */
export type NotifyKind = "achievement" | "streak" | "teamStreak" | "match" | "totw" | "account"
export const NOTIFY_KINDS: readonly NotifyKind[] = ["achievement", "streak", "teamStreak", "match", "totw", "account"]

/** Dónde: la campana de las webs de los clubes o el push (móvil u ordenador) */
export type NotifyChannel = "web" | "push"
export const NOTIFY_CHANNELS: readonly NotifyChannel[] = ["web", "push"]

/** Lo que tiene encendido una cuenta, por sitio y tipo (accounts › Notificaciones) */
export type INotifyPrefs = Record<NotifyChannel, Record<NotifyKind, boolean>>

/** Sin nada guardado. Los partidos y las rachas del equipo, por push solo si se piden */
export const NOTIFY_PREFS_DEFAULTS: INotifyPrefs = {
    web: { achievement: true, streak: true, teamStreak: true, match: true, totw: true, account: true },
    push: { achievement: true, streak: true, teamStreak: false, match: false, totw: true, account: true },
}

type PartialPrefs = Partial<Record<NotifyChannel, Partial<Record<NotifyKind, unknown>> | null | undefined>>

/** Lo guardado (puede faltar algo o venir mal), con los valores por defecto donde no haya un sí o un no */
export function notifyPrefsOf(saved: PartialPrefs | null | undefined): INotifyPrefs {
    const pick = (channel: NotifyChannel) => Object.fromEntries(NOTIFY_KINDS.map((k) => {
        const v = saved?.[channel]?.[k]
        return [k, typeof v === "boolean" ? v : NOTIFY_PREFS_DEFAULTS[channel][k]]
    })) as Record<NotifyKind, boolean>
    return { web: pick("web"), push: pick("push") }
}

export const isNotifyKind = (v: unknown): v is NotifyKind => typeof v === "string" && (NOTIFY_KINDS as readonly string[]).includes(v)
export const isNotifyChannel = (v: unknown): v is NotifyChannel => v === "web" || v === "push"

/** `PATCH /api/notify/prefs` (sesión): un interruptor */
export interface INotifyPrefsPatch {
    channel: NotifyChannel
    kind: NotifyKind
    value: boolean
}

// ── Lo que lleva cada tipo ──

export interface INotificationAchievement {
    playerId: string
    playerName: string
    achievementId: string
    /** al dueño se le dice aunque sea oculto: es suyo */
    name: string
    rarity: AchievementRarity
    points: number
    /** el escalón, en los hitos */
    reached: number | null
    milestone: boolean
    category?: AchievementCategory
    icon?: string | null
}

/** Una racha tuya (`streak`, con `playerId`) o del equipo (`teamStreak`) */
export interface INotificationStreak {
    playerId: string | null
    streak: Streak
    /** cortada: timestamp (s) del partido que la cortó; en marcha, null */
    endedAt: number | null
}

/** Un partido en el que has jugado (y te cuenta) */
export interface INotificationMatch {
    matchId: number
    timestamp: number
    matchType: IMatchAnnouncement["matchType"]
    result: IMatchAnnouncement["result"]
    us: IMatchAnnouncement["us"]
    them: IMatchAnnouncement["them"]
    playerId: string
    playerName: string
    goals: number
    assists: number
    rating: number
    mvp: boolean
}

/** Sales en el equipo de la semana */
export interface INotificationTotw {
    playerId: string
    playerName: string
    weekIso: string
    weekNumber: number
    position: PlayerPosition
    avgRating: number
}

/** Algo de tu cuenta: vínculo con el jugador, solicitud rechazada, foto */
export interface INotificationAccount {
    event: AccountEventKind
    playerId: string
    playerName: string
}

export type NotificationBody =
    | { kind: "achievement"; data: INotificationAchievement }
    | { kind: "streak" | "teamStreak"; data: INotificationStreak }
    | { kind: "match"; data: INotificationMatch }
    | { kind: "totw"; data: INotificationTotw }
    | { kind: "account"; data: INotificationAccount }

/**
 * Una notificación. `group`: las de un mismo grupo (y club) se pisan, queda solo la última (la racha
 * de 7 pasa a 8, una racha cortada sustituye a la que estaba en marcha, el último partido…).
 */
export type INotification = NotificationBody & {
    id: string
    club: string
    group: string | null
    /** ISO */
    createdAt: string
    /** ISO; null: sin leer */
    readAt: string | null
}

/** Como mucho, sin leer por página (`GET /notifications`) */
export const NOTIFICATIONS_PAGE = 30
/** Leídas que se enseñan (el historial de la campana) */
export const NOTIFICATIONS_HISTORY = 10
/** Como mucho, ids por petición al marcar como leídas */
export const NOTIFICATIONS_MAX_IDS = 100
/** Se borran solas a los… (días) */
export const NOTIFICATIONS_TTL_DAYS = 90

/** `GET /notifications?club=&before=` (sesión, en el notifier) */
export interface INotificationList {
    /** sin leer, de la más nueva a la más vieja */
    items: INotification[]
    /** las últimas leídas (como mucho NOTIFICATIONS_HISTORY), de la más nueva a la más vieja */
    history: INotification[]
    /** cuántas sin leer (del club pedido o de todos) */
    unread: number
    /** hay más sin leer (pedirlas con `before` = createdAt de la última) */
    more: boolean
}

/** `POST /notifications/read`: unas (`ids`) o todas (`all`, de `club` o de todos) */
export interface INotificationReadRequest {
    ids?: string[]
    all?: boolean
    club?: string
}
