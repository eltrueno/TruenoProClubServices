/** Rachas (en marcha y cortadas) de los jugadores y del equipo (src/streaks.ts) */
import { describe, expect, it } from "vitest"
import { activeStreaks, endedStreaks, endedText, streakText, type StreakMatch } from "../src/streaks.js"

/** Partidos del más reciente al más antiguo (timestamps 100, 99, 98…) */
const seq = (...ms: Partial<StreakMatch>[]): StreakMatch[] =>
    ms.map((m, i) => ({ timestamp: 100 - i, result: "loose", goals: 0, assists: 0, mvp: false, ...m }))

describe("activeStreaks", () => {
    it("sin partidos, nada", () => {
        expect(activeStreaks([])).toEqual([])
    })

    it("victorias seguidas desde la 3ª, con desde y hasta", () => {
        expect(activeStreaks(seq({ result: "win" }, { result: "win" }, { result: "tie" }))).toEqual([])
        const [s] = activeStreaks(seq({ result: "win" }, { result: "win" }, { result: "win" }, { result: "loose" }))
        expect(s).toEqual({ kind: "wins", value: 3, since: 98, last: 100 })
        expect(streakText(s)).toBe("3 victorias seguidas")
    })

    it("sin perder solo si no hay racha de victorias", () => {
        const unbeaten = activeStreaks(seq({ result: "win" }, { result: "tie" }, { result: "win" }, { result: "tie" }, { result: "win" }))
        expect(unbeaten.map((s) => [s.kind, s.value])).toEqual([["unbeaten", 5]])
        const wins = activeStreaks(seq(...Array(6).fill({ result: "win" })))
        expect(wins.map((s) => s.kind)).toEqual(["wins"])
    })

    it("goles; y gol o asistencia solo si no hay racha de goles", () => {
        expect(activeStreaks(seq({ goals: 1 }, { goals: 2 }, { assists: 1 })).map((s) => [s.kind, s.value])).toEqual([["scoring", 2]])
        expect(activeStreaks(seq({ assists: 1 }, { goals: 1 }, { assists: 2 }, {})).map((s) => [s.kind, s.value])).toEqual([["involved", 3]])
    })

    it("tiene que incluir el último partido, en cualquier orden de entrada, y va de mayor a menor", () => {
        // El último no marcó: la racha de goles de antes ya no está en marcha
        expect(activeStreaks(seq({}, { goals: 1 }, { goals: 1 }))).toEqual([])
        const mixed = seq({ result: "win", mvp: true, goals: 1 }, { result: "win", mvp: true, goals: 1 }, { result: "win" }, { result: "win" }).reverse()
        expect(activeStreaks(mixed).map((s) => [s.kind, s.value])).toEqual([["wins", 4], ["scoring", 2], ["mvp", 2]])
    })
})

describe("endedStreaks", () => {
    it("lo que tu último partido ha cortado, con cuándo", () => {
        // Venía de 4 victorias marcando en todas y el último fue derrota sin marcar
        const ms = seq({ result: "loose" }, ...Array(4).fill({ result: "win", goals: 1 }))
        expect(activeStreaks(ms)).toEqual([])
        const ended = endedStreaks(ms)
        expect(ended.map((s) => [s.kind, s.value, s.endedAt])).toEqual([["wins", 4, 100], ["scoring", 4, 100]])
        expect(ended.map(endedText)).toEqual(["Fin de 4 victorias seguidas", "Fin de 4 partidos marcando"])
    })

    it("si cambia de forma, cuenta como cortada la que había", () => {
        // 4 victorias y un empate: se corta la de victorias aunque siga sin perder (5)
        const ms = seq({ result: "tie" }, { result: "win" }, { result: "win" }, { result: "win" }, { result: "win" })
        expect(endedStreaks(ms).map((s) => s.kind)).toEqual(["wins"])
        expect(activeStreaks(ms).map((s) => [s.kind, s.value])).toEqual([["unbeaten", 5]])
    })

    it("si siguen o no había nada, nada cortado", () => {
        expect(endedStreaks(seq(...Array(4).fill({ result: "win" })))).toEqual([])
        expect(endedStreaks(seq({ result: "loose" }, { result: "win" }))).toEqual([])
        expect(endedStreaks(seq({ result: "win" }))).toEqual([])
    })
})
