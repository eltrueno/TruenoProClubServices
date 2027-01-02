import { describe, expect, it } from "vitest"
import { MONTH_METRICS, MONTH_POSITION_METRICS, monthDetails, monthMetric, monthMetricText, titlePeriods, type TitleSource } from "../src/index.js"

const day = (d: number) => Date.parse(`2026-12-${String(d).padStart(2, "0")}T18:00:00Z`) / 1000
const player = (o = {}) => ({ playerId: "a", playerName: "A", position: "defender", secondsPlayed: 5400, goals: 0, assists: 0, rating: 7, tacklesMade: 4, tacklesSuccess: 1, passesMade: 10, passesSuccess: 8, cleanSheet: false, goalsConceded: 1, saves: 0, ...o })
const match = (d: number, players: TitleSource["players"], o: Partial<TitleSource> = {}): TitleSource => ({ matchId: d, timestamp: day(d), rival: `Rival ${d}`, result: "win", score: [2, 1], players, ...o })
const row = (clubId: number, clubName: string, matches: TitleSource[]) => ({ clubId, clubName, players: titlePeriods(matches).find((p) => p.period === "2026-12")!.players })

const city = row(1, "City", [
    match(1, [player({ cleanSheet: true, goalsConceded: 0 })], { score: [1, 0] }),
    match(2, [player({ position: "goalkeeper", saves: 6, rating: 9, goalsConceded: 2 })], { result: "loose", score: [0, 2] }),
    // Menos de 15 minutos: no cuenta
    match(3, [player({ secondsPlayed: 300, rating: 10, goals: 5 })]),
])
const united = row(2, "United", [match(4, [player({ rating: 9, goals: 1, position: null })], { result: "tie", score: [1, 1] }), match(5, [player()]), match(6, [player()])])

describe("detalle del mes", () => {
    it("suma por puesto y por club, primero donde más ha jugado", () => {
        const [d] = monthDetails([city, united], ["a"])
        expect(d!.total).toMatchObject({ games: 5, wins: 3, ties: 1, losses: 1, minutes: 450, goals: 1, cleanSheets: 1, saves: 6, goalsConceded: 5, tacklesMade: 20, tacklesSuccess: 5, rating: 7.8 })
        expect(d!.clubs.map((c) => [c.name, c.games, c.wins, c.rating])).toEqual([["United", 3, 2, 7.67], ["City", 2, 1, 8]])
        // El partido sin puesto solo cuenta en el total
        expect(d!.positions.map((p) => [p.position, p.games, p.saves, p.cleanSheets])).toEqual([["defender", 3, 0, 1], ["goalkeeper", 1, 6, 0]])
        // Dos con un 9: el del gol
        expect(d!.best).toEqual({ matchId: 4, timestamp: day(4), rival: "Rival 4", result: "tie", score: [1, 1], rating: 9, goals: 1, assists: 0, position: null, clubId: 2 })
    })
    it("si un club no se ha recalculado, no sale a medias", () => {
        const old = { clubId: 3, clubName: "Viejo", players: [{ playerId: "a", playerName: "A", games: 4, goals: 0, assists: 0, ratingSum: 28, motm: 0 }] }
        expect(monthDetails([city, old], ["a"])).toEqual([])
        expect(monthDetails([city], ["a", "nadie"]).map((d) => d.playerId)).toEqual(["a"])
    })
    it("los números de cada puesto se leen bien, también sin nada", () => {
        const keeper = monthDetails([city], ["a"])[0]!.positions.find((p) => p.position === "goalkeeper")!
        expect(MONTH_POSITION_METRICS.goalkeeper.map((k) => monthMetricText(MONTH_METRICS[k], keeper))).toEqual(["1", "9,00", "0", "6", "0", "2,00"])
        expect(MONTH_POSITION_METRICS.forward.map((k) => monthMetricText(MONTH_METRICS[k], keeper)).at(-1)).toBe("0 %")
        for (const keys of Object.values(MONTH_POSITION_METRICS)) expect(keys).toHaveLength(6)
    })
    it("cuenta aparte los partidos de portero y de defensa, en total y en cada club", () => {
        const [a] = monthDetails([city], ["a"])
        expect([a!.total, a!.clubs[0]!].map((s) => [s.games, s.keeperGames, s.keeperConceded, s.backGames])).toEqual([[2, 1, 2, 2], [2, 1, 2, 2]])
        expect(a!.positions.map((p) => [p.position, p.keeperGames, p.backGames]).sort()).toEqual([["defender", 0, 1], ["goalkeeper", 1, 1]])
    })
    it("por partido: lo que se suma, repartido; lo demás, igual", () => {
        const total = { ...monthDetails([city], ["a"])[0]!.total, games: 8, goals: 6, motm: 2, cleanSheets: 4, backGames: 5, saves: 20, keeperGames: 4, rating: 7.5 }
        const text = (byGame: boolean, s = total) => (["games", "goals", "motm", "cleanSheets", "saves", "rating"] as const).map((k) => monthMetricText(monthMetric(k, byGame), s))
        expect(text(true)).toEqual(["8", "0,75", "25 %", "80 %", "5,00", "7,50"])
        expect(text(false)).toEqual(["8", "6", "2", "4", "20", "7,50"])
        expect(text(true, { ...total, games: 0 })[1]).toBe("0,00")
    })
})
