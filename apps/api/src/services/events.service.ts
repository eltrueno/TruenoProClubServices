import { FailedEvents, MqConnection, RpcClient, RpcServer } from "@trueno-proclub-services/mq"
import { EVENT_KEYS, EVENT_QUEUES, STATS_RECALCULATE_ROUTING_KEY, describeEvent, type AccountEventKind, type IAccountEventPayload, type ApiRpc, type BotRpc, type IngestRpc, type IClubSettings, type IFailedEvent, type ILinkRequestEvent, type IStatsRecalculatePayload, type WorkerRpc } from "@trueno-proclub-services/shared"
import { loadClubSettings } from "@trueno-proclub-services/shared/models"
import dotenv from "dotenv"
import { INGEST_RPC_QUEUE } from "@trueno-proclub-services/shared/jobs"
dotenv.config()

/**
 * El api y el worker del club por RabbitMQ (conexión común de packages/mq, mismo vhost que el
 * worker):
 * - avisos (exchange `events`, colas durables): recalcular stats tras marcar un nulo. Si el worker
 *   está parado, esperan a que vuelva;
 * - RPC (`rpc.call(...)`): preguntas con respuesta y tiempo máximo (lo del panel admin: ping,
 *   sincronizar, recalcular, mantenimientos).
 * Sin `RABBITMQ_URL` no se publica nada (quien llame lo sabe por el `false`) y el RPC dice que no
 * está disponible.
 */
const mq = new MqConnection({ url: process.env.RABBITMQ_URL || "", name: "api" })

/** RPC con el worker del club (tipos de los métodos en shared `WorkerRpc`) */
export const rpc = new RpcClient<WorkerRpc>(mq)

/** RPC con el ingest del club (cola `ingest.rpc`, compartida por sus réplicas): sincronizar con EA y su estado */
export const ingestRpc = new RpcClient<IngestRpc>(mq, { queue: INGEST_RPC_QUEUE })

/** RPC con el bot de Discord del club (cola `bot.rpc`): sus canales y mensajes de prueba */
export const botRpc = new RpcClient<BotRpc>(mq, { queue: "bot.rpc" })

/** El api también contesta (cola `api.rpc`, compartida si hay varias réplicas): el bot le pide los ajustes al arrancar */
const apiRpc = new RpcServer<ApiRpc>(mq, { queue: "api.rpc", exclusive: false })
apiRpc.handle("settings.get", () => loadClubSettings())

/** Los eventos que han fallado todas las veces (cola `.failed` de cada una), para el panel */
export const failedEvents = new FailedEvents(mq, Object.values(EVENT_QUEUES))

/** Los fallidos, ya explicados y sin su contenido (puede llevar datos de cuentas), del último al primero */
export const listFailedEvents = async (): Promise<IFailedEvent[]> =>
    (await failedEvents.list()).slice(0, 100).map(({ id, queue, key, error, tries, publishedAt, failedAt, content }) =>
        ({ id, service: queue === EVENT_QUEUES.inbox ? "notifier" : "worker", key, ...describeEvent(key, content), error, tries, publishedAt, failedAt }))

/** Avisa al bot y al worker de que han cambiado los ajustes (los aplican sin reiniciar) */
export const publishSettingsChanged = (settings: IClubSettings) => mq.publish(EVENT_KEYS.settingsChanged, settings)

/** Pide al worker que recalcule stats, logros y medias (p. ej. tras marcar un partido como nulo) */
export const requestStatsRecalculation = (payload: Omit<IStatsRecalculatePayload, "requestedAt">) =>
    mq.publish(STATS_RECALCULATE_ROUTING_KEY, { ...payload, requestedAt: new Date().toISOString() } satisfies IStatsRecalculatePayload)

/**
 * Avisa al notifier de un cambio en el jugador vinculado de una cuenta (vínculo, foto…), para el
 * push al dueño. Sin cuenta (jugador sin vincular) no hay a quién avisar. No se espera ni falla:
 * el cambio ya está guardado
 */
export function publishAccountEvent(kind: AccountEventKind, userId: string | null | undefined, player: { playerId: string; playerName: string }) {
    if (!userId || !mq.enabled) return
    const payload: IAccountEventPayload = { kind, userId, playerId: player.playerId, playerName: player.playerName, at: new Date().toISOString() }
    void mq.publish(EVENT_KEYS.accountUpdate, payload).catch(() => {})
}

/** Entre un aviso a los admins y el siguiente de la misma cuenta y tipo, como poco: pedir, cancelar y volver a pedir no los llena */
const LINK_REQUEST_GAP_MS = 10 * 60_000
const linkRequestAt = new Map<string, number>()

/** Alguien ha pedido vincular su cuenta u ocultar su jugador: a los admins (campana y push). Devuelve si se ha avisado */
export function publishLinkRequest(req: Pick<ILinkRequestEvent, "kind" | "userId" | "userName" | "playerId" | "playerName">, now = Date.now()): boolean {
    if (!mq.enabled) return false
    const from = req.kind === "hide" ? `hide:${req.userId}` : req.userId
    if (now - (linkRequestAt.get(from) ?? -Infinity) < LINK_REQUEST_GAP_MS) return false
    for (const [id, at] of linkRequestAt) if (now - at >= LINK_REQUEST_GAP_MS) linkRequestAt.delete(id)
    linkRequestAt.set(from, now)
    const payload: ILinkRequestEvent = { ...(req.kind === "hide" ? { kind: req.kind } : {}), userId: req.userId, userName: req.userName, playerId: req.playerId, playerName: req.playerName, at: new Date(now).toISOString() }
    void mq.publish(EVENT_KEYS.linkRequest, payload).catch(() => {})
    return true
}

/** Hay RabbitMQ configurado (sin él, los avisos al worker no salen) */
export const eventsEnabled = () => mq.enabled

/** Al arrancar el api: abre la conexión, monta el RPC y deja dicho en el log si hay RabbitMQ o no */
export async function initEvents(): Promise<void> {
    if (!mq.enabled) {
        console.warn("Connection to RabbitMQ: disabled (RABBITMQ_URL not set). Marking a match as void will not trigger the stats recalculation")
        return
    }
    await rpc.init()
    await botRpc.init()
    await ingestRpc.init()
    await apiRpc.init()
    await mq.start()
}

/** Para los tests y el apagado */
export const closeEvents = () => mq.close()
