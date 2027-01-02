import { EVENT_KEYS } from "./constants.js"
import { periodName } from "./titles.js"
import type { IAccountEventPayload, IAchievementEventPayload, ILinkRequestEvent, IMatchIngestedEvent, IPlayerMatchEvent, IStatsRecalculatePayload, ITeamStreakEvent, ITotmPlayerEvent } from "./types/events.js"

/** Un evento que ha fallado todas las veces y espera a que un admin lo reintente o lo descarte (`GET /admin/events/failed`) */
export interface IFailedEvent {
    id: string
    /** quién no ha podido con él */
    service: "worker" | "notifier"
    key: string
    /** qué es («Aviso de partido») */
    label: string
    /** de quién o de qué, si se sabe («Trueno · contra Rival») */
    detail: string | null
    /** por qué ha fallado la última vez */
    error: string
    tries: number
    publishedAt: string | null
    failedAt: string | null
}

const LABELS: Record<string, string> = {
    [EVENT_KEYS.matchIngested]: "Procesar partidos nuevos",
    [EVENT_KEYS.statsRecalculate]: "Recalcular stats",
    [EVENT_KEYS.playerMatch]: "Aviso de partido",
    [EVENT_KEYS.teamStreak]: "Aviso de racha del equipo",
    [EVENT_KEYS.totmPlayer]: "Aviso del TOTM del derbi",
    [EVENT_KEYS.achievementOneTime]: "Aviso de logro",
    [EVENT_KEYS.achievementMilestone]: "Aviso de hito",
    [EVENT_KEYS.accountUpdate]: "Aviso de cuenta",
    [EVENT_KEYS.linkRequest]: "Aviso de solicitud (vincular u ocultar)",
}

const list = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(" · ") || null

function detailOf(key: string, content: unknown): string | null {
    if (!content || typeof content !== "object") return null
    switch (key) {
        case EVENT_KEYS.matchIngested: {
            const n = (content as Partial<IMatchIngestedEvent>).matchIds?.length
            return n ? `${n} ${n === 1 ? "partido" : "partidos"}` : null
        }
        case EVENT_KEYS.statsRecalculate: {
            const e = content as Partial<IStatsRecalculatePayload>
            return e.matchId ? `Partido ${e.matchId}` : null
        }
        case EVENT_KEYS.playerMatch: {
            const e = content as Partial<IPlayerMatchEvent>
            return list(e.playerName, e.match?.them?.name && `contra ${e.match.them.name}`)
        }
        case EVENT_KEYS.teamStreak: {
            const n = (content as Partial<ITeamStreakEvent>).userIds?.length
            return n ? `${n} ${n === 1 ? "cuenta" : "cuentas"}` : null
        }
        case EVENT_KEYS.totmPlayer: {
            const e = content as Partial<ITotmPlayerEvent>
            return list(e.playerName, e.period ? periodName(e.period) : null)
        }
        case EVENT_KEYS.achievementOneTime:
        case EVENT_KEYS.achievementMilestone: {
            const e = content as Partial<IAchievementEventPayload>
            return list(e.playerName, e.name)
        }
        case EVENT_KEYS.accountUpdate: return (content as Partial<IAccountEventPayload>).playerName || null
        case EVENT_KEYS.linkRequest: {
            const e = content as Partial<ILinkRequestEvent>
            return list(e.userName, e.playerName && (e.kind === "hide" ? `quiere ocultar a ${e.playerName}` : `quiere ser ${e.playerName}`))
        }
        default: return null
    }
}

/** Qué es un evento, dicho para el panel. Un contenido raro no lo rompe: se queda sin detalle */
export function describeEvent(key: string, content: unknown): Pick<IFailedEvent, "label" | "detail"> {
    let detail: string | null = null
    try { detail = detailOf(key, content) } catch { /* sin detalle */ }
    return { label: LABELS[key] ?? key, detail }
}
