/** El directo de Twitch (services/twitchStreamService.ts), con Twitch simulado */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

vi.stubEnv("TWITCH_CLIENT_ID", "cid")
vi.stubEnv("TWITCH_CLIENT_SECRET", "secret")
vi.stubEnv("TWITCH_CHANNEL_ID", "999")

const LIVE = {
    id: "s1", type: "live", user_login: "canal", user_name: "Canal", title: " Clubes Pro ", game_name: "EA Sports FC 27",
    viewer_count: 321, started_at: "2026-12-27T18:00:00Z", thumbnail_url: "https://cdn.test/{width}x{height}.jpg",
}
let answers: { status: number; body?: unknown }[]
let tokens: number
let asked: string[]

vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url.startsWith("https://id.twitch.tv")) return new Response(JSON.stringify({ access_token: `t${++tokens}`, expires_in: 5000 }))
    asked.push(`${url} ${(init.headers as Record<string, string>).Authorization}`)
    const a = answers.shift()!
    return new Response(JSON.stringify(a.body ?? {}), { status: a.status })
})
afterAll(() => vi.unstubAllGlobals())

let current: () => Promise<unknown>
beforeEach(async () => {
    vi.resetModules() // sin token ni respuesta guardados de la anterior
    answers = []; tokens = 0; asked = []
    const { twitchStreamService } = await import("../src/services/twitchStreamService.js")
    current = () => twitchStreamService.current()
})

describe("twitchStreamService", () => {
    it("en directo: lo justo para las webs", async () => {
        answers = [{ status: 200, body: { data: [LIVE] } }]
        expect(await current()).toEqual({
            id: "s1", login: "canal", name: "Canal", title: "Clubes Pro", game: "EA Sports FC 27", viewers: 321,
            startedAt: "2026-12-27T18:00:00Z", url: "https://www.twitch.tv/canal", thumbnail: "https://cdn.test/{width}x{height}.jpg",
        })
        expect(asked).toEqual(["https://api.twitch.tv/helix/streams?user_id=999 Bearer t1"])
    })
    it("sin directo, null; varias a la vez, una sola petición", async () => {
        answers = [{ status: 200, body: { data: [] } }]
        expect(await Promise.all([current(), current(), current()])).toEqual([null, null, null])
        expect(await current()).toBeNull()
        expect(asked).toHaveLength(1)
    })
    it("token caducado antes de tiempo: uno nuevo, una sola vez", async () => {
        answers = [{ status: 401 }, { status: 200, body: { data: [LIVE] } }]
        expect(await current()).toMatchObject({ id: "s1" })
        expect(tokens).toBe(2)
    })
    it("si Twitch falla, error y no «no hay directo»; y se puede volver a preguntar", async () => {
        answers = [{ status: 503 }, { status: 200, body: { data: [] } }]
        await expect(current()).rejects.toThrow("503")
        expect(await current()).toBeNull()
    })
})
