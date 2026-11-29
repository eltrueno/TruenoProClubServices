import { ACHIEVEMENT_RARITIES, type AchievementRarity } from "./constants.js"

/**
 * Ajustes de un club que se cambian desde el panel admin (pestaña «Bot y avisos»), sin reiniciar
 * nada: qué anuncia el bot y en qué canales, si el worker sincroniza solo y calcula el TOTW, y un
 * aviso que sale arriba en la web. Un documento por club (`club_settings`); el api lo guarda y
 * publica `settings.changed` para que el bot y el worker lo apliquen al momento.
 */

/** Un tipo de aviso del bot: si sale y en qué canales de Discord (IDs) */
export interface IAnnounceTarget {
    enabled: boolean
    channels: string[]
}

/** Qué partidos se anuncian: todos, solo oficiales (liga y playoff) o solo los derbis */
export const MATCH_ANNOUNCE_SCOPES = ["all", "official", "derby"] as const
export type MatchAnnounceScope = typeof MATCH_ANNOUNCE_SCOPES[number]

export const NOTICE_TONES = ["info", "warning"] as const
export type NoticeTone = typeof NOTICE_TONES[number]

export interface IClubSettings {
    bot: {
        /** interruptor general: apagado, el bot no publica nada */
        enabled: boolean
        /** mencionar a los jugadores (@) o solo poner su nombre */
        mentions: boolean
        matches: IAnnounceTarget & { scope: MatchAnnounceScope }
        /** momentos del partido: debuts, partido 100, primer gol, hat-tricks, rachas… */
        moments: IAnnounceTarget
        totwBest: IAnnounceTarget
        totwWorst: IAnnounceTarget
        achievements: IAnnounceTarget & {
            /** de esta rareza para arriba */
            minRarity: AchievementRarity
            /** los de una vez («el primero en…») */
            unique: boolean
            /** los hitos (cada 25 goles, cada 50 partidos…) */
            milestones: boolean
        }
    }
    worker: {
        /** no sincroniza solo con EA (EA caído, parón de temporada…). «Sincronizar ahora» sigue funcionando */
        syncPaused: boolean
        /** cálculo del TOTW del domingo */
        totwAuto: boolean
    }
    web: {
        /** aviso de la web (barra fija abajo) */
        notice: { enabled: boolean; text: string; tone: NoticeTone }
        /** el directo en la web del club (notifier) */
        live: IWebLiveSettings
    }
    updatedAt?: string | null
    /** id de la cuenta que lo cambió */
    updatedBy?: string | null
}

/**
 * El directo en la web del club. Se aplica en el navegador: lo lee al entrar (`/settings/public`) y,
 * si se cambia, le llega en directo. Apagar `enabled` corta la conexión con el notifier de quien esté
 * en la web (para volver a encenderlo, cuenta desde que recarguen).
 */
export interface IWebLiveSettings {
    /** interruptor general: sin él, nada en directo (ni avisos, ni recargas, ni «viendo») */
    enabled: boolean
    /** «· N viendo ahora» en fichas y TOTW */
    viewers: boolean
    /** el aviso emergente de partido nuevo (la página se pone al día igual) */
    matchToasts: boolean
}

/** Lo que había antes de los ajustes: solo el TOTW se anunciaba (los canales, en el config del bot) */
export const DEFAULT_CLUB_SETTINGS: IClubSettings = {
    bot: {
        enabled: true,
        mentions: true,
        matches: { enabled: false, channels: [], scope: "official" },
        moments: { enabled: false, channels: [] },
        totwBest: { enabled: true, channels: [] },
        totwWorst: { enabled: true, channels: [] },
        achievements: { enabled: false, channels: [], minRarity: "epic", unique: true, milestones: false },
    },
    worker: { syncPaused: false, totwAuto: true },
    web: { notice: { enabled: false, text: "", tone: "info" }, live: { enabled: true, viewers: true, matchToasts: true } },
    updatedAt: null,
    updatedBy: null,
}

export const MAX_CHANNELS_PER_TARGET = 5
export const MAX_NOTICE_LENGTH = 280
/** Un ID de Discord (snowflake) */
const SNOWFLAKE = /^\d{15,22}$/

const bool = (v: unknown, def: boolean) => (typeof v === "boolean" ? v : def)
const oneOf = <T extends string>(v: unknown, list: readonly T[], def: T): T => (list.includes(v as T) ? (v as T) : def)
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const channels = (v: unknown): string[] =>
    Array.isArray(v) ? [...new Set(v.filter((c): c is string => typeof c === "string" && SNOWFLAKE.test(c)))].slice(0, MAX_CHANNELS_PER_TARGET) : []
const target = (v: unknown, def: IAnnounceTarget): IAnnounceTarget => {
    const o = obj(v)
    return { enabled: bool(o.enabled, def.enabled), channels: o.channels === undefined ? [...def.channels] : channels(o.channels) }
}

/**
 * Ajustes completos y válidos a partir de lo que sea (lo guardado, o lo que manda el panel): lo que
 * falta o no vale se queda con el valor por defecto; los canales, solo IDs de Discord (sin repetir,
 * como mucho 5); el texto del aviso, recortado.
 */
export function normalizeSettings(input: unknown): IClubSettings {
    const D = DEFAULT_CLUB_SETTINGS
    const root = obj(input)
    const bot = obj(root.bot)
    const matches = obj(bot.matches)
    const ach = obj(bot.achievements)
    const worker = obj(root.worker)
    const notice = obj(obj(root.web).notice)
    const live = obj(obj(root.web).live)
    return {
        bot: {
            enabled: bool(bot.enabled, D.bot.enabled),
            mentions: bool(bot.mentions, D.bot.mentions),
            matches: { ...target(bot.matches, D.bot.matches), scope: oneOf(matches.scope, MATCH_ANNOUNCE_SCOPES, D.bot.matches.scope) },
            moments: target(bot.moments, D.bot.moments),
            totwBest: target(bot.totwBest, D.bot.totwBest),
            totwWorst: target(bot.totwWorst, D.bot.totwWorst),
            achievements: {
                ...target(bot.achievements, D.bot.achievements),
                minRarity: oneOf(ach.minRarity, ACHIEVEMENT_RARITIES, D.bot.achievements.minRarity),
                unique: bool(ach.unique, D.bot.achievements.unique),
                milestones: bool(ach.milestones, D.bot.achievements.milestones),
            },
        },
        worker: {
            syncPaused: bool(worker.syncPaused, D.worker.syncPaused),
            totwAuto: bool(worker.totwAuto, D.worker.totwAuto),
        },
        web: {
            notice: {
                enabled: bool(notice.enabled, D.web.notice.enabled),
                text: typeof notice.text === "string" ? notice.text.trim().slice(0, MAX_NOTICE_LENGTH) : D.web.notice.text,
                tone: oneOf(notice.tone, NOTICE_TONES, D.web.notice.tone),
            },
            live: {
                enabled: bool(live.enabled, D.web.live.enabled),
                viewers: bool(live.viewers, D.web.live.viewers),
                matchToasts: bool(live.matchToasts, D.web.live.matchToasts),
            },
        },
        updatedAt: typeof root.updatedAt === "string" ? root.updatedAt : root.updatedAt instanceof Date ? root.updatedAt.toISOString() : null,
        updatedBy: typeof root.updatedBy === "string" ? root.updatedBy : null,
    }
}

/** El rango de una rareza (common 0 … legendary 3), para "de esta para arriba" */
export const rarityRank = (r: AchievementRarity) => ACHIEVEMENT_RARITIES.indexOf(r)
