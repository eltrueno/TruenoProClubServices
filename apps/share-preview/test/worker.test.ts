import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
// @ts-expect-error: el Worker es JS sin tipos
import worker from "../src/index.js"

const WEB = "https://city.casemuro.stream"
const env = { API_BY_HOST: JSON.stringify({ "city.casemuro.stream": "https://api.test" }) }
const asked: string[] = []

beforeEach(() => {
    asked.length = 0
    vi.stubGlobal("fetch", vi.fn(async (req: Request | URL) => {
        asked.push(req instanceof Request ? req.url : String(req))
        return new Response("ok", { headers: { "content-type": "text/html" } })
    }))
})
afterEach(() => vi.unstubAllGlobals())

/** Qué pide el Worker cuando alguien abre esa dirección */
const open = async (path: string, headers: Record<string, string> = { "user-agent": "WhatsApp/2.24" }) => {
    await worker.fetch(new Request(WEB + path, { headers }), env)
    const url = new URL(asked[0]!)
    return { path: url.origin + url.pathname, tipo: url.searchParams.get("tipo"), canonical: url.searchParams.get("url") }
}

describe("Worker de vistas previas", () => {
    it("un mes inventado no llega al api", async () => {
        expect(await open("/totm?mes=../x")).toMatchObject({ path: "https://api.test/share/totm", canonical: `${WEB}/totm` })
    })

    it("cada enlace, a su página del api", async () => {
        const cases: [string, string][] = [
            ["/jugador?id=1", "jugador/1"],
            ["/partido?id=10", "partido/10"],
            ["/jugador?id=1&tab=chemistry&con=2", "quimica/1/2"],
            ["/jugador?id=1&tab=compare&vs=2", "comparar/1/2"],
            ["/jugador?id=1&tab=achievements&logro=100goal_achievement", "logro/1/100goal_achievement"],
            ["/ranking", "ranking/mes"],
            ["/ranking?ver=temporada", "ranking/temporada"],
            ["/ranking?ver=2026-11&titulo=pichichi", "ranking/2026-11/pichichi"],
            ["/ranking?titulo=muro", "ranking/mes/muro"],
            ["/ranking?titulo=mariscal", "ranking/mes/mariscal"],
            ["/ranking?ver=2026-12&titulo=jugador-del-mes", "ranking/2026-12/jugador-del-mes"],
            ["/totm", "totm"],
            ["/totm?mes=2027-01", "totm/2027-01"],
        ]
        for (const [from, to] of cases) {
            asked.length = 0
            expect(await open(from)).toEqual({ path: `https://api.test/share/${to}`, tipo: null, canonical: WEB + from })
        }
    })

    it("el filtro solo viaja con la química y el comparador", async () => {
        expect((await open("/jugador?id=1&tab=compare&vs=2&tipo=friendly")).tipo).toBe("friendly")
        asked.length = 0
        expect((await open("/jugador?id=1&tipo=friendly")).tipo).toBeNull()
    })

    it("sin rival, o con algo raro, la ficha", async () => {
        for (const path of ["/jugador?id=1&tab=compare", "/jugador?id=1&tab=compare&vs=../x", "/jugador?id=1&logro=../../x"]) {
            asked.length = 0
            expect((await open(path)).path).toBe("https://api.test/share/jugador/1")
        }
    })

    it("un ranking con algo raro, el del mes", async () => {
        expect((await open("/ranking?ver=../x&titulo=../y"))).toEqual({ path: "https://api.test/share/ranking/mes", tipo: null, canonical: `${WEB}/ranking` })
    })

    it("a las personas, la web tal cual", async () => {
        expect((await open("/jugador?id=1&logro=x", { "user-agent": "Mozilla/5.0" })).path).toBe(`${WEB}/jugador`)
    })
})
