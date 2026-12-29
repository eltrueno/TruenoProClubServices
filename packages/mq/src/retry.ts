import { randomUUID } from "node:crypto"
import type { Channel, ConfirmChannel, ConsumeMessage, GetMessage, Options } from "amqplib"

/**
 * Qué pasa cuando falla el handler de una cola durable: el mensaje se vuelve a intentar a los 30 s, a los
 * 5 min y a los 30 min y, si sigue fallando, se queda en `<cola>.failed` hasta que un admin lo reintente
 * o lo descarte desde el panel (FailedEvents).
 *
 * - Cada espera es una cola sin consumidores (`<cola>.retry.<segundos>s`): al caducar, RabbitMQ devuelve
 *   el mensaje a su cola. Mientras tanto, los demás siguen pasando.
 * - Lo que hay que saber entre un intento y otro va en las cabeceras del mensaje (HEADERS). La routing key
 *   original también: al volver, la del mensaje es el nombre de la cola.
 * - Las colas de siempre no cambian (sus argumentos no se pueden tocar una vez creadas).
 */
export const RETRY_DELAYS_MS = [30_000, 5 * 60_000, 30 * 60_000]

/** Como mucho, y durante cuánto, se guardan los fallidos de una cola (al llenarse se van los más viejos) */
const FAILED_MAX = 1000
const FAILED_TTL_MS = 30 * 24 * 60 * 60_000

export const failedQueue = (queue: string) => `${queue}.failed`
export const retryQueue = (queue: string, delayMs: number) => `${queue}.retry.${delayMs / 1000}s`

const HEADERS = { key: "x-tpcs-key", tries: "x-tpcs-tries", error: "x-tpcs-error", firstFailedAt: "x-tpcs-first-failed-at", failedAt: "x-tpcs-failed-at", done: "x-tpcs-done", manual: "x-tpcs-manual" } as const

/** Lo que sabe un handler del mensaje que está tratando */
export interface EventContext {
    /** el mismo en todos los intentos: sirve para no repetir lo ya hecho */
    id: string
    key: string
    /** 1 la primera vez */
    attempt: number
    /** cuándo se publicó (null: lo publicó una versión anterior) */
    publishedAt: Date | null
    /** cuándo falló la primera vez (null: es el primer intento) */
    firstFailedAt: Date | null
    /** lo ha vuelto a mandar un admin desde el panel */
    manual: boolean
    /** partes ya hechas que no hay que repetir: lo que se añada aquí llega a los siguientes intentos */
    done: Set<string>
}

type AnyMessage = Pick<ConsumeMessage | GetMessage, "fields" | "properties" | "content">

const date = (v: unknown): Date | null => {
    const d = typeof v === "string" || typeof v === "number" ? new Date(v) : null
    return d && !Number.isNaN(d.getTime()) ? d : null
}

export function contextOf(msg: AnyMessage): EventContext {
    const h = (msg.properties.headers ?? {}) as Record<string, unknown>
    const seconds = Number(msg.properties.timestamp)
    return {
        id: typeof msg.properties.messageId === "string" && msg.properties.messageId ? msg.properties.messageId : randomUUID(),
        key: typeof h[HEADERS.key] === "string" ? (h[HEADERS.key] as string) : msg.fields.routingKey,
        attempt: (Number(h[HEADERS.tries]) || 0) + 1,
        publishedAt: seconds > 0 ? new Date(seconds * 1000) : null,
        firstFailedAt: date(h[HEADERS.firstFailedAt]),
        manual: h[HEADERS.manual] === true,
        done: new Set(Array.isArray(h[HEADERS.done]) ? (h[HEADERS.done] as unknown[]).map(String) : []),
    }
}

/** Con qué se publica un evento: el `messageId` es lo que permite no repetir lo ya hecho */
export const eventProperties = (now = new Date()): Options.Publish =>
    ({ persistent: true, contentType: "application/json", messageId: randomUUID(), timestamp: Math.floor(now.getTime() / 1000) })

/** El contenido no se puede ni leer: reintentarlo no sirve de nada, va directo a los fallidos */
export class UnreadableEvent extends Error { }

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 300)

/** A qué cola va un mensaje que acaba de fallar, y con qué cabeceras */
export function afterFailure(queue: string, ctx: EventContext, err: unknown, now = new Date(), delays: readonly number[] = RETRY_DELAYS_MS): { queue: string; delayMs: number | null; options: Options.Publish } {
    const delayMs = err instanceof UnreadableEvent ? null : delays[ctx.attempt - 1] ?? null
    return {
        queue: delayMs === null ? failedQueue(queue) : retryQueue(queue, delayMs),
        delayMs,
        options: {
            persistent: true,
            contentType: "application/json",
            messageId: ctx.id,
            ...(ctx.publishedAt ? { timestamp: Math.floor(ctx.publishedAt.getTime() / 1000) } : {}),
            // Cabeceras nuevas, sin arrastrar el `x-death` de RabbitMQ: con él puede tomar un segundo paso
            // por la misma cola de espera por un bucle y tirar el mensaje
            headers: {
                [HEADERS.key]: ctx.key,
                [HEADERS.tries]: ctx.attempt,
                [HEADERS.error]: errorText(err),
                [HEADERS.firstFailedAt]: (ctx.firstFailedAt ?? now).toISOString(),
                [HEADERS.failedAt]: now.toISOString(),
                [HEADERS.done]: [...ctx.done],
                [HEADERS.manual]: ctx.manual,
            },
        },
    }
}

const assertFailed = (ch: Channel, queue: string) =>
    ch.assertQueue(failedQueue(queue), { durable: true, arguments: { "x-max-length": FAILED_MAX, "x-message-ttl": FAILED_TTL_MS } })

/** Las colas de espera y la de fallidos de una cola */
export async function assertRetryQueues(ch: Channel, queue: string, delays: readonly number[] = RETRY_DELAYS_MS): Promise<void> {
    for (const ms of delays) {
        await ch.assertQueue(retryQueue(queue, ms), {
            durable: true,
            arguments: { "x-message-ttl": ms, "x-dead-letter-exchange": "", "x-dead-letter-routing-key": queue },
        })
    }
    await assertFailed(ch, queue)
}

/** Un mensaje en la cola de fallidos */
export interface FailedMessage {
    id: string
    queue: string
    key: string
    error: string
    /** veces que se ha intentado */
    tries: number
    publishedAt: string | null
    firstFailedAt: string | null
    failedAt: string | null
    /** el contenido del evento (null si no se puede leer) */
    content: unknown
}

function toFailed(queue: string, msg: GetMessage): FailedMessage {
    const h = (msg.properties.headers ?? {}) as Record<string, unknown>
    const ctx = contextOf(msg)
    let content: unknown = null
    try { content = JSON.parse(msg.content.toString()) } catch { /* no se puede leer */ }
    return {
        id: ctx.id, queue, key: ctx.key, error: String(h[HEADERS.error] ?? ""), tries: Number(h[HEADERS.tries]) || 0,
        publishedAt: ctx.publishedAt?.toISOString() ?? null, firstFailedAt: ctx.firstFailedAt?.toISOString() ?? null,
        failedAt: date(h[HEADERS.failedAt])?.toISOString() ?? null, content,
    }
}

/** Quien presta un canal (MqConnection.withChannel) */
export interface ChannelSource { withChannel<T>(fn: (ch: ConfirmChannel) => Promise<T>): Promise<T> }

/**
 * Los eventos fallidos de unas colas, para el panel: verlos, volver a mandarlos o descartarlos. Viven en
 * RabbitMQ: para mirarlos se cogen sin confirmar y, al cerrar el canal, vuelven a su sitio.
 */
export class FailedEvents {
    /** De una en una: dos a la vez se quitarían los mensajes mientras los miran */
    private turn: Promise<unknown> = Promise.resolve()

    constructor(private readonly mq: ChannelSource, private readonly queues: readonly string[]) { }

    count(): Promise<number> {
        return this.mq.withChannel(async (ch) => {
            let n = 0
            for (const q of this.queues) n += (await assertFailed(ch, q)).messageCount
            return n
        })
    }

    /** Del último en fallar al primero */
    async list(): Promise<FailedMessage[]> {
        const out: FailedMessage[] = []
        await this.each(async (_ch, _msg, item) => { out.push(item) })
        return out.sort((a, b) => (b.failedAt ?? "").localeCompare(a.failedAt ?? ""))
    }

    /** Los manda otra vez a su cola, con sus tres reintentos por delante. Devuelve cuántos */
    retry(ids: readonly string[] | null): Promise<number> {
        return this.take(ids, async (ch, msg, item) => {
            const ctx = contextOf(msg)
            const { options } = afterFailure(item.queue, { ...ctx, attempt: 0, manual: true }, item.error)
            // Sin su cola (el servicio no ha arrancado nunca), RabbitMQ lo tiraría
            await ch.assertQueue(item.queue, { durable: true })
            ch.sendToQueue(item.queue, msg.content, options)
            await ch.waitForConfirms()
        })
    }

    discard(ids: readonly string[] | null): Promise<number> {
        return this.take(ids, async () => { })
    }

    private async take(ids: readonly string[] | null, fn: (ch: ConfirmChannel, msg: GetMessage, item: FailedMessage) => Promise<void>): Promise<number> {
        const wanted = ids && new Set(ids)
        let n = 0
        await this.each(async (ch, msg, item) => {
            if (wanted && !wanted.has(item.id)) return
            await fn(ch, msg, item)
            ch.ack(msg)
            n++
        })
        return n
    }

    private each(fn: (ch: ConfirmChannel, msg: GetMessage, item: FailedMessage) => Promise<void>): Promise<void> {
        const run = this.turn.then(() => this.mq.withChannel(async (ch) => {
            for (const q of this.queues) {
                // Solo los que había al empezar
                let left = (await assertFailed(ch, q)).messageCount
                while (left-- > 0) {
                    const msg = await ch.get(failedQueue(q))
                    if (!msg) break
                    await fn(ch, msg, toFailed(q, msg))
                }
            }
        }))
        this.turn = run.catch(() => undefined)
        return run
    }
}
