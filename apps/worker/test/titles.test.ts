/** Títulos en juego: lo que deja el worker en la base compartida y a quién avisa */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { MongoMemoryServer } from "mongodb-memory-server"
import mongoose from "mongoose"
import { SEASON } from "@trueno-proclub-services/shared"
import { ClubTitlesModel, MatchModel } from "@trueno-proclub-services/shared/models"
import { computeTitles, titlesDue } from "../src/services/titles.service.js"

const mongod = await MongoMemoryServer.create()
beforeAll(async () => { await mongoose.connect(mongod.getUri(), { dbName: "workertitlestest" }); await ClubTitlesModel.syncIndexes() })
beforeEach(async () => { await Promise.all([MatchModel.deleteMany({}), ClubTitlesModel.deleteMany({})]) })
afterAll(async () => { await mongoose.disconnect(); await mongod.stop() })

let id = 0
const club = (name: string, players: unknown[]) => ({ id: 1, name, matchStats: {}, players })
const play = async (day: string, goals: Record<string, number>, o: Record<string, unknown> = {}) => {
    const _id = ++id
    const ours = club("Casemuro City", Object.entries(goals).map(([playerId, g]) => ({ playerId, playerName: playerId.toUpperCase(), secondsPlayed: 5400, goals: g })))
    const theirs = club("Rival", [{ playerId: "rival", playerName: "R", secondsPlayed: 5400, goals: 50 }])
    const home = id % 2 === 0
    await MatchModel.collection.insertOne({ _id, matchId: _id, timestamp: Date.parse(`${day}T18:00:00Z`) / 1000, localTeam: home, localClub: home ? ours : theirs, awayClub: home ? theirs : ours, voided: false, ...o } as any)
    return _id
}
const five = async (month: string, goals: Record<string, number>) => { for (let d = 1; d <= 5; d++) await play(`${month}-0${d}`, goals) }
const said = (list: Awaited<ReturnType<typeof computeTitles>>) => list.map((n) => [n.kind, n.playerId, n.title.name, n.title.value, n.rival])

describe("títulos en juego", () => {
    it("la primera vez no avisa; luego, a quien se lo lleva y a quien se lo quitan, una vez al día como mucho", async () => {
        await five("2026-11", { a: 1 })
        await five("2026-12", { a: 1, b: 0 })
        expect(await computeTitles(1, new Date("2026-12-06T10:00:00Z"))).toEqual([])
        const rows = await ClubTitlesModel.find({ clubId: 1 }).sort({ period: 1 }).lean()
        expect(rows.map((r) => [r.period, r.clubName, r.games, r.races.goals.holder?.playerId])).toEqual([["2026-11", "Casemuro City", 5, "a"], ["2026-12", "Casemuro City", 5, "a"], [SEASON.key, "Casemuro City", 10, undefined]])

        await play("2026-12-07", { b: 6 })
        expect(said(await computeTitles(1, new Date("2026-12-07T20:00:00Z")))).toEqual([
            ["title", "b", "Pichichi de diciembre · City", 6, undefined], ["titleLost", "a", "Pichichi de diciembre · City", 6, "B"]])
        expect(titlesDue(new Date("2026-12-07T21:00:00Z"))).toBe(false)

        // Lo recupera el mismo día: espera
        await play("2026-12-07", { a: 4 })
        expect(await computeTitles(1, new Date("2026-12-07T21:00:00Z"))).toEqual([])
        expect(titlesDue(new Date("2026-12-08T19:00:00Z"))).toBe(false)
        expect(titlesDue(new Date("2026-12-08T20:00:00Z"))).toBe(true)
        expect(said(await computeTitles(1, new Date("2026-12-08T20:00:00Z")))).toEqual([
            ["title", "a", "Pichichi de diciembre · City", 9, undefined], ["titleLost", "b", "Pichichi de diciembre · City", 9, "A"]])
        expect(await computeTitles(1, new Date("2026-12-08T20:05:00Z"))).toEqual([])
    })

    it("el detalle del mes de cada uno, para la votación", async () => {
        const stats = { rating: 9, position: "goalkeeper", saves: 4, goalsConceded: 1, shots: 2, passesMade: 10, passesSuccess: 7, tacklesMade: 3, tacklesSuccess: 1, cleanSheet: false, manOfTheMatch: true, redCards: 0, assists: 1 }
        const id = await play("2026-12-01", { a: 1 }, { result: "win" })
        for (const side of ["localClub", "awayClub"]) await MatchModel.collection.updateOne({ matchId: id }, { $set: { [`${side}.matchStats.goals`]: 2, ...Object.fromEntries(Object.entries(stats).map(([k, v]) => [`${side}.players.0.${k}`, v])) } })
        await computeTitles(1, new Date("2026-12-06T10:00:00Z"))
        const row = await ClubTitlesModel.findOne({ clubId: 1, period: "2026-12" }).lean()
        const sums = { games: 1, wins: 1, minutes: 90, goals: 1, assists: 1, shots: 2, passesMade: 10, passesSuccess: 7, tacklesMade: 3, tacklesSuccess: 1, motm: 1, goalsConceded: 1, saves: 4, ratingSum: 9 }
        expect(row!.players).toMatchObject([{ playerId: "a", detail: { total: sums, positions: { goalkeeper: sums }, best: { matchId: id, rival: "Rival", result: "win", score: [2, 2], rating: 9 } } }])
    })

    it("las rojas se guardan en la temporada", async () => {
        for (let d = 10; d < 30; d++) await play(`2026-11-${d}`, { a: 0 })
        await MatchModel.updateMany({}, { $set: { "localClub.players.0.redCards": 1, "awayClub.players.0.redCards": 1 } })
        await computeTitles(1, new Date("2026-12-01T10:00:00Z"))
        const rows = await ClubTitlesModel.find({ clubId: 1 }).lean()
        expect(rows.map((r) => [r.period, r.races.redCards.holder?.value]).sort()).toEqual([["2026-11", undefined], [SEASON.key, 20]])
    })

    it("al acabar el mes avisa una vez al ganador", async () => {
        await five("2026-12", { a: 1 })
        await computeTitles(1, new Date("2026-12-06T10:00:00Z"))
        const january = new Date("2027-01-01T00:05:00+01:00")
        expect(titlesDue(january)).toBe(true)
        expect(said(await computeTitles(1, january))).toEqual([["titleWon", "a", "Pichichi de diciembre · City", 5, undefined]])
        expect(titlesDue(january)).toBe(false)
        expect(await computeTitles(1, new Date("2027-01-02T10:00:00Z"))).toEqual([])
    })

    it("un partido nulo lo deja como si no se hubiera jugado, y no toca lo de otro club", async () => {
        await ClubTitlesModel.create({ clubId: 2, clubName: "Casemuro United", period: "2026-12", games: 1, races: {} })
        await five("2026-12", { a: 1 })
        const last = await play("2026-12-09", { a: 0, b: 1 })
        await computeTitles(1, new Date("2026-12-10T10:00:00Z"))
        expect((await ClubTitlesModel.findOne({ clubId: 1, period: "2026-12" }).lean())!.games).toBe(6)
        await MatchModel.updateMany({ _id: { $in: [last, last - 1] } }, { $set: { voided: true } })
        await computeTitles(1, new Date("2026-12-10T10:00:00Z"))
        const row = (await ClubTitlesModel.findOne({ clubId: 1, period: "2026-12" }).lean())!
        expect([row.games, row.races.goals.holder]).toEqual([4, null])
        await MatchModel.updateMany({}, { $set: { voided: true } })
        await computeTitles(1, new Date("2026-12-10T10:00:00Z"))
        expect((await ClubTitlesModel.find({}).lean()).map((r) => r.clubId)).toEqual([2])
    })
})
