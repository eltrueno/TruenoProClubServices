/** De los eventos de un club a las notificaciones de cada cuenta (src/notifications.ts) y su reparto (hub) */
import { describe, expect, it } from "vitest"
import type { IPlayerMatchEvent, LiveEvent } from "@trueno-proclub-services/shared"
import { draftsFor, INBOX_KEYS, linkRequestDrafts, marketDraft, matchLine, matchTitle, parseMarketRequest, type PushUrls } from "../src/notifications.js"
import { authAdmins, authDiscordAccounts } from "../src/accounts.js"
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
        expect(d!.push).toMatchObject({ title: "🏆 ¡Logro conseguido!", url: "https://city.test/jugador?id=p1&tab=achievements&logro=a1" })
        expect(d!.push!.body).toContain("Secreto")
        expect(d!.push!.body).not.toContain("Desbloqueas")
    })

    it("dice lo que desbloquea", () => {
        const [d] = draftsFor("city", "player.achievement.unlock.onetime", { ...ach, achievementId: "scoringStreak10_achievement" }, urls)
        expect(d!.push!.body).toContain("Desbloqueas el fondo «Llamas» y el título «On fire»")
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
        expect(matchLine(played)).toBe("2 goles, 1 asistencia · Nota 8,4 · MVP")
        expect(matchLine({ goals: 0, assists: 0, rating: 0, mvp: false })).toBe("Has jugado")
    })
})

describe("equipo, TOTM y cuenta", () => {
    it("rachas del equipo: a cada cuenta del club, sin repetir", () => {
        const drafts = draftsFor("united", "team.streak", { matchId: 1, timestamp: 1, userIds: ["u1", "u2", "u1"], active: [{ kind: "unbeaten", value: 10, since: 1, last: 9 }], ended: [] }, urls)
        expect(drafts.map((d) => d.userId)).toEqual(["u1", "u2"])
        expect(drafts[0]).toMatchObject({ group: "team-streak:unbeaten", notification: { kind: "teamStreak", data: { playerId: null } } })
        expect(drafts[0]!.push!.title).toBe("🔥 El United lleva 10 partidos sin perder")
    })

    it("TOTM del derbi: de la comunidad, y distinto si es la estrella", () => {
        const e = { userId: "u1", playerId: "p1", playerName: "F", period: "2027-01", position: "forward", rating: 8.25, star: false }
        const [d] = draftsFor("city", "totm.player", e, urls)
        expect(d).toMatchObject({ community: true, notification: { kind: "totm", data: { period: "2027-01", star: false } }, push: { title: "⭐ ¡Estás en el TOTM del derbi de enero!", url: "https://city.test/totm?mes=2027-01" } })
        expect(d!.notification.data).not.toHaveProperty("userId")
        expect(draftsFor("city", "totm.player", { ...e, star: true }, urls)[0]!.push!.title).toBe("⭐ ¡Eres la estrella del derbi!")
        expect(draftsFor("city", "totm.player", { ...e, period: "x" }, urls)).toEqual([])
        // La cara B
        expect(draftsFor("city", "totm.player", { ...e, joke: "jinx" }, urls)[0]).toMatchObject({ notification: { kind: "totm", data: { joke: "jinx" } }, push: { title: "🃏 Te llevas «El gafe de enero»" } })
        expect(draftsFor("city", "totm.player", { ...e, joke: "constructor" }, urls)).toEqual([])
    })

    it("cuenta: vinculada, rechazada y foto", () => {
        const base = { userId: "u1", playerId: "p1", playerName: "Fulano", at: "" }
        const one = (kind: string) => draftsFor("city", "account.update", { ...base, kind }, urls)[0]
        expect(one("linked")).toMatchObject({ group: "account-link", push: { url: "https://accounts.test/bienvenida" } })
        expect(one("linkRejected")!.push!.title).toContain("rechazada")
        expect(one("photo")).toMatchObject({ group: "account-photo", notification: { kind: "account", data: { event: "photo" } } })
        // Lo de la cuenta sale al momento (no se junta con nada)
        expect(one("photo")!.push!.merge).toBeUndefined()
        expect(one("otro")).toBeUndefined()
    })

    it("cuenta: nivel nuevo, a editar el perfil", () => {
        const title = { race: "goals", period: "2099-12", name: "Pichichi de diciembre · City", value: 17 }
        const [lost] = draftsFor("city", "account.update", { userId: "u1", playerId: "p1", playerName: "", at: "", kind: "titleLost", title, rival: "Otro" }, urls)
        expect(lost).toMatchObject({ group: "title-goals-2099-12", notification: { kind: "account", data: { event: "titleLost", title, rival: "Otro" } }, push: { body: "Otro se lleva «Pichichi de diciembre · City» con 17 goles." } })
        expect(draftsFor("city", "account.update", { userId: "u1", playerId: "p1", playerName: "", at: "", kind: "title" }, urls)).toEqual([])
        const of = (level: string) => draftsFor("city", "account.update", { userId: "u1", playerId: "p1", playerName: "", at: "", kind: "level", level, points: 310 }, urls)
        expect(of("gold")[0]).toMatchObject({
            group: "account-level", notification: { kind: "account", data: { event: "level", level: "gold", points: 310 } },
            push: { title: "⬆️ ¡Nivel Oro!", body: "Desbloqueas el marco Oro y los fondos «Destello» y «Rayitos».", url: "https://accounts.test/perfil" },
        })
        expect(of("no-existe")).toEqual([])
    })

    it("primeros pasos: lo que ha ganado, y a ponérselo", () => {
        expect(draftsFor("city", "account.update", { userId: "u1", playerId: "p1", playerName: "Fulano", at: "", kind: "firstSteps" }, urls)).toMatchObject([{
            userId: "u1", notification: { kind: "account", data: { event: "firstSteps" } },
            push: { title: "🎬 ¡Primeros pasos completados!", body: expect.stringMatching(/Photocall.*Fichaje estrella/), url: "https://accounts.test/perfil" },
        }])
    })

    it("jugador del mes: de la comunidad, a votar y al marco", () => {
        const of = (kind: string, extra = {}) => draftsFor("city", "account.update", { userId: "u1", playerId: "p1", playerName: "Fulano", at: "", kind, month: "2026-12", ...extra }, urls)
        expect(of("voteOpen")).toMatchObject([{ community: true, group: "month-vote", notification: { kind: "account", data: { event: "voteOpen", month: "2026-12" } }, push: { title: "🗳️ Vota al Jugador del mes de diciembre", body: "Tienes hasta el 5 de enero, incluido.", url: "https://accounts.test/votar" } }])
        expect(of("voteWon", { votes: 1 })).toMatchObject([{ community: true, notification: { data: { votes: 1 } }, push: { title: "🏅 ¡Eres el Jugador del mes de diciembre!", body: "Has ganado con 1 voto. Ponte su marco y su título.", url: "https://accounts.test/perfil#marco" } }])
        expect(of("voteOpen", { month: undefined })).toEqual([])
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

describe("mercado", () => {
    const base = { discordId: "123456789012345678", listingId: "l1", listingKind: "player", title: "Fulano_99" }

    it("comprueba lo que manda el bot", () => {
        expect(parseMarketRequest({ ...base, event: "interest", who: "Mengano", url: "https://discord.com/channels/1/2/3" }))
            .toMatchObject({ event: "interest", who: "Mengano", url: "https://discord.com/channels/1/2/3", section: null })
        expect(parseMarketRequest({ ...base, event: "otro" })).toBeNull()
        expect(parseMarketRequest({ ...base, event: "match", discordId: "abc" })).toBeNull()
        expect(parseMarketRequest({ ...base, event: "match", title: "  " })).toBeNull()
        // Enlaces solo a Discord
        expect(parseMarketRequest({ ...base, event: "match", url: "https://malo.test/x" })!.url).toBeNull()
    })

    it("interesados: cada uno el suyo y el push al chat", () => {
        const d = marketDraft("u1", parseMarketRequest({ ...base, event: "interest", who: "Mengano", url: "https://discord.com/channels/1/2/3" })!, urls)
        expect(d).toMatchObject({ userId: "u1", group: null, notification: { kind: "market", data: { event: "interest", who: "Mengano" } } })
        expect(d.push).toMatchObject({ title: "💬 Mengano quiere hablar contigo", url: "https://discord.com/channels/1/2/3" })
        expect(d.push!.merge).toBeUndefined()
    })

    it("caducidad y moderación se pisan por anuncio; sin enlace, al anuncio en la web (o al mercado, si ya no está)", () => {
        const one = (event: string, extra = {}) => marketDraft("u1", parseMarketRequest({ ...base, event, ...extra })!, urls)
        expect(one("expiring").group).toBe("market-expiry:l1")
        expect(one("expired").group).toBe("market-expiry:l1")
        expect(one("moved", { section: "Competitivo" })).toMatchObject({ group: "market-mod:l1", push: { body: "«Fulano_99» ahora está en Competitivo.", url: "https://accounts.test/mercado?anuncio=l1" } })
        expect(one("expired").push!.url).toBe("https://accounts.test/mercado")
        expect(one("deleted").group).toBe("market-mod:l1")
        expect(one("match", { listingKind: "team", who: "Zutano" }).push!.title).toBe("🛡️ Un equipo busca alguien como tú")
    })

    it("del Discord a la cuenta, con caché", async () => {
        let calls = 0
        const fetcher = (async () => { calls++; return new Response(JSON.stringify({ data: [{ id: "u1", discordId: "42424242" }] })) }) as typeof fetch
        const read = authDiscordAccounts("https://auth.test", "tok", fetcher)
        expect(await read("42424242")).toBe("u1")
        expect(await read("42424242")).toBe("u1")
        expect(calls).toBe(1)
        expect(await authDiscordAccounts("https://auth.test", "", fetcher)("42424242")).toBeNull()
    })
})

describe("solicitudes de vinculación, a los admins", () => {
    const asked = { userId: "u9", userName: "Pepe", playerId: "p1", playerName: "PepeGol_9", at: "" }
    it("uno por admin, de la comunidad, y el de la misma cuenta pisa al anterior", () => {
        const drafts = linkRequestDrafts(["a1", "a2", "a1"], asked, urls)
        expect(drafts.map((d) => d.userId)).toEqual(["a1", "a2"])
        expect(drafts[0]).toMatchObject({
            group: "link-request:u9", community: true,
            notification: { kind: "admin", data: { event: "linkRequest", userName: "Pepe", playerName: "PepeGol_9" } },
            push: { body: "Pepe dice que es PepeGol_9.", url: "https://accounts.test/admin?tab=solicitudes" },
        })
        expect(linkRequestDrafts(["a1"], { ...asked, kind: "hide" }, urls)[0]).toMatchObject({
            group: "hide-request:u9", notification: { data: { event: "hideRequest" } }, push: { body: "Pepe quiere que PepeGol_9 no salga en las webs." },
        })
        expect(linkRequestDrafts([], asked, urls)).toEqual([])
        expect(linkRequestDrafts(["a1"], null, urls)).toEqual([])
    })
    it("llega por la cola de las cuentas y no sale a las webs", () => {
        expect(INBOX_KEYS).toContain("account.link.request")
        expect(mapEvent("city", "account.link.request", asked)).toBeNull()
    })
    it("los admins, del auth; si no contesta, los de la última vez", async () => {
        let ok = true
        const fetcher = (async () => (ok ? new Response(JSON.stringify({ data: ["a1", 3] })) : new Response("", { status: 500 }))) as unknown as typeof fetch
        const read = authAdmins("https://auth.test", "t", fetcher)
        expect(await read()).toEqual(["a1"])
        ok = false
        expect(await read()).toEqual(["a1"])
        expect(await authAdmins("https://auth.test", "", fetcher)()).toEqual([])
    })
})
