/** Rachas para los avisos de las cuentas (services/notifyEvents.ts): de los partidos del club a las de cada uno */
import { describe, expect, it } from "vitest"
import { MIN_SECONDS_PLAYED } from "@trueno-proclub-services/shared"
import { playerRows, streaksOf, teamRows, type StreakSource } from "../src/services/notifyEvents.js"

const FULL = MIN_SECONDS_PLAYED + 60
type P = StreakSource["players"][number]
/** Partidos del más reciente al más antiguo (timestamps 100, 99, 98…) */
const seq = (...ms: [StreakSource["result"], P[]][]): StreakSource[] =>
    ms.map(([result, players], i) => ({ timestamp: 100 - i, result, players }))
const me = (over: Partial<P> = {}): P => ({ playerId: "yo", secondsPlayed: FULL, goals: 0, assists: 0, manOfTheMatch: false, ...over })

describe("playerRows", () => {
    it("solo los partidos en los que jugó lo mínimo", () => {
        const rows = playerRows(seq(
            ["win", [me({ goals: 1 })]],
            ["win", [me({ secondsPlayed: 60 })]],
            ["loose", [{ playerId: "otro", secondsPlayed: FULL }]],
            ["tie", [me({ assists: 2, manOfTheMatch: true })]],
        ), "yo")
        expect(rows).toEqual([
            { timestamp: 100, result: "win", goals: 1, assists: 0, mvp: false },
            { timestamp: 97, result: "tie", goals: 0, assists: 2, mvp: true },
        ])
    })

    it("se salta los partidos que no jugó: la racha sigue", () => {
        const history = seq(
            ["win", [me({ goals: 1 })]],
            ["loose", []],
            ["win", [me({ goals: 2 })]],
        )
        const { active } = streaksOf(playerRows(history, "yo"))
        expect(active.find((s) => s.kind === "scoring")).toMatchObject({ value: 2, since: 98, last: 100 })
    })
})

describe("teamRows", () => {
    it("del equipo solo victorias y sin perder", () => {
        const history = seq(
            ["win", [me({ goals: 3, manOfTheMatch: true })]],
            ["win", [me({ goals: 2, manOfTheMatch: true })]],
            ["win", []],
        )
        const { active, ended } = streaksOf(teamRows(history))
        expect(active).toEqual([{ kind: "wins", value: 3, since: 98, last: 100 }])
        expect(ended).toEqual([])
    })

    it("una derrota corta la racha del equipo", () => {
        const history = seq(["loose", []], ["win", []], ["win", []], ["win", []])
        const { active, ended } = streaksOf(teamRows(history))
        expect(active).toEqual([])
        expect(ended).toEqual([{ kind: "wins", value: 3, since: 97, last: 99, endedAt: 100 }])
    })
})
