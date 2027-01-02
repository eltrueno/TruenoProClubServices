/** TOTM del derbi: guardar los derbis, cerrar el mes y avisar una sola vez aunque haya un worker por club */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { MongoMemoryServer } from "mongodb-memory-server"
import mongoose from "mongoose"
import { DerbyModel, MatchModel, PlayerIdentityModel, TotmModel, TotmSettingsModel, saveTotmSchedules } from "@trueno-proclub-services/shared/models"
import { announceTotm, closeTotms, listTotms, redoTotm, syncDerbies, totmDelay } from "../src/services/totm.service.js"
import { applyMaintenance, listMaintenance, previewMaintenance } from "../src/services/maintenance.js"

const published = vi.hoisted(() => ({ list: [] as [string, any][], up: true }))
vi.mock("../src/events/index.js", () => ({ getMqManager: () => ({ publish: async (key: string, payload: unknown) => { if (published.up) published.list.push([key, payload]); return published.up } }) }))

const mongod = await MongoMemoryServer.create()
const models = [DerbyModel, MatchModel, PlayerIdentityModel, TotmModel, TotmSettingsModel]
beforeAll(async () => { await mongoose.connect(mongod.getUri(), { dbName: "workertotmtest" }); await Promise.all(models.map((m) => (m as any).syncIndexes())) })
afterAll(async () => { await mongoose.disconnect(); await mongod.stop() })

const [CITY, UNITED] = [233, 999]
const at = (iso: string) => new Date(`${iso}+01:00`)
const p = (playerId: string, position: string, rating: number) => ({ playerId, playerName: `j${playerId}`, position, rating, secondsPlayed: 5400, goals: 1, assists: 0, shots: 3, saves: 0, goalsConceded: 1 })
const city = [p("1", "goalkeeper", 7), p("2", "defender", 8), p("3", "forward", 6)], united = [p("4", "goalkeeper", 6), p("5", "midfielder", 9)]
const match = (matchId: number, iso: string, o: object = {}) => ({
    _id: matchId, matchId, matchType: "friendly", timestamp: at(iso).getTime() / 1000, localTeam: true, result: "win", voided: false, processedAt: new Date(),
    localClub: { id: CITY, name: "CASEMURO CITY", matchStats: { goals: 2 }, players: city }, awayClub: { id: UNITED, name: "Casemuro United ", matchStats: { goals: 1 }, players: united }, ...o,
})
const four = () => [1, 2, 3, 4].map((i) => match(i, `2027-01-0${i}T20:00:00`))
beforeEach(async () => {
    published.list = []; published.up = true
    await Promise.all(models.map((m) => (m as any).deleteMany({})))
    await PlayerIdentityModel.collection.insertMany([["1", "a"], ["5", "e"], ["2", null]].map(([playerId, userId]) => ({ playerId, userId })) as any[])
})
const insert = (rows: object[]) => MatchModel.collection.insertMany(rows as any[])
const both = <T>(f: () => Promise<T>) => Promise.all([f(), f()])
const keys = () => published.list.map(([k, e]) => `${k}:${e.userId ?? e.period}`).sort()

describe("los derbis", () => {
    it("se guardan una vez, solo los de desde que empieza, y con el club que gana", async () => {
        await insert([...four(), match(5, "2026-12-31T20:30:00"), match(6, "2026-12-31T21:30:00", { result: "loose" }), match(7, "2027-01-05T20:00:00", { awayClub: { id: 5, name: "Otro", players: [] } })])
        await both(() => syncDerbies(CITY))
        expect((await DerbyModel.find().sort({ matchId: 1 }).lean()).map((d) => [d.matchId, d.period, d.winner])).toEqual([[1, "2027-01", CITY], [2, "2027-01", CITY], [3, "2027-01", CITY], [4, "2027-01", CITY], [6, "2027-01", UNITED]])
        expect(await syncDerbies(UNITED)).toBe(0)
    })
    it("los nulos: con que lo marque un club basta, y se puede deshacer", async () => {
        await insert(four())
        await syncDerbies(UNITED)
        await MatchModel.updateOne({ matchId: 1 }, { $set: { voided: true } })
        await syncDerbies(CITY)
        expect((await DerbyModel.findOne({ matchId: 1 }).lean())!.voidedIn).toEqual([CITY])
        await MatchModel.updateOne({ matchId: 1 }, { $set: { voided: false } })
        await syncDerbies(CITY)
        expect((await DerbyModel.findOne({ matchId: 1 }).lean())!.voidedIn).toEqual([])
    })
})

describe("cerrar y avisar", () => {
    const close = async (iso: string) => (await both(() => closeTotms(at(iso)))).flat()
    it("a las 21:00 del último día, uno solo, y avisa una vez a cada uno y una por club", async () => {
        await insert(four())
        await syncDerbies(CITY)
        expect(await close("2027-01-31T20:59:59")).toEqual([])
        expect(await close("2027-01-31T21:00:00")).toEqual(["2027-01"])
        expect(await TotmModel.find().lean()).toMatchObject([{ period: "2027-01", star: "1", closedAt: at("2027-01-31T21:00:00"), matches: [{ matchId: 4 }, {}, {}, {}] }])
        const now = at("2027-01-31T21:00:10")
        for (let i = 0; i < 2; i++) await Promise.all([announceTotm(CITY, now), announceTotm(UNITED, now)])
        expect(keys()).toEqual(["totm.new:2027-01", "totm.new:2027-01", "totm.player:a", "totm.player:e"])
        expect(published.list.find(([k]) => k === "totm.new")![1]).toMatchObject({ closedAt: at("2027-01-31T21:00:00").toISOString(), eleven: expect.any(Array), score: [{ clubId: CITY, wins: 4 }, { clubId: UNITED }] })
        expect(await listTotms(now)).toEqual([{ period: "2027-01", closedAt: at("2027-01-31T21:00:00").toISOString(), matches: 4, players: 4, star: "j1" }])
    })
    it("el que llega con el mes publicado cuenta para el siguiente", async () => {
        await insert(four())
        await syncDerbies(CITY)
        await close("2027-01-31T21:00:00")
        await insert([match(9, "2027-01-31T20:55:00"), match(10, "2027-01-31T21:10:00")])
        await both(() => syncDerbies(UNITED))
        expect((await DerbyModel.find({ matchId: { $gt: 4 } }).lean()).map((d) => d.period)).toEqual(["2027-02", "2027-02"])
        expect((await DerbyModel.find({ matchId: { $lt: 5 } }).lean()).every((d) => d.period === "2027-01")).toBe(true)
    })
    it("sin RabbitMQ se reintenta; días después ya no se avisa; y con pocos derbis, sin once ni avisos", async () => {
        await insert(four())
        await syncDerbies(CITY)
        await close("2027-01-31T21:00:00")
        published.up = false
        await announceTotm(CITY, at("2027-01-31T21:00:10"))
        published.up = true
        await announceTotm(CITY, at("2027-02-10T12:00:00"))
        expect(keys()).toEqual([])
        await announceTotm(CITY, at("2027-01-31T21:05:00"))
        expect(keys()).toEqual(["totm.new:2027-01", "totm.player:a", "totm.player:e"])
        published.list = []
        expect(await close("2027-03-01T10:00:00")).toEqual(["2027-02"])
        await announceTotm(CITY, at("2027-03-01T10:00:00"))
        expect([keys(), (await TotmModel.findOne({ period: "2027-02" }).lean())!.eleven]).toEqual([[], []])
    })
    it("rehacerlo avisa solo a quien entra nuevo y conserva cuándo se publicó", async () => {
        await insert(four().map((m, i) => (i ? m : { ...m, voided: true })))
        await insert([match(5, "2027-01-06T20:00:00", { awayClub: { id: UNITED, name: "Casemuro United", matchStats: { goals: 0 }, players: [p("4", "goalkeeper", 6)] } })])
        await syncDerbies(CITY)
        await DerbyModel.updateMany({ matchId: { $gt: 0 } }, { $pull: { "sides.1.players": { playerId: "5" } } } as any)
        await close("2027-01-31T21:00:00")
        await announceTotm(CITY, at("2027-01-31T21:00:10"))
        expect(keys()).toEqual(["totm.new:2027-01", "totm.player:a"])
        published.list = []
        await DerbyModel.updateMany({ matchId: { $in: [2, 3] } }, { $push: { "sides.1.players": p("5", "midfielder", 9) } } as any)
        expect(await redoTotm(CITY, "2027-01", false)).toEqual({ players: 4, joined: 1, announced: false })
        expect(keys()).toEqual(["totm.player:e"])
        expect((await TotmModel.findOne().lean())!.closedAt).toEqual(at("2027-01-31T21:00:00"))
        expect((await redoTotm(CITY, "2027-01", true)).announced).toBe(true)
    })
})

it("se prepara para salir a la hora, también si se cambia en el panel", async () => {
    const delay = (iso: string) => totmDelay(300_000, at(iso).getTime())
    expect([await delay("2027-01-31T20:54:00"), await delay("2027-01-31T20:58:00")]).toEqual([null, 121_000])
    await saveTotmSchedules([{ from: "2027-01", day: -1, hour: 20, minute: 15 }], "admin")
    expect([await delay("2027-01-30T20:14:00"), await delay("2027-01-31T20:58:00")]).toEqual([61_000, null])
    await insert(four())
    await syncDerbies(CITY)
    expect([await closeTotms(at("2027-01-30T20:14:59")), await closeTotms(at("2027-01-30T20:15:00"))]).toEqual([[], ["2027-01"]])
})

it("a los de la cara B también se les avisa, y al rehacerlo no se repite", async () => {
    await insert(four())
    await syncDerbies(CITY)
    await closeTotms(at("2027-01-31T21:00:00"))
    await PlayerIdentityModel.updateOne({ playerId: "2" }, { $set: { userId: "b" } })
    const player = { playerId: "2", playerName: "j2", stats: { rating: 5 } }
    await TotmModel.updateOne({ period: "2027-01" }, { $pull: { eleven: { playerId: "2" } }, $set: { jokes: [{ key: "sieve", ...player }] } } as any)
    await announceTotm(CITY, at("2027-01-31T21:00:10"))
    expect(published.list.find(([, e]) => e.userId === "b")![1]).toEqual({ userId: "b", playerId: "2", playerName: "j2", period: "2027-01", rating: 5, star: false, joke: "sieve" })
    published.list = []
    // Al rehacerlo pasa de la cara B al once: eso sí es nuevo
    await redoTotm(CITY, "2027-01", false)
    expect(published.list.map(([, e]) => [e.userId, e.joke])).toEqual([["b", undefined]])
    published.list = []
    await redoTotm(CITY, "2027-01", false)
    expect(published.list).toEqual([])
})

it("vaciar los TOTW antiguos: dice qué borra, solo borra eso y no si ha cambiado", async () => {
    const db = MatchModel.db
    await insert(four())
    await db.collection("totw").insertMany([{ weekIso: "2026-50" }, { weekIso: "2026-51" }])
    await db.collection("member_totw_appearances").insertMany([{ playerId: "1" }, { playerId: "1" }, { playerId: "2" }])
    expect(listMaintenance().find((t) => t.name === "old-totw")).toMatchObject({ deletes: true, recalculates: false })
    expect(await previewMaintenance("old-totw")).toEqual({ name: "old-totw", scanned: 5, affected: 5, changes: [], items: ["2 equipos de la semana", "3 apariciones de 2 jugadores"] })
    await expect(applyMaintenance("old-totw", 4)).rejects.toThrow("Ha cambiado")
    expect(await db.collection("totw").countDocuments()).toBe(2)
    expect(await applyMaintenance("old-totw", 5)).toEqual({ changed: 5 })
    expect(await previewMaintenance("old-totw")).toMatchObject({ affected: 0, items: [] })
    expect(await MatchModel.countDocuments()).toBe(4)
})
