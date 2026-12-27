/** Jugador del mes: abrir, contar y avisar, una sola vez aunque haya un worker por club */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { MongoMemoryServer } from "mongodb-memory-server"
import mongoose from "mongoose"
import { ClubTitlesModel, MonthAwardModel, MonthVoteModel, PlayerIdentityModel } from "@trueno-proclub-services/shared/models"
import { runMonthVote, voteStage } from "../src/services/monthAward.service.js"

const mongod = await MongoMemoryServer.create()
const models = [ClubTitlesModel, MonthAwardModel, MonthVoteModel, PlayerIdentityModel]
beforeAll(async () => { await mongoose.connect(mongod.getUri(), { dbName: "workermonthtest" }); await Promise.all(models.map((m) => (m as any).syncIndexes())) })
afterAll(async () => { await mongoose.disconnect(); await mongod.stop() })
const p = (playerId: string, games = 10, motm = 0) => ({ playerId, playerName: `j${playerId}`, games, goals: 1, assists: 1, ratingSum: games * 7, motm })
beforeEach(async () => {
    await Promise.all(models.map((m) => (m as any).deleteMany({})))
    await ClubTitlesModel.collection.insertMany([{ clubId: 1, clubName: "City", period: "2026-12", players: [p("1"), p("2", 10, 3)] }, { clubId: 2, clubName: "United", period: "2026-12", players: [p("3")] }] as any[])
    await PlayerIdentityModel.collection.insertMany([["1", "a"], ["2", "b"], ["3", "c"], ["4", "d"], ["5", null]].map(([playerId, userId]) => ({ playerId, userId })) as any[])
})
const vote = (votes: Record<string, string>) => MonthVoteModel.create(Object.entries(votes).map(([userId, candidateId]) => ({ period: "2026-12", userId, candidateId })))
const at = (iso: string) => new Date(`${iso}+01:00`)
/** Los dos workers a la vez */
const both = async (iso: string) => (await Promise.all([runMonthVote(at(iso)), runMonthVote(at(iso))])).flat()

describe("jugador del mes en el worker", () => {
    it("avisa de que se puede votar por la mañana, una vez, a quien tiene jugador", async () => {
        expect(await both("2027-01-01T00:05:00")).toEqual([])
        expect((await both("2027-01-01T10:05:00")).map((n) => [n.kind, n.userId, n.month])).toEqual(["a", "b", "c", "d"].map((u) => ["voteOpen", u, "2026-12"]))
        expect(await both("2027-01-02T10:05:00")).toEqual([])
    })

    it("cuenta al cerrar y avisa al ganador por la mañana, una vez", async () => {
        await both("2027-01-01T10:05:00")
        // Empate a uno entre el 1 y el 2: gana el 2, con más MVP. No valen el voto a sí mismo ni el de una cuenta sin jugador
        await vote({ b: "1", a: "2", c: "3", x: "1" })
        expect(await both("2027-01-05T23:55:00")).toEqual([])
        expect((await MonthAwardModel.findOne().lean())!.closedAt).toBeNull()
        expect(await both("2027-01-06T00:02:00")).toEqual([])
        expect(await MonthAwardModel.findOne({ period: "2026-12" }).lean()).toMatchObject({ voters: 2, winner: { playerId: "2", votes: 1, motm: 3, rating: 7 } })
        expect(await both("2027-01-06T10:00:00")).toEqual([{ kind: "voteWon", userId: "b", playerId: "2", playerName: "j2", month: "2026-12", votes: 1 }])
        expect(await both("2027-01-06T10:05:00")).toEqual([])
        expect(await MonthAwardModel.countDocuments()).toBe(1)
    })

    it("si nadie vota, sin ganador; y donde nunca se ha votado, no apunta nada", async () => {
        await both("2027-01-01T10:05:00")
        expect(await both("2027-01-06T10:05:00")).toEqual([])
        expect(await MonthAwardModel.findOne().lean()).toMatchObject({ period: "2026-12", winner: null, voters: 0, closedAt: expect.any(Date) })
        await MonthAwardModel.deleteMany({})
        await both("2027-01-20T10:05:00")
        expect(await MonthAwardModel.countDocuments()).toBe(0)
    })

    it("si han estado parados, cuenta lo pendiente sin avisar tarde", async () => {
        await vote({ b: "1" })
        expect(await both("2027-01-15T12:00:00")).toEqual([])
        expect(await MonthAwardModel.findOne().lean()).toMatchObject({ winner: { playerId: "1" } })
    })

    it("sabe cuándo ha cambiado algo", () => {
        expect(["2026-12-27T12:00:00", "2027-01-01T00:01:00", "2027-01-01T10:00:00", "2027-01-05T23:59:00", "2027-01-06T00:00:00", "2027-01-06T10:00:00"].map((t) => voteStage(at(t))))
            .toEqual(["closed:2026-11:true", "open:2026-12:false", "open:2026-12:true", "open:2026-12:true", "closed:2026-12:false", "closed:2026-12:true"])
    })
})
