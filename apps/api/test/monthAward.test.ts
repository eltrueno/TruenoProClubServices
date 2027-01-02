/** Jugador del mes: quién puede votar y a quién, el secreto, y el premio (título para siempre y marco mientras dure) */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { MongoMemoryServer } from "mongodb-memory-server"
import express from "express"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import mongoose from "mongoose"

const mongod = await MongoMemoryServer.create()
process.env.CLUBID = "1"
const { ClubMemberModel, ClubTitlesModel, MonthAwardModel, MonthVoteModel, PlayerIdentityModel, clearHiddenPlayers } = await import("@trueno-proclub-services/shared/models")
const { castVote, computeMonthAward, computeMonthDetails, getMyVote } = await import("../src/services/monthAward.service.js")
const { getMine, setMine } = await import("../src/services/playerStyle.service.js")
const { getClubPeriod } = await import("../src/services/titles.service.js")
const { getAppearances } = await import("../src/services/styleCatalog.service.js")
const { unlinkUser } = await import("../src/services/identityCleanup.service.js")
const { default: router } = await import("../src/routes/playerOfTheMonth.js")

const OPEN = new Date("2027-01-03T12:00:00Z"), SHUT = new Date("2027-01-10T12:00:00Z")
const models = [ClubMemberModel, ClubTitlesModel, MonthAwardModel, MonthVoteModel, PlayerIdentityModel]
const p = (playerId: string, games: number, o = {}) => ({ playerId, playerName: `j${playerId}`, games, goals: games, assists: 1, ratingSum: games * 8, motm: 1, ...o })
const month = (clubId: number, clubName: string, players: object[]) => ({ clubId, clubName, period: "2026-12", games: 20, races: {}, players })
const winner = { playerId: "2", playerName: "j2", games: 10, goals: 3, assists: 1, rating: 8, motm: 2, clubs: [], votes: 4 }

beforeAll(async () => { await mongoose.connect(mongod.getUri(), { dbName: "api_month_test" }); await MonthVoteModel.syncIndexes() })
afterAll(async () => { await mongoose.disconnect(); await mongod.stop() })
beforeEach(async () => {
    await Promise.all(models.map((m) => (m as any).deleteMany({})))
    await ClubMemberModel.collection.insertMany([{ playerId: "1", playerName: "j1", imageUrl: "foto1" }] as any[])
    // El 3 llega a 8 sumando los dos clubes; el 4 se queda en 7
    await ClubTitlesModel.collection.insertMany([month(1, "Casemuro City", [p("1", 12), p("3", 5), p("4", 7)]), month(2, "Casemuro United", [p("2", 9), p("3", 3, { playerName: "tres" })])] as any[])
    await PlayerIdentityModel.collection.insertMany([{ playerId: "1", userId: "u1" }, { playerId: "2", userId: "u2", imageUrl: "foto2" }, { playerId: "9", userId: "u9" }] as any[])
})

describe("votación", () => {
    it("da los candidatos de los dos clubes, con foto y aspecto, y solo cuántos han votado", async () => {
        await castVote("u9", "1", OPEN)
        const { voting, next, current, counting } = await computeMonthAward(OPEN)
        expect(voting).toMatchObject({ period: "2026-12", opensAt: "2026-12-31T23:00:00.000Z", closesAt: "2027-01-05T23:00:00.000Z", voters: 1 })
        expect(voting!.candidates.map((c) => [c.playerId, c.playerName, c.games, c.rating, c.imageUrl, c.look.frame])).toEqual([["1", "j1", 12, 8, "foto1", "bronze"], ["2", "j2", 9, 8, "foto2", "bronze"], ["3", "j3", 8, 8, null, "bronze"]])
        expect(voting!.candidates[2]!.clubs).toEqual([{ clubId: 1, name: "Casemuro City", games: 5 }, { clubId: 2, name: "Casemuro United", games: 3 }])
        expect(JSON.stringify(voting)).not.toMatch(/votes|u9/)
        expect([next.period, current, counting]).toEqual(["2027-01", null, null])
        // Las cifras de todos no salen con los títulos
        expect(Object.keys((await getClubPeriod(1, "2026-12"))!)).toEqual(["period", "games", "races"])
    })

    it("el detalle de los candidatos, sin los ocultos ni quien tenga un club sin recalcular", async () => {
        const detail = (games: number, position: string, o = {}) => {
            const sums = { games, wins: games, ties: 0, losses: 0, minutes: games * 90, goals: 1, assists: 0, shots: 2, passesMade: 10, passesSuccess: 8, tacklesMade: 4, tacklesSuccess: 1, motm: 0, redCards: 0, cleanSheets: 2, goalsConceded: 3, saves: 5, ratingSum: games * 7, ...o }
            return { total: sums, positions: { [position]: sums }, best: null }
        }
        await ClubTitlesModel.deleteMany({})
        await ClubTitlesModel.collection.insertMany([
            month(1, "Casemuro City", [p("1", 12, { detail: detail(12, "goalkeeper") }), p("3", 5, { detail: detail(5, "defender") }), p("4", 7, { detail: detail(7, "forward") }), p("5", 9, { detail: detail(9, "forward") })]),
            month(2, "Casemuro United", [p("2", 9), p("3", 6, { detail: detail(6, "goalkeeper", { ratingSum: 54 }) })]),
        ] as any[])
        await PlayerIdentityModel.collection.insertOne({ playerId: "5", hidden: { at: new Date(), by: null, name: "j5" } } as any)
        clearHiddenPlayers()
        const { period, candidates } = await computeMonthDetails(OPEN)
        expect([period, candidates.map((c) => c.playerId)]).toEqual(["2026-12", ["1", "3"]])
        expect(candidates[1]).toMatchObject({ total: { games: 11, saves: 10, rating: 8.09 }, positions: [{ position: "goalkeeper", games: 6, rating: 9 }, { position: "defender", games: 5, rating: 7 }], clubs: [{ clubId: 2, name: "Casemuro United", games: 6 }, { clubId: 1, games: 5 }] })
        expect(await computeMonthDetails(SHUT)).toEqual({ period: null, candidates: [] })
        clearHiddenPlayers()
    })

    it("un voto por cuenta, que se puede cambiar, y no a uno mismo, ni sin jugador, ni a quien no llega", async () => {
        expect(await castVote("u1", "2", OPEN)).toMatchObject({ candidateId: "2", voters: 1 })
        await Promise.all([castVote("u1", "3", OPEN), castVote("u1", "3", OPEN), castVote("u2", "3", OPEN), castVote("u2", "3", OPEN)])
        expect(await getMyVote("u1", OPEN)).toEqual({ period: "2026-12", playerId: "1", candidateId: "3", voters: 2 })
        await expect(castVote("u1", "1", OPEN)).rejects.toThrow("SELF_VOTE")
        await expect(castVote("nadie", "1", OPEN)).rejects.toThrow("NOT_LINKED")
        await expect(castVote("u1", "4", OPEN)).rejects.toThrow("NOT_A_CANDIDATE")
        await expect(castVote("u1", "2", SHUT)).rejects.toThrow("VOTE_CLOSED")
        expect(await MonthVoteModel.countDocuments()).toBe(2)
        // Al soltar el jugador (o borrar la cuenta) se va su voto
        await unlinkUser("u1")
        expect(await MonthVoteModel.countDocuments()).toBe(1)
    })

    it("el reparto, sin nombres, y que no se mueve al cambiar un voto", async () => {
        const at = (day: number, hour = 12) => new Date(Date.UTC(2027, 0, day, hour))
        const voters = Array.from({ length: 9 }, (_, i) => `v${i}`)
        await PlayerIdentityModel.collection.insertMany(voters.map((userId, i) => ({ playerId: `10${i}`, userId })) as any[])
        const vote = (from: number, to: number, candidate: string, now: Date) => Promise.all(voters.slice(from, to).map((v) => castVote(v, candidate, now)))
        const split = async (now: Date) => (await computeMonthAward(now)).voting!.split
        await vote(0, 4, "1", at(1))
        expect(await split(at(1))).toBeNull()
        await vote(4, 5, "2", at(1))
        // Los dos api a la vez: el mismo
        const first = { shares: [80, 20], voters: 5, at: at(1).toISOString() }
        expect(await Promise.all([split(at(1)), split(at(1))])).toEqual([first, first])
        expect(JSON.stringify((await MonthAwardModel.findOne().lean())!.split)).not.toMatch(/playerId|v\d/)
        // Cambiar el voto no lo mueve, ni ese día ni al siguiente con dos votos nuevos
        await vote(0, 1, "3", at(1)); await vote(5, 7, "2", at(2))
        expect([await split(at(1, 20)), await split(at(2))]).toEqual([first, first])
        await vote(7, 8, "2", at(2))
        expect(await split(at(2))).toEqual({ shares: [50, 37.5, 12.5], voters: 8, at: at(2).toISOString() })
        // Ya no se guarda más ese día, y el worker la sigue viendo sin contar
        await vote(8, 9, "2", at(2))
        expect((await split(at(2, 20)))!.voters).toBe(8)
        expect((await MonthAwardModel.findOne().lean())!.closedAt).toBeNull()
    })

    it("al cerrar, primero contando y luego el ganador", async () => {
        await castVote("u9", "2", OPEN)
        expect(await computeMonthAward(SHUT)).toMatchObject({ voting: null, counting: "2026-12", current: null, winners: [] })
        await MonthAwardModel.create({ period: "2026-12", winner, voters: 9, closedAt: SHUT })
        expect(await computeMonthAward(SHUT)).toMatchObject({ counting: null, current: { playerId: "2", votes: 4, voters: 9, period: "2026-12", imageUrl: "foto2" }, winners: [{ playerId: "2" }] })
        // Un mes sin votos: nadie lo es ahora, pero el de antes no se pierde
        await MonthAwardModel.create({ period: "2027-01", winner: null, voters: 0, closedAt: new Date() })
        const later = await computeMonthAward(new Date("2027-02-10T12:00:00Z"))
        expect([later.current, later.winners.length]).toEqual([null, 1])
    })

    it("por HTTP: pide sesión para votar y dice por qué no", async () => {
        const auth = createServer((req, res) => res.end(JSON.stringify(req.headers.cookie ? { user: { id: "u1" } } : null)))
        await new Promise<void>((r) => auth.listen(0, r))
        const app = express().use(express.json()).use(router).use(((err, _q, res, _n) => { res.status(err.message === "ERROR_BAD_REQUEST" ? 400 : 500).end() }) as express.ErrorRequestHandler)
        const api = createServer(app); await new Promise<void>((r) => api.listen(0, r))
        const real = globalThis.fetch
        vi.stubGlobal("fetch", (url: string, init?: RequestInit) => real(String(url).replace("https://auth.casemuro.stream", `http://127.0.0.1:${(auth.address() as AddressInfo).port}`), init))
        const call = (path: string, init: RequestInit = {}) => real(`http://127.0.0.1:${(api.address() as AddressInfo).port}${path}`, init)
        const put = (body: object, cookie = "s=1") => call("/vote", { method: "PUT", headers: { "Content-Type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) })
        expect((await call("/")).status).toBe(200)
        expect((await call("/vote")).status).toBe(401)
        expect((await put({ playerId: "2" }, "")).status).toBe(401)
        expect((await put({ playerId: { $ne: null } })).status).toBe(400)
        vi.useFakeTimers({ now: SHUT, toFake: ["Date"] })
        const late = await put({ playerId: "2" })
        expect([late.status, (await late.json()).status.message]).toEqual([409, "VOTE_CLOSED"])
        vi.setSystemTime(OPEN)
        expect(await (await put({ playerId: "2" })).json()).toMatchObject({ response: { candidateId: "2", voters: 1 } })
        vi.useRealTimers(); vi.unstubAllGlobals()
        auth.close(); api.close()
    })
})

describe("premio", () => {
    it("el título es para siempre; el marco, solo mientras es el vigente", async () => {
        await MonthAwardModel.create({ period: "2026-12", winner, voters: 9, closedAt: SHUT })
        const mine = (await getMine("u2"))!
        expect(mine.titles).toMatchObject([{ key: "vote:2026-12", name: "Jugador del mes de diciembre", rarity: "legendary", live: false, current: true, clubId: null, value: 4 }])
        await setMine("u2", { title: "vote:2026-12", frame: "monthPlayer" })
        await expect(setMine("u1", { frame: "monthPlayer" })).rejects.toThrow("STYLE_LOCKED")
        await expect(setMine("u1", { title: "vote:2026-12" })).rejects.toThrow("STYLE_LOCKED")
        const look = async () => { const [a] = await getAppearances({ playerIds: ["2"] }, "http://api"); return [a!.frame.key, a!.title?.name] }
        expect(await look()).toEqual(["monthPlayer", "Jugador del mes de diciembre"])

        await MonthAwardModel.create({ period: "2027-01", winner: { ...winner, playerId: "1" }, voters: 3, closedAt: new Date() })
        expect(await look()).toEqual(["bronze", "Jugador del mes de diciembre"])
        await expect(setMine("u2", { frame: "monthPlayer" })).rejects.toThrow("STYLE_LOCKED")
        await setMine("u1", { frame: "monthPlayer" })
    })
})
