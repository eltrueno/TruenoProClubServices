import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/config/club", () => ({ CLUB: { apiUrl: "https://api.test" } }))

/** El módulo lee el entorno al cargarse: uno nuevo por prueba */
async function load(env: Record<string, string>) {
    vi.resetModules()
    for (const [key, value] of Object.entries({ CI: "", ...env })) vi.stubEnv(key, value)
    return import("../src/lib/buildData")
}

/** Una api que da 502 las primeras `times` veces */
function stubApi(times: number) {
    let calls = 0
    const api = vi.fn(async () => (++calls <= times ? new Response("", { status: 502 }) : Response.json({ response: { name: "Casemuro" } })))
    vi.stubGlobal("fetch", api)
    return api
}

describe("datos del build si la api no responde", () => {
    beforeEach(() => {
        vi.useFakeTimers()
        vi.spyOn(console, "warn").mockImplementation(() => {})
    })
    afterEach(() => {
        vi.useRealTimers()
        vi.unstubAllEnvs()
        vi.unstubAllGlobals()
        vi.restoreAllMocks()
    })

    it("en local no espera ni falla: sale sin datos", async () => {
        const api = stubApi(Infinity)
        const { buildClub } = await load({})
        expect(await buildClub()).toBeNull()
        expect(api).toHaveBeenCalledTimes(1)
    })

    it("en CI reintenta y sigue en cuanto vuelve", async () => {
        const api = stubApi(2)
        const { buildClub } = await load({ CI: "true" })
        const club = buildClub()
        await vi.runAllTimersAsync()
        expect(await club).toEqual({ name: "Casemuro" })
        expect(api).toHaveBeenCalledTimes(3)
    })

    it("en CI, si no vuelve, sale sin datos igualmente", async () => {
        const api = stubApi(Infinity)
        const { buildClub, buildLatestTotm } = await load({ CI: "true" })
        const club = buildClub()
        await vi.runAllTimersAsync()
        expect(await club).toBeNull()
        expect(api).toHaveBeenCalledTimes(5)
        // Lo siguiente ya no vuelve a esperar
        expect(await buildLatestTotm()).toBeNull()
        expect(api).toHaveBeenCalledTimes(6)
    })
})
