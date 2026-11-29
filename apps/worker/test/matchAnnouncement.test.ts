import { describe, expect, it } from "vitest"
import { isRecent, matchMoments, summarizeMatch, type PlayerHistory } from "../src/services/matchAnnouncement.js"

const p = (over: Partial<PlayerHistory>): PlayerHistory => ({ playerId: "1", playerName: "Fulano", prevGames: 20, prevGoals: 5, goals: 0, counts: true, ...over })

describe("momentos del partido", () => {
    it("debut, partido redondo, primer gol y hat-trick", () => {
        const m = matchMoments("win", [
            p({ playerId: "a", playerName: "Nuevo", prevGames: 0 }),
            p({ playerId: "b", playerName: "Veterano", prevGames: 99 }),
            p({ playerId: "c", playerName: "Defensa", prevGoals: 0, goals: 1 }),
            p({ playerId: "d", playerName: "Delantero", goals: 4 }),
        ], ["loose"])
        expect(m).toEqual([
            { kind: "debut", playerId: "a", playerName: "Nuevo" },
            { kind: "games", playerId: "b", playerName: "Veterano", value: 100 },
            { kind: "firstGoal", playerId: "c", playerName: "Defensa" },
            { kind: "hatTrick", playerId: "d", playerName: "Delantero", value: 4 },
        ])
    })

    it("a quien no le cuenta el partido (menos de 15') no le sale nada", () => {
        expect(matchMoments("tie", [p({ prevGames: 0, counts: false, goals: 3 })], [])).toEqual([])
    })

    it("rachas: a la 3ª, a la 5ª y cada 5, no en cada partido", () => {
        expect(matchMoments("win", [], ["win", "win", "loose"])).toEqual([{ kind: "winStreak", value: 3 }])
        expect(matchMoments("win", [], ["win", "win", "win", "loose"])).toEqual([])
        expect(matchMoments("win", [], ["win", "win", "win", "win", "tie"])).toEqual([{ kind: "winStreak", value: 5 }])
        expect(matchMoments("loose", [], ["loose", "loose"])).toEqual([{ kind: "loseStreak", value: 3 }])
    })

    it("invicto desde 10 (si no es ya racha de victorias)", () => {
        expect(matchMoments("tie", [], ["win", "tie", "win", "win", "tie", "win", "tie", "win", "tie", "loose"])).toEqual([{ kind: "unbeaten", value: 10 }])
        expect(matchMoments("win", [], Array(9).fill("win"))).toEqual([{ kind: "winStreak", value: 10 }])
    })
})

describe("resumen del partido", () => {
    const club = (name: string, goals: number, players: unknown[] = [], penaltiesScore?: number) => ({ id: 1, name, matchStats: { goals }, players, penaltiesScore })
    const match = (localTeam: boolean) => ({
        matchId: 7, timestamp: 1_000, matchType: "league", result: "win", winnerByDnf: false, winnerByPen: true, localTeam,
        localClub: club("Casemuro City", 1, [{ playerId: "x", playerName: "X", goals: 1, assists: 0, rating: 8, manOfTheMatch: true }], 4),
        awayClub: club("Casemuro United", 1, [], 3),
    }) as never

    it("desde nuestro lado, con tanda y derbi", () => {
        const s = summarizeMatch(match(true))
        expect(s.us).toEqual({ name: "Casemuro City", goals: 1, penalties: 4 })
        expect(s.them).toEqual({ name: "Casemuro United", goals: 1, penalties: 3 })
        expect(s.isDerby).toBe(true)
        expect(s.players).toHaveLength(1)
        expect(summarizeMatch(match(false)).us.name).toBe("Casemuro United")
    })

    it("cada jugador dice si le cuenta: minutos mínimos y partido no nulo", () => {
        const withPlayers = (voided: boolean) => ({
            ...(match(true) as object), voided,
            localClub: club("Casemuro City", 2, [
                { playerId: "a", playerName: "A", goals: 1, secondsPlayed: 5400 },
                { playerId: "b", playerName: "B", goals: 0, secondsPlayed: 300 },
            ]),
        }) as never
        expect(summarizeMatch(withPlayers(false)).players.map((p) => [p.playerId, p.counts])).toEqual([["a", true], ["b", false]])
        expect(summarizeMatch(withPlayers(true)).players.every((p) => p.counts === false)).toBe(true)
    })

    it("solo se anuncian los recientes (12 h)", () => {
        expect(isRecent({ timestamp: 1_000 }, (1_000 + 3600) * 1000)).toBe(true)
        expect(isRecent({ timestamp: 1_000 }, (1_000 + 13 * 3600) * 1000)).toBe(false)
    })
})
