/** Ranking de CasePuntos: total entre clubes y cuenta, mes solo de este club, y sin la base compartida */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { MongoMemoryServer } from "mongodb-memory-server"
import express from "express"
import type { AddressInfo } from "node:net"
import mongoose from "mongoose"
import { ACCOUNT_ACHIEVEMENT_DEFINITIONS, SEASON, monthOf, raceTitleName } from "@trueno-proclub-services/shared"

const mongod = await MongoMemoryServer.create()
process.env.CLUBID = "1"
const { AccountAchievementUnlockedModel, AchievementDefinitionModel, AchievementUnlockedModel, ClubMemberModel, ClubTitlesModel, PlayerClubTotalsModel, PlayerIdentityModel } =
    await import("@trueno-proclub-services/shared/models")
const { computeRanking } = await import("../src/services/ranking.service.js")
const { getMine, parsePatch, setMine } = await import("../src/services/playerStyle.service.js")
const { getClubPeriod, getClubTitles } = await import("../src/services/titles.service.js")
const { default: stylesRouter } = await import("../src/routes/styles.js")

const NOW = new Date("2026-12-15T12:00:00Z")
const account = ACCOUNT_ACHIEVEMENT_DEFINITIONS[0]!
const unlock = (playerId: string, achievementId: string, unlockedAt: string) => ({ playerId, playerName: playerId, achievementId, unlockedAt: new Date(unlockedAt) })
const models = [AccountAchievementUnlockedModel, AchievementDefinitionModel, AchievementUnlockedModel, ClubMemberModel, ClubTitlesModel, PlayerClubTotalsModel, PlayerIdentityModel]

beforeAll(async () => { await mongoose.connect(mongod.getUri(), { dbName: "api_ranking_test" }) })
afterAll(async () => { await mongoose.disconnect(); await mongod.stop() })
beforeEach(async () => {
    await Promise.all(models.map((m) => (m as any).deleteMany({})))
    await ClubMemberModel.collection.insertMany(["a", "b", "c"].map((p) => ({ playerId: p, playerName: p })) as any[])
    await AchievementDefinitionModel.collection.insertMany([{ _id: "x", points: 100 }, { _id: "y", points: 30 }] as any[])
    await AchievementUnlockedModel.collection.insertMany([
        unlock("a", "x", "2026-11-20T10:00:00Z"),
        unlock("a", "y", "2026-11-30T23:30:00Z"), // en Madrid ya es 1 de diciembre
        unlock("b", "x", "2026-11-30T22:30:00Z"), // en Madrid sigue siendo noviembre
    ] as any[])
    await PlayerClubTotalsModel.collection.insertMany([
        { playerId: "a", clubId: 1, points: 999 }, // lo de este club se cuenta de sus logros, no de aquí
        { playerId: "b", clubId: 2, points: 200 },
        { playerId: "fuera", clubId: 2, points: 5000 },
    ] as any[])
    await PlayerIdentityModel.collection.insertMany([{ playerId: "a", userId: "u1" }] as any[])
    await AccountAchievementUnlockedModel.collection.insertMany([
        { userId: "u1", playerId: "a", achievementId: account._id },
        { userId: "u2", playerId: "b", achievementId: account._id }, // cuenta que ya no está vinculada
    ] as any[])
})

describe("ranking", () => {
    it("suma clubes y cuenta, y el mes en hora local", async () => {
        const { month, players } = await computeRanking(1, NOW)
        expect(month).toBe("2026-12")
        const total = 130 + account.points
        expect(players.map((p) => [p.playerId, p.total, p.club, p.month])).toEqual([["b", 300, 100, 0], ["a", total, 130, 30], ["c", 0, 0, 0]])
        // El de otro club no sale en la lista, pero sí cuenta para el puesto
        expect(players[0]!.standing).toEqual({ rank: 2, next: { rank: 1, left: 4700 } })
        expect(players[1]!.standing).toEqual({ rank: 3, next: { rank: 2, left: 300 - total } })
        expect(players[2]!.standing).toBeNull()
    })

    it("sin la base compartida, cuenta lo de este club", async () => {
        const down = vi.spyOn(PlayerClubTotalsModel, "find").mockImplementation(() => { throw new Error("sin permisos") })
        vi.spyOn(console, "warn").mockImplementation(() => {})
        const { players } = await computeRanking(1, NOW)
        down.mockRestore()
        expect(players.map((p) => [p.playerId, p.total])).toEqual([["a", 130], ["b", 100], ["c", 0]])
    })
})

describe("aspecto del jugador", () => {
    const styleOf = async (playerId: string) => (await computeRanking(1, NOW)).players.find((p) => p.playerId === playerId)!.style

    it("solo deja elegir lo desbloqueado, y sale en el ranking", async () => {
        await AchievementUnlockedModel.collection.insertOne(unlock("a", "scoringStreak10_achievement", "2026-12-02T10:00:00Z") as any)
        await PlayerClubTotalsModel.collection.updateOne({ playerId: "a" }, { $set: { points: 130 } })
        expect((await getMine("u1"))!.unlocked).toContain("scoringStreak10_achievement")
        expect(await styleOf("a")).toBeNull()

        await setMine("u1", { background: "flames", title: "scoringStreak10_achievement" })
        await setMine("u1", { frame: "bronze" }) // lo demás se queda como estaba
        expect(await styleOf("a")).toEqual({ frame: "bronze", background: "flames", title: "scoringStreak10_achievement" })

        await expect(setMine("u1", { background: "bus" })).rejects.toThrow("STYLE_LOCKED")
        await expect(setMine("u1", { frame: "legend" })).rejects.toThrow("STYLE_LOCKED")
        await setMine("u1", { background: null })
        expect((await styleOf("a"))!.background).toBeNull()
    })

    it("un título en juego: solo quien lo tiene y, si se lo quitan, el de antes", async () => {
        const month = monthOf(Date.now())
        const none = { holder: null, table: [] }
        const hold = (playerId: string) => ClubTitlesModel.updateOne({ clubId: 2, period: month }, { $set: { clubName: "Casemuro United", games: 6, races: {
            goals: { holder: { playerId, playerName: playerId, value: 9, gamesPlayed: 6, since: "2026-12-01T00:00:00.000Z" }, table: [] }, assists: none, cleanSheets: none, motm: none } } }, { upsert: true })
        await AchievementUnlockedModel.collection.insertOne(unlock("a", "scoringStreak10_achievement", "2026-12-02T10:00:00Z") as any)
        await setMine("u1", { title: "scoringStreak10_achievement" })

        await hold("b")
        await expect(setMine("u1", { title: "goals:month:2" })).rejects.toThrow("STYLE_LOCKED")
        await hold("a")
        expect((await getMine("u1"))!.titles!.map((t) => t.key)).toEqual(["goals:month:2"])
        expect((await setMine("u1", { title: "goals:month:2" }))!.style.title).toBe("goals:month:2")
        // Es de otro club y se ve igual en este
        expect(await styleOf("a")).toMatchObject({ title: "goals:month:2", titleName: raceTitleName("goals", month, "Casemuro United") })

        await hold("b")
        expect(await styleOf("a")).toMatchObject({ title: "scoringStreak10_achievement" })
        expect((await getClubTitles(2)).month.races.goals.holder!.playerId).toBe("b")
        expect((await getClubTitles(1)).season).toMatchObject({ games: 0, races: { motm: none } })
        expect(await getClubPeriod(2, "2020-01")).toBeNull()
        expect(parsePatch({ title: "goals:month" })).toBeNull()
    })

    it("«Se busca»: solo quien lleva El más buscado, y se quita solo", async () => {
        const hold = (playerId: string) => ClubTitlesModel.updateOne({ clubId: 1, period: SEASON.key }, { $set: { clubName: "Casemuro City", games: 30, races: {
            redCards: { holder: { playerId, playerName: playerId, value: 4, gamesPlayed: 25, since: "2026-12-01T00:00:00.000Z" }, table: [] } } } }, { upsert: true })
        await hold("b")
        await expect(setMine("u1", { background: "wanted" })).rejects.toThrow("STYLE_LOCKED")
        await hold("a")
        expect((await setMine("u1", { background: "wanted" }))!.style.background).toBe("wanted")
        await hold("b")
        expect((await getMine("u1"))!.style.background).toBeNull()
        // Lo guardado antes de haber una carrera sale sin ella, pero sale
        expect((await getClubTitles(1)).season.races).toMatchObject({ goals: { holder: null, table: [] }, redCards: { holder: { playerId: "b" } } })
        await ClubTitlesModel.deleteMany({ clubId: 1 })
        await setMine("u1", { background: null })
    })

    it("no se hereda si el jugador pasa a otra cuenta, y sin jugador no hay nada que elegir", async () => {
        await setMine("u1", { background: "stripes" })
        await PlayerIdentityModel.updateOne({ playerId: "a" }, { $set: { userId: "u9" } })
        expect(await styleOf("a")).toBeNull()
        expect((await getMine("u9"))!.style).toEqual({ frame: null, background: null, title: null })
        expect(await setMine("u1", { background: "stripes" })).toBeNull()
    })

    it("lo de sub: solo mientras lo es, y vuelve solo", async () => {
        const sub = (since: Date | null, days = 0) => PlayerIdentityModel.updateOne({ playerId: "a" }, { $set: { sub: { userId: "u1", since, days } } })
        await expect(setMine("u1", { background: "live" })).rejects.toThrow("STYLE_LOCKED")
        await sub(new Date(Date.now() - 45 * 86_400_000))
        expect((await getMine("u1"))!.subMonths).toBe(2)
        await setMine("u1", { background: "live", title: "sub" })
        expect(await styleOf("a")).toEqual({ frame: null, background: "live", title: "sub", subMonths: 2 })

        await sub(null, 45)
        expect(await styleOf("a")).toMatchObject({ background: null, title: null })
        expect(await getMine("u1")).toMatchObject({ subMonths: null, style: { background: null, title: null } })
        // Cambiar otra cosa mientras tanto no borra lo que tenía
        expect((await setMine("u1", { frame: "bronze" }))!.style).toEqual({ frame: "bronze", background: null, title: null })
        await sub(new Date(), 45)
        expect(await styleOf("a")).toEqual({ frame: "bronze", background: "live", title: "sub", subMonths: 2 })
    })

    it("un marco de logro se elige teniendo el logro, no por nivel", async () => {
        await PlayerClubTotalsModel.collection.updateOne({ playerId: "a" }, { $set: { points: 5000 } })
        await expect(setMine("u1", { frame: "wreath" })).rejects.toThrow("STYLE_LOCKED")
        await AchievementUnlockedModel.collection.insertOne(unlock("a", "unbeatenStreak30_achievement", "2026-12-02T10:00:00Z") as any)
        await setMine("u1", { frame: "wreath" })
        expect((await styleOf("a"))!.frame).toBe("wreath")
        expect(parsePatch({ frame: "constructor" })).toBeNull()
    })

    it("rechaza lo que no existe", () => {
        expect(parsePatch({ background: "no-existe" })).toBeNull()
        expect(parsePatch({ title: { $ne: 1 } })).toBeNull()
        expect(parsePatch({})).toBeNull()
        expect(parsePatch({ background: null, otra: 1 })).toEqual({ background: null })
    })
})

describe("aspecto para otros servicios (/styles)", () => {
    const app = express()
    app.use("/styles", stylesRouter)
    app.use(((err, _req, res, _next) => { res.status(err.message === "ERROR_NOT_FOUND" ? 404 : 400).end() }) as express.ErrorRequestHandler)
    const server = app.listen(0)
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    const get = (path: string) => fetch(`${base}/styles${path}`)
    const json = async (path: string) => ((await (await get(path)).json()) as any).response
    afterAll(() => { server.close() })

    it("catálogo sin secretos, y todos sus dibujos existen", async () => {
        const { levels, frames, backgrounds, titles } = await json("")
        expect(levels.map((l: any) => l.key)).toEqual(["bronze", "silver", "gold", "elite", "legend"])
        expect(backgrounds.find((b: any) => b.key === "burst").how).toBe("Nivel Oro (300 CasePuntos)")
        expect(frames.map((f: any) => f.name)).toEqual(["Alambrada", "2026", "Jugador del mes", "Once del derbi"]) // los otros dos salen de logros ocultos
        expect(backgrounds.find((b: any) => b.key === "spain").group).toBe("country")
        expect([...frames, ...backgrounds, ...titles].some((x: any) => x.how.includes("oculto"))).toBe(false)
        for (const url of [...levels, ...frames, ...backgrounds].flatMap((x: any) => Object.values(x.images) as string[])) {
            const res = await fetch(url)
            expect([url, res.status, res.headers.get("content-type")]).toEqual([url, 200, "image/svg+xml; charset=utf-8"])
        }
        for (const bad of ["/art/level/ring/no.svg", "/art/level/no/gold.svg", "/art/level/badge/wreath.svg", "/art/otro/ring/gold.svg", "/art/background/constructor/flames.svg"]) expect((await get(bad)).status).toBe(404)
    })

    it("cada jugador ya resuelto, por jugador o por cuenta, aunque no juegue en este club", async () => {
        await PlayerClubTotalsModel.collection.updateOne({ playerId: "a" }, { $set: { points: 320 } })
        await setMine("u1", { frame: "silver", background: "burst" })
        const [a, out, ...none] = await json("/players?ids=a,fuera,nadie")
        expect(none).toEqual([])
        expect(a).toMatchObject({ playerId: "a", userId: "u1", points: 320 + account.points, level: { key: "gold", name: "Oro" }, frame: { key: "silver", name: "Plata" }, background: { key: "burst", name: "Destello" }, title: null })
        expect(a.next.left).toBe(750 - a.points)
        expect(out).toMatchObject({ playerId: "fuera", userId: null, level: { name: "Mito" }, next: null, frame: { key: "myth" }, background: null })
        expect((await fetch(out.frame.images.ring)).status).toBe(200)
        expect(await json("/players?users=u1,u9")).toEqual([a])

        // Con marco de logro, el escudo sigue siendo el de su nivel
        await AchievementUnlockedModel.collection.insertOne(unlock("a", "unbeatenStreak30_achievement", "2026-12-02T10:00:00Z") as any)
        await setMine("u1", { frame: "wreath" })
        const [wreath] = await json("/players?ids=a")
        expect(wreath.frame).toMatchObject({ key: "wreath", name: "Laurel" })
        expect(wreath.frame.images.badge).toMatch(/\/badge\/gold\.svg$/)
        for (const url of Object.values(wreath.frame.images) as string[]) expect((await fetch(url)).status).toBe(200)
        for (const bad of ["/players", "/players?ids=", "/players?ids=a&users=u1", `/players?ids=${Array.from({ length: 101 }, (_, i) => i)}`]) expect((await get(bad)).status).toBe(400)
    })
})
