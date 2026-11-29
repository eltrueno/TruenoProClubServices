import type { AchievementCategory, AchievementRarity } from "../constants.js"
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
    /**
     * logro conseguido; `name` null si es oculto (no se destripa). `category`, `icon` y `at` (cuándo)
     * para pintarlo sin pedir nada (vacíos si el notifier es antiguo)
     */
    | {
        type: "achievement"; club: string; playerId: string; playerName: string; achievementId: string
        name: string | null; rarity: AchievementRarity; points: number; reached: number | null; milestone: boolean
        category?: AchievementCategory; icon?: string | null; at?: string | null
    }
    /** el aviso de la web ha cambiado (null: ya no hay) */
    | { type: "notice"; club: string; notice: { text: string; tone: NoticeTone } | null }
    /** admin: un trabajo del panel ha cambiado de estado */
    | { type: "worker.job"; club: string; job: IWorkerJob }
    /** admin: ha terminado una sincronización (la del intervalo o la del panel) */
    | { type: "worker.sync"; club: string; trigger: string; inserted: number; error: string | null; at: string }
    /**
     * Cuántos están viendo lo mismo (la ficha de un partido o de un jugador, o el TOTW). Solo a los
     * que están en ese `topic`; no se guarda ni se repite al reconectar.
     */
    | { type: "presence"; club: string; topic: string; count: number }

export type LiveEventType = LiveEvent["type"]

/**
 * Lo que se puede «estar viendo» (POST /presence del notifier): `match:<id>`, `player:<id>` o `totw`.
 * Sin club: va implícito en la conexión.
 */
export const PRESENCE_TOPIC_RE = /^(?:(?:match|player):[A-Za-z0-9_-]{1,40}|totw)$/

/** worker → notifier (`worker.sync`): ha terminado una sincronización */
export interface IWorkerSyncEvent {
    trigger: string
    inserted: number
    error: string | null
    at: string
}
