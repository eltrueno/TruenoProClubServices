import { EVENT_KEYS, normalizeSettings, type IAchievementEventPayload, type IMatchAnnouncement, type ITOTW, type IWorkerJob, type IWorkerSyncEvent, type LiveEvent } from "@trueno-proclub-services/shared"

/**
 * De un evento de RabbitMQ de un club a lo que se manda al navegador (o nada). Público: lo que ya se
 * ve en la web (partidos, TOTW, logros —los ocultos sin nombre—, el aviso de la web). Admin: lo del
 * worker (trabajos del panel, sincronizaciones). Puro: tiene tests.
 */
export type Audience = "public" | "admin"
export interface Mapped { event: LiveEvent; audience: Audience }

export const SUBSCRIBED_KEYS = [
    EVENT_KEYS.matchNew,
    EVENT_KEYS.totwNew,
    "player.achievement.unlock.*",
    EVENT_KEYS.settingsChanged,
    EVENT_KEYS.workerJob,
    EVENT_KEYS.workerSync,
    // Solo para el push (ver push.ts): nunca sale a las webs
    EVENT_KEYS.accountUpdate,
]

export function mapEvent(club: string, routingKey: string, content: unknown): Mapped | null {
    if (!content || typeof content !== "object") return null
    switch (routingKey) {
        case EVENT_KEYS.matchNew: {
            const match = content as IMatchAnnouncement
            if (typeof match.matchId !== "number") return null
            return { audience: "public", event: { type: "match.new", club, match } }
        }
        case EVENT_KEYS.totwNew: {
            const t = content as ITOTW
            const best = [...(t.bestPlayers ?? [])].sort((a, b) => b.avgRating - a.avgRating)[0]
            return {
                audience: "public",
                event: {
                    type: "totw.new", club, weekIso: t.weekIso, weekNumber: t.weekNumber,
                    best: best ? { playerId: best.playerId, playerName: best.playerName, avgRating: best.avgRating } : null,
                },
            }
        }
        case EVENT_KEYS.achievementOneTime:
        case EVENT_KEYS.achievementMilestone: {
            const a = content as IAchievementEventPayload
            if (!a.playerId || !a.achievementId) return null
            return {
                audience: "public",
                event: {
                    type: "achievement", club, playerId: a.playerId, playerName: a.playerName, achievementId: a.achievementId,
                    name: a.hidden ? null : a.name, rarity: a.rarity, points: a.points,
                    reached: a.reached ?? null, milestone: routingKey === EVENT_KEYS.achievementMilestone,
                    category: a.category, icon: a.icon ?? null, at: a.unlockedAt ? new Date(a.unlockedAt).toISOString() : null,
                },
            }
        }
        case EVENT_KEYS.settingsChanged: {
            // De los ajustes, solo lo público: el aviso y el directo de la web
            const web = normalizeSettings(content).web
            const n = web.notice
            return { audience: "public", event: { type: "notice", club, notice: n.enabled && n.text ? { text: n.text, tone: n.tone } : null, live: web.live } }
        }
        case EVENT_KEYS.workerJob: {
            const job = content as IWorkerJob
            if (!job.id) return null
            return { audience: "admin", event: { type: "worker.job", club, job } }
        }
        case EVENT_KEYS.workerSync: {
            const s = content as IWorkerSyncEvent
            return { audience: "admin", event: { type: "worker.sync", club, trigger: s.trigger, inserted: s.inserted ?? 0, error: s.error ?? null, at: s.at } }
        }
        default:
            return null
    }
}
