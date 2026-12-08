/** De los eventos de un club a las notificaciones de cada cuenta (src/notifications.ts) y su reparto (hub) */
import { describe, expect, it } from "vitest"
import type { IPlayerMatchEvent, LiveEvent } from "@trueno-proclub-services/shared"
import { draftsFor, matchLine, matchTitle, type PushUrls } from "../src/notifications.js"
import { mapEvent } from "../src/mapEvent.js"
import { Hub, type Client } from "../src/hub.js"

const urls: PushUrls = { accounts: "https://accounts.test", clubWeb: (c) => `https://${c}.test` }
const ach = { playerId: "p1", playerName: "Fulano", achievementId: "a1", name: "Secreto", rarity: "epic", points: 40, hidden: true, userId: "u1" }

const played: IPlayerMatchEvent = {
    userId: "u1", playerId: "p1", playerName: "Fulano",
    match: { matchId: 77, timestamp: 1000, matchType: "league", result: "win", us: { name: "Casemuro City", goals: 3 }, them: { name: "Rival", goals: 1 } },
    goals: 2, assists: 1, rating: 8.44, mvp: true,
    streaks: {
        active: [{ kind: "wins", value: 4, since: 700, last: 1000 }],
        ended: [{ kind: "mvp", value: 2, since: 800, last: 900, endedAt: 1000 }],
    },
}

describe("logros", () => {
    it("al dueño, con el nombre aunque sea oculto, y a la ficha del jugador", () => {
        const [d] = draftsFor("city", "player.achievement.unlock.onetime", ach, urls)
        expect(d).toMatchObject({ userId: "u1", group: null, notification: { kind: "achievement", data: { name: "Secreto", milestone: false } } })
        expect(d!.push).toMatchObject({ title: "🏆 ¡Logro conseguido!", url: "https://city.test/jugador?id=p1&tab=achievements" })
        expect(d!.push!.body).toContain("Secreto")
    })

    it("hito: con su escalón", () => {
        const [d] = draftsFor("city", "player.achievement.unlock.milestone", { ...ach, reached: 50 }, urls)
        expect(d!.push!.body).toContain("Secreto (50)")
        expect(d!.notification).toMatchObject({ data: { reached: 50, milestone: true } })
    })

    it("sin cuenta vinculada, nada", () => {
        expect(draftsFor("city", "player.achievement.unlock.onetime", { ...ach, userId: null }, urls)).toEqual([])
    })

    it("el userId no sale a las webs", () => {
        expect(JSON.stringify(mapEvent("city", "player.achievement.unlock.onetime", ach))).not.toContain("u1")
        expect(mapEvent("city", "account.update", { kind: "linked", userId: "u1", playerId: "p1" })).toBeNull()
        expect(mapEvent("city", "player.match", played)).toBeNull()
    })
})

describe("tu partido", () => {
    it("el partido y tus rachas; las del mismo tipo se pisan y las cortadas no van por push", () => {
        const drafts = draftsFor("city", "player.match", played, urls)
        expect(drafts.map((d) => [d.notification.kind, d.group, !!d.push])).toEqual([
            ["match", "match", true],
            ["streak", "streak:wins", true],
            ["streak", "streak:mvp", false],
        ])
        expect(drafts[0]!.push).toMatchObject({ title: "✅ Victoria 3-1 contra Rival", url: "https://city.test/partido?id=77&player=p1" })
        expect(drafts[2]!.notification).toMatchObject({ data: { endedAt: 1000, streak: { kind: "mvp", value: 2 } } })
    })

    it("cómo se dice", () => {
        expect(matchTitle({ ...played.match, result: "tie", us: { name: "C", goals: 1, penalties: 4 }, them: { name: "R", goals: 1, penalties: 3 } })).toBe("🤝 Empate 1-1 (4-3 pen.) contra R")
        expect(matchLine(played)).toBe("2 goles, 1 asistencia · Nota 8.4 · MVP")
        expect(matchLine({ goals: 0, assists: 0, rating: 0, mvp: false })).toBe("Has jugado")
    })
})

describe("equipo, TOTW y cuenta", () => {
    it("rachas del equipo: a cada cuenta del club, sin repetir", () => {
        const drafts = draftsFor("united", "team.streak", { matchId: 1, timestamp: 1, userIds: ["u1", "u2", "u1"], active: [{ kind: "unbeaten", value: 10, since: 1, last: 9 }], ended: [] }, urls)
        expect(drafts.map((d) => d.userId)).toEqual(["u1", "u2"])
        expect(drafts[0]).toMatchObject({ group: "team-streak:unbeaten", notification: { kind: "teamStreak", data: { playerId: null } } })
        expect(drafts[0]!.push!.title).toBe("🔥 El United lleva 10 partidos sin perder")
    })

    it("TOTW", () => {
        const [d] = draftsFor("city", "totw.player", { userId: "u1", playerId: "p1", playerName: "F", weekIso: "2026-49", weekNumber: 12, position: "forward", avgRating: 8.25 }, urls)
        expect(d).toMatchObject({ notification: { kind: "totw", data: { weekNumber: 12 } }, push: { url: "https://city.test/totw?semana=2026-49" } })
    })

    it("cuenta: vinculada, rechazada y foto", () => {
        const base = { userId: "u1", playerId: "p1", playerName: "Fulano", at: "" }
        const one = (kind: string) => draftsFor("city", "account.update", { ...base, kind }, urls)[0]
        expect(one("linked")).toMatchObject({ group: "account-link", push: { url: "https://accounts.test/#mi-jugador" } })
        expect(one("linkRejected")!.push!.title).toContain("rechazada")
        expect(one("photo")).toMatchObject({ group: "account-photo", notification: { kind: "account", data: { event: "photo" } } })
        // Lo de la cuenta sale al momento (no se junta con nada)
        expect(one("photo")!.push!.merge).toBeUndefined()
        expect(one("otro")).toBeUndefined()
    })
})

describe("Hub.sendToUser", () => {
    const client = (over: Partial<Client>, got: LiveEvent[]): Client => ({ clubs: new Set(["city"]), admin: false, send: (_id, e) => { got.push(e) }, ...over })

    it("solo a las conexiones de esa cuenta y de ese club (o de todos)", () => {
        const hub = new Hub()
        const mine: LiveEvent[] = [], otherClub: LiveEvent[] = [], anon: LiveEvent[] = [], other: LiveEvent[] = []
        hub.add(client({ userId: "u1" }, mine))
        hub.add(client({ userId: "u1", clubs: new Set(["united"]) }, otherClub))
        hub.add(client({ userId: null }, anon))
        hub.add(client({ userId: "u2" }, other))
        const read: LiveEvent = { type: "notification.read", club: "*", ids: null, at: "" }
        expect(hub.sendToUser("u1", { ...read, club: "city" })).toBe(1)
        expect(hub.sendToUser("u1", read)).toBe(2)
        expect(mine).toHaveLength(2)
        expect(otherClub).toHaveLength(1)
        expect(anon).toHaveLength(0)
        expect(other).toHaveLength(0)
    })
})
