import { describe, expect, it } from "vitest"
import {
    ACCOUNT_ACHIEVEMENT_DEFINITIONS, ACHIEVEMENT_DEFINITIONS, BACKGROUNDS, BACKGROUND_KEYS, PLAYER_TITLES,
    backgroundSvg, cleanStyle, frameFor, isUnlocked, rewardsLabel, unlockHint
} from "../src/index.js"

const ids = new Set([...ACHIEVEMENT_DEFINITIONS, ...ACCOUNT_ACHIEVEMENT_DEFINITIONS].map((d) => d._id))

describe("aspecto del jugador", () => {
    it("cada fondo y cada título sale de un logro que existe", () => {
        expect(BACKGROUNDS.map((b) => b.key)).toEqual([...BACKGROUND_KEYS])
        for (const { unlock } of [...BACKGROUNDS, ...PLAYER_TITLES]) if ("achievement" in unlock) expect(ids).toContain(unlock.achievement)
    })

    it("el marco elegido vale mientras llegue el nivel", () => {
        expect(frameFor(800)).toBe("elite")
        expect(frameFor(800, "silver")).toBe("silver")
        expect(frameFor(200, "gold")).toBe("silver")
    })

    it("desbloqueo por nivel o por logro, sin contar los ocultos", () => {
        const none = new Set<string>()
        expect(isUnlocked({ level: "gold" }, 299, none)).toBe(false)
        expect(isUnlocked({ level: "gold" }, 300, none)).toBe(true)
        expect(isUnlocked({ achievement: "x" }, 5000, none)).toBe(false)
        expect(unlockHint({ level: "gold" }, 260)).toBe("Nivel Oro: te faltan 40 CasePuntos")
        expect(unlockHint({ achievement: "scoringStreak10_achievement" }, 0)).toBe("Logro «On fire»: marca en 10 partidos seguidos")
        expect(unlockHint({ achievement: "christmas_achievement" }, 0)).toBe("Se consigue con un logro oculto")
        expect(rewardsLabel("scoringStreak10_achievement")).toBe("el fondo «Llamas» y el título «On fire»")
        expect(rewardsLabel("1goal_achievement")).toBe("")
    })

    it("lo guardado que ya no existe se ignora", () => {
        expect(cleanStyle({ frame: "gold", background: "viejo", title: 3 })).toEqual({ frame: "gold", background: null, title: null })
    })

    it("los dibujos son SVG sin números rotos", () => {
        for (const key of BACKGROUND_KEYS) for (const shape of ["card", "face", "panel", "banner"] as const) expect(backgroundSvg(key, shape)).not.toMatch(/NaN|undefined/)
    })
})
