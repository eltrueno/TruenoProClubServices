import type { TotmJokeKey } from "../totm.js"
import type { AchievementCategory, AchievementRarity, PlayerPosition } from "../constants.js"
import type { LevelKey } from "../levels.js"
import type { Streak } from "../streaks.js"
import type { AccountEventKind, IAccountEventTitle, IMatchAnnouncement } from "./events.js"

/**
 * Notificaciones de una cuenta (la campana de las webs y el push). Las guarda el notifier en la base
 * compartida (`notifications`) a partir de los eventos de cada club, según lo que la cuenta tenga
 * encendido (`INotifyPrefs`, en el auth). Ver docs/RABBITMQ.md › Notificaciones.
 */

/** De qué es una notificación: cada tipo se enciende o apaga por separado en la web y por push */
export type NotifyKind = "achievement" | "streak" | "teamStreak" | "match" | "totm" | "account" | "market" | "stream" | "admin"
export const NOTIFY_KINDS: readonly NotifyKind[] = ["achievement", "streak", "teamStreak", "match", "totm", "account", "market", "stream", "admin"]

/**
 * El «club» de lo que es de toda la comunidad y no de un club (el mercado de fichajes): sale en la
 * campana de todas las webs
 */
export const NOTIFY_COMMUNITY = "community"

/** Dónde: la campana de las webs de los clubes o el push (móvil u ordenador) */
export type NotifyChannel = "web" | "push"
export const NOTIFY_CHANNELS: readonly NotifyChannel[] = ["web", "push"]

/** Lo que tiene encendido una cuenta, por sitio y tipo (accounts › Notificaciones) */
export type INotifyPrefs = Record<NotifyChannel, Record<NotifyKind, boolean>>

/**
 * Sin nada guardado. Los partidos y las rachas del equipo, por push solo si se piden; el directo, ni en la campana
 * (no es algo tuyo). Los de `admin` solo se mandan a los admins, y solo a ellos se les enseña el interruptor
 */
export const NOTIFY_PREFS_DEFAULTS: INotifyPrefs = {
    web: { achievement: true, streak: true, teamStreak: true, match: true, totm: true, account: true, market: true, stream: false, admin: true },
    push: { achievement: true, streak: true, teamStreak: false, match: false, totm: true, account: true, market: true, stream: false, admin: true },
}

/** `totw`: lo que eligió quien tocó el del equipo de la semana, al que sustituye `totm` */
type PartialPrefs = Partial<Record<NotifyChannel, Partial<Record<NotifyKind | "totw", unknown>> | null | undefined>>

/** Lo guardado (puede faltar algo o venir mal), con los valores por defecto donde no haya un sí o un no */
export function notifyPrefsOf(saved: PartialPrefs | null | undefined): INotifyPrefs {
    const pick = (channel: NotifyChannel) => Object.fromEntries(NOTIFY_KINDS.map((k) => {
        const v = saved?.[channel]?.[k] ?? (k === "totm" ? saved?.[channel]?.totw : undefined)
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

/** Sales en el once del mes del derbi, o te llevas un premio de la cara B (`joke`) */
export interface INotificationTotm {
    playerId: string
    playerName: string
    /** YYYY-MM */
    period: string
    position?: PlayerPosition
    rating: number
    /** el mejor del once */
    star: boolean
    joke?: TotmJokeKey
}

/** Salías en el equipo de la semana, que ya no existe: quedan las guardadas, hasta que caducan */
export interface INotificationTotw {
    playerId: string
    playerName: string
    weekIso: string
    weekNumber: number
    position: PlayerPosition
    avgRating: number
}

/** Algo de tu cuenta: vínculo con el jugador, solicitud rechazada, foto, nivel nuevo, títulos que ganas o pierdes, jugador del mes */
export interface INotificationAccount {
    event: AccountEventKind
    playerId: string
    playerName: string
    /** solo en `level` */
    level?: LevelKey
    points?: number
    /** solo en `title`, `titleLost` y `titleWon` */
    title?: IAccountEventTitle
    rival?: string
    /** solo en `voteOpen` y `voteWon`: el mes, YYYY-MM */
    month?: string
    votes?: number
}

/**
 * Algo de tus anuncios del mercado de fichajes (lo avisa el bot del mercado, `POST /inbox/market` en el
 * notifier):
 * - `interest`: alguien ha abierto un chat privado contigo por tu anuncio;
 * - `match`: se ha publicado un anuncio que encaja con el tuyo;
 * - `expiring`: tu anuncio va a caducar (¿sigues buscando?); `expired`: ha caducado y se ha borrado;
 * - `moved` / `deleted`: un admin lo ha movido de sección o lo ha borrado.
 */
export type MarketNotifyEvent = "interest" | "match" | "expiring" | "expired" | "moved" | "deleted"
export const MARKET_NOTIFY_EVENTS: readonly MarketNotifyEvent[] = ["interest", "match", "expiring", "expired", "moved", "deleted"]

export interface INotificationMarket {
    event: MarketNotifyEvent
    /** el anuncio (el tuyo; en `match`, el nuevo que encaja) */
    listingId: string
    listingKind: "player" | "team"
    /** su título: el EA ID del jugador o el nombre del club */
    title: string
    /** quién: el interesado (`interest`) o quien publica el que encaja (`match`) */
    who: string | null
    /** `moved`: a qué sección (Competitivo / No competitivo) */
    section: string | null
    /** a dónde lleva (el chat o la tarjeta en Discord); null: al mercado de la web */
    url: string | null
}

/** Ha empezado un directo del canal (para quien lo pide) */
export interface INotificationStream {
    streamId: string
    /** el canal, como se escribe («Mr_Casemuro») */
    name: string
    title: string
    game: string | null
    url: string
}

/** Algo que tiene que mirar un admin: una solicitud de vincular un jugador (`linkRequest`) o de ocultarlo (`hideRequest`) */
export interface INotificationAdmin {
    event: "linkRequest" | "hideRequest"
    /** la cuenta que lo pide */
    userName: string
    playerId: string
    playerName: string
}

/** `POST /inbox/market` (notifier, con `MARKET_INBOX_TOKEN`): de quién es (su Discord) y qué ha pasado */
export interface IMarketNotifyRequest extends Omit<INotificationMarket, "who" | "section" | "url"> {
    discordId: string
    who?: string | null
    section?: string | null
    url?: string | null
}

export type NotificationBody =
    | { kind: "achievement"; data: INotificationAchievement }
    | { kind: "streak" | "teamStreak"; data: INotificationStreak }
    | { kind: "match"; data: INotificationMatch }
    | { kind: "totm"; data: INotificationTotm }
    | { kind: "totw"; data: INotificationTotw }
    | { kind: "account"; data: INotificationAccount }
    | { kind: "market"; data: INotificationMarket }
    | { kind: "stream"; data: INotificationStream }
    | { kind: "admin"; data: INotificationAdmin }

/**
 * Una notificación. `group`: mientras no se leen, las de un mismo grupo (y club) se pisan y queda solo
 * la última (la racha de 7 pasa a 8, una cortada sustituye a la que estaba en marcha, el último
 * partido…). Las ya leídas no se tocan: se quedan en el historial.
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

/** Filtro del historial: un club (`city`…), el mercado o lo de la cuenta. Sin él, todo */
export type NotificationSource = "market" | "account" | (string & {})

/** `GET /notifications/history?of=&unread=1&cursor=` (sesión, en el notifier): todas, leídas o no */
export interface INotificationHistory {
    /** de la más nueva a la más vieja, como mucho NOTIFICATIONS_PAGE */
    items: INotification[]
    /** para pedir las siguientes (`cursor`); null: no hay más */
    next: string | null
    /** cuántas sin leer en total (sin contar el filtro) */
    unread: number
}

/** `POST /notifications/read`: unas (`ids`) o todas (`all`, de `club` o de todos) */
export interface INotificationReadRequest {
    ids?: string[]
    all?: boolean
    club?: string
}
