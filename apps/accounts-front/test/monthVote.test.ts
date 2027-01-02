/** /votar: los candidatos por puesto, en qué orden salen y qué pasa si falta el detalle */
import { describe, expect, it } from "vitest"
import { lookOf, type IMonthCandidate, type IMonthDetail, type IMonthStats, type PlayerPosition } from "@trueno-proclub-services/shared"
import { arrange, countIn, metricsOf, nominees, positionsLabel } from "../src/lib/monthVote"

const stats = (o: Partial<IMonthStats> = {}): IMonthStats => ({ games: 10, wins: 5, ties: 0, losses: 5, minutes: 900, goals: 0, assists: 0, shots: 0, passesMade: 0, passesSuccess: 0, tacklesMade: 0, tacklesSuccess: 0, motm: 0, redCards: 0, cleanSheets: 0, goalsConceded: 0, saves: 0, rating: 7, keeperGames: 0, keeperConceded: 0, backGames: 0, ...o })
const candidate = (playerId: string, o: Partial<IMonthCandidate> = {}): IMonthCandidate => ({ playerId, playerName: playerId, games: 10, goals: 0, assists: 0, rating: 7, motm: 0, clubs: [], imageUrl: null, points: 0, look: lookOf(0), ...o })
const detail = (playerId: string, positions: [PlayerPosition, Partial<IMonthStats>][], total: Partial<IMonthStats> = {}): IMonthDetail => ({ playerId, total: stats(total), positions: positions.map(([position, o]) => ({ position, ...stats(o) })), clubs: [], best: null })
const ids = (list: { c: { playerId: string } }[]) => list.map((n) => n.c.playerId)

const list = nominees([candidate("a"), candidate("b"), candidate("c")], [
    detail("a", [["forward", { games: 8 }], ["goalkeeper", { games: 2 }]], { goals: 4 }),
    detail("b", [["goalkeeper", { games: 5 }], ["defender", { games: 5 }], ["midfielder", { games: 2 }]], { games: 12, goals: 9, saves: 20, keeperGames: 5, keeperConceded: 10 }),
    detail("c", [["midfielder", { games: 3 }], ["goalkeeper", { games: 3 }], ["forward", { games: 2 }], ["defender", { games: 2 }]], { goals: 1, saves: 9, keeperGames: 3, keeperConceded: 3 }),
])

describe("candidatos de la votación", () => {
    it("salen donde más juegan y donde hayan jugado uno de cada cuatro partidos, con los números de todo el mes", () => {
        expect(ids(arrange(list, "goalkeeper", "name"))).toEqual(["b", "c"])
        expect((["goalkeeper", "defender", "midfielder", "forward"] as const).map((p) => countIn(list, p))).toEqual([2, 1, 1, 1])
        expect(arrange(list, "goalkeeper", "name")[0]!.stats).toMatchObject({ games: 12, goals: 9 })
        expect(list.map((n) => positionsLabel(n.detail!))).toEqual(["Delantero", "Portero · Defensa", "Medio · Portero"])
    })
    it("quien reparte mucho sus partidos sale en alguno", () => {
        const [n] = nominees([candidate("x")], [detail("x", [["forward", { games: 2 }], ["defender", { games: 2 }]], { games: 9 })])
        expect(positionsLabel(n!.detail!)).toBe("Delantero")
    })
    it("ordena de más a menos, y los encajados al revés", () => {
        expect(ids(arrange(list, "all", "goals"))).toEqual(["b", "a", "c"])
        expect(ids(arrange(list, "goalkeeper", "saves"))).toEqual(["b", "c"])
        expect(ids(arrange(list, "goalkeeper", "conceded"))).toEqual(["c", "b"])
        expect(ids(list)).toEqual(["a", "b", "c"])
    })
    it("por partido, quien ha jugado menos no sale perdiendo", () => {
        const two = nominees([candidate("mucho"), candidate("poco")], [detail("mucho", [], { games: 40, goals: 30 }), detail("poco", [], { games: 10, goals: 12 })])
        expect(ids(arrange(two, "all", "goals"))).toEqual(["mucho", "poco"])
        expect(ids(arrange(two, "all", "goals", true))).toEqual(["poco", "mucho"])
    })
    it("si falta el detalle de alguno, los números de siempre para todos", () => {
        const old = nominees([candidate("a", { goals: 3 }), candidate("b")], [detail("b", [])])
        expect(old.map((n) => n.detail)).toEqual([null, null])
        expect(metricsOf("all", false).map((m) => [m.key, m.value(old[0]!.stats)])).toEqual([["games", 10], ["rating", 7], ["motm", 0], ["goals", 3], ["assists", 0]])
    })
})
