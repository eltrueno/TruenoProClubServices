import { describe, expect, it } from "vitest"
import {
    LEVEL_KEYS, LEVELS, casePoints, formatPoints, levelBadgeSvg, levelFor, levelFrameSvg, levelProgress, levelRingSvg,
    mergeRankings, rankPlayers, standingOf, type IRanking,
} from "../src/index.js"

describe("niveles", () => {
    it("cada corte da su nivel, y uno menos el anterior", () => {
        LEVELS.forEach((l, i) => {
            expect(levelFor(l.min)).toBe(l)
            if (i) expect(levelFor(l.min - 1)).toBe(LEVELS[i - 1])
        })
        expect(levelFor(null).key).toBe("bronze")
        expect(levelFor(99999).key).toBe("myth")
    })

    it("dice lo que falta para el siguiente", () => {
        expect(levelProgress(200)).toMatchObject({ level: { key: "silver" }, next: { key: "gold" }, left: 100, ratio: 0.5 })
    })

    it("del nivel secreto no se dice nada hasta tenerlo", () => {
        expect(levelProgress(1500)).toMatchObject({ level: { key: "legend" }, next: null, left: 0, ratio: 1 })
        expect(levelProgress(3000)).toMatchObject({ level: { key: "myth" }, next: null })
    })

    it("escribe los CasePuntos", () => {
        expect(casePoints(20)).toBe("20 CasePuntos")
        expect(casePoints(1)).toBe("1 CasePunto")
        expect(formatPoints(1485)).toBe("1.485")
    })

    it("hay dibujo de todo para cada nivel, y todos distintos", () => {
        for (const draw of [levelFrameSvg, levelRingSvg, levelBadgeSvg]) {
            const drawings = LEVEL_KEYS.map(draw)
            expect(new Set(drawings).size).toBe(LEVEL_KEYS.length)
            for (const d of drawings) expect(d).not.toMatch(/undefined|NaN/)
        }
    })
})

describe("ranking", () => {
    const player = (playerId: string, total: number, month: number, imageUrl: string | null = null) =>
        ({ playerId, playerName: playerId, imageUrl, total, club: total, month, standing: null })
    const ranking = (...players: IRanking["players"]): IRanking => ({ month: "2026-12", players })

    it("los empatados comparten puesto y se apunta al de encima", () => {
        const all = [500, 300, 300, 100]
        expect(standingOf(500, all)).toEqual({ rank: 1, next: null })
        expect(standingOf(300, all)).toEqual({ rank: 2, next: { rank: 1, left: 200 } })
        expect(standingOf(100, all)).toEqual({ rank: 4, next: { rank: 2, left: 200 } })
    })

    it("junta clubes: el total no se suma dos veces, el mes sí", () => {
        const merged = mergeRankings([ranking(player("a", 400, 20), player("b", 50, 0)), ranking(player("a", 400, 30, "foto"))])
        expect(merged).toEqual([
            { playerId: "a", playerName: "a", imageUrl: "foto", total: 400, month: 50, style: null, clubs: [0, 1] },
            { playerId: "b", playerName: "b", imageUrl: null, total: 50, month: 0, style: null, clubs: [0] },
        ])
        expect(rankPlayers(merged, "month").map((p) => [p.playerId, p.rank])).toEqual([["a", 1]])
        expect(rankPlayers(merged, "total").map((p) => [p.playerId, p.rank])).toEqual([["a", 1], ["b", 2]])
    })
})
