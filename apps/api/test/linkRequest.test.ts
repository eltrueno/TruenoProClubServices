/** Pedir la vinculación avisa a los admins (`account.link.request`), sin llenarles la campana */
import { beforeEach, describe, expect, it, vi } from "vitest"

const published: { key: string; payload: Record<string, unknown> }[] = []
vi.mock("@trueno-proclub-services/mq", () => ({
    MqConnection: class { enabled = true; publish = async (key: string, payload: Record<string, unknown>) => { published.push({ key, payload }); return true } },
    RpcClient: class {}, RpcServer: class { handle() {} }, FailedEvents: class {},
}))
const { publishLinkRequest } = await import("../src/services/events.service.js")

const ask = (userId: string) => ({ userId, userName: "Pepe", playerId: "p1", playerName: "PepeGol_9" })
beforeEach(() => { published.length = 0 })

describe("publishLinkRequest", () => {
    it("un aviso, y otro de la misma cuenta solo pasados diez minutos", () => {
        const t = Date.parse("2026-12-28T12:00:00Z")
        expect(publishLinkRequest(ask("u1"), t)).toBe(true)
        expect(publishLinkRequest(ask("u1"), t + 60_000)).toBe(false)
        expect(publishLinkRequest(ask("u2"), t + 60_000)).toBe(true)
        expect(publishLinkRequest(ask("u1"), t + 10 * 60_000)).toBe(true)
        expect(published.map((p) => [p.key, p.payload.userId])).toEqual([["account.link.request", "u1"], ["account.link.request", "u2"], ["account.link.request", "u1"]])
        expect(publishLinkRequest({ ...ask("u1"), kind: "hide" }, t)).toBe(true) // otra cosa: no espera a la de vincular
        expect(published.pop()!.payload).toMatchObject({ kind: "hide" })
        expect(published[0]!.payload).toEqual({ ...ask("u1"), at: "2026-12-28T12:00:00.000Z" })
    })
})
