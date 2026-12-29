import { afterEach, beforeEach, expect, it } from "vitest"
import { FailedEvents, MqConnection, type EventContext } from "../src/index"

const DELAYS = [150, 250, 350]
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function until<T>(get: () => T | Promise<T>, ok: (v: T) => boolean, ms = 6000): Promise<T> {
    const end = Date.now() + ms
    for (; ;) {
        const v = await get()
        if (ok(v)) return v
        if (Date.now() > end) throw new Error(`No ha llegado a tiempo: ${JSON.stringify(v)}`)
        await sleep(20)
    }
}

/** Lo que tiene que cumplir un evento que falla, con el RabbitMQ que sea */
export function eventScenarios(url: string) {
    let mq: MqConnection, failed: FailedEvents, queue: string, key: string
    beforeEach(async () => {
        const id = Math.random().toString(36).slice(2, 8)
        queue = `test.${id}`
        key = `test${id}.hola`
        mq = new MqConnection({ url, name: "test", eventRetryDelaysMs: DELAYS })
        await mq.start()
        failed = new FailedEvents(mq, [queue])
    })
    afterEach(async () => {
        await mq.withChannel(async (ch) => {
            for (const q of [queue, `${queue}.failed`, ...DELAYS.map((d) => `${queue}.retry.${d / 1000}s`)]) await ch.deleteQueue?.(q)
        }).catch(() => undefined)
        await mq.close()
    })

    it("si falla se reintenta más tarde, con la misma id, la routing key de verdad y lo ya hecho", async () => {
        const seen: (Pick<EventContext, "id" | "key" | "attempt"> & { content: unknown; done: string[]; at: number })[] = []
        await mq.consumeKeys(queue, [key], async (k, content, ctx) => {
            seen.push({ id: ctx.id, key: k, attempt: ctx.attempt, content, done: [...ctx.done], at: Date.now() })
            ctx.done.add(`parte ${ctx.attempt}`)
            if (ctx.attempt < 3) throw new Error("todavía no")
        })
        await mq.publish(key, { n: 1 })
        await until(() => seen.length, (n) => n === 3)
        expect(seen.map((s) => [s.key, s.attempt, s.content])).toEqual([[key, 1, { n: 1 }], [key, 2, { n: 1 }], [key, 3, { n: 1 }]])
        expect(new Set(seen.map((s) => s.id)).size).toBe(1)
        expect(seen.map((s) => s.done)).toEqual([[], ["parte 1"], ["parte 1", "parte 2"]])
        expect(seen[1]!.at - seen[0]!.at).toBeGreaterThanOrEqual(DELAYS[0]! - 20)
        await sleep(500)
        expect(seen).toHaveLength(3)
        expect(await failed.count()).toBe(0)
    })

    it("mientras uno espera, los demás siguen pasando", async () => {
        const ok: number[] = []
        await mq.consume(queue, key, async (content) => {
            const { n } = content as { n: number }
            if (n === 1 && !ok.includes(2)) throw new Error("primero el otro")
            ok.push(n)
        })
        await mq.publish(key, { n: 1 })
        await mq.publish(key, { n: 2 })
        await until(() => ok.length, (n) => n === 2)
        expect(ok).toEqual([2, 1])
    })

    it("tras tres reintentos se guarda en los fallidos; mirarlo no lo quita y reintentarlo empieza de cero", async () => {
        let broken = true
        const seen: EventContext[] = []
        await mq.consume(queue, key, async (_content, ctx) => {
            seen.push(ctx)
            if (broken) throw new Error("base caída")
        })
        await mq.publish(key, { matchId: 7 })
        await until(() => failed.count(), (n) => n === 1)
        expect(seen.map((s) => s.attempt)).toEqual([1, 2, 3, 4])

        const [item] = await failed.list()
        expect(item).toMatchObject({ id: seen[0]!.id, queue, key, error: "base caída", tries: 4, content: { matchId: 7 } })
        expect(Date.parse(item!.failedAt!)).toBeGreaterThan(Date.parse(item!.firstFailedAt!))
        await until(() => failed.count(), (n) => n === 1)

        // Sigue roto: vuelve a pasar por los tres reintentos (RabbitMQ no lo toma por un bucle)
        expect(await failed.retry([item!.id])).toBe(1)
        await until(() => seen.length, (n) => n === 8)
        await until(() => failed.count(), (n) => n === 1)
        expect(seen.slice(4).map((s) => [s.id === item!.id, s.attempt, s.manual])).toEqual([[true, 1, true], [true, 2, true], [true, 3, true], [true, 4, true]])

        broken = false
        expect(await failed.retry(null)).toBe(1)
        await until(() => seen.length, (n) => n === 9)
        await sleep(100)
        expect(await failed.count()).toBe(0)
    }, 20_000)

    it("descartar quita solo los elegidos", async () => {
        await mq.consume(queue, key, async () => { throw new Error("no") })
        for (const n of [1, 2]) await mq.publish(key, { n })
        await until(() => failed.count(), (n) => n === 2)
        const list = await failed.list()
        const one = list.find((f) => (f.content as { n: number }).n === 1)!
        expect(await failed.discard([one.id, "otra"])).toBe(1)
        await until(() => failed.count(), (n) => n === 1)
        expect((await failed.list()).map((f) => f.content)).toEqual([{ n: 2 }])
    })

    it("lo que no se puede leer va directo a los fallidos, sin reintentos", async () => {
        let calls = 0
        await mq.consume(queue, key, async () => { calls++ })
        await mq.withChannel(async (ch) => {
            ch.sendToQueue(queue, Buffer.from("{esto no"), { persistent: true })
            await ch.waitForConfirms()
        })
        await until(() => failed.count(), (n) => n === 1)
        expect(await failed.list()).toMatchObject([{ tries: 1, content: null, publishedAt: null, error: "El contenido del evento no es JSON" }])
        expect(calls).toBe(0)
    })
}
