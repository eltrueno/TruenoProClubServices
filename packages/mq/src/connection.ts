import { connect, type Channel, type ChannelModel, type ConfirmChannel, type ConsumeMessage } from "amqplib"
import { RpcError } from "./rpc.js"
import { UnreadableEvent, afterFailure, assertRetryQueues, contextOf, eventProperties, type EventContext } from "./retry.js"

/**
 * Conexión a RabbitMQ compartida por el api y el worker (antes cada uno tenía la suya, casi igual).
 *
 * - Se reconecta sola (cada 5 s) y, en cada conexión, vuelve a montar lo que se haya registrado con
 *   `onReady` (consumidores, el canal del RPC…).
 * - `publish` va por un canal con confirmaciones: true = el mensaje está en RabbitMQ.
 * - `consume` ata una cola durable al exchange `events` y procesa de uno en uno. Lo que falla se
 *   reintenta más tarde y, si no hay manera, se guarda en los fallidos (retry.ts).
 * - Sin URL no se conecta: `publish` devuelve false y el RPC dice que no está disponible.
 */

export const EXCHANGE_NAME = "events"

export type ReadyHook = (conn: ChannelModel) => Promise<void>

export interface MqConnectionOptions {
    url: string
    /** para el log: "api", "worker"… */
    name: string
    /** espera entre reintentos de conexión (ms) */
    retryMs?: number
    /** cuánto se espera para reintentar un evento que falla (por defecto, RETRY_DELAYS_MS) */
    eventRetryDelaysMs?: readonly number[]
}

export class MqConnection {
    private conn: ChannelModel | null = null
    private pubChannel: ConfirmChannel | null = null
    private connecting: Promise<void> | null = null
    private retryTimer: ReturnType<typeof setTimeout> | null = null
    private closed = false
    private readonly hooks: ReadyHook[] = []
    private readonly downHooks: (() => void)[] = []

    constructor(private readonly opts: MqConnectionOptions) { }

    get enabled(): boolean { return !!this.opts.url }
    get connected(): boolean { return !!this.conn && !!this.pubChannel }

    /** Se ejecuta en cada (re)conexión, y ya mismo si está conectada */
    async onReady(hook: ReadyHook): Promise<void> {
        this.hooks.push(hook)
        if (this.conn) await this.runHook(this.conn, hook)
    }

    /** Se ejecuta cuando se pierde la conexión (p. ej. para soltar las llamadas RPC pendientes) */
    onDown(hook: () => void): void {
        this.downHooks.push(hook)
    }

    /** Primer intento de conexión. No lanza: si falla, lo dice en el log y reintenta solo */
    start(): Promise<void> {
        if (!this.enabled) {
            console.warn(`[RabbitMQ:${this.opts.name}] disabled (no RABBITMQ_URL)`)
            return Promise.resolve()
        }
        return this.connect()
    }

    private connect(): Promise<void> {
        if (!this.enabled || this.closed || this.conn) return Promise.resolve()
        if (this.connecting) return this.connecting
        this.connecting = (async () => {
            try {
                const conn = await connect(this.opts.url)
                conn.on("error", (err) => console.error(`[RabbitMQ:${this.opts.name}] Connection error`, err))
                conn.on("close", () => this.handleDown(conn))
                const ch = await conn.createConfirmChannel()
                ch.on("error", (err) => console.error(`[RabbitMQ:${this.opts.name}] Channel error`, err))
                await ch.assertExchange(EXCHANGE_NAME, "topic", { durable: true })
                this.conn = conn
                this.pubChannel = ch
                console.log(`[RabbitMQ:${this.opts.name}] Connected`)
                for (const hook of this.hooks) await this.runHook(conn, hook)
            } catch (err) {
                console.error(`[RabbitMQ:${this.opts.name}] Connection failed:`, err instanceof Error ? err.message : err)
                this.scheduleRetry()
            } finally {
                this.connecting = null
            }
        })()
        return this.connecting
    }

    private async runHook(conn: ChannelModel, hook: ReadyHook) {
        try {
            await hook(conn)
        } catch (err) {
            console.error(`[RabbitMQ:${this.opts.name}] Setup error:`, err)
        }
    }

    private handleDown(conn: ChannelModel) {
        if (this.conn !== conn) return
        console.warn(`[RabbitMQ:${this.opts.name}] Connection closed`)
        this.conn = null
        this.pubChannel = null
        for (const hook of this.downHooks) hook()
        this.scheduleRetry()
    }

    private scheduleRetry() {
        if (this.closed || this.retryTimer) return
        this.retryTimer = setTimeout(() => {
            this.retryTimer = null
            void this.connect()
        }, this.opts.retryMs ?? 5000)
    }

    /** Publica en el exchange `events` y espera la confirmación del broker */
    async publish(routingKey: string, payload: unknown): Promise<boolean> {
        if (!this.pubChannel) await this.connect()
        const ch = this.pubChannel
        if (!ch) return false
        try {
            ch.publish(EXCHANGE_NAME, routingKey, Buffer.from(JSON.stringify(payload)), eventProperties())
            await ch.waitForConfirms()
            return true
        } catch (err) {
            console.error(`[RabbitMQ:${this.opts.name}] Publish error on ${routingKey}:`, err)
            return false
        }
    }

    /** Un canal para una cosa suelta (se cierra al acabar). Sin conexión, RpcError `unavailable` */
    async withChannel<T>(fn: (ch: ConfirmChannel) => Promise<T>): Promise<T> {
        if (!this.conn) throw new RpcError("unavailable", "Sin conexión con RabbitMQ")
        const ch = await this.conn.createConfirmChannel()
        ch.on("error", (err) => console.error(`[RabbitMQ:${this.opts.name}] Channel error`, err))
        try {
            return await fn(ch)
        } finally {
            await ch.close().catch(() => undefined)
        }
    }

    /**
     * Cola durable atada a `routingKey`, en un canal propio y de uno en uno. El mensaje se confirma al
     * terminar el handler; si falla, se reintenta (ver retry.ts), así que el handler tiene que poder
     * repetirse: `ctx.id` es el mismo en todos los intentos.
     */
    async consume(queue: string, routingKey: string, handler: (content: unknown, ctx: EventContext) => Promise<void>): Promise<void> {
        await this.consumeKeys(queue, [routingKey], (_key, content, ctx) => handler(content, ctx))
    }

    /**
     * Como `consume`, pero una sola cola durable para varias routing keys (el handler recibe cuál).
     * Con varias réplicas consumiendo la misma cola, cada mensaje lo trata solo una.
     */
    async consumeKeys(queue: string, routingKeys: string[], handler: (routingKey: string, content: unknown, ctx: EventContext) => Promise<void>): Promise<void> {
        const what = routingKeys.join(", ")
        await this.onReady(this.keepAlive(`'${what}' on '${queue}'`, async (conn) => {
            const ch: ConfirmChannel = await conn.createConfirmChannel()
            ch.on("error", (err) => console.error(`[RabbitMQ:${this.opts.name}] Channel error (${queue})`, err))
            await ch.assertQueue(queue, { durable: true })
            await assertRetryQueues(ch, queue, this.opts.eventRetryDelaysMs)
            for (const key of routingKeys) await ch.bindQueue(queue, EXCHANGE_NAME, key)
            await ch.prefetch(1)
            await ch.consume(queue, async (msg: ConsumeMessage | null) => {
                // null: RabbitMQ ha cancelado el consumidor. Se cierra el canal y keepAlive lo monta otra vez
                if (!msg) return void ch.close().catch(() => undefined)
                const ctx = contextOf(msg)
                try {
                    try {
                        await handler(ctx.key, readJson(msg), ctx)
                    } catch (err) {
                        const next = afterFailure(queue, ctx, err, new Date(), this.opts.eventRetryDelaysMs)
                        console.error(`[RabbitMQ:${this.opts.name}] Error handling ${ctx.key} (attempt ${ctx.attempt}, ${next.delayMs === null ? "moved to failed" : `retry in ${next.delayMs / 1000} s`}):`, err)
                        ch.sendToQueue(next.queue, msg.content, next.options)
                        await ch.waitForConfirms()
                    }
                    ch.ack(msg)
                } catch (err) {
                    // Ni confirmar ni apartarlo (se ha caído el canal…): sin confirmar, RabbitMQ lo vuelve a dar
                    console.error(`[RabbitMQ:${this.opts.name}] ${ctx.key} could not be settled, it will be redelivered:`, err instanceof Error ? err.message : err)
                    await ch.close().catch(() => undefined)
                }
            })
            console.info(`[RabbitMQ:${this.opts.name}] Consuming '${what}' on queue '${queue}'`)
            return ch
        }))
    }

    /**
     * Un consumidor que no se queda muerto: si se cierra su canal (error de canal, consumidor cancelado
     * por RabbitMQ…) con la conexión todavía viva, se vuelve a montar (cada 5 s hasta que salga). Si cae
     * la conexión entera, ya lo monta otra vez la reconexión (onReady).
     */
    private keepAlive(what: string, setup: (conn: ChannelModel) => Promise<Channel>): ReadyHook {
        const run = async (conn: ChannelModel): Promise<void> => {
            if (this.closed || this.conn !== conn) return
            try {
                const ch = await setup(conn)
                ch.on("close", () => {
                    if (this.closed || this.conn !== conn) return
                    console.warn(`[RabbitMQ:${this.opts.name}] Channel closed (${what}): setting it up again`)
                    setTimeout(() => void run(conn), 1000)
                })
            } catch (err) {
                if (this.closed || this.conn !== conn) return
                console.error(`[RabbitMQ:${this.opts.name}] Setup error (${what}), retrying:`, err instanceof Error ? err.message : err)
                setTimeout(() => void run(conn), this.opts.retryMs ?? 5000)
            }
        }
        return run
    }

    /**
     * Escucha varias routing keys en una cola propia y temporal (nombre de RabbitMQ, exclusiva, se
     * borra al desconectar): para quien solo reenvía lo que pasa en ese momento (el notifier), sin
     * quitarle mensajes a las colas durables del bot o del worker ni acumular nada si se para.
     */
    async subscribe(routingKeys: string[], handler: (routingKey: string, content: unknown) => void): Promise<void> {
        await this.onReady(this.keepAlive(`subscribe ${routingKeys.join(", ")}`, async (conn) => {
            const ch: Channel = await conn.createChannel()
            ch.on("error", (err) => console.error(`[RabbitMQ:${this.opts.name}] Channel error (subscribe)`, err))
            const { queue } = await ch.assertQueue("", { exclusive: true, autoDelete: true, durable: false })
            for (const key of routingKeys) await ch.bindQueue(queue, EXCHANGE_NAME, key)
            await ch.consume(queue, (msg) => {
                // null: RabbitMQ ha cancelado el consumidor. Se cierra el canal y keepAlive lo monta otra vez
                if (!msg) return void ch.close().catch(() => undefined)
                try {
                    handler(msg.fields.routingKey, JSON.parse(msg.content.toString()))
                } catch (err) {
                    console.error(`[RabbitMQ:${this.opts.name}] Error handling ${msg.fields.routingKey}:`, err)
                }
            }, { noAck: true })
            console.info(`[RabbitMQ:${this.opts.name}] Subscribed to ${routingKeys.join(", ")}`)
            return ch
        }))
    }

    async close(): Promise<void> {
        this.closed = true
        if (this.retryTimer) clearTimeout(this.retryTimer)
        const conn = this.conn
        this.conn = null
        this.pubChannel = null
        await conn?.close().catch(() => undefined)
    }
}

function readJson(msg: ConsumeMessage): unknown {
    try {
        return JSON.parse(msg.content.toString())
    } catch {
        throw new UnreadableEvent("El contenido del evento no es JSON")
    }
}
