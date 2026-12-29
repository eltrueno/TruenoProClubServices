/**
 * Lo que se ha aligerado en el api: las listas de partidos (sin eventos y sin documentos de mongoose),
 * las fotos en WebP y los datos del club, que se refrescan por detrás.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { MongoMemoryServer } from "mongodb-memory-server"
import mongoose from "mongoose"
import sharp from "sharp"

const mongod = await MongoMemoryServer.create()
process.env.CLUBID = "1"
const ea = vi.hoisted(() => ({ info: vi.fn(), stats: vi.fn() }))
vi.mock("@trueno-proclub-services/eafcapi", () => ({ getClubInfo: ea.info, getClubStats: ea.stats }))

const { ClubModel, MatchModel } = await import("@trueno-proclub-services/shared/models")
const Matches = await import("../src/services/match.service.js")
const { getClubDataCache } = await import("../src/controllers/club.controller.js")
const { sniffImageType, toWebp } = await import("../src/services/imageStorage.service.js")

const player = (playerId: string) => ({ playerId, playerName: playerId, rating: 7, matchEventsRaw: "1:2", matchEvents: { 1: 2 } })
const club = (id: number, players: string[]) => ({ id, name: `c${id}`, matchStats: { goals: 1 }, players: players.map(player) })
const doc = (matchId: number, local: [number, string[]], away: [number, string[]], extra = {}) =>
    ({ _id: matchId, matchId, matchType: "league", timestamp: matchId * 100, result: "win", winnerByDnf: false, localClub: club(...local), awayClub: club(...away), ...extra })

beforeAll(async () => { await mongoose.connect(mongod.getUri(), { dbName: "api_perf_test" }) })
afterAll(async () => { await mongoose.disconnect(); await mongod.stop() })
beforeEach(async () => { await Promise.all([MatchModel.deleteMany({}), ClubModel.deleteMany({})]) })

describe("listas de partidos", () => {
    beforeEach(() => MatchModel.collection.insertMany([
        doc(2, [1, ["a", "b"]], [9, ["x"]], { processedAt: new Date() }),
        doc(1, [9, ["a"]], [1, ["b"]]),
        doc(3, [9, ["x"]], [1, ["a"]], { matchType: "friendly", voided: true, voidedBy: "admin", localTeam: false }),
    ] as any[]))

    it("van sin los eventos, con los valores por defecto y sin campos internos", async () => {
        const all = await Matches.getAll()
        expect(all.map((m) => m.matchId)).toEqual([1, 2, 3])
        expect(JSON.stringify(all)).not.toMatch(/matchEvents|processedAt/)
        expect(all[0]).toMatchObject({ voided: false, voidedBy: null, winnerByPen: false, localTeam: true })
        expect(all[2]).toMatchObject({ voided: true, voidedBy: "admin", localTeam: false })
        expect(all[1].localClub.players[0]).toEqual({ playerId: "a", playerName: "a", rating: 7 })
    })

    it("un partido suelto sí lleva los eventos", async () => {
        expect((await Matches.getById(2))!.localClub.players[0]).toMatchObject({ matchEventsRaw: "1:2", matchEvents: { 1: 2 } })
    })

    it("límite, tipo y jugador (solo si jugó con nosotros), del más nuevo al más viejo", async () => {
        const ids = (l: { matchId: number }[]) => l.map((m) => m.matchId)
        expect(ids(await Matches.getLatestLimit(2))).toEqual([3, 2])
        expect(ids(await Matches.getLatestLimit(NaN))).toEqual([3, 2, 1])
        expect(ids(await Matches.getLatestByMatchTypeLimit("league", NaN))).toEqual([2, 1])
        expect(ids(await Matches.getLatestByPlayer("a", NaN))).toEqual([3, 2]) // en el 1 jugó con el rival
        expect(ids(await Matches.getForChemistry("b"))).toEqual([2, 1])
    })
})

describe("datos del club", () => {
    const old = (name: string) => ClubModel.collection.insertOne({ clubId: 1, name, updatedAt: new Date(0) } as any)

    it("caducados: responde ya con lo que hay y refresca por detrás, una sola vez", async () => {
        await old("Viejo")
        let answer!: (v: unknown) => void
        ea.info.mockReset().mockReturnValue(new Promise((r) => { answer = r }))
        ea.stats.mockReset().mockResolvedValue([{ gamesPlayed: 3 }])

        const got = await Promise.all([1, 2, 3].map(() => getClubDataCache("common-gen5", 1)))
        expect(got.map((c: any) => c.name)).toEqual(["Viejo", "Viejo", "Viejo"])
        expect(ea.info).toHaveBeenCalledTimes(1)

        answer({ clubId: 1, name: "Nuevo", regionId: 5 })
        await vi.waitFor(async () => expect((await getClubDataCache("common-gen5", 1) as any).name).toBe("Nuevo"))
        expect(ea.info).toHaveBeenCalledTimes(1)
    })

    it("una lectura que se cruza con el refresco no vuelve a pedirlo", async () => {
        await old("Viejo")
        let answer!: (v: unknown) => void, arrive!: () => void
        const arrived = new Promise<void>((r) => { arrive = r })
        ea.info.mockReset().mockReturnValue(new Promise((r) => { answer = r }))
        ea.stats.mockReset().mockResolvedValue([{ gamesPlayed: 3 }])
        await getClubDataCache("common-gen5", 1)

        // Lee el viejo, pero le llega cuando el refresco ya ha guardado el nuevo
        const stale = await ClubModel.findOne({ clubId: 1 })
        const read = vi.spyOn(ClubModel, "findOne").mockImplementationOnce((() => arrived.then(() => stale)) as any)
        const crossed = getClubDataCache("common-gen5", 1)
        answer({ clubId: 1, name: "Nuevo", regionId: 5 })
        await vi.waitFor(async () => expect((await ClubModel.findOne({ clubId: 1 }))!.name).toBe("Nuevo"))
        await new Promise((r) => setTimeout(r, 50))
        arrive()

        expect(((await crossed) as any).name).toBe("Nuevo")
        expect(ea.info).toHaveBeenCalledTimes(1)
        read.mockRestore()
    })

    it("sin nada guardado espera a EA", async () => {
        ea.info.mockReset().mockResolvedValue({ clubId: 1, name: "Primero" })
        ea.stats.mockReset().mockResolvedValue([{ gamesPlayed: 1 }])
        expect(await getClubDataCache("common-gen5", 1)).toMatchObject({ name: "Primero" })
    })

    it("si EA falla, se queda lo que había", async () => {
        await old("Viejo")
        ea.info.mockReset().mockRejectedValue(new Error("EA"))
        ea.stats.mockReset().mockRejectedValue(new Error("EA"))
        expect(await getClubDataCache("common-gen5", 1)).toMatchObject({ name: "Viejo" })
        await vi.waitFor(() => expect(ea.stats).toHaveBeenCalled())
        expect(await getClubDataCache("common-gen5", 1)).toMatchObject({ name: "Viejo" })
    })
})

it("las fotos pasan a WebP con el mismo tamaño y su transparencia", async () => {
    const png = await sharp({ create: { width: 400, height: 450, channels: 4, background: { r: 200, g: 0, b: 0, alpha: 0 } } }).png().toBuffer()
    const webp = await toWebp(png)
    expect(sniffImageType(webp)).toBe("image/webp")
    expect(await sharp(webp).metadata()).toMatchObject({ width: 400, height: 450, hasAlpha: true })
    expect((await sharp(webp).raw().toBuffer())[3]).toBe(0)
})
