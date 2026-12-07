/**
 * Procesar lo que guarda el ingest (services/processor.service.ts), contra un Mongo en memoria:
 * por orden de fecha aunque se guardaran desordenados, cada partido una sola vez, y lo de antes del
 * ingest (sin `processedAt`) se da por procesado sin tocar lo pendiente. Las stats, las medias y los
 * logros de cuenta van simulados: aquí solo importa qué se procesa y en qué orden.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { MongoMemoryServer } from "mongodb-memory-server"
import mongoose from "mongoose"
import type { IMatch } from "@trueno-proclub-services/shared"
import { ClubMemberModel, MatchModel } from "@trueno-proclub-services/shared/models"

const order: number[] = []
vi.mock("../src/services/playerStats.service.js", () => ({
    accumulateStatsFromMatch: async (m: IMatch) => { order.push(m.matchId) },
    recalculateAllPlayerStats: async () => {},
}))
vi.mock("../src/services/averageStats.service.js", () => ({ computePlayerStatsAverages: async () => {} }))
vi.mock("../src/services/accountAchievement.service.js", () => ({ syncAccountAchievements: async () => {} }))

const mongod = await MongoMemoryServer.create()
const { drainPending, markLegacyProcessed } = await import("../src/services/processor.service.js")

const CLUB = 1
/** Hace tiempo: no se anuncian (sin RabbitMQ en las pruebas) */
const OLD = Date.UTC(2025, 0, 1) / 1000

const raw = (matchId: number, timestamp: number) => ({
    _id: matchId,
    matchId,
    timestamp,
    matchType: "league",
    result: "win",
    winnerByDnf: false,
    localTeam: true,
    localClub: { id: CLUB, matchStats: { goals: 1 }, players: [{ playerId: `p${matchId}`, playerName: `Jugador ${matchId}`, position: "forward", secondsPlayed: 5400 }] },
    awayClub: { id: 2, matchStats: { goals: 0 }, players: [] },
})

/** Como lo guarda el ingest (pendiente) */
const ingested = (matchId: number, timestamp: number) => MatchModel.collection.insertOne({ ...raw(matchId, timestamp), processedAt: null } as any)
/** Como lo guardaba el worker antes del ingest (sin el campo) */
const legacy = (matchId: number, timestamp: number) => MatchModel.collection.insertOne(raw(matchId, timestamp) as any)

beforeAll(async () => {
    await mongoose.connect(mongod.getUri(), { dbName: "processortest" })
})
beforeEach(async () => {
    order.length = 0
    await Promise.all([MatchModel.deleteMany({}), ClubMemberModel.deleteMany({})])
})
afterAll(async () => {
    await mongoose.disconnect()
    await mongod.stop()
})

describe("procesar lo del ingest", () => {
    it("por orden de fecha, aunque se guardaran desordenados, y una sola vez", async () => {
        await ingested(30, OLD + 300)
        await ingested(10, OLD + 100)
        await ingested(20, OLD + 200)

        expect(await drainPending(CLUB)).toBe(3)
        expect(order).toEqual([10, 20, 30])
        expect(await MatchModel.countDocuments({ processedAt: null })).toBe(0)

        // Un aviso repetido (u otra vuelta) no los vuelve a sumar
        expect(await drainPending(CLUB)).toBe(0)
        expect(order).toEqual([10, 20, 30])
    })

    it("da de alta a los socios del partido", async () => {
        await ingested(1, OLD)
        await drainPending(CLUB)
        expect(await ClubMemberModel.findOne({ playerId: "p1" }).lean()).toMatchObject({ playerName: "Jugador 1" })
    })

    it("lo de antes del ingest se da por procesado; lo pendiente, no", async () => {
        await legacy(1, OLD)
        await legacy(2, OLD + 60)
        await ingested(3, OLD + 120)

        await markLegacyProcessed()
        expect(await drainPending(CLUB)).toBe(1)
        expect(order).toEqual([3])
    })
})
