import { describe, expect, it } from "vitest"
import { EVENT_KEYS, describeEvent } from "../src/index"

describe("describeEvent", () => {
    it("dice qué es y de quién", () => {
        expect(describeEvent(EVENT_KEYS.matchIngested, { matchIds: [1] })).toEqual({ label: "Procesar partidos nuevos", detail: "1 partido" })
        expect(describeEvent(EVENT_KEYS.playerMatch, { playerName: "Ana", match: { them: { name: "Rival" } } })).toEqual({ label: "Aviso de partido", detail: "Ana · contra Rival" })
        expect(describeEvent(EVENT_KEYS.achievementOneTime, { playerName: "Ana", name: "Póker" }).detail).toBe("Ana · Póker")
    })
    it("un evento desconocido o ilegible no lo rompe", () => {
        expect(describeEvent("otra.cosa", { a: 1 })).toEqual({ label: "otra.cosa", detail: null })
        for (const v of [null, "texto", { matchIds: 3 }]) expect(describeEvent(EVENT_KEYS.matchIngested, v).detail).toBeNull()
    })
})
