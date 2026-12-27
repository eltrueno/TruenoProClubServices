import type { AchievementCategory, AchievementRarity } from "../constants.js"
import type { IWorkerJob } from "./admin.js"
import type { IMatchAnnouncement } from "./events.js"
import type { INotification } from "./notification.js"
import type { IWebLiveSettings, NoticeTone } from "../settings.js"

/** El directo de Twitch del canal, en marcha */
export interface IStreamInfo {
    /** el id de Twitch de esta emisión (cambia en cada directo) */
    id: string
    /** el canal: como va en la URL y como se escribe */
    login: string
    name: string
    title: string
    /** la categoría («EA Sports FC 27») */
    game: string | null
    viewers: number
    /** ISO */
    startedAt: string
    url: string
    /** la miniatura de lo que se ve, con `{width}` y `{height}` por poner */
    thumbnail: string | null
}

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
    /**
     * los ajustes públicos de la web han cambiado: el aviso (null: ya no hay) y el directo (`live`;
     * no viene de un notifier antiguo)
     */
    | { type: "notice"; club: string; notice: { text: string; tone: NoticeTone } | null; live?: IWebLiveSettings }
    /** aviso puntual mandado desde el panel admin: sale una vez como aviso emergente */
    | { type: "broadcast"; club: string; text: string; url: string | null }
    /**
     * El directo de Twitch: al conectar y cuando empieza, acaba o cambia algo (título, espectadores…). `null`:
     * no hay. Es del canal, no de un club (`club: "*"`). No se guarda: en cada conexión llega el de ahora
     */
    | { type: "stream"; club: "*"; stream: IStreamInfo | null }
    /** admin: un trabajo del panel ha cambiado de estado */
    | { type: "worker.job"; club: string; job: IWorkerJob }
    /** admin: ha terminado una sincronización (la del intervalo o la del panel) */
    | { type: "worker.sync"; club: string; trigger: string; inserted: number; error: string | null; at: string }
    /**
     * Cuántos están viendo lo mismo (la ficha de un partido o de un jugador, o el TOTW). Solo a los
     * que están en ese `topic`; no se guarda ni se repite al reconectar.
     */
    | { type: "presence"; club: string; topic: string; count: number }
    /**
     * Solo a las pestañas de esa cuenta (conexión con sesión): una notificación nueva. `replaces`: la
     * que pisa (mismo grupo), que ya no está. No se guarda ni se repite al reconectar: la web vuelve a
     * pedir la lista en cada conexión.
     */
    | { type: "notification"; club: string; item: INotification; replaces: string | null }
    /** Solo a esa cuenta: ha marcado como leídas unas (`ids`) o todas (`ids` null) de `club` (`"*"`: de todos) */
    | { type: "notification.read"; club: string; ids: string[] | null; at: string }
    /** admin: quién hay ahora mismo en cada web y qué está mirando (`club: "*"`: de todos) */
    | { type: "live.stats"; club: "*"; clubs: Record<string, ILiveClubStats>; admins: number; at: string }

export type LiveEventType = LiveEvent["type"]

/** Una web en «En directo ahora»: conectados y lo que se está mirando (de más a menos gente) */
export interface ILiveClubStats {
    /** gente con la web a la vista: sin los robots ni las pestañas en segundo plano */
    clients: number
    /** conectados con la web en segundo plano (otra pestaña delante, el móvil bloqueado…) */
    background: number
    /** robots y programas conectados (por su User-Agent); no cuentan en `clients` ni en `watching` */
    bots: number
    watching: { topic: string; label: string | null; count: number }[]
}

/** Una conexión a la web de un club (`GET /clients` del notifier, solo admins). No se guarda en ningún sitio */
export interface ILiveClient {
    id: string
    club: string
    /** la cuenta con la que se ha entrado (null: sin sesión) */
    account: { id: string; name: string } | null
    ip: string | null
    /** «Chrome 142», «Safari 19.1»… (null: no se reconoce) */
    browser: string | null
    os: string | null
    bot: boolean
    /** en segundo plano */
    hidden: boolean
    topic: string | null
    label: string | null
    /** desde cuándo está conectada (ISO); al reconectar empieza de nuevo */
    since: string
}

/** Aviso puntual del panel: texto como mucho */
export const MAX_BROADCAST_LENGTH = 140
/** Lo que dice la web de lo que se está viendo (POST /presence `label`): como mucho */
export const MAX_PRESENCE_LABEL = 80

/**
 * Lo que se puede «estar viendo» (POST /presence del notifier): `match:<id>`, `player:<id>` o `totw`.
 * Sin club: va implícito en la conexión.
 */
export const PRESENCE_TOPIC_RE = /^(?:(?:match|player):[A-Za-z0-9_-]{1,40}|totw)$/

/** ingest → notifier (`worker.sync`): ha terminado una sincronización con EA */
export interface IWorkerSyncEvent {
    trigger: string
    inserted: number
    error: string | null
    at: string
}
