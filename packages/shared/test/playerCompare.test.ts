import { describe, expect, it } from "vitest"
import { compareMetrics, compareRow, compareScore, sumPlayerStats, type PlayerTotals } from "../src/playerCompare"

const totals = (p: Partial<PlayerTotals> = {}): PlayerTotals => ({ ...sumPlayerStats([]), ...p })
const metric = (key: string, mode: "perGame" | "total" = "perGame") => compareMetrics(mode, true).find((m) => m.key === key)!

describe("playerCompare", () => {
    it("suma las posiciones de un jugador", () => {
        const sum = sumPlayerStats([totals({ gamesPlayed: 10, goals: 4 }), totals({ gamesPlayed: 5, goals: 1 })])
        expect(sum).toMatchObject({ gamesPlayed: 15, goals: 5, saves: 0 })
    })

    it("por partido: valores, barras y quién gana", () => {
        const row = compareRow(metric("rating"), totals({ gamesPlayed: 10, ratingSum: 80 }), totals({ gamesPlayed: 10, ratingSum: 60 }))
        expect(row).toMatchObject({ aText: "8,0", bText: "6,0", aPct: 100, bPct: 75, win: "a" })
    })

    it("si se escriben igual, empate", () => {
        const row = compareRow(metric("rating"), totals({ gamesPlayed: 100, ratingSum: 751 }), totals({ gamesPlayed: 100, ratingSum: 752 }))
        expect([row.aText, row.bText, row.win]).toEqual(["7,5", "7,5", null])
    })

    it("en rojas gana quien tiene menos, y sin partidos no sale NaN", () => {
        expect(compareRow(metric("redCards", "total"), totals({ redCards: 3 }), totals({ redCards: 1 })).win).toBe("b")
        for (const m of compareMetrics("perGame", true)) expect(compareRow(m, totals(), totals())).toMatchObject({ aPct: 0, bPct: 0, win: null })
    })

    it("las paradas solo salen con un portero", () => {
        expect(compareMetrics("perGame").some((m) => m.key === "saves")).toBe(false)
        expect(compareMetrics("perGame", true).some((m) => m.key === "saves")).toBe(true)
    })

    it("cuenta las ventajas", () => {
        expect(compareScore([{ win: "a" }, { win: "a" }, { win: "b" }, { win: null }])).toEqual({ a: 2, b: 1, ties: 1 })
    })
})
