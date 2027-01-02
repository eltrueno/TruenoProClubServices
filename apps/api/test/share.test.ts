/**
 * Enlaces para compartir (/share/…) y sus imágenes (/og/…): la página con sus etiquetas y a dónde lleva,
 * la imagen (JPEG de 1200×630 y por debajo de lo que admite WhatsApp) y lo que pasa si algo no existe.
 */
import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { MongoMemoryServer } from "mongodb-memory-server"
import express from "express"
import mongoose from "mongoose"
import sharp from "sharp"

const listen = (server: Server) => new Promise<string>((done) => server.listen(0, "127.0.0.1", () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)))

const mongod = await MongoMemoryServer.create()
// La web del club: su /club.json y una foto
const photo = await sharp({ create: { width: 300, height: 400, channels: 4, background: "#3366ff" } }).png().toBuffer()
const web = createServer((req, res) => {
    if (req.url === "/club.json") return void res.end(JSON.stringify({ id: "city", name: "Casemuro City", primary: "#c80d0d", logo: "", logoMono: false, otherClubs: [{ id: "united", name: "Casemuro United", logo: "", logoMono: true }] }))
    if (req.url === "/photo.png") return void res.end(photo)
    res.statusCode = 404
    res.end()
})
const WEB = process.env.WEB_URL = await listen(web)

process.env.CLUBID = "1"
const { AchievementDefinitionModel, AchievementUnlockedModel, ClubMemberModel, ClubTitlesModel, MatchModel, MonthAwardModel, PlayerStatsOfficialModel, TotmModel } = await import("@trueno-proclub-services/shared/models")
const { clearRankingCache } = await import("../src/services/ranking.service.js")
const { default: shareRouter } = await import("../src/routes/share.js")

const app = express()
app.use(shareRouter)
app.use(((_err, _req, res, _next) => { res.status(404).end() }) as express.ErrorRequestHandler)
const api = createServer(app)
let API = ""

const player = (playerId: string, position: string, extra = {}) => ({ playerId, playerName: `jugador_${playerId}`, position, rating: 7.4, secondsPlayed: 5400, goals: 0, assists: 0, ...extra })
const eleven = (from: number) => ["goalkeeper", ...Array(3).fill("defender"), ...Array(5).fill("midfielder"), ...Array(2).fill("forward")].map((pos, i) => player(String(from + i), pos))
const stats = { goals: 2, shots: 9, passesMade: 100, passesSuccess: 80, redCards: 0, tacklesMade: 20, tackleSuccess: 8 }
const club = (id: number, name: string, players: object[], goals = 2) => ({ id, name, matchStats: { ...stats, goals }, players })
const match = (matchId: number, rival: string, extra = {}) => ({
    _id: matchId, matchId, matchType: "league", timestamp: 1_790_000_000, result: "win", winnerByDnf: false, localTeam: true, voided: false,
    localClub: club(1, "CASEMURO CITY", eleven(1).map((p, i) => (i === 10 ? { ...p, goals: 2, assists: 1, manOfTheMatch: true } : p))),
    awayClub: club(2, rival, eleven(101), 1), ...extra,
})
const totals = (playerId: string, extra = {}) => ({ playerId, playerName: `jugador_${playerId}`, position: "forward", gamesPlayed: 10, wins: 6, goals: 5, ratingSum: 74, passesMade: 100, passesSuccess: 80, ...extra })
const def = (_id: string, extra = {}) => ({ _id, name: "Killer", description: "Marca 100 goles", type: "club", category: "attack", points: 40, rarity: "epic", hidden: false, metric: "goals", scope: "cumulative", mode: "unique", threshold: 100, ...extra })

beforeAll(async () => {
    await mongoose.connect(mongod.getUri(), { dbName: "api_share_test" })
    await Promise.all([
        ClubMemberModel.collection.insertMany([{ playerId: "1", playerName: "jugador_1", imageUrl: `${WEB}/photo.png` }, { playerId: "2", playerName: "jugador_2" }] as any[]),
        MatchModel.collection.insertMany([match(10, "Otro <FC>"), match(11, "CASEMURO UNITED", { matchType: "friendly" }), match(12, "Nadie", { awayClub: club(3, "Nadie", [], 0) })] as any[]),
        PlayerStatsOfficialModel.collection.insertMany([totals("1"), totals("2", { goals: 1, ratingSum: 60 })] as any[]),
        AchievementDefinitionModel.collection.insertMany([def("100goal_achievement"), def("secreto_achievement", { name: "Pichichi", description: "Marca 250 goles", hidden: true, rarity: "legendary" })] as any[]),
        ClubTitlesModel.create({ clubId: 1, clubName: "Casemuro City", period: "2026-11", games: 9, races: {
            goals: { holder: { playerId: "1", playerName: "jugador_1", value: 9, gamesPlayed: 6, since: "2026-11-09T00:00:00.000Z" }, table: [["corto", 12, 2], ["1", 9, 6], ["2", 7, 8], ["3", 1, 5]].map(([playerId, value, gamesPlayed]) => ({ playerId, playerName: `jugador_${playerId}`, value, gamesPlayed })) },
            defending: { holder: { playerId: "1", playerName: "jugador_1", value: 8.3, gamesPlayed: 6, since: "2026-11-09T00:00:00.000Z" }, table: [{ playerId: "1", playerName: "jugador_1", value: 8.3, gamesPlayed: 6 }] },
            assists: { holder: null, table: [] }, passes: { holder: null, table: [] }, cleanSheets: { holder: null, table: [] }, keeping: { holder: null, table: [] }, motm: { holder: null, table: [] },
        } }),
        TotmModel.create({
            period: "2027-01", star: "11", draws: 0, minGames: 2, jokes: [], matches: [], closedAt: new Date(), score: [{ clubId: 1, name: "CASEMURO CITY", wins: 3, goals: 7 }, { clubId: 2, name: "CASEMURO UNITED", wins: 1, goals: 4 }],
            eleven: eleven(1).map((p) => ({ playerId: p.playerId, playerName: p.playerName, position: p.position, edge: 0.5, otherGames: 0, clubs: [{ clubId: 1, games: 4 }], stats: { games: 4, rating: 8.1, goals: 1, assists: 0 } })),
        } as any),
        MonthAwardModel.create({ period: "2026-12", voters: 9, closedAt: new Date(), winner: { playerId: "1", playerName: "jugador_1", games: 12, goals: 9, assists: 1, rating: 7.85, motm: 3, clubs: [], votes: 5 } }),
        AchievementUnlockedModel.collection.insertMany([{ playerId: "1", playerName: "jugador_1", achievementId: "secreto_achievement", unlockedAt: new Date("2026-12-01") }] as any[]),
    ])
    API = await listen(api)
})
afterAll(async () => { api.close(); web.close(); await mongoose.disconnect(); await mongod.stop() })

const page = async (path: string) => {
    const res = await fetch(API + path, { redirect: "manual" })
    const html = await res.text()
    const tag = (name: string) => html.match(new RegExp(`property="${name}" content="([^"]*)"`))?.[1]?.replace(/&#38;/g, "&")
    return { status: res.status, html, title: tag("og:title"), description: tag("og:description"), image: tag("og:image"), target: html.match(/location\.replace\("([^"]*)"\)/)?.[1] }
}
/** La imagen que anuncia la página: se pide tal cual, como haría el bot */
const imageOf = async (url: string | undefined) => {
    const res = await fetch(url!)
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toBe("image/jpeg")
    const file = Buffer.from(await res.arrayBuffer())
    expect(file.length).toBeLessThan(500 * 1024)
    expect(await sharp(file).metadata()).toMatchObject({ format: "jpeg", width: 1200, height: 630 })
    return file
}

describe("TOTM del derbi", () => {
    it("página e imagen del último y de un mes; sin once, a la página", async () => {
        const last = await page("/share/totm")
        expect(last).toMatchObject({ status: 200, target: `${WEB}/totm` })
        expect(last.title).toContain("TOTM del derbi de enero")
        expect(last.description).toContain("Estrella: jugador_11 (8,1)")
        await imageOf(last.image)
        expect((await page("/share/totm/2027-01")).target).toBe(`${WEB}/totm?mes=2027-01`)
        expect((await page("/share/totm/2026-12")).status).toBe(302)
        expect((await fetch(`${API}/og/totm/2026-12.jpg`)).status).toBe(404)
    })
})

describe("partido", () => {
    it("página e imagen, también sin rivales", async () => {
        const p = await page("/share/partido/10")
        expect(p.title).toContain("CASEMURO CITY 2-1 Otro")
        expect(p.html).not.toContain("<FC>")
        expect(p.description).toMatch(/^Liga, .*Goles: jugador_11 ×2 · MVP: jugador_11$/)
        await imageOf(p.image)
        await imageOf((await page("/share/partido/12")).image)
    })

    it("el derbi lo dice y tiene su propia imagen", async () => {
        const p = await page("/share/partido/11")
        expect(p.description).toMatch(/^Derbi, /)
        expect((await imageOf(p.image)).equals(await imageOf((await page("/share/partido/10")).image))).toBe(false)
    })

    it("si un jugador estrena foto, cambia la versión de la imagen", async () => {
        const before = (await page("/share/partido/10")).image
        await ClubMemberModel.collection.updateOne({ playerId: "2" }, { $set: { imageUrl: `${WEB}/photo.png` } })
        expect((await page("/share/partido/10")).image).not.toBe(before)
    })
})

describe("comparador", () => {
    it("lleva a la pestaña con ese rival y ese filtro", async () => {
        const p = await page("/share/comparar/1/2?tipo=official")
        expect(p.title).toBe("jugador_1 contra jugador_2 · Casemuro City")
        expect(p.description).toContain("Gana jugador_1")
        expect(p.target).toBe(`${WEB}/jugador?id=1&tab=compare&vs=2&tipo=official`)
        expect(p.image).toContain("tipo=official")
        await imageOf(p.image)
    })

    it("si uno suma CasePuntos (y puede cambiar de nivel), cambia la versión de la imagen", async () => {
        const before = (await page("/share/comparar/1/2")).image
        await AchievementUnlockedModel.collection.insertOne({ playerId: "2", playerName: "jugador_2", achievementId: "100goal_achievement", unlockedAt: new Date("2026-12-02") } as any)
        clearRankingCache()
        const after = (await page("/share/comparar/1/2")).image
        expect(after).not.toBe(before)
        await imageOf(after)
    })

    it("si el otro no existe o es él mismo, su ficha", async () => {
        for (const other of ["999", "1"]) expect((await page(`/share/comparar/1/${other}`)).image).toContain("/og/jugador/1.jpg")
        expect((await fetch(`${API}/og/comparar/1/999.jpg`)).status).toBe(404)
    })
})

describe("logro", () => {
    it("pendiente: qué es y lo que le falta", async () => {
        const p = await page("/share/logro/1/100goal_achievement")
        expect(p.title).toBe("jugador_1 va a por «Killer» · Casemuro City")
        expect(p.description).toContain("Le faltan 95 goles")
        expect(p.target).toBe(`${WEB}/jugador?id=1&tab=achievements&logro=100goal_achievement`)
        await imageOf(p.image)
    })

    it("oculto: no se destripa aunque lo tenga", async () => {
        const p = await page("/share/logro/1/secreto_achievement")
        expect(p.title).toBe("jugador_1 ha conseguido un logro oculto · Casemuro City")
        expect(p.html).not.toMatch(/Pichichi|250 goles/)
        await imageOf(p.image)
    })

    it("si el logro no existe, o es de cuenta y no la tiene vinculada, su ficha", async () => {
        for (const id of ["nada_achievement", "account_playerLinked"]) expect((await page(`/share/logro/1/${id}`)).image).toContain("/og/jugador/1.jpg")
        expect((await page("/share/logro/999/100goal_achievement")).status).toBe(302)
    })
})

describe("ranking de títulos", () => {
    it("un título: el podio, sin quien no llega al mínimo de partidos", async () => {
        const p = await page("/share/ranking/2026-11/pichichi")
        expect(p).toMatchObject({ title: "Pichichi · Noviembre 2026 · Casemuro City", description: "1.º jugador_1, 9 goles · 2.º jugador_2, 7 goles · 3.º jugador_3, 1 gol", target: `${WEB}/ranking?ver=2026-11&titulo=pichichi` })
        await imageOf(p.image)
    })

    it("todos, y el mes de ahora aunque no se haya jugado", async () => {
        const all = await page("/share/ranking/2026-11")
        expect(all).toMatchObject({ description: "Pichichi: jugador_1 (9 goles) · Mariscal: jugador_1 (8,30 de media)", target: `${WEB}/ranking?ver=2026-11` })
        await imageOf(all.image)
        const now = await page("/share/ranking")
        expect(now.target).toBe(`${WEB}/ranking`)
        await imageOf(now.image)
        await imageOf((await page("/share/ranking/temporada/mvp")).image)
    })

    it("El más buscado lleva siempre a la temporada, y no sale en la imagen con todos", async () => {
        const row = (playerId: string, value: number) => ({ playerId, playerName: `jugador_${playerId}`, value, gamesPlayed: 30 })
        await ClubTitlesModel.create({ clubId: 1, clubName: "Casemuro City", period: "fc27", games: 60, races: { redCards: { holder: { ...row("1", 7), since: "2026-12-09T00:00:00.000Z" }, table: [row("1", 7), row("2", 1)] } } } as any)
        const p = await page("/share/ranking/mes/mas-buscado")
        expect(p).toMatchObject({ title: "El más buscado · Temporada FC 27 · Casemuro City", description: "1.º jugador_1, 7 rojas · 2.º jugador_2, 1 roja", target: `${WEB}/ranking?ver=temporada&titulo=mas-buscado` })
        await imageOf(p.image)
        const all = await page("/share/ranking/temporada")
        expect(all.description).not.toContain("buscado")
        await imageOf(all.image)
        await ClubTitlesModel.deleteOne({ clubId: 1, period: "fc27" })
    })

    it("el jugador del mes: el de un mes y el vigente", async () => {
        const p = await page("/share/ranking/2026-12/jugador-del-mes")
        expect(p).toMatchObject({
            title: "jugador_1, Jugador del mes · Diciembre 2026", target: `${WEB}/ranking?ver=2026-12&titulo=jugador-del-mes`,
            description: "Elegido por la comunidad con 5 de 9 votos: 12 partidos · 9 goles · 1 asistencia · 7,85 de media",
        })
        await imageOf(p.image)
        expect((await page("/share/ranking/mes/jugador-del-mes")).title).toBe(p.title)
        expect((await page("/share/ranking/2026-11/jugador-del-mes")).status).toBe(302)
        expect((await fetch(`${API}/og/ranking/2026-11/jugador-del-mes.jpg`)).status).toBe(404)
    })

    it("lo que no existe, a la web", async () => {
        for (const path of ["2020-01", "2026-11/otro", "nada"]) expect((await page(`/share/ranking/${path}`)).status, path).toBe(302)
        expect((await fetch(`${API}/og/ranking/2020-01.jpg`)).status).toBe(404)
    })
})
