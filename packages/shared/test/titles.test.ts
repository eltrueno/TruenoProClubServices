import { describe, expect, it } from "vitest"
import {
    NO_STYLE, SEASON, clubShortName, cleanStyle, heldTitles, isClosed, isLiveTitle, isRaceTitle, isUnlocked, lookOf, periodName, racesIn, raceGames, raceTitleName, raceValue, shownStyle, unlockLabel,
    titlePeriods, titlePodium, titleRankingPath, titleRows, type IClubTitlePeriod, type TitleSource
} from "../src/index.js"

const at = (iso: string) => Date.parse(iso) / 1000
const NOW = new Date("2026-12-15T12:00:00Z")
const p = (playerId: string, goals = 0, o = {}) => ({ playerId, playerName: playerId, secondsPlayed: 5400, position: "forward", goals, ...o })
/** Un partido al día desde el `from` */
const days = (from: string, list: TitleSource["players"][]): TitleSource[] => list.map((players, i) => ({ timestamp: at(`${from}T18:00:00Z`) + i * 86_400, players }))
const periodOf = (matches: TitleSource[], period: string) => titlePeriods(matches).find((x) => x.period === period)!

describe("títulos en juego", () => {
    it("hay que jugar el mínimo, y el empate se lo queda quien ya lo tenía", () => {
        const four = days("2026-12-01", [[p("a", 2), p("b")], [p("a"), p("b", 1)], [p("a"), p("b")], [p("a"), p("b")]])
        expect(periodOf(four, "2026-12").races.goals.holder).toBeNull()
        // La tabla sí enseña a quien aún no llega
        expect(periodOf(four, "2026-12").races.goals.table.map((r) => [r.playerId, r.value, r.gamesPlayed])).toEqual([["a", 2, 4], ["b", 1, 4]])

        const five = [...four, ...days("2026-12-05", [[p("a"), p("b")]])]
        expect(periodOf(five, "2026-12").races.goals.holder).toMatchObject({ playerId: "a", value: 2, since: "2026-12-05T18:00:00.000Z" })

        const tie = [...five, ...days("2026-12-06", [[p("b", 1), p("a")]])]
        expect(periodOf(tie, "2026-12").races.goals.holder!.playerId).toBe("a")
        expect(periodOf(tie, "2026-12").races.goals.table[0]!.playerId).toBe("a")
        // Da igual en qué orden lleguen
        expect(titlePeriods([...tie].reverse())).toEqual(titlePeriods(tie))

        const passed = [...tie, ...days("2026-12-07", [[p("b", 1)]])]
        expect(periodOf(passed, "2026-12").races.goals.holder).toMatchObject({ playerId: "b", value: 3, since: "2026-12-07T18:00:00.000Z" })
    })

    it("los minutos mínimos, el mes en hora local y la temporada aparte", () => {
        const games = days("2026-11-01", Array.from({ length: 5 }, () => [p("a", 1), p("corto", 9, { secondsPlayed: 600 })]))
        const late = { timestamp: at("2026-11-30T23:30:00Z"), players: [p("a", 4)] } // en Madrid ya es diciembre
        const all = titlePeriods([...games, late])
        expect(all.map((x) => [x.period, x.games])).toEqual([[SEASON.key, 6], ["2026-12", 1], ["2026-11", 5]])
        expect(periodOf([...games, late], "2026-11").races.goals.table).toHaveLength(1)
        expect(periodOf([...games, late], "2026-11").races.goals.holder!.value).toBe(5)
        // 6 partidos no dan para la temporada (20), y nadie sin sumar nada se lleva un título
        expect(all[0]!.races.goals.holder).toBeNull()
        expect(periodOf(games, "2026-11").races.assists).toEqual({ holder: null, table: [] })
    })

    it("cada carrera mira lo suyo", () => {
        const games = days("2026-12-01", Array.from({ length: 5 }, () => [p("d", 0, { position: "defender", cleanSheet: true, assists: 2, rating: 7.4 }), p("k", 0, { position: "goalkeeper", cleanSheet: true }), p("m", 1, { manOfTheMatch: true, rating: 9, passesSuccess: 90 }), p("c", 0, { position: "midfielder", passesSuccess: 20 })]))
        const { goals, assists, passes, defending, cleanSheets, keeping, motm } = periodOf(games, "2026-12").races
        expect([goals, assists, passes, defending, cleanSheets, keeping, motm].map((r) => [r.holder!.playerId, r.holder!.value]))
            .toEqual([["m", 5], ["d", 10], ["c", 100], ["d", 7.4], ["d", 5], ["k", 5], ["m", 5]])
        // El delantero da más pases y saca mejor nota, pero no cuenta en los de otra posición
        expect([passes, defending].map((r) => r.table.map((x) => x.playerId))).toEqual([["c"], ["d"]])
    })

    it("los de una posición: solo los partidos jugados en ella, y la media se puede perder jugando mal", () => {
        const back = (id: string, rating: number) => p(id, 0, { position: "defender", rating })
        const games = days("2026-12-01", [...Array.from({ length: 5 }, () => [back("a", 8), back("b", 7.5), p("delantero", 0, { rating: 10 })]), [back("a", 8), back("b", 7.5), back("delantero", 10)]])
        expect(periodOf(games, "2026-12").races.defending).toMatchObject({ holder: { playerId: "a", value: 8, gamesPlayed: 6 }, table: [{ playerId: "a" }, { playerId: "b" }, { playerId: "delantero", value: 10, gamesPlayed: 1 }] })
        const bad = [...games, ...days("2026-12-07", [[back("a", 3)]])]
        expect(periodOf(bad, "2026-12").races.defending.holder).toMatchObject({ playerId: "b", value: 7.5 })
        // En la temporada bastan 10 en la posición; en los demás, 20
        const ten = periodOf(days("2026-12-01", Array.from({ length: 10 }, () => [back("a", 7), p("g", 1)])), SEASON.key).races
        expect([ten.defending.holder?.playerId, ten.goals.holder]).toEqual(["a", null])
        expect([raceValue("defending", 8.3), raceValue("cleanSheets", 1), raceGames("keeping", 1), raceGames("goals", 5)]).toEqual(["8,30 de media", "1 portería a cero", "1 partido de portero", "5 partidos"])
    })

    it("El más buscado, solo de la temporada", () => {
        const games = days("2026-11-10", Array.from({ length: 22 }, (_, i) => [p("a", 0, { redCards: i < 3 ? 1 : 0 }), p("b", 1, { redCards: i < 2 ? 1 : 0 })]))
        expect(periodOf(games, SEASON.key).races.redCards).toMatchObject({ holder: { playerId: "a", value: 3 }, table: [{ playerId: "a" }, { playerId: "b" }] })
        expect(periodOf(games, "2026-11").races.redCards).toEqual({ holder: null, table: [] })
        expect([racesIn(SEASON.key).length - racesIn("2026-11").length, racesIn("2026-11").some((r) => r.key === "redCards")]).toEqual([1, false])
        expect([raceTitleName("redCards", SEASON.key, "Casemuro City"), raceValue("redCards", 1), titleRankingPath("2026-12", "redCards")]).toEqual(["El más buscado del City", "1 roja", "/ranking?ver=temporada&titulo=mas-buscado"])
    })

    it("nombres, claves y enlaces", () => {
        expect(clubShortName("Casemuro City")).toBe("City")
        expect(raceTitleName("goals", SEASON.key, "Casemuro City")).toBe("Pichichi del City")
        expect(raceTitleName("motm", "2026-12", "Casemuro United")).toBe("MVP de diciembre · United")
        expect(raceTitleName("cleanSheets", "2026-11", "Casemuro City")).toBe("Muro de noviembre · City")
        expect(periodName("2026-11")).toBe("noviembre 2026")
        expect([isClosed("2026-11", NOW), isClosed("2026-12", NOW), isClosed(SEASON.key, NOW)]).toEqual([true, false, false])
        expect([isRaceTitle("goals:month:1"), isRaceTitle("goals:2026-11:1"), isRaceTitle("goals:month"), isRaceTitle("sub")]).toEqual([true, true, false, false])
        expect([isLiveTitle("goals:season:1"), isLiveTitle("goals:2026-11:1"), isLiveTitle(null)]).toEqual([true, false, false])
        const now = { now: NOW }
        expect([titleRankingPath(), titleRankingPath("2026-12", null, now), titleRankingPath("2026-11", "motm", now), titleRankingPath(SEASON.key, "goals")])
            .toEqual(["/ranking", "/ranking", "/ranking?ver=2026-11&titulo=mvp", "/ranking?ver=temporada&titulo=pichichi"])
        // Para compartir, el mes va siempre: el enlace sigue enseñando lo mismo cuando acabe
        expect(titleRankingPath("2026-12", null, { ...now, fixed: true })).toBe("/ranking?ver=2026-12")
    })

    it("puestos y podio: quien no llega al mínimo no tiene puesto, y el empate con el primero es segundo", () => {
        const row = (playerId: string, value: number, gamesPlayed: number) => ({ playerId, playerName: playerId, value, gamesPlayed })
        const table = [row("corto", 9, 3), row("a", 7, 8), row("b", 7, 6), row("c", 7, 9), row("d", 2, 5), row("e", 2, 5)]
        const standing = { holder: { ...row("a", 7, 8), since: "" }, table }
        expect(titleRows(standing, "2026-12", "goals").map((r) => [r.playerId, r.rank, r.missing])).toEqual([["corto", null, 2], ["a", 1, 0], ["b", 2, 0], ["c", 2, 0], ["d", 4, 0], ["e", 4, 0]])
        expect(titlePodium(standing, "2026-12", "goals").map((r) => r.playerId)).toEqual(["a", "b", "c"])
        expect(titlePodium({ holder: null, table: [row("corto", 9, 3)] }, "2026-12", "goals")).toEqual([])
    })
})

describe("el título puesto", () => {
    const holder = (playerId: string) => ({ playerId, playerName: playerId, value: 9, gamesPlayed: 9, since: "2026-12-01T00:00:00.000Z" })
    const none = { holder: null, table: [] }
    const row = (clubId: number, period: string, goals: string): IClubTitlePeriod =>
        ({ clubId, clubName: clubId === 1 ? "Casemuro City" : "Casemuro United", period, games: 9, races: { goals: { holder: holder(goals), table: [] }, assists: none, passes: none, defending: none, cleanSheets: none, keeping: none, motm: none, redCards: none } })
    const held = heldTitles([row(1, "2026-11", "a"), row(1, "2026-12", "b"), row(1, SEASON.key, "b"), row(2, "2026-12", "a")], NOW)
    const wear = (playerId: string, title: string, prevTitle?: string | null) =>
        lookOf(0, shownStyle(cleanStyle({ title, prevTitle }), null, held.get(playerId)))?.title?.name ?? null

    it("sale mientras es suyo; si se lo quitan, el último mes que ganó o el de antes", () => {
        expect(held.get("b")!.map((t) => [t.key, t.live, t.rarity])).toEqual([["goals:season:1", true, "legendary"], ["goals:month:1", true, "epic"]])
        expect(wear("b", "goals:month:1")).toBe("Pichichi de diciembre · City")
        expect(wear("a", "goals:month:2")).toBe("Pichichi de diciembre · United")
        // Se lo han quitado, pero ganó noviembre en ese club
        expect(wear("a", "goals:month:1", "250match_achievement")).toBe("Pichichi de noviembre · City")
        expect(wear("a", "goals:season:1", "250match_achievement")).toBe("Pichichi de noviembre · City")
        // Nunca lo ha ganado ahí: el que llevaba antes, o ninguno
        expect(wear("b", "goals:month:2", "250match_achievement")).toBe("Eterno")
        expect(wear("b", "goals:month:2")).toBeNull()
        // El de otro no se lo puede poner nadie
        expect(wear("b", "goals:2026-11:1")).toBeNull()
        expect(wear("nadie", "goals:month:1", "sub")).toBeNull()
    })

    it("el fondo «Se busca», mientras vaya primero en rojas; si vuelve, sale solo", () => {
        const wantedBy = (playerId: string) => heldTitles([{ ...row(1, SEASON.key, "b"), races: { ...row(1, SEASON.key, "b").races, redCards: { holder: holder(playerId), table: [] } } }], NOW)
        const style = cleanStyle({ background: "wanted" })
        const seen = (first: string) => shownStyle(style, null, wantedBy(first).get("a")).background
        expect([seen("a"), seen("b"), seen("a")]).toEqual(["wanted", null, "wanted"])
        const can = (first: string) => isUnlocked({ race: "redCards" }, 9999, new Set(), true, wantedBy(first).get("a"))
        expect([can("a"), can("b")]).toEqual([true, false])
        // Llevar otro título no vale
        expect(isUnlocked({ race: "redCards" }, 0, new Set(), false, held.get("b"))).toBe(false)
        expect(unlockLabel({ race: "redCards" })).toBe("Para «El más buscado» de tu club (más tarjetas rojas en la temporada), mientras lo seas")
    })

    it("lo guardado", () => {
        expect(cleanStyle({ title: "goals:month:1", prevTitle: "viejo" })).toEqual({ ...NO_STYLE, title: "goals:month:1" })
        expect(cleanStyle({ title: "goles:month:1" }).title).toBeNull()
    })
})
