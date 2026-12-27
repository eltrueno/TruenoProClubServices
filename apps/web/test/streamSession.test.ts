import { describe, expect, it } from "vitest"
import { streamSession, streamTime } from "../src/lib/streamSession"

const START = "2026-12-27T18:00:00Z"
let id = 0
/** Partido acabado `min` minutos después de empezar el directo */
function m(min: number, gf: number, ga: number, players: [string, number][] = [["a", 0]], counts = true) {
    return {
        matchId: ++id, timestamp: new Date(START).getTime() / 1000 + min * 60, counts, voided: !counts,
        result: gf > ga ? "win" : gf < ga ? "loose" : "tie",
        ourClub: { matchStats: { goals: gf }, players: players.map(([playerId, goals]) => ({ playerId, playerName: playerId.toUpperCase(), goals, assists: 0, played: true })) },
        opponentClub: { name: "Rival", matchStats: { goals: ga } },
    } as never
}

describe("streamSession", () => {
    it("solo lo de este directo, del más nuevo al más viejo", () => {
        const s = streamSession([m(-10, 5, 0), m(20, 1, 0), m(45, 0, 2), m(70, 2, 2)], START)
        expect(s.matches.map((x) => (x.timestamp - new Date(START).getTime() / 1000) / 60)).toEqual([70, 45, 20])
        expect(s).toMatchObject({ wins: 1, ties: 1, losses: 1, goalsFor: 3, goalsAgainst: 4 })
    })
    it("los nulos se enseñan, pero no cuentan", () => {
        const s = streamSession([m(20, 3, 0, [["a", 3]], false)], START)
        expect(s.matches).toHaveLength(1)
        expect(s).toMatchObject({ wins: 0, goalsFor: 0, players: [] })
    })
    it("quién ha jugado: por partidos y luego por goles", () => {
        const s = streamSession([m(20, 1, 0, [["a", 0], ["b", 1]]), m(40, 1, 0, [["a", 0], ["c", 2]])], START)
        expect(s.players.map((p) => [p.playerId, p.matches, p.goals])).toEqual([["a", 2, 0], ["c", 1, 2], ["b", 1, 1]])
    })
})

describe("streamTime", () => {
    it("minutos y horas; nunca negativo", () => {
        const t = (min: number) => streamTime(START, new Date(START).getTime() + min * 60_000)
        expect([t(-1), t(12), t(60), t(125)]).toEqual(["0 min", "12 min", "1 h 00 min", "2 h 05 min"])
    })
})
