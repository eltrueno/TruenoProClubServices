import { describe, expect, it } from "vitest"
import { toMatchListItem } from "../src/matchList"
import type { IMatch, IMatchPlayer } from "../src/types/match"

const player = (playerId: string, extra: Partial<IMatchPlayer> = {}) => ({
    playerId, playerName: `J${playerId}`, rating: 7, secondsPlayed: 5400, redCards: 0, position: "forward", assists: 0, goals: 0, shots: 2, goalsConceded: 1,
    manOfTheMatch: false, passesMade: 10, passesSuccess: 8, tacklesMade: 3, tacklesSuccess: 1, cleanSheet: false, saves: 0, reflexSaves: 0, ...extra,
}) as IMatchPlayer
const stats = { goals: 1, shots: 5, passesMade: 50, passesSuccess: 40, redCards: 0, tacklesMade: 9, tackleSuccess: 4 }
const match = (extra: Partial<IMatch> = {}): IMatch => ({
    matchId: 1, matchType: "league", timestamp: 1, result: "win", winnerByDnf: false,
    localClub: { id: 1, name: "A", matchStats: stats, players: [player("1"), player("2", { goals: 1 })] },
    awayClub: { id: 2, name: "B", matchStats: stats, players: [player("8"), player("9", { manOfTheMatch: true }), player("10", { goals: 2 })] },
    ...extra,
})

describe("toMatchListItem", () => {
    it("de los nuestros van todos y del rival solo goleadores y MVP", () => {
        const m = toMatchListItem(match())
        expect(m.localClub.players.map((p) => p.playerId)).toEqual(["1", "2"])
        expect(m.awayClub.players.map((p) => p.playerId)).toEqual(["9", "10"])
        expect(m.localClub.players[0]).not.toHaveProperty("reflexSaves")
    })
    it("jugando de visitante, los nuestros son los de awayClub", () => {
        const m = toMatchListItem(match({ localTeam: false }))
        expect(m.localClub.players.map((p) => p.playerId)).toEqual(["2"])
        expect(m.awayClub.players).toHaveLength(3)
    })
    it("la prórroga cuenta a todos, también al rival que no va en la lista", () => {
        expect(toMatchListItem(match()).extraTime).toBe(false)
        const long = match()
        long.awayClub.players[0].secondsPlayed = 7200
        expect(toMatchListItem(long).extraTime).toBe(true)
    })
    it("un partido viejo sin los campos nuevos lleva los valores por defecto", () => {
        expect(toMatchListItem(match())).toMatchObject({ winnerByPen: false, localTeam: true, voided: false, voidedBy: null })
    })
})
