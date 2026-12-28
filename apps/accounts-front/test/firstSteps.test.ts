/** Primeros pasos (lib/firstSteps): en qué momento está la tarjeta y a dónde lleva cada paso */
import { describe, expect, it } from "vitest"
import { stepRows, stepsPhase } from "../src/lib/firstSteps"

const NOW = Date.parse("2027-01-20T12:00:00Z")
const steps = (completedAt: string | null = null) => ({ done: ["link" as const], completedAt })
const rows = (...a: Parameters<typeof stepRows>) => stepRows(...a).map((r) => [r.key, r.state, !!r.href])

describe("primeros pasos", () => {
    it("sale hasta completarlos y unos días más", () => {
        expect(stepsPhase("none", null, NOW)).toBe("link")
        expect(stepsPhase("pending", null, NOW)).toBe("link")
        expect(stepsPhase("linked", steps(), NOW)).toBe("doing")
        expect(stepsPhase("linked", steps("2027-01-19T12:00:00Z"), NOW)).toBe("done")
        expect(stepsPhase("linked", steps("2026-12-19T12:00:00Z"), NOW)).toBeNull()
        // El api no contesta: mejor nada que una lista a medias
        expect(stepsPhase("linked", null, NOW)).toBeNull()
    })
    it("sin jugador solo se puede con el primero, y con la solicitud enviada, esperar", () => {
        expect(rows("none", [], () => "/x")).toEqual([["link", "next", true], ["card", "todo", false], ["chemistry", "todo", false], ["compare", "todo", false], ["month", "todo", false]])
        const waiting = stepRows("pending", [], () => "/x")
        expect(waiting.map((r) => [r.state, r.href])).toEqual([["wait", null], ["todo", null], ["todo", null], ["todo", null], ["todo", null]])
        expect(waiting[0]!.text).toContain("Solicitud enviada")
    })
    it("vinculado, todos a su sitio y en cualquier orden", () => {
        expect(rows("linked", ["link", "chemistry"], (k) => (k === "month" ? null : "/x"))).toEqual([["link", "done", false], ["card", "next", true], ["chemistry", "done", false], ["compare", "todo", true], ["month", "todo", false]])
    })
})
