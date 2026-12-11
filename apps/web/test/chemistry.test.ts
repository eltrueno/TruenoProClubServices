import { describe, expect, it } from "vitest"
import { chemistry, type ChemistryMatch } from "../src/lib/chemistry"

/** Partido de prueba: resultado y quién jugó (con la nota de "yo") */
const m = (result: "win" | "tie" | "loose", mates: string[], myRating = 7, { counts = true, played = true } = {}): ChemistryMatch => ({
    counts, result,
    ourClub: {
        players: [
            { playerId: "yo", playerName: "Yo", played, rating: myRating },
            ...mates.map((id) => ({ playerId: id, playerName: id.toUpperCase(), played: true, rating: 6 })),
        ],
    },
})
const times = (n: number, f: () => ChemistryMatch) => Array.from({ length: n }, f)

describe("chemistry", () => {
    it("compara juntos contra sin ese compañero", () => {
        const list = [...times(6, () => m("win", ["a"], 8)), ...times(6, () => m("loose", ["b"], 6))]
        const c = chemistry(list, "yo")
        expect(c.games).toBe(12)
        expect(c.best.map((x) => x.playerId)).toEqual(["a"])
        expect(c.worst.map((x) => x.playerId)).toEqual(["b"])
        const a = c.best[0]!
        expect(a.winRate).toBe(100)
        expect(a.winRateWithout).toBe(0)
        expect(a.winDelta).toBe(100)
        expect(a.ratingDelta).toBeCloseTo(2)
    })

    it("deja fuera a quien no llega al mínimo de partidos juntos", () => {
        const list = [...times(4, () => m("win", ["a"])), ...times(4, () => m("loose", []))]
        expect(chemistry(list, "yo").eligible).toBe(0)
        expect(chemistry(list, "yo", { minGames: 4 }).best[0]?.playerId).toBe("a")
    })

    it("no cuenta nulos ni partidos en los que no jugó", () => {
        const list = [...times(5, () => m("win", ["a"])), m("loose", ["a"], 7, { counts: false }), m("loose", ["a"], 7, { played: false })]
        const c = chemistry(list, "yo")
        expect(c.games).toBe(5)
        expect(c.best).toEqual([])
        // Siempre juntos: no hay "sin él" con el que comparar
        expect(c.eligible).toBe(1)
    })

    it("con pocos partidos juntos pesa menos que con muchos", () => {
        // a: 5 juntos, todas ganadas; b: 30 juntos, 70 %; sin ellos se pierde siempre
        const list = [
            ...times(5, () => m("win", ["a"])),
            ...times(21, () => m("win", ["b"])), ...times(9, () => m("loose", ["b"])),
            ...times(10, () => m("loose", [])),
        ]
        expect(chemistry(list, "yo").best.map((x) => x.playerId)).toEqual(["b", "a"])
    })
})
