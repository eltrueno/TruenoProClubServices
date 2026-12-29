import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
// @ts-expect-error: el Worker es JS sin tipos
import worker, { runCheck } from "../src/index.js"
// @ts-expect-error: idem
import { advance, dayKey, duration, emptyState, history, uptime } from "../src/state.js"
// @ts-expect-error: idem
import { headline, noticeFor } from "../src/view.js"
// @ts-expect-error: idem
import { syncState } from "../src/checks.js"

const MIN = 60_000, T0 = Date.UTC(2026, 11, 29, 12, 0)
const ALL = ["api-city", "web-city", "sync-city", "api-united", "web-united", "sync-united", "login", "web-accounts", "live"]
const seen = (bad: Record<string, string | null> = {}) => Object.fromEntries(ALL.map((id) => [id, bad[id] === null ? null : { state: bad[id] ?? "up" }]))
/** Una comprobación cada 5 min */
function play(steps: { bad?: Record<string, string | null>; isps?: string[] | null }[], from = emptyState()) {
    let s = from, now = s.updatedAt ?? T0 - 5 * MIN
    const alerts: any[] = []
    for (const { bad, isps = [] } of steps) {
        now += 5 * MIN
        s = advance({ ...s, alerts: [] }, seen(bad), isps, now)
        alerts.push(...s.alerts)
    }
    return { s, alerts, now }
}
const times = <T,>(n: number, x: T) => Array.from({ length: n }, () => x)

describe("incidencias", () => {
    it("un fallo suelto no dice nada; dos seguidos sí, y al volver dice cuánto duró", () => {
        expect(play([{}, { bad: { login: "down" } }, {}]).alerts).toEqual([])
        const { s, alerts } = play([{}, ...times(3, { bad: { login: "down" } }), {}])
        expect(alerts.map((a) => a.type)).toEqual(["down", "up"])
        expect(duration(alerts[1].end - alerts[1].start)).toBe("15 min")
        expect(s.incidents).toEqual([{ id: "login", state: "down", start: T0 + 5 * MIN, end: T0 + 20 * MIN }])
        // El primer fallo, que aún no se había dado por bueno, también cuenta en el día
        expect(s.days[dayKey(T0)].login).toEqual([5, 0, 3])
    })

    it("a EA se le da media hora", () => {
        const ea = { bad: { "sync-city": "degraded" } }
        expect(play(times(5, ea)).alerts).toEqual([])
        expect(play(times(6, ea)).alerts).toMatchObject([{ type: "degraded", id: "sync-city", start: T0 }])
    })

    it("si va a peor avisa otra vez, y sigue siendo la misma", () => {
        const { s, alerts } = play([...times(2, { bad: { live: "degraded" } }), { bad: { live: "down" } }, { bad: { live: "degraded" } }, {}])
        expect(alerts.map((a) => a.type)).toEqual(["degraded", "down", "up"])
        expect(s.incidents).toMatchObject([{ id: "live", state: "down", start: T0 }])
    })

    it("lo que no se sabe no cuenta ni cierra nada", () => {
        const { s, alerts } = play([...times(2, { bad: { "sync-city": "down" } }), ...times(4, { bad: { "sync-city": "down" } }), { bad: { "sync-city": null } }])
        expect(alerts.map((a) => a.type)).toEqual(["down"])
        expect(s.components["sync-city"].state).toBe("down")
        expect(s.days[dayKey(T0)]["sync-city"][0]).toBe(6)
    })

    it("el historial guarda 90 días y calcula el tiempo que ha funcionado", () => {
        const { s } = play([...times(2, { bad: { login: "down" } }), {}, {}])
        s.days["2026-01-01"] = { login: [288, 0, 288] }
        const next = advance(s, seen(), [], T0 + 30 * MIN)
        expect(next.days["2026-01-01"]).toBeUndefined()
        const days = history(next, "login", T0 + 30 * MIN)
        expect(days).toHaveLength(90)
        expect(days.at(-1)).toMatchObject({ day: "2026-12-29", state: "down", minutes: 10 })
        expect(uptime(days)).toBeCloseTo(60)
        expect(uptime(history(emptyState(), "login", T0))).toBeNull()
    })
})

describe("bloqueos", () => {
    it("empieza a la primera y acaba cuando deja de salir un rato", () => {
        const { s, alerts, now } = play([{}, { isps: ["movistar", "digi"] }, { isps: ["digi"] }, { isps: ["movistar", "digi"] }, ...times(3, { isps: ["digi"] })])
        expect(alerts).toMatchObject([{ type: "blocked", isps: ["movistar", "digi"] }, { type: "unblocked", isps: ["movistar"], left: ["digi"] }])
        expect(s.blockLog).toMatchObject([{ isp: "digi", end: null }, { isp: "movistar", end: now }])
    })

    it("si no se pueden leer las listas se queda como estaba, y a las dos horas se olvida sin avisar", () => {
        const a = play([{ isps: ["movistar"] }, ...times(20, { isps: null })])
        expect(Object.keys(a.s.blocks)).toEqual(["movistar"])
        const b = play(times(6, { isps: null }), a.s)
        expect(b.s.blocks).toEqual({})
        expect(b.alerts).toEqual([])
    })

    it("la barra sale solo a quien usa ese operador", () => {
        const { s, now } = play([{ isps: ["movistar"] }])
        expect(noticeFor(s, "city", "movistar", now)!.text).toContain("Movistar")
        expect(noticeFor(s, "city", "digi", now)).toBeNull()
        expect(noticeFor(s, "city", null, now)).toBeNull()
        expect(headline(s, now).tone).toBe("blocked")
    })
})

describe("qué se dice", () => {
    it("en cada web, lo suyo, y lo más grave primero", () => {
        const { s, now } = play([...times(6, { bad: { "sync-united": "degraded" } }), ...times(2, { bad: { "api-city": "down", "sync-united": "degraded", login: "down" } })])
        expect(noticeFor(s, "city", null, now)!.text).toContain("datos de Casemuro City")
        expect(noticeFor(s, "united", null, now)!.text).toContain("iniciar sesión")
        expect(headline(s, now)).toMatchObject({ tone: "down", title: "Hay 3 cosas que no van bien" })
    })

    it("si EA falla en los dos clubes es una sola frase, sin culparnos", () => {
        const { s, now } = play(times(6, { bad: { "sync-city": "degraded", "sync-united": "degraded" } }))
        expect(headline(s, now)).toMatchObject({ tone: "degraded", title: "EA no responde: los partidos nuevos pueden tardar en salir" })
        expect(noticeFor(s, "city", null, now)!.text).not.toContain("Estamos con ello")
    })

    it("sin comprobaciones recientes no se afirma nada", () => {
        const { s, now } = play(times(2, { bad: { login: "down" } }))
        expect(headline(s, now + 60 * MIN).tone).toBe("none")
        expect(noticeFor(s, "city", null, now + 60 * MIN)).toBeNull()
    })
})

it("los partidos: al día, EA que falla o nadie preguntando", () => {
    const at = (min: number, ok = true) => ({ at: new Date(T0 - min * MIN).toISOString(), ok, intervalSec: 300 })
    expect([at(4), at(4, false), at(25), at(25, false)].map((s) => syncState(s, T0)!.state)).toEqual(["up", "degraded", "down", "down"])
    expect(syncState(null, T0)).toBeNull()
})

describe("el Worker entero", () => {
    let store: string | null, answers: Record<string, () => Response>, posts: any[]
    const env = { DISCORD_WEBHOOK: "https://discord.test/hook", STATE: { get: async () => (store ? JSON.parse(store) : null), put: async (_k: string, v: string) => { store = v } } }
    const health = (over = {}) => Response.json({ response: { clubId: 1, db: true, sync: { at: new Date().toISOString(), ok: true, intervalSec: 300 }, ...over } })
    beforeEach(() => {
        store = null; posts = []; answers = {}
        vi.spyOn(console, "warn").mockImplementation(() => {})
        vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
            const url = String(input)
            if (init?.method === "POST") { posts.push(JSON.parse(String(init.body))); return new Response(null, { status: 204 }) }
            for (const [part, answer] of Object.entries(answers)) if (url.includes(part)) return answer()
            if (url.includes("dns-query")) return Response.json({ Answer: [{ type: 1, data: "104.21.25.155" }] })
            if (url.includes("hayahora")) return new Response("")
            if (url.includes("events.")) return Response.json({ response: { clubs: { city: true, united: true } } })
            if (url.includes("://api-")) return health()
            return new Response("<html>")
        }))
    })
    afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
    const states = async (now?: number) => Object.fromEntries(Object.entries((await runCheck(env, now)).components).map(([k, v]: any) => [k, v.state]))

    it("todo bien; y la página y el JSON lo dicen", async () => {
        expect(new Set(Object.values(await states()))).toEqual(new Set(["up"]))
        const html = await (await worker.fetch(new Request("https://s.test/"), env)).text()
        expect(html).toContain("Todo funciona")
        const res = await worker.fetch(new Request("https://s.test/status.json?site=city"), env)
        expect(res.headers.get("access-control-allow-origin")).toBe("*")
        expect(await res.json()).toMatchObject({ ok: true, notice: null, you: { isp: null, blocked: false } })
        expect(posts).toEqual([])
    })

    it("con la base caída, el api no va y de los partidos no se dice nada; avisa una vez", async () => {
        const now = Date.now()
        await states(now - 5 * MIN)
        answers["api-city"] = () => Response.json({ response: { db: false } }, { status: 503 })
        await states(now); await states(now + 5 * MIN)
        expect(await states(now + 10 * MIN)).toMatchObject({ "api-city": "down", "sync-city": "up", "api-united": "up" })
        expect(posts).toHaveLength(1)
        expect(posts[0].embeds[0].title).toBe("No se pueden cargar los datos de Casemuro City")
    })

    it("nunca abre más de 6 conexiones a la vez, el máximo de un Worker", async () => {
        const real = globalThis.fetch
        let open = 0, max = 0
        vi.stubGlobal("fetch", async (u: string, i?: RequestInit) => {
            max = Math.max(max, ++open)
            await new Promise((r) => setTimeout(r, 5))
            open--
            return real(u, i)
        })
        answers["blocked-"] = () => new Response("104.21.25.155")
        expect(Object.keys((await runCheck(env)).blocks)).toHaveLength(5)
        expect(max).toBeLessThanOrEqual(6)
    })

    it("un api que aún no tiene /health cuenta como que contesta", async () => {
        answers["api-city"] = () => new Response("Cannot GET /health", { status: 404 })
        const { components } = await runCheck(env)
        expect(components["api-city"].state).toBe("up")
        // De los partidos aún no se sabe nada: ni bien ni mal
        expect(components["sync-city"]).toBeUndefined()
        expect(await (await worker.fetch(new Request("https://s.test/"), env)).text()).toContain("Sin datos")
    })

    it("dice qué operador nos bloquea, y a quién", async () => {
        answers["blocked-any"] = () => new Response("1.2.3.4\n104.21.25.155\n")
        answers["blocked-digi"] = () => new Response("104.21.25.155")
        await runCheck(env)
        expect(posts[0].embeds[0].title).toBe("Bloqueados por el fútbol: Digi")
        const ask = async (asn: number) => { const r = new Request("https://s.test/status.json?site=united"); Object.defineProperty(r, "cf", { value: { asn } }); return (await worker.fetch(r, env)).json() }
        expect(await ask(57269)).toMatchObject({ ok: true, you: { isp: "Digi", blocked: true }, notice: { text: expect.stringContaining("Digi") } })
        expect(await ask(3352)).toMatchObject({ you: { isp: "Movistar", blocked: false }, notice: null })
    })

    it("una lista que no parece una lista no cuenta como «sin bloqueos»", async () => {
        answers["blocked-any"] = () => new Response("<html>mantenimiento</html>")
        expect((await runCheck(env)).blocksAt).toBeNull()
    })

    it("si Discord falla, el aviso se guarda para la próxima; si KV falla, no se borra nada", async () => {
        const now = Date.now()
        answers["blocked-any"] = answers["blocked-digi"] = () => new Response("104.21.25.155")
        const real = globalThis.fetch
        vi.stubGlobal("fetch", vi.fn(async (u: string, i?: RequestInit) => (i?.method === "POST" ? new Response(null, { status: 503 }) : real(u, i))))
        expect((await runCheck(env, now)).alerts).toHaveLength(1)
        vi.stubGlobal("fetch", real)
        expect((await runCheck(env, now + 5 * MIN)).alerts).toEqual([])
        expect(posts).toHaveLength(1)

        const saved = store
        await expect(runCheck({ ...env, STATE: { ...env.STATE, get: async () => { throw new Error("KV") } } })).rejects.toThrow("KV")
        expect(store).toBe(saved)
    })
})
