/** El directo de Twitch (src/stream.ts): qué cambia y a quién le toca avisar, contra un Mongo real en memoria */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { MongoMemoryServer } from "mongodb-memory-server"
import mongoose from "mongoose"
import type { IStreamInfo, LiveEvent } from "@trueno-proclub-services/shared"
import { Hub, type Client } from "../src/hub.js"

const mongod = await MongoMemoryServer.create()
process.env.SHARED_DB_NAME = "shared_test"
const { StreamWatch, authStream, claimStream, isFresh, streamPush, touchStream } = await import("../src/stream.js")

const live = (extra: Partial<IStreamInfo> = {}): IStreamInfo => ({
    id: "s1", login: "canal", name: "Canal", title: "Clubes Pro", game: "EA Sports FC 27", viewers: 100,
    startedAt: "2026-12-27T18:00:00Z", url: "https://www.twitch.tv/canal", thumbnail: null, ...extra,
})
const at = (min: number) => new Date(Date.UTC(2026, 11, 27, 18, min))

beforeAll(async () => { await mongoose.connect(mongod.getUri("club_test")) })
afterAll(async () => { await mongoose.disconnect(); await mongod.stop() })

describe("StreamWatch", () => {
    it("la primera respuesta cuenta aunque no haya directo; repetida, no", () => {
        const w = new StreamWatch()
        expect(w.known).toBe(false)
        expect(w.update(null)).toBe(true)
        expect(w.known).toBe(true)
        expect(w.update(null)).toBe(false)
        expect(w.update(live())).toBe(true)
        expect(w.update(live())).toBe(false)
        expect(w.update(live({ viewers: 101 }))).toBe(true)
    })

    it("no se da por acabado hasta la segunda vez seguida", () => {
        const w = new StreamWatch()
        w.update(live())
        expect(w.update(null)).toBe(false)
        expect(w.current).not.toBeNull()
        w.update(live()) // era un fallo de Twitch: se empieza a contar de nuevo
        expect(w.update(null)).toBe(false)
        expect(w.update(null)).toBe(true)
        expect(w.current).toBeNull()
    })

    it("sin poder preguntar se queda como estaba, pero no para siempre", () => {
        const w = new StreamWatch()
        expect(w.update(undefined, 0)).toBe(false)
        expect(w.known).toBe(false)
        w.update(live(), 0)
        expect(w.update(undefined, 5 * 60_000)).toBe(false)
        expect(w.update(undefined, 11 * 60_000)).toBe(true)
        expect(w.current).toBeNull()
    })
})

describe("avisar", () => {
    beforeEach(async () => { await mongoose.connection.useDb("shared_test").collection("stream_state").deleteMany({}) })

    it("solo si acaba de empezar", () => {
        expect(isFresh(live(), at(5).getTime())).toBe(true)
        expect(isFresh(live(), at(40).getTime())).toBe(false)
    })

    it("una sola réplica, y no otra vez el mismo directo", async () => {
        const got = await Promise.all([claimStream("s1", at(0)), claimStream("s1", at(0)), claimStream("s1", at(0))])
        expect(got.filter(Boolean)).toHaveLength(1)
        expect(await claimStream("s1", at(200))).toBe(false)
    })

    it("si se corta y vuelve con otro id al rato, es el mismo; al día siguiente, otro", async () => {
        await claimStream("s1", at(0))
        await touchStream(at(120))
        expect(await claimStream("s2", at(130))).toBe(false)
        expect(await claimStream("s3", at(24 * 60))).toBe(true)
    })

    it("el push dice qué es y lleva a Twitch", () => {
        expect(streamPush(live())).toMatchObject({ kind: "stream", title: "🔴 Canal está en directo", body: "Clubes Pro · EA Sports FC 27", url: "https://www.twitch.tv/canal" })
        expect(streamPush(live({ title: "", game: null })).body).toBe("")
    })
})

describe("preguntar al auth", () => {
    it("con el token; un error no es «no hay directo»", async () => {
        const calls: [string, string][] = []
        const ok = authStream("https://auth.test", "tok", (async (url: string, init: RequestInit) => {
            calls.push([url, (init.headers as Record<string, string>).Authorization!])
            return new Response(JSON.stringify({ status: "success", data: null }))
        }) as typeof fetch)
        expect(await ok.current()).toBeNull()
        expect(calls).toEqual([["https://auth.test/api/v1/twitch/stream", "Bearer tok"]])
        const down = authStream("https://auth.test", "tok", (async () => new Response("{}", { status: 502 })) as typeof fetch)
        await expect(down.current()).rejects.toThrow("502")
    })
})

describe("Hub", () => {
    it("el directo es de todos los clubes", () => {
        const hub = new Hub()
        const got: LiveEvent[] = []
        const client = (clubs: string[]): Client => ({ clubs: new Set(clubs), admin: false, send: (_id, e) => got.push(e) })
        hub.add(client(["city"])); hub.add(client(["united"])); hub.add(client([]))
        expect(hub.sendNow({ type: "stream", club: "*", stream: live() }, "public")).toBe(3)
        expect(got).toHaveLength(3)
    })
})
