/** Lo que dice cada notificación y a dónde lleva (la campana y el historial de la cuenta) */
import { describe, expect, it } from "vitest"
import { achievementPath, notificationView, type INotification, type NotificationBody } from "../src/index.js"

const now = Date.parse("2026-12-20T12:00:00Z")
const item = (body: NotificationBody, club = "city"): INotification =>
    ({ id: "n1", club, group: null, createdAt: "2026-12-19T10:00:00Z", readAt: null, ...body }) as INotification
const accounts = { clubName: "Casemuro City", clubWeb: "https://city.test", accounts: "", now }
const market = { event: "expiring", listingId: "l 1", listingKind: "player", title: "Fulano_9", who: null, section: null, url: null } as const

describe("notificationView", () => {
    it("logro: a la pestaña de logros del jugador, en ese logro", () => {
        const v = notificationView(item({ kind: "achievement", data: {
            playerId: "p1", playerName: "Fulano", achievementId: "goals_10", name: "Goleador", rarity: "epic", points: 40, reached: 50, milestone: true, category: "milestones",
        } }), accounts)
        expect(v).toMatchObject({ tag: "Hito", title: "Goleador · 50", tone: "epic", rarityLabel: "Épico", sub: "+40 CasePuntos · ayer", external: false })
        expect(v.href).toBe("https://city.test/jugador?id=p1&tab=achievements&logro=goals_10")
        expect(v.icon.svg).toBeTruthy()
        expect(achievementPath("a&b", "c d")).toBe("/jugador?id=a%26b&tab=achievements&logro=c%20d")
    })

    it("en la web del club los enlaces a ella son relativos y los de la cuenta, completos", () => {
        const ctx = { clubName: "Casemuro City", clubWeb: "", accounts: "https://accounts.test", now }
        expect(notificationView(item({ kind: "totw", data: { playerId: "p1", playerName: "F", weekIso: "2026-W50", weekNumber: 50, position: "forward", avgRating: 8.42 } }), ctx))
            .toMatchObject({ href: "/totm", sub: "Semana 50 · media 8,4", tone: "star" })
        expect(notificationView(item({ kind: "totm", data: { playerId: "p1", playerName: "F", period: "2027-01", position: "forward", rating: 8.12, star: true } }), ctx))
            .toMatchObject({ href: "/totm?mes=2027-01", title: "¡Eres la estrella del derbi de enero!", tone: "star" })
        expect(notificationView(item({ kind: "totm", data: { playerId: "p1", playerName: "F", period: "2027-01", rating: 5, star: false, joke: "sieve" } }), ctx))
            .toMatchObject({ href: "/totm?mes=2027-01", title: "Te llevas «El colador de enero»" })
        expect(notificationView(item({ kind: "account", data: { event: "linked", playerId: "p1", playerName: "F" } }), ctx).href).toBe("https://accounts.test/bienvenida")
        expect(notificationView(item({ kind: "account", data: { event: "photo", playerId: "p1", playerName: "F" } }), ctx).href).toBe("/jugador?id=p1")
        const title = (event: "title" | "titleLost" | "titleWon", period: string, name: string, rival?: string) =>
            notificationView(item({ kind: "account", data: { event, playerId: "p1", playerName: "", title: { race: "goals", period, name, value: 17 }, rival } }), ctx)
        expect(title("title", "2099-12", "Pichichi de diciembre · City")).toMatchObject({ title: "¡Te llevas «Pichichi de diciembre · City»!", tone: "star" })
        expect(title("titleLost", "2020-01", "Pichichi de diciembre · City", "Otro")).toMatchObject({ tone: "off", ended: true, sub: expect.stringContaining("Otro lleva 17 goles"), href: expect.stringMatching(/\/ranking\?ver=2020-01&titulo=pichichi$/) })
        expect(title("titleWon", "2020-01", "Pichichi de enero · City").title).toBe("¡Has ganado «Pichichi de enero · City»!")
        expect(notificationView(item({ kind: "account", data: { event: "level", playerId: "p1", playerName: "", level: "legend", points: 1500 } }), ctx))
            .toMatchObject({ title: "¡Ya eres nivel Leyenda!", sub: "Desbloqueas el marco Leyenda y el fondo «Vidriera» · ayer", href: "https://accounts.test/perfil" })
    })

    it("mercado: al chat de Discord, al anuncio, o al mercado si ya no está", () => {
        const of = (extra: object) => notificationView(item({ kind: "market", data: { ...market, ...extra } }, "community"), accounts)
        expect(of({ event: "interest", who: "Mengano", url: "https://discord.com/channels/1" })).toMatchObject({ title: "Mengano quiere hablar contigo", href: "https://discord.com/channels/1", external: true })
        expect(of({})).toMatchObject({ href: "/mercado?anuncio=l%201", external: false, ended: false })
        expect(of({ event: "deleted" })).toMatchObject({ href: "/mercado", ended: true, tone: "loss" })
        const direct = (event: "expiring" | "deleted") => notificationView(item({ kind: "market", data: { ...market, event } }), { ...accounts, market: "https://mercado.test" }).href
        expect([direct("expiring"), direct("deleted")]).toEqual(["https://mercado.test/?anuncio=l%201", "https://mercado.test/"])
        expect(of({ event: "moved", section: "Competitivo" }).sub).toBe("Fulano_9 → Competitivo · ayer")
        // En el historial, que ya va por días, sin el cuándo
        expect(notificationView(item({ kind: "market", data: market }), { ...accounts, when: false }).sub).toBe("Fulano_9")
    })

    it("directo: a Twitch, en otra pestaña", () => {
        expect(notificationView(item({ kind: "admin", data: { event: "linkRequest", userName: "Pepe", playerId: "p1", playerName: "PepeGol_9" } }), accounts)).toMatchObject({ title: "Pepe dice que es PepeGol_9", href: expect.stringContaining("/admin?tab=solicitudes") })
        expect(notificationView(item({ kind: "stream", data: { streamId: "s1", name: "Canal", title: "Clubes Pro", game: null, url: "https://www.twitch.tv/canal" } }, "community"), accounts))
            .toMatchObject({ tag: "Twitch", tone: "live", title: "Canal ha empezado directo", sub: "Clubes Pro · ayer", href: "https://www.twitch.tv/canal", external: true })
    })

    it("rachas: en marcha y cortadas, tuyas y del equipo", () => {
        const streak = { kind: "wins", value: 7, since: 1_796_000_000, last: 1_796_500_000 } as const
        expect(notificationView(item({ kind: "streak", data: { playerId: "p1", streak, endedAt: null } }), accounts)).toMatchObject({ tag: "Tu racha", tone: "streak-wins", href: "https://city.test/jugador?id=p1&tab=form", ended: false })
        expect(notificationView(item({ kind: "teamStreak", data: { playerId: null, streak, endedAt: 1_796_600_000 } }), accounts)).toMatchObject({ tag: "Casemuro City", tone: "off", href: "https://city.test/partidos", ended: true })
    })
})
