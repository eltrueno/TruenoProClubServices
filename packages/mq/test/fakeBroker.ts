import { EventEmitter } from "node:events"

/**
 * Un RabbitMQ de mentira con lo que usa packages/mq: exchange `events`, colas con caducidad que devuelven
 * a otra cola, `get`, y lo no confirmado que vuelve al cerrar el canal. Las mismas pruebas se pasan contra
 * uno de verdad en GitHub (events.rabbit.test.ts).
 */
interface Msg { content: Buffer; routingKey: string; properties: Record<string, unknown>; redelivered?: boolean }
interface Queue { messages: Msg[]; ttl?: number; to?: string; consumer?: { ch: FakeChannel; cb: (m: unknown) => void; prefetch: number } }

export class FakeBroker {
    queues = new Map<string, Queue>()
    private bindings: { key: string; queue: string }[] = []

    assert(name: string, args: Record<string, unknown> = {}) {
        if (!this.queues.has(name)) this.queues.set(name, { messages: [], ttl: args["x-message-ttl"] as number | undefined, to: args["x-dead-letter-routing-key"] as string | undefined })
        const q = this.queues.get(name)!
        return { queue: name, messageCount: q.messages.length, consumerCount: q.consumer ? 1 : 0 }
    }
    bind(queue: string, key: string) { this.bindings.push({ key, queue }) }
    publish(key: string, msg: Msg) {
        const match = (pattern: string) => new RegExp(`^${pattern.replace(/\./g, "\\.").replace(/\*/g, "[^.]+")}$`).test(key)
        for (const queue of new Set(this.bindings.filter((b) => match(b.key)).map((b) => b.queue))) this.push(queue, { ...msg, routingKey: key })
    }
    push(name: string, msg: Msg, front = false) {
        const q = this.queues.get(name)
        if (!q) return
        if (front) q.messages.unshift(msg)
        else q.messages.push(msg)
        if (q.ttl && q.to) {
            setTimeout(() => {
                const i = q.messages.indexOf(msg)
                if (i < 0) return
                q.messages.splice(i, 1)
                // Como RabbitMQ: al caducar, la routing key pasa a ser la cola de destino y añade `x-death`
                const headers = { ...(msg.properties.headers as object), "x-death": [{ queue: name, reason: "expired" }] }
                this.push(q.to!, { ...msg, routingKey: q.to!, properties: { ...msg.properties, headers } })
            }, q.ttl)
        }
        this.pump(name)
    }
    pump(name: string) {
        const q = this.queues.get(name)
        while (q?.consumer && q.messages.length && q.consumer.ch.unacked.size < q.consumer.prefetch) {
            const { ch, cb } = q.consumer
            const m = ch.take(name, q.messages.shift()!)
            setImmediate(() => cb(m))
        }
    }
}

class FakeChannel extends EventEmitter {
    unacked = new Map<number, { queue: string; msg: Msg }>()
    private tag = 0
    private prefetchCount = Infinity
    private closed = false
    constructor(private readonly broker: FakeBroker) { super() }

    take(queue: string, msg: Msg) {
        const deliveryTag = ++this.tag
        this.unacked.set(deliveryTag, { queue, msg })
        return { content: msg.content, properties: msg.properties, fields: { routingKey: msg.routingKey, deliveryTag, redelivered: !!msg.redelivered } }
    }
    async assertExchange() { }
    async assertQueue(name: string, opts?: { arguments?: Record<string, unknown> }) { return this.broker.assert(name, opts?.arguments) }
    async bindQueue(queue: string, _ex: string, key: string) { this.broker.bind(queue, key) }
    async prefetch(n: number) { this.prefetchCount = n }
    async consume(queue: string, cb: (m: unknown) => void) {
        this.broker.queues.get(queue)!.consumer = { ch: this, cb, prefetch: this.prefetchCount }
        this.broker.pump(queue)
    }
    async get(queue: string) {
        const msg = this.broker.queues.get(queue)?.messages.shift()
        return msg ? this.take(queue, msg) : false
    }
    publish(_ex: string, routingKey: string, content: Buffer, properties: Record<string, unknown>) { this.broker.publish(routingKey, { content, routingKey, properties }) }
    sendToQueue(queue: string, content: Buffer, properties: Record<string, unknown>) {
        if (this.closed) throw new Error("Channel closed")
        this.broker.push(queue, { content, routingKey: queue, properties })
    }
    async waitForConfirms() { }
    ack(m: { fields: { deliveryTag: number } }) {
        if (this.closed) throw new Error("Channel closed")
        const u = this.unacked.get(m.fields.deliveryTag)
        this.unacked.delete(m.fields.deliveryTag)
        if (u) this.broker.pump(u.queue)
    }
    async close() {
        if (this.closed) throw new Error("Channel closed")
        this.closed = true
        for (const q of this.broker.queues.values()) if (q.consumer?.ch === this) q.consumer = undefined
        for (const { queue, msg } of [...this.unacked.values()].reverse()) this.broker.push(queue, { ...msg, redelivered: true }, true)
        this.unacked.clear()
        this.emit("close")
    }
}

export class FakeConnection extends EventEmitter {
    constructor(private readonly broker: FakeBroker) { super() }
    async createChannel() { return new FakeChannel(this.broker) }
    async createConfirmChannel() { return new FakeChannel(this.broker) }
    async close() { this.emit("close") }
}
