import { describe, expect, it } from "vitest"
import {
    ACCOUNT_ACHIEVEMENT_DEFINITIONS, ACHIEVEMENT_DEFINITIONS, BACKGROUNDS, BACKGROUND_KEYS, BACKGROUND_SHAPES,
    FRAME_ART_KINDS, PLAYER_TITLES, SPECIAL_FRAMES, backgroundSvg, cleanStyle, frameFor, isUnlocked, levelArtSvg, lookOf, rewardsLabel, shownStyle, subMonths, unlockHint
} from "../src/index.js"

const ids = new Set([...ACHIEVEMENT_DEFINITIONS, ...ACCOUNT_ACHIEVEMENT_DEFINITIONS].map((d) => d._id))

describe("aspecto del jugador", () => {
    it("cada fondo y cada título sale de un logro que existe", () => {
        expect(BACKGROUNDS.map((b) => b.key)).toEqual([...BACKGROUND_KEYS])
        for (const { unlock } of [...SPECIAL_FRAMES, ...BACKGROUNDS, ...PLAYER_TITLES]) if ("achievement" in unlock) expect(ids).toContain(unlock.achievement)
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

    it("los meses de sub: el primero ya cuenta, se suma lo de antes y es de esa cuenta", () => {
        const now = Date.UTC(2027, 0, 31), ago = (days: number) => new Date(now - days * 86_400_000)
        expect(subMonths({ userId: "u", since: ago(0), days: 0 }, "u", now)).toBe(1)
        expect(subMonths({ userId: "u", since: ago(31), days: 0 }, "u", now)).toBe(2)
        expect(subMonths({ userId: "u", since: ago(10), days: 60 }, "u", now)).toBe(3)
        expect(subMonths({ userId: "u", since: null, days: 60 }, "u", now)).toBeNull()
        expect(subMonths({ userId: "u", since: ago(31), days: 0 }, "otra", now)).toBeNull()
    })

    it("lo de sub se ve mientras lo es, y el marco de logro no depende del nivel", () => {
        const style = { frame: "ice", background: "live", title: "sub" } as const
        expect(lookOf(0, shownStyle(style, 7))).toMatchObject({ frame: "ice", background: "live", title: { name: "Sub · 7 meses" } })
        expect(lookOf(0, shownStyle(style, 1)).title!.name).toBe("Sub · 1 mes")
        expect(lookOf(0, shownStyle(style, null))).toEqual({ frame: "ice", background: null, title: null })
    })

    it("lo guardado que ya no existe se ignora", () => {
        expect(cleanStyle({ frame: "gold", background: "viejo", title: 3 })).toEqual({ frame: "gold", background: null, title: null })
    })

    it("los dibujos son SVG sin números rotos", () => {
        for (const key of BACKGROUND_KEYS) for (const shape of BACKGROUND_SHAPES) expect(backgroundSvg(key, shape)).not.toMatch(/NaN|undefined/)
        for (const { key } of SPECIAL_FRAMES) for (const kind of FRAME_ART_KINDS) expect(levelArtSvg(kind, key)).not.toMatch(/NaN|undefined/)
    })
})
