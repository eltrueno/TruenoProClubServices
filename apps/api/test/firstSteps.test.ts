/** Primeros pasos: se apuntan una vez, los de otra cuenta no valen, y al completarlos el logro llega una sola vez */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { MongoMemoryServer } from "mongodb-memory-server"
import mongoose from "mongoose"

const mongod = await MongoMemoryServer.create()
process.env.CLUBID = "1"
const publishAccountEvent = vi.fn()
vi.mock("../src/services/events.service.js", async (original) => ({ ...(await original<object>()), publishAccountEvent }))
const { AccountAchievementUnlockedModel, ClubMemberModel, ClubTitlesModel, MonthVoteModel, PlayerIdentityModel } = await import("@trueno-proclub-services/shared/models")
const { getMine, markStep, monthStepNeedsVote } = await import("../src/services/firstSteps.service.js")
const { markMyStep } = await import("../src/controllers/firstSteps.controller.js")
const { setMine } = await import("../src/services/playerStyle.service.js")
const { castVote } = await import("../src/services/monthAward.service.js")

const OPEN = new Date("2027-01-03T12:00:00Z"), SHUT = new Date("2027-01-10T12:00:00Z")
const models = [AccountAchievementUnlockedModel, ClubMemberModel, ClubTitlesModel, MonthVoteModel, PlayerIdentityModel]
const unlocks = () => AccountAchievementUnlockedModel.countDocuments({ userId: "u1", achievementId: "account_firstSteps" })
/** Lo que contesta la ruta: [código, mensaje] */
const post = async (step: unknown, id = "u1") => {
    const res = { code: 200, body: null as any, status(c: number) { this.code = c; return this }, json(b: any) { this.body = b } }
    let error: string | null = null
    await markMyStep({ body: { step }, user: { id } } as any, res as any, (e: any) => { error = e.message })
    return error ?? [res.code, res.body.status.message]
}

beforeAll(async () => { await mongoose.connect(mongod.getUri(), { dbName: "api_steps_test" }); await AccountAchievementUnlockedModel.syncIndexes() })
afterAll(async () => { await mongoose.disconnect(); await mongod.stop() })
beforeEach(async () => {
    publishAccountEvent.mockClear()
    await Promise.all(models.map((m) => (m as any).deleteMany({})))
    await ClubMemberModel.collection.insertMany([{ playerId: "1", playerName: "j1" }, { playerId: "2", playerName: "j2" }] as any[])
    await ClubTitlesModel.collection.insertOne({ clubId: 1, clubName: "City", period: "2026-12", games: 20, races: {}, players: [{ playerId: "2", playerName: "j2", games: 12, goals: 1, assists: 1, ratingSum: 90, motm: 1 }] } as any)
    await PlayerIdentityModel.collection.insertMany([{ playerId: "1", userId: "u1" }] as any[])
})

describe("primeros pasos", () => {
    it("se apuntan una vez, aunque lleguen a la vez, y en su orden", async () => {
        expect(await getMine("u1")).toEqual({ done: ["link"], completedAt: null })
        await Promise.all([markStep("u1", "compare"), markStep("u1", "chemistry"), markStep("u1", "compare")])
        expect(await getMine("u1")).toEqual({ done: ["link", "chemistry", "compare"], completedAt: null })
        expect((await PlayerIdentityModel.findOne({ playerId: "1" }).lean())!.steps!.done).toHaveLength(2)
        expect(publishAccountEvent).not.toHaveBeenCalled()
    })

    it("personalizar la carta y votar cuentan solos; el último da el logro, una vez, y se puede usar al momento", async () => {
        await markStep("u1", "chemistry")
        await markStep("u1", "compare")
        await castVote("u1", "2", OPEN)
        expect((await getMine("u1")).done).toEqual(["link", "chemistry", "compare", "month"])
        // Quitarse cosas no es personalizarla
        await setMine("u1", { frame: null })
        expect(await unlocks()).toBe(0)
        const mine = await setMine("u1", { frame: "bronze" })
        expect(mine.unlocked).toContain("account_firstSteps")
        expect((await getMine("u1")).completedAt).toEqual(expect.any(String))
        expect(publishAccountEvent.mock.calls).toEqual([["firstSteps", "u1", { playerId: "1", playerName: "j1" }]])
        await Promise.all([markStep("u1", "month"), setMine("u1", { background: "photocall", title: "account_firstSteps" })])
        expect([await unlocks(), publishAccountEvent.mock.calls.length]).toEqual([1, 1])
    })

    it("los de quien tenía antes al jugador no valen", async () => {
        await PlayerIdentityModel.updateOne({ playerId: "1" }, { $set: { steps: { userId: "otro", done: ["chemistry", "compare", "month"] }, style: { userId: "otro", frame: "bronze" } } })
        expect((await getMine("u1")).done).toEqual(["link"])
        expect((await markStep("u1", "chemistry"))!.done).toEqual(["link", "chemistry"])
    })

    it("por HTTP: solo los de visitar, con jugador, y el del mes no mientras se vota", async () => {
        vi.useFakeTimers({ now: SHUT, toFake: ["Date"] })
        try {
            expect(await post("month")).toEqual([200, "Ok"])
            for (const bad of ["card", "link", "nada", null]) expect(await post(bad)).toBe("ERROR_BAD_REQUEST")
            expect(await post("chemistry", "nadie")).toEqual([409, "NOT_LINKED"])
            vi.setSystemTime(OPEN)
            expect(await post("month")).toEqual([409, "VOTE_OPEN"])
            expect([monthStepNeedsVote(OPEN), monthStepNeedsVote(SHUT)]).toEqual([true, false])
        } finally { vi.useRealTimers() }
    })
})
