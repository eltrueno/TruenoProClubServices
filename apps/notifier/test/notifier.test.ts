import { describe, expect, it } from "vitest"
import type { LiveEvent } from "@trueno-proclub-services/shared"
import { mapEvent } from "../src/mapEvent.js"
import { Hub, type Client } from "../src/hub.js"
import { parseClubs } from "../src/config.js"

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
        expect(e).toEqual({ audience: "public", event: { type: "notice", club: "city", notice: { text: "EA caído", tone: "warning" } } })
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
