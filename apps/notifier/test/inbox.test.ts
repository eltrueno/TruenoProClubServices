/** Un evento que se reintenta (src/inbox.ts y saveOnce de src/store.ts), con un Mongo en memoria: ni se pierde ni se repite */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { MongoMemoryServer } from "mongodb-memory-server"
import mongoose from "mongoose"
import type { EventContext } from "@trueno-proclub-services/mq"
import { NOTIFY_PREFS_DEFAULTS, type NotificationBody } from "@trueno-proclub-services/shared"
import type { InboxDeps } from "../src/inbox.js"
import type { Draft } from "../src/notifications.js"
import type { PushJob } from "../src/push.js"

const mongod = await MongoMemoryServer.create()
process.env.SHARED_DB_NAME = "shared_test"
const { NotificationModel } = await import("@trueno-proclub-services/shared/models")
const store = await import("../src/store.js")
const { sendDrafts } = await import("../src/inbox.js")

const totm = (week: number) => ({ kind: "totm", data: { playerId: "p", playerName: "P", period: `20${week}-01`, position: "forward", rating: 8, star: false } }) as NotificationBody
const draft = (userId: string, group: string | null = null, week = 50): Draft => ({ userId, group, notification: totm(week), push: { title: "t", body: "b", url: "/", tag: "x" } })
const event = (over: Partial<EventContext> = {}): EventContext => ({ id: "ev1", key: "totm.player", attempt: 1, publishedAt: new Date(), firstFailedAt: null, manual: false, done: new Set(), ...over })
const weeks = async (userId: string) => (await store.history(userId)).items.map((i) => Number((i.data as { period: string }).period.slice(2, 4)))

let pushes: PushJob[], delivered: string[], broken: Set<string>
const deps: InboxDeps = {
    readPrefs: async (ids) => new Map(ids.map((id) => [id, NOTIFY_PREFS_DEFAULTS])),
    save: async (club, d, once) => {
        if (broken.has(d.userId)) throw new Error("base caída")
        return once ? store.saveOnce(club, d, once.eventKey, once.since) : store.save(club, d)
    },
    deliver: async (_club, userId) => { delivered.push(userId) },
    push: (job) => { pushes.push(job) },
}

beforeAll(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    await mongoose.connect(mongod.getUri("club_test"))
    await NotificationModel.init()
})
beforeEach(async () => { pushes = []; delivered = []; broken = new Set(); await NotificationModel.deleteMany({}) })
afterAll(async () => { await mongoose.disconnect(); await mongod.stop() })

describe("un evento que se reintenta", () => {
    it("solo guarda lo que faltaba y no manda otro push", async () => {
        const drafts = [draft("a"), draft("b"), draft("a", null, 51)]
        broken.add("b")
        const ctx = event()
        await expect(sendDrafts(deps, "city", drafts, ctx)).rejects.toThrow("base caída")
        // La que falla no deja sin la suya a las demás
        expect(delivered).toEqual(["a", "a"])
        expect(pushes).toHaveLength(3)

        broken.clear()
        const again = event({ attempt: 2, firstFailedAt: new Date(), done: ctx.done })
        expect(await sendDrafts(deps, "city", drafts, again)).toEqual({ saved: 1, pushed: 0 })
        expect(delivered).toEqual(["a", "a", "b"])
        expect([(await weeks("a")).sort(), await weeks("b")]).toEqual([[50, 51], [50]])
    })

    it("si RabbitMQ lo entrega dos veces, no se duplica", async () => {
        await sendDrafts(deps, "city", [draft("a")], event())
        expect((await sendDrafts(deps, "city", [draft("a")], event())).saved).toBe(0)
        expect(await weeks("a")).toEqual([50])
        // Otro evento igual sí es otra notificación
        await sendDrafts(deps, "city", [draft("a")], event({ id: "ev2" }))
        expect(await weeks("a")).toEqual([50, 50])
    })

    it("si mientras tanto ha llegado algo más nuevo del mismo grupo, no lo pisa", async () => {
        await store.save("city", draft("a", "streak:wins", 48), new Date(Date.now() - 60_000))
        const firstFailedAt = new Date(Date.now() - 30_000)
        await sendDrafts(deps, "city", [draft("a", "streak:wins", 51)], event({ id: "nuevo" }))
        expect((await sendDrafts(deps, "city", [draft("a", "streak:wins", 50)], event({ attempt: 2, firstFailedAt }))).saved).toBe(0)
        expect(await weeks("a")).toEqual([51])
    })

    it("reintentado horas después desde el panel: a la campana sí, al móvil ya no", async () => {
        const old = new Date(Date.now() - 5 * 60 * 60_000)
        expect(await sendDrafts(deps, "city", [draft("a")], event({ publishedAt: old, firstFailedAt: old, manual: true }))).toEqual({ saved: 1, pushed: 0 })
    })

    it("sin evento (el bot del mercado, por HTTP), un fallo no lanza", async () => {
        broken.add("a")
        expect(await sendDrafts(deps, "community", [draft("a"), draft("b")])).toEqual({ saved: 1, pushed: 2 })
    })
})
