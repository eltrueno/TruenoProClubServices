/** TOTM del derbi en el api: el de ahora calculado, los publicados, las fotos y los títulos */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { MongoMemoryServer } from "mongodb-memory-server"
import mongoose from "mongoose"
import { buildTotm, type Derby } from "@trueno-proclub-services/shared"
import { ClubMemberModel, DerbyModel, PlayerIdentityModel, TotmModel, TotmSettingsModel } from "@trueno-proclub-services/shared/models"
import { clearTotmCache, computeTotm, computeTotms, getAppearances, getSchedule, getTotm, setSchedule } from "../src/services/totm.service.js"
import { getHeldTitles } from "../src/services/titles.service.js"

const mongod = await MongoMemoryServer.create()
beforeAll(async () => { await mongoose.connect(mongod.getUri(), { dbName: "apitotmtest" }) })
afterAll(async () => { await mongoose.disconnect(); await mongod.stop() })

const p = (playerId: string, position: string, rating: number, o = {}) => ({ playerId, playerName: `j${playerId}`, position, rating, secondsPlayed: 5400, goals: 0, assists: 1, shots: 3, ...o })
const derby = (matchId: number, period: string): Derby => ({
    matchId, timestamp: Date.parse(`${period}-10T20:00:00Z`) / 1000 + matchId, period, winner: 233, voidedIn: [],
    sides: [
        { clubId: 233, name: "CASEMURO CITY", goals: 2, players: [p("1", "goalkeeper", 7), p("2", "defender", 8)] as any },
        { clubId: 999, name: "CASEMURO UNITED", goals: 0, players: [p("3", "goalkeeper", 5, { goalsConceded: 2 }), p("4", "midfielder", 7)] as any },
    ],
})
const month = (period: string, n: number, from: number) => Array.from({ length: n }, (_, i) => derby(from + i, period))
beforeEach(async () => {
    clearTotmCache()
    await Promise.all([ClubMemberModel, DerbyModel, PlayerIdentityModel, TotmModel].map((m) => (m as any).deleteMany({})))
    await ClubMemberModel.collection.insertOne({ playerId: "1", playerName: "j1", imageUrl: "/1.webp" } as any)
    await DerbyModel.insertMany([...month("2027-01", 4, 1), ...month("2027-02", 3, 10)])
})
const close = (period: string) => DerbyModel.find({ period }, { _id: 0 }).lean().then((d) => TotmModel.create({ ...buildTotm(period, d as Derby[]), closedAt: new Date(`${period}-28T20:00:00Z`) }))

describe("TOTM del derbi", () => {
    it("el primer mes: aún no hay ninguno y solo se ve el adelanto", async () => {
        const all = await computeTotms(new Date("2027-01-20T12:00:00Z"))
        expect(all).toMatchObject({ counting: null, latest: null, months: [], now: { period: "2027-01", closesAt: "2027-01-31T20:00:00.000Z", totm: { closedAt: null, minGames: 2, score: [{ wins: 4 }, { wins: 0 }] } } })
        expect(all.now.totm.eleven.map((x) => [x.playerId, x.imageUrl, x.look.frame])).toEqual([["2", null, "bronze"], ["4", null, "bronze"]])
        // El portero, la estrella y la cara B, en secreto: ni por el mes suelto
        expect(all.now.totm).toMatchObject({ star: null, jokes: [], secret: 1 })
        expect(JSON.stringify([all, await computeTotm("2027-01", new Date("2027-01-20T12:00:00Z"))])).not.toMatch(/"j[13]"/)
    })
    it("a la hora de publicar y hasta que el worker lo cierra, calculando", async () => {
        const at = new Date("2027-01-31T20:01:00Z")
        expect(await computeTotms(at)).toMatchObject({ counting: "2027-01", latest: null, now: { period: "2027-02", totm: { eleven: [], matches: [{}, {}, {}] } } })
        await close("2027-01")
        expect(await computeTotms(at)).toMatchObject({ counting: null, latest: { period: "2027-01", closedAt: expect.any(String) }, months: [{ period: "2027-01", star: { playerId: "1", imageUrl: "/1.webp" } }] })
    })
    it("un mes suelto: el publicado o el de ahora, y nada más", async () => {
        await close("2027-01")
        const at = new Date("2027-02-10T12:00:00Z")
        expect((await computeTotm("2027-01", at))!.closedAt).toBe("2027-01-28T20:00:00.000Z")
        expect(await computeTotm("2027-02", at)).toMatchObject({ closedAt: null, eleven: [] })
        expect(await Promise.all(["2027-03", "2026-12", "hola"].map((x) => computeTotm(x, at)))).toEqual([null, null, null])
        expect(await getTotm("constructor")).toBeNull()
    })
    it("la cara B, sin quien está oculto; y da sus títulos y sale en la ficha", async () => {
        await close("2027-01")
        await PlayerIdentityModel.create({ playerId: "3", hidden: { at: new Date(), by: null, name: "j3" } } as any)
        const { clearHiddenPlayers } = await import("@trueno-proclub-services/shared/models")
        clearHiddenPlayers()
        expect((await computeTotm("2027-01"))!.jokes).toEqual([])
        expect((await getHeldTitles()).get("1")!.map((t) => [t.key, t.current])).toEqual([["totmStar:2027-01", true], ["totm:2027-01", true]])
        // El título de la cara B, con su nombre
        expect((await getHeldTitles()).get("3")!.map((t) => [t.key.split(":")[1], t.name.endsWith(" de enero"), t.rarity, t.current])).toEqual([["2027-01", true, "rare", undefined]])
        expect(await getAppearances("1")).toEqual([{ period: "2027-01", position: "goalkeeper", rating: 7, games: 4, star: true }])
        expect(await getAppearances("3")).toEqual([])
    })
    it("cuándo sale se cambia desde el mes en juego, y se ve al momento", async () => {
        const now = new Date("2027-01-20T12:00:00Z")
        expect(await getSchedule(now)).toEqual({ period: "2027-01", schedule: { day: 0, hour: 21, minute: 0 }, closesAt: "2027-01-31T20:00:00.000Z", changes: [] })
        expect(await setSchedule({ day: 1, hour: 20, minute: 30 }, "admin", now)).toMatchObject({ closesAt: "2027-02-01T19:30:00.000Z", changes: [{ from: "2027-01" }] })
        expect((await computeTotms(now)).now.closesAt).toBe("2027-02-01T19:30:00.000Z")
        expect(await setSchedule({ day: -3, hour: 10, minute: 0 }, "admin", new Date("2027-01-28T09:55:00Z"))).toBeNull()
        expect((await getSchedule(now)).schedule).toEqual({ day: 1, hour: 20, minute: 30 })
        await TotmSettingsModel.deleteMany({})
    })
})
