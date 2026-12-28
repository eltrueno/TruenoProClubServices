import { describe, expect, it } from "vitest"
import {
    addMonthAwards, countMonthVotes, clubShortName, isRaceTitle, isUnlocked, lastVoteDay, lastVotedPeriod, lookOf, monthAwardName, monthCandidates, notificationView, shownStyle, titlePeriods, unlockLabel, voteWindow,
    votingPeriod, type HeldTitle, type INotification, type MonthCandidate
} from "../src/index.js"

const at = (iso: string) => new Date(iso)
describe("plazos (hora de Madrid)", () => {
    it("se vota del 1 al 5, el mes anterior", () => {
        expect(votingPeriod(at("2026-12-31T23:59:00+01:00"))).toBeNull()
        expect(votingPeriod(at("2027-01-01T00:00:00+01:00"))).toBe("2026-12")
        expect(votingPeriod(at("2027-01-05T23:59:59+01:00"))).toBe("2026-12")
        expect(votingPeriod(at("2027-01-06T00:00:00+01:00"))).toBeNull()
        expect([lastVotedPeriod(at("2027-01-03T12:00:00Z")), lastVotedPeriod(at("2027-01-06T12:00:00Z"))]).toEqual(["2026-11", "2026-12"])
    })
    it("en invierno y en verano", () => {
        const iso = (p: string) => Object.values(voteWindow(p)).map((t) => new Date(t).toISOString())
        expect(iso("2026-12")).toEqual(["2026-12-31T23:00:00.000Z", "2027-01-05T23:00:00.000Z"])
        expect(iso("2027-06")).toEqual(["2027-06-30T22:00:00.000Z", "2027-07-05T22:00:00.000Z"])
        expect(lastVoteDay("2026-12")).toBe("5 de enero")
    })
})

const c = (playerId: string, o: Partial<MonthCandidate> = {}): MonthCandidate => ({ playerId, playerName: playerId, games: 10, goals: 0, assists: 0, rating: 7, motm: 0, clubs: [], ...o })
describe("candidatos y recuento", () => {
    it("las cifras del mes salen de los partidos que cuentan", () => {
        const player = (o = {}) => ({ playerId: "a", playerName: "A", secondsPlayed: 5400, goals: 2, assists: 1, rating: 8, manOfTheMatch: true, ...o })
        const day = (d: number) => Date.parse(`2026-12-0${d}T18:00:00Z`) / 1000
        const [season, month] = titlePeriods([{ timestamp: day(1), players: [player()] }, { timestamp: day(2), players: [player({ rating: 7, goals: null, manOfTheMatch: false }), player({ playerId: "b", secondsPlayed: 60 })] }])
        expect(month!.players).toEqual([{ playerId: "a", playerName: "A", games: 2, goals: 2, assists: 2, ratingSum: 15, motm: 1 }])
        expect(season!.players).toBeUndefined()
    })
    it("suma los clubes, pide 8 partidos y ordena por nombre", () => {
        const p = (playerId: string, playerName: string, games: number) => ({ playerId, playerName, games, goals: 1, assists: 0, ratingSum: games * 7.5, motm: 0 })
        const list = monthCandidates([{ clubId: 1, clubName: "City", players: [p("1", "zeta", 3), p("2", "Ábaco", 8), p("3", "corto", 7)] }, { clubId: 2, clubName: "United", players: [p("1", "Zeta_U", 6)] }, { clubId: 3, clubName: "Viejo" }])
        expect(list.map((x) => [x.playerId, x.playerName, x.games, x.goals, x.rating, x.clubs[0]!.name])).toEqual([["2", "Ábaco", 8, 1, 7.5, "City"], ["1", "Zeta_U", 9, 2, 7.5, "United"]])
    })
    it("no vale votarse, votar sin jugador ni a quien no es candidato, y el empate va por MVP y nota", () => {
        const playerOf = new Map([["u1", "a"], ["u2", "b"], ["u3", "c"], ["u4", "d"]])
        const votes = (o: Record<string, string>) => Object.entries(o).map(([userId, candidateId]) => ({ userId, candidateId }))
        const run = (list: MonthCandidate[], o: Record<string, string>) => { const { winner, voters } = countMonthVotes(list, votes(o), playerOf); return [winner?.playerId, winner?.votes, voters] }
        expect(run([c("a"), c("b")], { u1: "a", u2: "a", u3: "b", nadie: "b", u4: "otro" })).toEqual(["a", 1, 2])
        expect(run([c("a"), c("b", { motm: 1 })], { u2: "a", u3: "b" })).toEqual(["b", 1, 2])
        expect(run([c("a", { rating: 7.2 }), c("b")], { u2: "a", u3: "b" })).toEqual(["a", 1, 2])
        expect(run([c("a"), c("b")], {})).toEqual([undefined, undefined, 0])
    })
})

it("el nombre corto del club, también como lo da EA", () => {
    expect(["Casemuro City", "CASEMURO UNITED", "Otro FC"].map(clubShortName)).toEqual(["City", "United", "Otro FC"])
})

describe("premio", () => {
    const award = (period: string, playerId: string | null, closedAt: string | null = "2027-01-05T23:01:00Z") => ({ period, closedAt, winner: playerId ? { ...c(playerId), votes: 3 } : null })
    it("cada mes ganado es un título; solo el último cerrado lleva el marco", () => {
        const goals = { key: "goals:month:1", period: "2027-01", live: true } as HeldTitle
        const held = addMonthAwards(new Map([["a", [goals]]]), [award("2026-11", "a"), award("2026-12", "b"), award("2027-01", "a", null)])
        expect(held.get("a")!.map((t) => [t.key, t.current])).toEqual([["goals:month:1", undefined], ["vote:2026-11", undefined]])
        expect(held.get("b")![0]).toMatchObject({ name: "Jugador del mes de diciembre", rarity: "legendary", current: true })
        const wear = (id: string) => lookOf(0, shownStyle({ frame: "monthPlayer", background: null, title: "vote:2026-11" }, null, held.get(id)))
        expect(wear("a")).toMatchObject({ frame: "bronze", title: { name: monthAwardName("2026-11") } })
        expect(wear("b")).toMatchObject({ frame: "monthPlayer", title: null })
        // El último mes, sin ganador: no lo lleva nadie
        expect(addMonthAwards(new Map(), [award("2026-11", "a"), award("2026-12", null)]).get("a")![0]!.current).toBeUndefined()
        expect([isRaceTitle("vote:2026-12"), isRaceTitle("vote:month:1"), isUnlocked({ monthAward: true }, 9999, new Set(), true), isUnlocked({ monthAward: true }, 0, new Set(), false, held.get("b"))]).toEqual([true, false, false, true])
        expect(unlockLabel({ monthAward: true })).toMatch(/jugador del mes/)
    })
    it("los avisos llevan a votar y al marco", () => {
        const view = (event: "voteOpen" | "voteWon", votes?: number) => notificationView({ id: "1", club: "community", group: null, createdAt: "2027-01-01T09:00:00Z", readAt: null, kind: "account", data: { event, playerId: "1", playerName: "", month: "2026-12", votes } } as INotification,
            { clubName: "", clubWeb: "", accounts: "https://acc", when: false })
        expect(view("voteOpen")).toMatchObject({ title: "Vota al Jugador del mes de diciembre", sub: "Hasta el 5 de enero, incluido", href: "https://acc/votar" })
        expect(view("voteWon", 1)).toMatchObject({ title: "¡Eres el Jugador del mes de diciembre!", sub: "Con 1 voto. Ponte su marco y su título", href: "https://acc/perfil#marco" })
    })
})
