/**
 * Un partido que falla mientras se suma (services/processor.service.ts), con las stats de verdad y un
 * Mongo en memoria: ni se cuenta dos veces ni se pierde.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { MongoMemoryServer } from "mongodb-memory-server"
import mongoose from "mongoose"
import { MatchModel, PlayerStatsOfficialModel } from "@trueno-proclub-services/shared/models"

vi.mock("../src/services/averageStats.service.js", () => ({ computePlayerStatsAverages: async () => {} }))
vi.mock("../src/services/accountAchievement.service.js", () => ({ syncAccountAchievements: async () => {} }))
vi.mock("../src/services/titles.service.js", () => ({ syncTitles: async () => {} }))

const mongod = await MongoMemoryServer.create()
process.env.SHARED_DB_NAME = "shared_test"
const { drainPending } = await import("../src/services/processor.service.js")
const { handleStatsRecalculate } = await import("../src/services/voidMatches.service.js")

const CLUB = 1
const OLD = Date.UTC(2025, 0, 1) / 1000
const player = (playerId: string) => ({ playerId, playerName: playerId.toUpperCase(), position: "forward", secondsPlayed: 5400, goals: 1, assists: 0, rating: 8, cleanSheet: false, manOfTheMatch: false })
const ingest = (matchId: number) => MatchModel.collection.insertOne({
    _id: matchId, matchId, timestamp: OLD + matchId * 100, matchType: "league", result: "win", winnerByDnf: false, localTeam: true, voided: false,
    localClub: { id: CLUB, name: "Nosotros", matchStats: { goals: 2 }, players: [player("ana"), player("leo")] },
    awayClub: { id: 2, name: "Ellos", matchStats: { goals: 0 }, players: [] },
    processedAt: null,
} as any)
const totals = async () => Object.fromEntries((await PlayerStatsOfficialModel.find().lean()).map((s) => [s.playerId, [s.gamesPlayed, s.goals]]))
const pending = () => MatchModel.countDocuments({ processedAt: null })
/** Falla al sumar al segundo jugador del primer partido: el primero ya está sumado */
function breakHalfway() {
    const real = PlayerStatsOfficialModel.updateOne.bind(PlayerStatsOfficialModel)
    let n = 0
    return vi.spyOn(PlayerStatsOfficialModel, "updateOne").mockImplementation(((...args: Parameters<typeof real>) => {
        if (++n === 2) throw new Error("corte")
        return real(...args)
    }) as any)
}

beforeAll(async () => { await mongoose.connect(mongod.getUri(), { dbName: "recoverytest" }) })
beforeEach(async () => { await Promise.all([MatchModel.deleteMany({}), PlayerStatsOfficialModel.deleteMany({})]) })
afterEach(() => { vi.restoreAllMocks() })
afterAll(async () => { await mongoose.disconnect(); await mongod.stop() })

describe("un partido que se queda a medias", () => {
    it("si falla a mitad de sumarlo, se rehacen las stats: cada partido cuenta una vez", async () => {
        await ingest(1); await ingest(2)
        breakHalfway()
        expect(await drainPending(CLUB)).toBe(2)
        expect(await totals()).toEqual({ ana: [2, 2], leo: [2, 2] })
        expect(await pending()).toBe(0)
    })

    it("si tampoco se puede recalcular, sigue pendiente y el siguiente intento lo deja bien", async () => {
        await ingest(1); await ingest(2)
        breakHalfway()
        vi.spyOn(PlayerStatsOfficialModel, "bulkWrite").mockRejectedValueOnce(new Error("base caída"))
        await expect(drainPending(CLUB)).rejects.toThrow("base caída")
        expect(await pending()).toBe(2)

        expect(await drainPending(CLUB)).toBe(2)
        expect(await totals()).toEqual({ ana: [2, 2], leo: [2, 2] })
        expect(await pending()).toBe(0)
        expect(await MatchModel.collection.countDocuments({ processingAt: { $exists: true } })).toBe(0)
    })

    it("si el worker se cayó sumándolo, al volver no se suma encima", async () => {
        await ingest(1)
        await drainPending(CLUB)
        // Sumado, pero el worker se cayó antes de marcarlo
        await MatchModel.collection.updateOne({ matchId: 1 }, { $set: { processedAt: null, processingAt: new Date() } })
        expect(await drainPending(CLUB)).toBe(1)
        expect(await totals()).toEqual({ ana: [1, 1], leo: [1, 1] })
    })
})

it("un recálculo que falla no se da por hecho: el reintento lo repite, y luego ya no", async () => {
    await ingest(1)
    await drainPending(CLUB)
    await PlayerStatsOfficialModel.updateMany({}, { $set: { goals: 99 } })
    const event = { requestedAt: new Date().toISOString(), requestedBy: null, reason: "match.voided" } as any
    const write = vi.spyOn(PlayerStatsOfficialModel, "bulkWrite")
    write.mockRejectedValueOnce(new Error("base caída"))
    await expect(handleStatsRecalculate(CLUB, event)).rejects.toThrow("base caída")
    await handleStatsRecalculate(CLUB, event)
    expect(await totals()).toEqual({ ana: [1, 1], leo: [1, 1] })
    write.mockClear()
    await handleStatsRecalculate(CLUB, event)
    expect(write).not.toHaveBeenCalled()
})
