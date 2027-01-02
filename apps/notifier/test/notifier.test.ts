import { parseUserAgent } from "../src/clientInfo.js"
import { describe, expect, it } from "vitest"
import type { LiveEvent } from "@trueno-proclub-services/shared"
import { mapEvent } from "../src/mapEvent.js"
import { Hub, type Client } from "../src/hub.js"
import { parseClubs } from "../src/config.js"
import { parseBroadcast } from "../src/broadcast.js"

describe("mapEvent", () => {
    it("partido nuevo: público, tal cual", () => {
        const match = { matchId: 7, moments: [] }
        expect(mapEvent("city", "match.new", match)).toEqual({ audience: "public", event: { type: "match.new", club: "city", match } })
    })

    it("logro oculto: sin nombre (no se destripa); hito con su escalón", () => {
        const base = { playerId: "p1", playerName: "Fulano", achievementId: "a1", name: "Secreto", rarity: "epic", points: 40 }
        expect(mapEvent("city", "player.achievement.unlock.onetime", { ...base, hidden: true })!.event).toMatchObject({ type: "achievement", name: null, milestone: false, reached: null })
        expect(mapEvent("city", "player.achievement.unlock.milestone", { ...base, hidden: false, reached: 50 })!.event).toMatchObject({ name: "Secreto", milestone: true, reached: 50 })
        // Lo justo para pintarlo sin pedir nada: icono, apartado y cuándo
        expect(mapEvent("city", "player.achievement.unlock.onetime", { ...base, hidden: false, category: "goals", icon: "boot", unlockedAt: "2026-11-28T20:00:00.000Z" })!.event)
            .toMatchObject({ category: "goals", icon: "boot", at: "2026-11-28T20:00:00.000Z" })
    })

    it("TOTM del derbi: con su estrella; sin once, nada", () => {
        const pick = (playerId: string, rating: number) => ({ playerId, playerName: playerId.toUpperCase(), stats: { rating } })
        const e = mapEvent("united", "totm.new", { period: "2027-01", star: "b", eleven: [pick("a", 8.9), pick("b", 8.4)] })
        expect(e).toEqual({ audience: "public", event: { type: "totm.new", club: "united", period: "2027-01", star: { playerId: "b", playerName: "B", rating: 8.4 } } })
        expect(mapEvent("united", "totm.new", { period: "2027-01", star: null, eleven: [] })).toBeNull()
    })

    it("ajustes: solo el aviso de la web (los canales del bot no salen)", () => {
        const e = mapEvent("city", "settings.changed", { bot: { matches: { channels: ["123456789012345678"] } }, web: { notice: { enabled: true, text: "EA caído", tone: "warning" } } })
        expect(e).toEqual({ audience: "public", event: { type: "notice", club: "city", notice: { text: "EA caído", tone: "warning" }, live: { enabled: true, viewers: true, matchToasts: true } } })
        expect(mapEvent("city", "settings.changed", { web: { notice: { enabled: false, text: "x" } } })!.event).toMatchObject({ notice: null })
    })

    it("lo del worker es solo para admin; lo desconocido, nada", () => {
        expect(mapEvent("city", "worker.job", { id: "j1", state: "done" })!.audience).toBe("admin")
        expect(mapEvent("city", "worker.sync", { trigger: "scheduled", inserted: 2, error: null, at: "x" })!.audience).toBe("admin")
        expect(mapEvent("city", "stats.recalculate", { reason: "x" })).toBeNull()
        expect(mapEvent("city", "match.new", null)).toBeNull()
    })
})

describe("Hub", () => {
    const ev = (club: string): LiveEvent => ({ type: "notice", club, notice: null })
    const client = (clubs: string[], admin = false) => {
        const got: string[] = []
        const c: Client = { clubs: new Set(clubs), admin, send: (id, e) => got.push(`${id}:${e.club}`) }
        return { c, got }
    }

    it("cada uno recibe lo de sus clubes; admin, todo", () => {
        const hub = new Hub()
        const city = client(["city"]), all = client([]), admin = client([], true)
        hub.add(city.c); hub.add(all.c); hub.add(admin.c)
        hub.publish(ev("united"), "public")
        hub.publish(ev("city"), "admin")
        expect(city.got).toHaveLength(0)
        expect(all.got).toHaveLength(1)
        expect(admin.got).toHaveLength(2)
    })

    it("al reconectar con Last-Event-ID recibe lo que se perdió (del mismo arranque)", () => {
        const hub = new Hub()
        const first = client(["city"])
        const { remove } = hub.add(first.c)
        hub.publish(ev("city"), "public")
        const lastId = first.got[0].split(":")[0]
        remove()
        hub.publish(ev("city"), "public")
        hub.publish(ev("united"), "public")
        const again = client(["city"])
        hub.add(again.c, lastId)
        expect(again.got).toEqual([`${hub.boot}-2:city`])
        // De otro arranque (o sin id): nada
        const other = client(["city"])
        hub.add(other.c, "deadbeef-1")
        expect(other.got).toEqual([])
    })

    it("buffer limitado: solo los últimos", () => {
        const hub = new Hub({ bufferSize: 2 })
        for (let i = 0; i < 5; i++) hub.publish(ev("city"), "public")
        const c = client([])
        hub.add(c.c, `${hub.boot}-0`)
        expect(c.got).toEqual([`${hub.boot}-4:city`, `${hub.boot}-5:city`])
    })

    it("dice si ha podido reponer todo (si no, la web vuelve a cargar lo que enseña)", () => {
        const hub = new Hub({ bufferSize: 2, maxAgeMs: 1000 })
        const t = Date.now()
        for (let i = 0; i < 3; i++) hub.publish(ev("city"), "public", t)
        const c = () => client([]).c
        // Conexión nueva (sin id): no le falta nada
        expect(hub.add(c()).complete).toBe(true)
        // Desde el último: completo. Desde antes de lo que guarda el buffer: hueco
        expect(hub.add(c(), `${hub.boot}-3`).complete).toBe(true)
        expect(hub.add(c(), `${hub.boot}-2`).complete).toBe(true)
        expect(hub.add(c(), `${hub.boot}-0`).complete).toBe(false)
        // De otro arranque (el notifier se ha reiniciado): hueco
        expect(hub.add(c(), "deadbeef-1").complete).toBe(false)
        // Lo que había es ya demasiado viejo (no se manda): hueco
        expect(hub.replay(c(), `${hub.boot}-2`, t + 5000)).toBe(false)
    })

    it("presencia: los que miran lo mismo saben cuántos son, y baja al irse", () => {
        let pending: (() => void) | null = null
        const hub = new Hub({ schedule: (fn) => { pending = fn } })
        const flush = () => { const fn = pending; pending = null; fn?.() }
        const seen = (clubs: string[], admin = false) => {
            const counts: string[] = []
            const c: Client = { clubs: new Set(clubs), admin, send: (id, e) => { if (e.type === "presence") counts.push(`${id}:${e.topic}=${e.count}`) } }
            return { c, counts, ...hub.add(c) }
        }
        const a = seen(["city"]), b = seen(["city"]), u = seen(["united"]), all = seen([]), admin = seen([], true)
        expect(hub.setTopic(a.id, "match:7")).toBe(true)
        expect(hub.setTopic(b.id, "match:7")).toBe(true)
        expect(hub.setTopic(u.id, "match:7")).toBe(true) // mismo tema, otro club: otro grupo
        flush()
        expect(a.counts).toEqual(["null:match:7=2"])
        expect(u.counts).toEqual(["null:match:7=1"])
        expect(hub.watchers("city", "match:7")).toBe(2)
        // Sin un único club, temas raros o ids que no existen: no
        expect(hub.setTopic(all.id, "totm")).toBe(false)
        expect(hub.setTopic(admin.id, "totm")).toBe(false)
        expect(hub.setTopic(a.id, "admin:1")).toBe(false)
        expect(hub.setTopic("nope", "totm")).toBe(false)
        // Se va uno (cierra) y el otro cambia de página
        b.remove()
        flush()
        expect(a.counts.at(-1)).toBe("null:match:7=1")
        hub.setTopic(a.id, "player:42")
        flush()
        expect(hub.watchers("city", "match:7")).toBe(0)
        expect(a.counts.at(-1)).toBe("null:player:42=1")
    })

    it("conexiones fantasma: corta las webs con alive que dejan de decir que siguen ahí", () => {
        const hub = new Hub({ schedule: () => {} })
        const t = Date.now()
        let ended = 0
        const web = (alive: boolean) => hub.add({ clubs: new Set(["city"]), admin: false, alive, send: () => {}, end: () => { ended++ } }, null, t)
        const live = web(true), ghost = web(true), old = web(false)
        hub.setTopic(ghost.id, "totm")
        expect(hub.touch(live.id, t + 200_000)).toBe(true)
        expect(hub.sweep(210_000, t + 250_000)).toBe(1)
        expect(ended).toBe(1)
        // La fantasma ya no cuenta ni está mirando; la vieja (sin alive) sigue
        expect(hub.stats().clubs.city.clients).toBe(2)
        expect(hub.watchers("city", "totm")).toBe(0)
        expect(hub.touch(ghost.id)).toBe(false)
        ghost.remove() // al cerrarse después: no rompe nada
        expect(hub.size).toBe(2)
        expect(old.id).toBeTruthy()
    })
})

describe("parseClubs", () => {
    it("id=url separados por ;, ignorando lo mal escrito y repetido", () => {
        expect(parseClubs(" City=amqp://u:p@r/city ; united=amqps://r/united;mal;x=http://no;city=amqp://otra")).toEqual([
            { id: "city", url: "amqp://u:p@r/city" },
            { id: "united", url: "amqps://r/united" },
        ])
        expect(parseClubs(undefined)).toEqual([])
    })

    it("quita las comillas que deja docker compose (- CLUBS=\"...\") y avisa de lo ignorado", () => {
        const ignored: string[] = []
        expect(parseClubs(`"city=amqp://u:p@h:5672/city.tpcs;united=amqp://u:p@h:5672/united.tpcs"`)).toEqual([
            { id: "city", url: "amqp://u:p@h:5672/city.tpcs" },
            { id: "united", url: "amqp://u:p@h:5672/united.tpcs" },
        ])
        expect(parseClubs(`'city=amqp://h/c'`)).toEqual([{ id: "city", url: "amqp://h/c" }])
        expect(parseClubs("city=amqp://h/c;mal;x=http://no", (p) => ignored.push(p))).toHaveLength(1)
        expect(ignored).toEqual(["mal", "x"])
    })
})

describe("En directo ahora y avisos puntuales", () => {
    const client = (clubs: string[], admin = false) => {
        const got: LiveEvent[] = []
        const ids: (string | null)[] = []
        const c: Client = { clubs: new Set(clubs), admin, send: (id, e) => { ids.push(id); got.push(e) } }
        return { c, got, ids }
    }

    it("stats: conectados por web y qué miran, con su nombre, de más a menos gente", () => {
        const hub = new Hub({ schedule: () => {} })
        const a = hub.add(client(["city"]).c), b = hub.add(client(["city"]).c), c = hub.add(client(["city"]).c)
        hub.add(client(["united"]).c)
        hub.add(client([], true).c)
        hub.setTopic(a.id, "match:7", "City 4-1 Rival")
        hub.setTopic(b.id, "match:7", "City 4-1 Rival")
        hub.setTopic(c.id, "player:42", "Fulano\n\u0007<b>")
        const s = hub.stats()
        expect(s.admins).toBe(1)
        expect(s.clubs.united).toEqual({ clients: 1, background: 0, bots: 0, watching: [] })
        expect(s.clubs.city.clients).toBe(3)
        expect(s.clubs.city.watching).toEqual([
            { topic: "match:7", label: "City 4-1 Rival", count: 2 },
            { topic: "player:42", label: "Fulano <b>", count: 1 },
        ])
    })

    it("robots: aparte, sin contar como gente ni como mirando; list: cada conexión con lo suyo", () => {
        const hub = new Hub({ schedule: () => {} })
        const info = { account: { id: "u1", name: "Fulano" }, ip: "203.0.113.7", browser: "Chrome 142", os: "Android", bot: false }
        const person = { ...client(["city"]).c, info }, robot = { ...client(["city"]).c, info: { ...info, account: null, bot: true } }
        const p = hub.add(person, null, 1000), r = hub.add(robot, null, 2000)
        hub.add(client([], true).c)
        hub.setTopic(p.id, "totm")
        hub.setTopic(r.id, "totm")
        expect(hub.stats().clubs.city).toEqual({ clients: 1, background: 0, bots: 1, watching: [{ topic: "totm", label: null, count: 1 }] })
        expect(hub.sendNow({ type: "broadcast", club: "city", text: "x", url: null }, "public", { webOnly: true })).toBe(1)
        const list = hub.list()
        expect(list).toHaveLength(2) // sin el panel
        expect(list[1]).toEqual({ ...info, id: p.id.slice(0, 8), club: "city", hidden: false, topic: "totm", label: null, since: new Date(1000).toISOString() })
    })

    it("segundo plano: cuenta aparte y no mira nada, y al volver sigue donde estaba", () => {
        const hub = new Hub({ schedule: () => {} })
        const a = client(["city"]), b = client(["city"])
        const ia = hub.add(a.c), ib = hub.add(b.c)
        hub.setTopic(ia.id, "match:7"); hub.setTopic(ib.id, "match:7")
        hub.setHidden(ia.id, true); hub.setHidden(ia.id, true)
        expect(hub.stats().clubs.city).toMatchObject({ clients: 1, background: 1 })
        expect(hub.watchers("city", "match:7")).toBe(1)
        // Le sigue llegando todo, y si cambia de página en segundo plano no entra en el grupo
        expect(hub.publish({ type: "notice", club: "city", notice: null } as LiveEvent, "public")).toBe(2)
        hub.setTopic(ia.id, "totm")
        expect(hub.watchers("city", "totm")).toBe(0)
        hub.setHidden(ia.id, false)
        expect(hub.watchers("city", "totm")).toBe(1)
        expect(hub.stats().clubs.city).toMatchObject({ clients: 2, background: 0 })
    })

    it("disconnect: la web se despide y deja de contar ya", () => {
        const hub = new Hub({ schedule: () => {} })
        let ended = 0
        const { id } = hub.add({ ...client(["city"]).c, end: () => { ended++ } })
        hub.setTopic(id, "totm")
        hub.disconnect(id); hub.disconnect(id); hub.disconnect("nope")
        expect([ended, hub.size, hub.watchers("city", "totm")]).toEqual([1, 0, 0])
    })

    it("parseUserAgent: navegador, sistema y robots", () => {
        const chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36"
        expect(parseUserAgent(chrome)).toEqual({ browser: "Chrome 142", os: "Windows", bot: false })
        expect(parseUserAgent(`${chrome} Edg/142.0.0.0`).browser).toBe("Edge 142")
        expect(parseUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1")).toEqual({ browser: "Safari 19.1", os: "iPhone", bot: false })
        expect(parseUserAgent("Mozilla/5.0 (Linux; Android 13; CUBOT X70) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36").bot).toBe(false)
        for (const ua of [undefined, "curl/8.5.0", "node", chrome.replace("Chrome", "HeadlessChrome"), "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "Mozilla/5.0 (compatible; bingbot/2.0)", "Mozilla/5.0 (compatible; YandexRenderResourcesBot/1.0)"])
            expect(parseUserAgent(ua).bot, String(ua)).toBe(true)
    })

    it("sendNow: a quien toca, sin id y sin guardarse (no se repite al reconectar)", () => {
        const hub = new Hub()
        const city = client(["city"]), admin = client([], true)
        hub.add(city.c); hub.add(admin.c)
        expect(hub.sendNow({ type: "broadcast", club: "city", text: "¡Directo!", url: null }, "public")).toBe(2)
        expect(hub.sendNow({ type: "broadcast", club: "city", text: "¡Directo!", url: null }, "public", { webOnly: true })).toBe(1)
        expect(hub.sendNow({ type: "live.stats", club: "*", clubs: {}, admins: 1, at: "" }, "admin")).toBe(1)
        expect(city.ids).toEqual([null, null])
        const again = client(["city"])
        hub.add(again.c, `${hub.boot}-0`)
        expect(again.got).toEqual([])
    })

    it("parseBroadcast: texto obligatorio y recortado, enlace solo https, clubes conocidos", () => {
        const known = ["city", "united"]
        expect(parseBroadcast({ text: "  " }, known)).toEqual({ error: "EMPTY_TEXT" })
        expect(parseBroadcast({ text: "Hola", url: "http://x.com" }, known)).toEqual({ error: "BAD_URL" })
        expect(parseBroadcast({ text: "Hola", url: "javascript:alert(1)" }, known)).toEqual({ error: "BAD_URL" })
        expect(parseBroadcast({ text: "Hola", clubs: ["nadie"] }, known)).toEqual({ error: "UNKNOWN_CLUB" })
        expect(parseBroadcast({ text: "¡Empieza\nel directo!", url: "https://twitch.tv/x", clubs: ["CITY"] }, known))
            .toEqual({ clubs: ["city"], text: "¡Empieza el directo!", url: "https://twitch.tv/x" })
        const long = parseBroadcast({ text: "x".repeat(500) }, known)
        expect("text" in long && long.text.length).toBe(140)
        expect("clubs" in long && long.clubs).toEqual(known)
    })
})
