import { describe, expect, it } from "vitest"
import { achievementRatio, achievementRemainingLabel, isAchievementNear } from "../src/achievementView.js"

const wins = { metric: "wins", mode: "infinite", step: 25 } as const
const games = { metric: "gamesPlayed", mode: "unique" } as const
const streak = { metric: "scoringStreak", mode: "unique" } as const

describe("lo que falta para un logro", () => {
    it("en los hitos cuenta solo el escalón en curso", () => {
        expect(achievementRatio(wins, { current: 43, target: 50 })).toBeCloseTo(18 / 25)
        expect(achievementRatio(wins, { current: 25, target: 50 })).toBe(0)
        expect(achievementRatio(games, { current: 73, target: 100 })).toBeCloseTo(0.73)
    })
    it("lo dice con su unidad, en singular o plural y en segunda persona", () => {
        expect(achievementRemainingLabel(wins, { current: 43, target: 50 })).toBe("Le faltan 7 victorias")
        expect(achievementRemainingLabel(games, { current: 99, target: 100 }, true)).toBe("Te falta 1 partido")
        expect(achievementRemainingLabel({ metric: "passesSuccess", mode: "unique" }, { current: 600, target: 5000 })).toBe("Le faltan 4400 pases buenos")
        expect(achievementRemainingLabel({ metric: "minGoalsPerClub", mode: "unique" }, { current: 3, target: 100 }, true)).toBe("Te faltan 97 goles en tu segundo club")
    })
    it("de una racha dice lo que lleva, porque puede volver a cero", () => {
        expect(achievementRemainingLabel(streak, { current: 2, target: 5 })).toBe("Lleva 2 de 5")
    })
    it("a punto de caer: ni rachas, ni rojas, ni lo que va por menos de la mitad", () => {
        expect(isAchievementNear(games, { current: 73, target: 100 })).toBe(true)
        expect(isAchievementNear(games, { current: 40, target: 100 })).toBe(false)
        expect(isAchievementNear(streak, { current: 4, target: 5 })).toBe(false)
        expect(isAchievementNear({ metric: "redCards", mode: "unique" }, { current: 4, target: 5 })).toBe(false)
    })
})
