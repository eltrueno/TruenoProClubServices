/**
 * Lo que usa el panel admin (accounts): estado del sistema y registro de acciones.
 */

/**
 * Estado del club para el panel (doc `worker_status` de la base del club): la sincronización con EA
 * la escribe el ingest (`lastSync*`, `intervalSec`) y el resto, el worker.
 */
export interface IWorkerStatus {
    /** EA id del club */
    clubId: number
    /** cuándo terminó la última sincronización (bien o mal) */
    lastSyncAt?: Date | string | null
    lastSyncOk?: boolean
    lastSyncError?: string | null
    /** partidos nuevos que metió la última sincronización */
    lastSyncInserted?: number
    /** cuándo terminó el último recálculo completo de stats */
    lastRecalcAt?: Date | string | null
    /** cada cuánto sincroniza el ingest (segundos) */
    intervalSec?: number
    /** cuándo arrancó el worker */
    startedAt?: Date | string | null
}

/** `GET /admin/status` del api de un club */
export interface IAdminStatus {
    clubId: number
    worker: IWorkerStatus | null
    matches: number
    members: number
    lastMatch: { matchId: number; timestamp: number } | null
    /** el api tiene RabbitMQ configurado (sin él, ni sincronizar ahora ni recalcular llegan al worker) */
    events: boolean
    /** eventos que han fallado todas las veces y esperan a un admin (null: no se ha podido mirar) */
    failedEvents?: number | null
    serverTime: string
}

/** Respuesta del worker a `worker.ping` (RPC api → worker): está vivo y qué está haciendo */
export interface IWorkerPing {
    clubId: number
    /** versión del worker (su package.json) */
    version: string
    node: string
    /** cuándo arrancó y cuánto lleva (s) */
    startedAt: string
    uptimeSec: number
    /** la cola de lo que toca stats (sincronizar, recalcular, TOTM): lo que corre ahora y cuántas esperan */
    queue: { running: string | null; runningSince: string | null; waiting: number }
    /** los últimos trabajos pedidos desde el panel (el más reciente primero) */
    jobs: IWorkerJob[]
}

/** Trabajo largo pedido desde el panel (sincronizar, recalcular, aplicar un mantenimiento) */
export type WorkerJobKind = "sync" | "recalculate" | "maintenance" | "totm"
export type WorkerJobState = "queued" | "running" | "done" | "failed"
export interface IWorkerJob {
    id: string
    kind: WorkerJobKind
    /** qué es, para el panel ("Sincronizar con EA", "Penaltis mal detectados"…) */
    label: string
    state: WorkerJobState
    requestedBy: string | null
    queuedAt: string
    startedAt: string | null
    finishedAt: string | null
    /** al acabar bien: un resumen ("3 partidos nuevos") y los números */
    result?: { summary: string; [key: string]: unknown } | null
    error?: string | null
}

/** Un mes que ya tocaba publicar, para el panel */
export interface IAdminTotm {
    /** YYYY-MM */
    period: string
    /** ISO; null: aún no se ha calculado */
    closedAt: string | null
    /** derbis que cuentan y cuántos salen en el once */
    matches: number
    players: number
    star: string | null
}

/** Arreglo (o borrado) de datos ya guardados que se puede lanzar desde el panel (con vista previa antes) */
export interface IMaintenanceTask {
    name: string
    title: string
    description: string
    /** al aplicarlo se recalculan stats, logros y medias */
    recalculates: boolean
    /** borra lo que ya no se usa, en vez de arreglar partidos: la vista previa trae `items` y no `changes` */
    deletes?: boolean
}
/** Un partido que cambiaría: el marcador y el resultado antes y después */
export interface IMaintenanceChange {
    matchId: number
    timestamp: number
    rival: string
    before: string
    after: string
}
export interface IMaintenancePreview {
    name: string
    /** partidos revisados */
    scanned: number
    /** cuántos cambiarían (para aplicar hay que mandar este número: si cambia, se vuelve a mirar) */
    affected: number
    /** los primeros (como mucho 50), del más reciente al más antiguo */
    changes: IMaintenanceChange[]
    /** lo que se borraría, dicho con palabras («112 apariciones de 34 jugadores») */
    items?: string[]
}

/** Lo que devuelve el api en GET /admin/worker: el ping, o por qué no hay respuesta */
export type IAdminWorkerHealth =
    | ({ alive: true; latencyMs: number } & IWorkerPing)
    | { alive: false; reason: "disabled" | "unavailable" | "timeout" | "error"; message: string }

/** Un canal de texto del servidor de Discord donde está el bot (para elegirlo en el panel) */
export interface IDiscordChannel {
    id: string
    name: string
    guildId: string
    guildName: string
    /** la categoría en la que está (para agrupar) */
    category: string | null
    /** el bot puede escribir ahí */
    canSend: boolean
}

/** Lo que dice el bot de sí mismo y sus canales (GET /admin/bot) */
export type IAdminBotHealth =
    | { alive: true; latencyMs: number; tag: string; guilds: { id: string; name: string }[]; channels: IDiscordChannel[] }
    | { alive: false; reason: "disabled" | "unavailable" | "timeout" | "error"; message: string }

/** RPC api → bot (cola `bot.rpc`) */
export type BotRpc = {
    "bot.info": { params: void; result: { tag: string; guilds: { id: string; name: string }[]; channels: IDiscordChannel[] } }
    /** manda un mensaje de prueba a un canal (y dice si ha podido) */
    "bot.test": { params: { channelId: string; requestedBy: string | null }; result: { channelName: string } }
}

/** RPC bot → api (cola `api.rpc`): el bot pide los ajustes al arrancar */
export type ApiRpc = {
    "settings.get": { params: void; result: import("../settings.js").IClubSettings }
}

/**
 * Métodos del RPC api → worker (packages/mq): { método: { params, result } }. El api llama con
 * `rpc.call("worker.ping")` y el worker responde con `rpc.handle("worker.ping", …)`.
 */
export type WorkerRpc = {
    "worker.ping": { params: void; result: IWorkerPing }
    /** Recalcular: se acepta al momento y se sigue con worker.job (sincronizar con EA es del ingest) */
    "worker.recalculate": { params: { requestedBy: string | null }; result: IWorkerJob }
    /** Cómo va un trabajo (null: no lo conoce, p. ej. el worker se ha reiniciado) */
    "worker.job": { params: { id: string }; result: IWorkerJob | null }
    "maintenance.list": { params: void; result: IMaintenanceTask[] }
    "maintenance.preview": { params: { name: string }; result: IMaintenancePreview }
    /** `expected`: los afectados de la vista previa; si ya no son esos, no se aplica */
    "maintenance.apply": { params: { name: string; expected: number; requestedBy: string | null }; result: IWorkerJob }
    /** Los meses que ya tocaba publicar (el último primero) */
    "totm.list": { params: void; result: IAdminTotm[] }
    /** Rehace el TOTM de un mes y avisa a quien entra nuevo; `announce`: volver a anunciarlo en el Discord de este club */
    "totm.redo": { params: { period: string; announce: boolean; requestedBy: string | null }; result: IWorkerJob }
}

/** Respuesta del ingest a `ingest.ping` (RPC api → ingest): está vivo y qué está haciendo */
export interface IIngestPing {
    clubId: number
    /** versión del ingest (su package.json) */
    version: string
    node: string
    /** qué réplica ha contestado (hostname del contenedor) */
    instance: string
    startedAt: string
    uptimeSec: number
    /** cada cuánto pregunta a EA (s) */
    intervalSec: number
    /** está preguntando a EA ahora mismo */
    syncing: boolean
    /** los últimos trabajos pedidos desde el panel (el más reciente primero) */
    jobs: IWorkerJob[]
}

export type IAdminIngestHealth =
    | ({ alive: true; latencyMs: number } & IIngestPing)
    | { alive: false; reason: "disabled" | "unavailable" | "timeout" | "error"; message: string }

/** Métodos del RPC api → ingest (cola `ingest.rpc`, compartida por todas sus réplicas) */
export type IngestRpc = {
    "ingest.ping": { params: void; result: IIngestPing }
    /** Sincronizar ya: se acepta al momento y se sigue con ingest.job */
    "ingest.sync": { params: { requestedBy: string | null }; result: IWorkerJob }
    /** Cómo va un trabajo (null: no lo conoce esta réplica, o se ha reiniciado) */
    "ingest.job": { params: { id: string }; result: IWorkerJob | null }
}

/** Qué hizo un admin */
export type AdminAction =
    | "member.link" | "member.unlink" | "member.photo" | "member.photo.upload"
    | "linkRequest.approve" | "linkRequest.reject"
    | "player.hide" | "player.show"
    | "match.void" | "match.unvoid" | "match.voidAuto"
    | "worker.sync" | "worker.recalculate" | "worker.maintenance" | "worker.totm" | "totm.schedule"
    /** ya no se hace, pero sigue en el registro */
    | "worker.totw"
    | "events.retry" | "events.discard"
    | "settings.update" | "bot.test"
    | "user.role" | "token.create" | "token.revoke"
    | "market.move" | "market.delete" | "notice.broadcast"

/** Una entrada del registro de acciones de admin */
export interface IAdminAuditEntry {
    id: string
    action: AdminAction
    /** id de la cuenta del admin */
    actorId: string | null
    actorName?: string | null
    /** sobre qué: playerId, matchId, userId, tokenId… */
    target?: string | null
    targetName?: string | null
    /** EA id del club donde se hizo (lo de cuenta y lo global, null) */
    clubId?: number | null
    /** detalles (valor anterior y nuevo, etc.) */
    details?: Record<string, unknown> | null
    createdAt: Date | string
}

/** `GET /health` del api de un club: lo que mira la página de estado (público) */
export interface IClubHealth {
    clubId: number
    /** llega a su base de datos */
    db: boolean
    /** la última vez que se preguntó a EA (null: nunca, o no se sabe) */
    sync: { at: string; ok: boolean; intervalSec: number | null } | null
}
