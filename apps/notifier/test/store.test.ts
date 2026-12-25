/** Las notificaciones guardadas (src/store.ts) contra un Mongo real en memoria: pisarse, historial y leídas */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { MongoMemoryServer } from "mongodb-memory-server"
import mongoose from "mongoose"
import type { NotificationBody } from "@trueno-proclub-services/shared"
import type { Draft } from "../src/notifications.js"

const mongod = await MongoMemoryServer.create()
process.env.SHARED_DB_NAME = "shared_test"
const { NotificationModel } = await import("@trueno-proclub-services/shared/models")
const store = await import("../src/store.js")

const account = { kind: "account", data: { event: "linked", playerId: "p", playerName: "P" } } as NotificationBody
const totw = { kind: "totw", data: { playerId: "p", playerName: "P", weekIso: "2026-W50", weekNumber: 50, position: "forward", avgRating: 8 } } as NotificationBody
const market = { kind: "market", data: { event: "match", listingId: "l", listingKind: "team", title: "T", who: null, section: null, url: null } } as NotificationBody
const draft = (notification: NotificationBody, group: string | null = null, userId = "u1"): Draft => ({ userId, group, notification, push: null })
const at = (min: number) => new Date(Date.UTC(2026, 11, 20, 12, min))

beforeAll(async () => { await mongoose.connect(mongod.getUri("club_test")) })
afterAll(async () => { await mongoose.disconnect(); await mongod.stop() })
beforeEach(async () => { await NotificationModel.deleteMany({}) })

describe("guardar", () => {
    it("las de un grupo se pisan solo mientras no se leen: las leídas se quedan en el historial", async () => {
        const a = await store.save("city", draft(totw, "match"), at(0))
        const b = await store.save("city", draft(totw, "match"), at(1))
        expect(b.replaces).toBe(a.item.id)
        await store.markRead("u1", { ids: [b.item.id] })
        const c = await store.save("city", draft(totw, "match"), at(2))
        expect(c.replaces).toBeNull()
        expect((await store.history("u1")).items.map((i) => i.id)).toEqual([c.item.id, b.item.id])
    })
})

describe("historial", () => {
    it("leídas y sin leer mezcladas por fecha, por páginas y sin perder las del mismo instante", async () => {
        const ids: string[] = []
        for (const min of [0, 1, 1, 1, 2]) ids.unshift((await store.save("city", draft(totw), at(min))).item.id)
        await store.markRead("u1", { ids: [ids[1]!, ids[4]!] })
        const seen: string[] = []
        let cursor: string | null = null
        do {
            const page = await store.history("u1", { limit: 2, cursor: store.parseCursor(cursor) })
            expect(page.unread).toBe(3)
            seen.push(...page.items.map((i) => i.id))
            cursor = page.next
        } while (cursor)
        expect(seen).toEqual(ids)
        expect((await store.history("u1", { unreadOnly: true })).items.map((i) => i.id)).toEqual([ids[0], ids[2], ids[3]])
    })

    it("filtros: un club, el mercado y la cuenta; y solo las de esa cuenta", async () => {
        await store.save("city", draft(totw), at(0))
        await store.save("united", draft(totw), at(1))
        await store.save("community", draft(market), at(2))
        await store.save("city", draft(account), at(3))
        await store.save("city", draft(totw, null, "u2"), at(4))
        const kinds = async (of?: string) => (await store.history("u1", { of })).items.map((i) => `${i.club}:${i.kind}`)
        expect(await kinds()).toEqual(["city:account", "community:market", "united:totw", "city:totw"])
        expect(await kinds("city")).toEqual(["city:totw"])
        expect(await kinds("market")).toEqual(["community:market"])
        expect(await kinds("account")).toEqual(["city:account"])
    })

    it("un cursor que no vale", () => {
        for (const v of [undefined, "", "abc", "12_xyz", "1".repeat(20) + "_" + "a".repeat(24)]) expect(store.parseCursor(v)).toBeNull()
    })
})
