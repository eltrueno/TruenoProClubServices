import { describe, expect, it } from "vitest"
import {
    addTotms, buildTotm, dueTotms, isTotmPeriod, isUnlocked, lookOf, normalizeSettings, notifyPrefsOf, parseTotmSchedule, shownStyle, teaseTotm, withTotmSchedule, totmClosesAt, totmJokeText, totmMinGames, totmName, totmOpensAt, totmPeriod,
    type Derby, type DerbyPlayer, type HeldTitle
} from "../src/index.js"

const iso = (ms: number) => new Date(ms).toISOString()
describe("el mes del derbi", () => {
    it("se publica el último día a las 21:00 de Madrid, con el horario que toque", () => {
        expect(["2027-01", "2027-02", "2027-03", "2027-06", "2027-10", "2028-02"].map((p) => iso(totmClosesAt(p)))).toEqual([
            "2027-01-31T20:00:00.000Z", "2027-02-28T20:00:00.000Z", "2027-03-31T19:00:00.000Z", "2027-06-30T19:00:00.000Z", "2027-10-31T20:00:00.000Z", "2028-02-29T20:00:00.000Z",
        ])
        expect(iso(totmOpensAt("2027-01"))).toBe("2026-12-31T20:00:00.000Z")
    })
    it("lo de después de las 21:00 del último día es del mes siguiente", () => {
        const at = (s: string) => totmPeriod(new Date(s))
        expect([at("2027-01-31T20:59:59+01:00"), at("2027-01-31T21:00:00+01:00"), at("2027-02-01T00:00:00+01:00"), at("2026-12-31T22:00:00+01:00")]).toEqual(["2027-01", "2027-02", "2027-02", "2027-01"])
    })
    it("no hay ninguno anterior a enero de 2027", () => {
        expect(dueTotms(new Date("2027-01-31T20:59:00+01:00"))).toEqual([])
        expect(dueTotms(new Date("2027-03-01T10:00:00+01:00"))).toEqual(["2027-02", "2027-01"])
        expect(["2027-01", "2026-12", "2027-13", "fc27", 5].map(isTotmPeriod)).toEqual([true, false, false, false, false])
        expect(totmName("2027-01")).toBe("TOTM del derbi de enero")
    })
})

const p = (playerId: string, position: DerbyPlayer["position"], rating: number, o: Partial<DerbyPlayer> = {}): DerbyPlayer => ({
    playerId, playerName: playerId.toUpperCase(), position, rating, secondsPlayed: 5400, goals: 0, assists: 0, shots: 0, passesMade: 10, passesSuccess: 8,
    tacklesMade: 2, tacklesSuccess: 1, saves: 0, cleanSheet: false, goalsConceded: 1, manOfTheMatch: false, redCards: 0, ...o,
})
const derby = (i: number, city: DerbyPlayer[], united: DerbyPlayer[], [a, b] = [2, 1], o: Partial<Derby> = {}): Derby => ({
    matchId: i, timestamp: 1_800_000_000 + i * 3600, period: "2027-01", winner: a === b ? null : a! > b! ? 233 : 999,
    sides: [{ clubId: 233, name: "Casemuro City", goals: a!, players: city }, { clubId: 999, name: "Casemuro United", goals: b!, players: united }], ...o,
})
const four = (city: DerbyPlayer[], united: DerbyPlayer[] = [], score?: [number, number]) => [1, 2, 3, 4].map((i) => derby(i, city, united, score))

describe("el once", () => {
    it("mínimo: el 20 %, entre 2 y 5", () => expect([4, 9, 11, 16, 22, 60].map(totmMinGames)).toEqual([2, 2, 3, 4, 5, 5]))
    it("los mejores de cada puesto, mezclando los dos clubes, y nadie dos veces", () => {
        const city = [p("g1", "goalkeeper", 7), ...[9, 8, 7, 6].map((r, i) => p(`d${i}`, "defender", r)), p("f1", "forward", 8)]
        const united = [p("g2", "goalkeeper", 6), ...[9, 8.5, 8, 7.5, 7, 6.5].map((r, i) => p(`m${i}`, "midfielder", r)), p("f2", "forward", 7), p("f3", "forward", 6)]
        const t = buildTotm("2027-01", four(city, united))
        expect(t.eleven.map((x) => x.playerId)).toEqual(["g1", "d0", "d1", "d2", "m0", "m1", "m2", "m3", "m4", "f1", "f2"])
        expect(t).toMatchObject({ star: "d0", minGames: 2, draws: 0, score: [{ clubId: 233, wins: 4, goals: 8 }, { clubId: 999, wins: 0, goals: 4 }] })
        expect(t.matches.map((m) => m.matchId)).toEqual([4, 3, 2, 1])
        expect(t.eleven[0]).toMatchObject({ edge: 0.5, otherGames: 0, stats: { games: 4, wins: 4, rating: 7 }, clubs: [{ clubId: 233, games: 4 }] })
    })
    it("quien juega en dos puestos sale en el que más destaca, y el otro lo ocupa el siguiente", () => {
        const as = (pos: DerbyPlayer["position"], r: number) => [p("x", pos, r), p("m", "midfielder", 7), p("f", "forward", 7)]
        const t = buildTotm("2027-01", [derby(1, as("midfielder", 8), []), derby(2, as("midfielder", 8), []), derby(3, as("forward", 9), []), derby(4, as("forward", 9), [])])
        expect(t.eleven.map((e) => [e.playerId, e.position, e.stats.games, e.otherGames])).toEqual([["m", "midfielder", 4, 0], ["x", "forward", 2, 2], ["f", "forward", 4, 0]])
    })
    it("misma nota a un decimal: quien ha jugado más", () => {
        const more = p("z", "goalkeeper", 7.96), less = p("a", "goalkeeper", 8.04)
        expect(buildTotm("2027-01", [derby(1, [more], [less]), derby(2, [more], [less]), derby(3, [more], []), derby(4, [more], [])]).eleven[0]!.playerId).toBe("z")
    })
    it("ni los nulos, ni quien no llega a 15 minutos, ni un mes con menos de 4", () => {
        const g = p("g", "goalkeeper", 7), short = p("s", "goalkeeper", 10, { secondsPlayed: 600 })
        const list = four([g, short])
        expect(buildTotm("2027-01", list).eleven.map((e) => e.playerId)).toEqual(["g"])
        const few = buildTotm("2027-01", [...list.slice(1), { ...list[0]!, voidedIn: [999] }])
        expect([few.eleven, few.star, few.jokes, few.matches.length]).toEqual([[], null, [], 3])
    })
    it("empate y penaltis: gana quien diga `winner`", () => {
        const t = buildTotm("2027-01", [...four([p("g", "goalkeeper", 7)], [], [1, 1]).slice(1), derby(9, [], [], [1, 1], { winner: 999 })])
        expect([t.draws, t.score.map((s) => s.wins)]).toEqual([3, [0, 1]])
    })
})

describe("la cara B", () => {
    const city = [p("g1", "goalkeeper", 8), p("s", "forward", 6, { shots: 4 }), p("f1", "forward", 8, { shots: 4, goals: 2 }), p("f2", "forward", 7)]
    const united = [p("g2", "goalkeeper", 5, { goalsConceded: 3 }), p("l", "forward", 5)]
    it("uno por persona y a nadie del once", () => {
        const t = buildTotm("2027-01", four(city, united))
        expect(t.jokes.map((j) => [j.key, j.playerId, totmJokeText(j)])).toEqual([
            ["sieve", "g2", "3,0 goles por derbi"], ["popgun", "s", "16 tiros, ningún gol"], ["jinx", "l", "4 derrotas en 4 derbis"],
        ])
    })
    it("los ocultos no se la llevan", () => expect(buildTotm("2027-01", four(city, united), new Set(["g2", "l"])).jokes.map((j) => j.key)).toEqual(["popgun"]))
})

it("los títulos: el once y la estrella, y el marco solo con el último", () => {
    const row = (period: string, ids: string[], closedAt: string | null = `${period}-28T20:00:00Z`) => ({ period, star: ids[0] ?? null, closedAt, eleven: ids.map((playerId) => ({ playerId, stats: { rating: 8.1 } })) })
    const held = addTotms(new Map<string, HeldTitle[]>(), [row("2027-01", ["a", "b"]), row("2027-02", ["b"]), row("2027-03", []), row("2027-04", ["a"], null)])
    expect(held.get("a")!.map((t) => [t.key, t.name, t.rarity, t.current])).toEqual([["totmStar:2027-01", "Estrella del derbi de enero", "legendary", undefined], ["totm:2027-01", "En el once de enero", "epic", undefined]])
    expect(held.get("b")!.filter((t) => t.current).map((t) => t.key)).toEqual(["totmStar:2027-02", "totm:2027-02"])
    const style = { frame: "derbyEleven" as const, background: null, title: "totmStar:2027-01" }
    expect(shownStyle(style, null, held.get("a")!)).toEqual({ frame: null, background: null, title: "totmStar:2027-01", titleName: "Estrella del derbi de enero" })
    expect(shownStyle(style, null, held.get("b")!)).toEqual({ frame: "derbyEleven", background: null, title: null })
    expect([isUnlocked({ monthAward: true }, 0, new Set(), false, held.get("b")!), isUnlocked({ totm: true }, 0, new Set(), false, held.get("b")!)]).toEqual([false, true])
    expect(lookOf(0, { ...style, titleName: "Estrella del derbi de enero" }).title).toMatchObject({ rarity: "legendary" })
})

it("la cara B da su título de ese mes, sin marco", () => {
    const row = { period: "2027-01", star: "a", closedAt: new Date(0), eleven: [{ playerId: "a", stats: { rating: 8 } }], jokes: [{ key: "sieve" as const, playerId: "z", stats: { rating: 5 } }] }
    const held = addTotms(new Map<string, HeldTitle[]>(), [row]).get("z")!
    expect(held.map((t) => [t.key, t.name, t.rarity, t.current])).toEqual([["sieve:2027-01", "El colador de enero", "rare", undefined]])
    expect(shownStyle({ frame: "derbyEleven", background: null, title: "sieve:2027-01" }, null, held)).toEqual({ frame: null, background: null, title: "sieve:2027-01", titleName: "El colador de enero" })
    // Sin publicar, nada
    expect(addTotms(new Map<string, HeldTitle[]>(), [{ ...row, closedAt: null }]).size).toBe(0)
})

it("lo que ya estaba elegido para el de la semana vale para el del mes", () => {
    expect(notifyPrefsOf({ web: { totw: false }, push: { totw: false, totm: true } } as never)).toMatchObject({ web: { totm: false }, push: { totm: true } })
    expect(normalizeSettings({ bot: { totwBest: { enabled: false, channels: [] } } } as never).bot.totm.enabled).toBe(false)
})

describe("el adelanto del mes en juego", () => {
    const pick = (playerId: string, position: DerbyPlayer["position"]) => ({ playerId, position }) as any
    const totm = { matches: [{}], eleven: [pick("g", "goalkeeper"), pick("d1", "defender"), pick("d2", "defender"), pick("m1", "midfielder"), pick("f1", "forward"), pick("f2", "forward")], star: "g", jokes: [{}] } as any
    it("solo quien va primero en defensa, medio y ataque", () => {
        const t = teaseTotm(totm)
        expect([t.eleven.map((x) => x.playerId), t.secret, t.star, t.jokes, t.matches.length]).toEqual([["d1", "m1", "f1"], 3, null, [], 1])
    })
    it("a un oculto no lo destapa: sale el siguiente", () => {
        expect(teaseTotm(totm, new Set(["d1", "m1"])).eleven.map((x) => x.playerId)).toEqual(["d2", "f1"])
    })
})

describe("cuándo sale, desde el panel", () => {
    const now = new Date("2027-02-10T12:00:00+01:00"), iso = (ms: number) => new Date(ms).toISOString()
    it("vale desde el mes en juego y los de antes no se mueven", () => {
        const s = withTotmSchedule({ day: 1, hour: 18, minute: 30 }, [], now)!
        expect(s).toEqual([{ from: "2027-02", day: 1, hour: 18, minute: 30 }])
        expect([iso(totmOpensAt("2027-02", s)), iso(totmClosesAt("2027-02", s)), iso(totmClosesAt("2027-03", s))]).toEqual(["2027-01-31T20:00:00.000Z", "2027-03-01T17:30:00.000Z", "2027-04-01T16:30:00.000Z"])
        // El día 1 hasta la hora sigue siendo febrero
        expect([totmPeriod(new Date("2027-03-01T18:29:00+01:00"), s), totmPeriod(new Date("2027-03-01T18:30:00+01:00"), s)]).toEqual(["2027-02", "2027-03"])
        expect(dueTotms(new Date("2027-03-01T18:31:00+01:00"), s)).toEqual(["2027-02", "2027-01"])
        // Otro cambio el mismo mes sustituye al anterior
        expect(withTotmSchedule({ day: -2, hour: 9, minute: 5 }, s, now)).toEqual([{ from: "2027-02", day: -2, hour: 9, minute: 5 }])
        // Al mes siguiente se suma, y febrero conserva el suyo
        const later = withTotmSchedule({ day: 0, hour: 22, minute: 0 }, s, new Date("2027-03-10T12:00:00+01:00"))!
        expect([later.length, iso(totmClosesAt("2027-02", later)), iso(totmClosesAt("2027-03", later))]).toEqual([2, "2027-03-01T17:30:00.000Z", "2027-03-31T20:00:00.000Z"])
    })
    it("no a una hora que ya ha pasado o está al caer, ni con datos raros", () => {
        const last = new Date("2027-02-28T17:55:00+01:00")
        expect([withTotmSchedule({ day: 0, hour: 17, minute: 0 }, [], last), withTotmSchedule({ day: 0, hour: 18, minute: 0 }, [], last)]).toEqual([null, null])
        expect(withTotmSchedule({ day: 0, hour: 18, minute: 5 }, [], last)).not.toBeNull()
        expect([{ day: 4, hour: 1, minute: 1 }, { day: 0, hour: 24, minute: 0 }, { day: 0, hour: "21", minute: 0 }, { hour: 1 }, null].map(parseTotmSchedule)).toEqual([null, null, null, null, null])
        // La hora que se salta al adelantar el reloj (28 de marzo) no rompe nada
        expect(iso(totmClosesAt("2027-03", [{ from: "2027-03", day: -3, hour: 2, minute: 30 }]))).toBe("2027-03-28T01:30:00.000Z")
    })
})
