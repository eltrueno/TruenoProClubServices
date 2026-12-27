/**
 * Preferencias de notificaciones (services/notifyPrefsService.ts) contra un Mongo real (en memoria):
 * quien no ha guardado nada parte de lo de antes (campos de la cuenta y `push_prefs`).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { MongoMemoryServer } from "mongodb-memory-server"
import { ObjectId } from "mongodb"
import { NOTIFY_PREFS_DEFAULTS } from "@trueno-proclub-services/shared"

const mongod = await MongoMemoryServer.create()
process.env.MONGODB_URI = mongod.getUri()
process.env.DBNAME = "notifyprefstest"

const { connectToDatabase, db } = await import("../src/db/index.js")
const { notifyPrefsService, fromLegacy } = await import("../src/services/notifyPrefsService.js")

beforeAll(async () => { await connectToDatabase() })
afterAll(async () => { await mongod.stop() })

describe("fromLegacy", () => {
    it("sin nada, los de por defecto", () => {
        expect(fromLegacy(null, null)).toEqual(NOTIFY_PREFS_DEFAULTS)
    })
    it("los campos de antes, a su sitio", () => {
        const p = fromLegacy({ notifyStreaks: false, notifyTeamStreaks: null }, { achievement: false })
        expect(p.web).toMatchObject({ achievement: true, streak: false, teamStreak: true })
        expect(p.push).toMatchObject({ achievement: false, account: true, match: false })
    })
})

describe("notifyPrefsService", () => {
    it("parte de lo de antes y, al cambiar algo, lo guarda todo junto", async () => {
        const _id = new ObjectId()
        const id = _id.toString()
        await db.collection("user").insertOne({ _id, name: "x", email: "x@x.test", notifyAchievements: false })
        await db.collection("push_prefs").insertOne({ _id: id as unknown as ObjectId, account: false })

        expect((await notifyPrefsService.get(id)).web.achievement).toBe(false)
        const next = await notifyPrefsService.set(id, "push", "match", true)
        expect(next.web.achievement).toBe(false)
        expect(next.push).toMatchObject({ account: false, match: true })
        // Ya no depende de lo de antes
        await db.collection("user").updateOne({ _id }, { $set: { notifyAchievements: true } })
        expect((await notifyPrefsService.get(id)).web.achievement).toBe(false)
    })

    it("a quién avisar de un directo: solo quien lo ha encendido, por cada sitio", async () => {
        const a = new ObjectId().toString(), b = new ObjectId().toString(), c = new ObjectId().toString()
        await notifyPrefsService.set(a, "push", "stream", true)
        await notifyPrefsService.set(b, "web", "stream", true)
        await notifyPrefsService.set(c, "push", "match", true)
        expect(await notifyPrefsService.audience("stream")).toEqual({ web: [b], push: [a] })
    })

    it("quién quiere un tipo por un sitio", async () => {
        const a = new ObjectId().toString(), b = new ObjectId().toString()
        await notifyPrefsService.set(b, "push", "streak", false)
        expect(await notifyPrefsService.wanting([a, b], "push", "streak")).toEqual([a])
        expect(await notifyPrefsService.wanting([a, b], "push", "match")).toEqual([])
    })
})
