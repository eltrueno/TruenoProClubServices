/** Ocultar un jugador en las webs: pedirlo, aprobarlo, y que su nombre no salga por ninguna ruta */
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { MongoMemoryServer } from "mongodb-memory-server"
import express from "express"
import mongoose from "mongoose"

const events: string[] = []
vi.mock("../src/services/events.service.js", () => ({
    publishAccountEvent: (kind: string, userId: string | null) => { if (userId) events.push(`${kind}:${userId}`) },
    publishLinkRequest: (r: { kind?: string; userId: string }) => { events.push(`ask-${r.kind}:${r.userId}`) },
    requestStatsRecalculation: async () => true,
}))

const mongod = await MongoMemoryServer.create()
process.env.CLUBID = "1"
process.env.SHARED_DB_NAME = "shared_hidden_test"
// El auth: la cookie es el id de la cuenta; «admin» lo es
const auth = createServer((req, res) => {
    const id = req.headers.cookie?.replace("u=", "")
    res.end(JSON.stringify(id ? { user: { id, name: `cuenta_${id}`, role: id === "admin" ? "admin" : "visitor" } } : null))
})
await new Promise<void>((done) => auth.listen(0, "127.0.0.1", done))
process.env.AUTH_URL = `http://127.0.0.1:${(auth.address() as AddressInfo).port}`

const { AdminAuditModel, ClubMemberModel, LinkRequestModel, MatchModel, PlayerIdentityModel, TotmModel, clearHiddenPlayers } = await import("@trueno-proclub-services/shared/models")
const { hidePlayers } = await import("../src/middleware/hidePlayers.js")
const { clearRankingCache } = await import("../src/services/ranking.service.js")
const app = express().use(express.json()).use(hidePlayers)
app.use("/members", (await import("../src/routes/members.js")).default)
app.use("/admin", (await import("../src/routes/admin.js")).default)
app.use("/matches", (await import("../src/routes/matches.js")).default)
app.use("/totm", (await import("../src/routes/totm.js")).default)
app.get("/ranking", (await import("../src/controllers/ranking.controller.js")).getClubRanking)
app.use((await import("../src/routes/share.js")).default)
app.use((await import("../src/middleware/errorHandler.js")).default)
const server = app.listen(0)

const call = async (path: string, { as, method = "GET", body }: { as?: string; method?: string; body?: unknown } = {}) => {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, {
        method, redirect: "manual", headers: { "content-type": "application/json", ...(as ? { cookie: `u=${as}` } : {}) }, body: body ? JSON.stringify(body) : undefined,
    })
    const text = await res.text()
    return { status: res.status, text, data: text.startsWith("{") ? JSON.parse(text).response : null }
}
const player = (playerId: string, playerName: string) => ({ playerId, playerName, position: "forward", rating: 7, secondsPlayed: 5400, goals: 1, assists: 0 })
const club = (id: number, players: object[]) => ({ id, name: `Club ${id}`, matchStats: { goals: 1, shots: 1, passesMade: 1, passesSuccess: 1, redCards: 0, tacklesMade: 0, tackleSuccess: 0 }, players })

beforeAll(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    await mongoose.connect(mongod.getUri(), { dbName: "club_hidden_test" })
    await ClubMemberModel.collection.insertMany([
        { playerId: "11", playerName: "Escondido_9", nameHistory: ["Viejo_9"], proName: "E. Scondido", imageUrl: "/foto.webp" },
        { playerId: "22", playerName: "Visible_7", nameHistory: [] },
    ] as any[])
    await MatchModel.collection.insertOne({
        _id: 5, matchId: 5, matchType: "league", timestamp: 1_790_000_000, result: "win", winnerByDnf: false, localTeam: true, voided: false,
        localClub: club(1, [player("11", "Escondido_9"), player("22", "Visible_7")]), awayClub: club(2, [player("99", "Rival.99")]),
    } as any)
    const pick = (playerId: string, playerName: string) => ({ playerId, playerName, position: "forward", edge: 1, otherGames: 0, clubs: [], stats: { games: 4, rating: 8, goals: 2, assists: 0 } })
    await TotmModel.create({ period: "2027-01", star: "11", eleven: [pick("11", "Escondido_9")], jokes: [{ key: "jinx", ...pick("11", "Escondido_9") }], closedAt: new Date() })
})
afterAll(async () => { server.close(); auth.close(); await mongoose.disconnect(); await mongod.stop() })
beforeEach(async () => {
    events.length = 0
    await Promise.all([PlayerIdentityModel.deleteMany({}), LinkRequestModel.deleteMany({}), AdminAuditModel.deleteMany({})])
    await PlayerIdentityModel.create({ playerId: "11", userId: "u1", imageUrl: "/global.webp" })
    clearHiddenPlayers()
    clearRankingCache()
})
const PUBLIC = ["/members", "/members/11", "/members/by-user?ids=u1", "/matches/ordered", "/matches?view=list", "/matches/ordered?view=list&limit=5", "/matches/5", "/matches/player/11", "/totm", "/totm/2027-01", "/share/totm/2027-01", "/ranking", "/player-of-the-month", "/player-of-the-month/candidates", "/share/jugador/11", "/share/partido/5", "/share/comparar/22/11"]
const leaks = async () => (await Promise.all(PUBLIC.map(async (p) => [p, (await call(p)).text] as const))).filter(([, t]) => /Escondido|Scondido|Viejo_9|foto\.webp|global\.webp|"u1"/.test(t)).map(([p]) => p)
const askAndApprove = async () => {
    const { data } = await call("/members/me/visibility", { as: "u1", method: "PUT", body: { hidden: true } })
    return call(`/admin/link-requests/${data.request.id}/approve`, { as: "admin", method: "POST" })
}

describe("ocultar un jugador", () => {
    it("se pide, lo aprueba un admin y deja de salir en todo lo público", async () => {
        expect((await leaks()).length).toBeGreaterThan(6)
        const asked = await call("/members/me/visibility", { as: "u1", method: "PUT", body: { hidden: true } })
        expect(asked.data).toMatchObject({ hidden: false, request: { kind: "hide", playerId: "11", playerName: "Escondido_9" } })
        // Pedirlo no lo oculta, ni sale como solicitud de vincular
        expect((await call("/members/11")).status).toBe(200)
        expect((await call("/members/me/link-request", { as: "u1" })).data).toBeNull()

        const [pending] = (await call("/admin/link-requests", { as: "admin" })).data
        const done = await call(`/admin/link-requests/${pending.id}/approve`, { as: "admin", method: "POST" })
        expect(done.data).toMatchObject({ request: { status: "approved" }, member: null })
        expect(events).toEqual(["ask-hide:u1", "hidden:u1"])
        expect(await AdminAuditModel.findOne().lean()).toMatchObject({ action: "player.hide", target: "11" })

        clearRankingCache()
        expect(await leaks()).toEqual([])
        expect((await call("/members/11")).status).toBe(404)
        expect((await call("/members")).data.map((m: { playerId: string }) => m.playerId)).toEqual(["22"])
        // En los partidos sigue, con sus números y sin nombre; los demás, como siempre
        const [hidden, other] = (await call("/matches/5")).data.localClub.players
        expect(hidden).toMatchObject({ playerId: "11", playerName: "Jugador oculto", goals: 1 })
        expect(other.playerName).toBe("Visible_7")
        expect((await call("/share/partido/5")).text).toContain("Jugador oculto")
        // Sigue siendo suyo, y en el panel se le ve
        expect((await PlayerIdentityModel.findOne({ playerId: "11" }).lean())?.userId).toBe("u1")
        expect((await call("/members/me", { as: "u1" })).data.playerName).toBe("Escondido_9")
        expect((await call("/admin/hidden-players", { as: "admin" })).data).toMatchObject([{ playerId: "11", playerName: "Escondido_9", member: { playerId: "11" } }])
    })

    it("vuelve a salir cuando quiere, sin admin", async () => {
        await askAndApprove()
        expect((await call("/members/me/visibility", { as: "u1" })).data).toEqual({ hidden: true, request: null })
        expect((await call("/members/me/visibility", { as: "u1", method: "PUT", body: { hidden: true } })).status).toBe(409)
        expect((await call("/members/me/visibility", { as: "u1", method: "PUT", body: { hidden: false } })).data).toEqual({ hidden: false, request: null })
        expect((await call("/members/11")).status).toBe(200)
    })

    it("sin jugador no hay nada que ocultar, y si ya no es suyo no se aprueba", async () => {
        expect((await call("/members/me/visibility", { as: "u2", method: "PUT", body: { hidden: true } })).status).toBe(409)
        const { data } = await call("/members/me/visibility", { as: "u1", method: "PUT", body: { hidden: true } })
        await PlayerIdentityModel.updateOne({ playerId: "11" }, { $set: { userId: "u3" } })
        expect((await call(`/admin/link-requests/${data.request.id}/approve`, { as: "admin", method: "POST" })).status).toBe(409)
        expect((await call("/members/11")).status).toBe(200)
    })

    it("rechazar avisa y lo deja como estaba; vincular y ocultar no se pisan", async () => {
        const { data } = await call("/members/me/visibility", { as: "u1", method: "PUT", body: { hidden: true } })
        await call("/members/me/link-request", { as: "u1", method: "DELETE" }) // la de vincular: esta no se toca
        expect((await call("/members/me/visibility", { as: "u1" })).data.request.id).toBe(data.request.id)
        await call(`/admin/link-requests/${data.request.id}/reject`, { as: "admin", method: "POST" })
        expect(events.at(-1)).toBe("hideRejected:u1")
        expect((await call("/members/me/visibility", { as: "u1" })).data).toEqual({ hidden: false, request: null })
    })

    it("un admin oculta a un rival que lo pide por correo, buscándolo por su nombre exacto", async () => {
        expect((await call("/admin/players/search?name=rival.99", { as: "admin" })).data).toEqual([{ playerId: "99", playerName: "Rival.99", games: 1, hidden: false }])
        expect((await call("/admin/players/search?name=rivalx99", { as: "admin" })).data).toEqual([])
        expect((await call("/admin/players/99/hidden", { as: "u1", method: "PUT", body: { hidden: true } })).status).toBe(403)
        expect((await call("/admin/players/99/hidden", { as: "admin", method: "PUT", body: { hidden: true } })).data).toEqual({ playerId: "99", playerName: "Rival.99", hidden: true })
        expect((await call("/matches/5")).data.awayClub.players[0].playerName).toBe("Jugador oculto")
        expect((await call("/admin/hidden-players", { as: "admin" })).data).toMatchObject([{ playerName: "Rival.99", member: null }])
        await call("/admin/players/99/hidden", { as: "admin", method: "PUT", body: { hidden: false } })
        expect((await call("/matches/5")).data.awayClub.players[0].playerName).toBe("Rival.99")
        expect((await call("/admin/players/12345/hidden", { as: "admin", method: "PUT", body: { hidden: true } })).status).toBe(404)
    })
})
