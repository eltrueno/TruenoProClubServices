import type { AchievementRarity } from "../constants.js"
import type { IWorkerJob } from "./admin.js"
import type { IMatchAnnouncement } from "./events.js"
import type { NoticeTone } from "../settings.js"

/**
 * Lo que manda el notifier (apps/notifier) a los navegadores por SSE: lo que pasa en los clubes,
 * en directo. `club` es el id del club ("city", "united"). Los públicos van en `/events`; los de
 * admin (trabajos y sincronizaciones del worker), solo en `/events/admin` con sesión de admin.
 */
export type LiveEvent =
    /** partido nuevo (con sus momentos) */
    | { type: "match.new"; club: string; match: IMatchAnnouncement }
    /** TOTW nuevo, con el mejor de la semana */
    | { type: "totw.new"; club: string; weekIso: string; weekNumber: number; best: { playerId: string; playerName: string; avgRating: number } | null }
    /** logro conseguido; `name` null si es oculto (no se destripa) */
    | {
        type: "achievement"; club: string; playerId: string; playerName: string; achievementId: string
        name: string | null; rarity: AchievementRarity; points: number; reached: number | null; milestone: boolean
    }
    /** el aviso de la web ha cambiado (null: ya no hay) */
    | { type: "notice"; club: string; notice: { text: string; tone: NoticeTone } | null }
    /** admin: un trabajo del panel ha cambiado de estado */
    | { type: "worker.job"; club: string; job: IWorkerJob }
    /** admin: ha terminado una sincronización (la del intervalo o la del panel) */
    | { type: "worker.sync"; club: string; trigger: string; inserted: number; error: string | null; at: string }

export type LiveEventType = LiveEvent["type"]

/** worker → notifier (`worker.sync`): ha terminado una sincronización */
export interface IWorkerSyncEvent {
    trigger: string
    inserted: number
    error: string | null
    at: string
}
