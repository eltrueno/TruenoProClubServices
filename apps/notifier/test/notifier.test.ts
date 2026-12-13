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

    it("TOTW: con el mejor de la semana", () => {
        const e = mapEvent("united", "totw.new", { weekIso: "2026-48", weekNumber: 9, bestPlayers: [{ playerId: "a", playerName: "A", avgRating: 7 }, { playerId: "b", playerName: "B", avgRating: 8.4 }] })
        expect(e!.event).toEqual({ type: "totw.new", club: "united", weekIso: "2026-48", weekNumber: 9, best: { playerId: "b", playerName: "B", avgRating: 8.4 } })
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
        expect(hub.setTopic(all.id, "totw")).toBe(false)
        expect(hub.setTopic(admin.id, "totw")).toBe(false)
        expect(hub.setTopic(a.id, "admin:1")).toBe(false)
        expect(hub.setTopic("nope", "totw")).toBe(false)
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
        hub.setTopic(ghost.id, "totw")
        expect(hub.touch(live.id, t + 200_000)).toBe(true)
        expect(hub.sweep(210_000, t + 250_000)).toBe(1)
        expect(ended).toBe(1)
        // La fantasma ya no cuenta ni está mirando; la vieja (sin alive) sigue
        expect(hub.stats().clubs.city.clients).toBe(2)
        expect(hub.watchers("city", "totw")).toBe(0)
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
        expect(s.clubs.united).toEqual({ clients: 1, watching: [] })
        expect(s.clubs.city.clients).toBe(3)
        expect(s.clubs.city.watching).toEqual([
            { topic: "match:7", label: "City 4-1 Rival", count: 2 },
            { topic: "player:42", label: "Fulano <b>", count: 1 },
        ])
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
