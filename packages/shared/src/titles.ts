import { localDay } from "./achievementMetrics.js"
import { countsForPlayerStats } from "./helpers.js"
import { addMonthMatch, emptyMonthDetail, type MonthPlayerDetail } from "./monthStats.js"
import type { AchievementRarity, MatchResult } from "./constants.js"

/**
 * Títulos en juego de cada club (Pichichi, Mariscal, Zamora…, ver TITLE_RACES), del mes y de la temporada. Los lleva quien va
 * primero y se pueden perder; al acabar el mes, quien lo tenía se lo queda para siempre con su mes.
 *
 * El worker de cada club los calcula repasando sus partidos por orden (`titlePeriods`) y los deja en la base
 * compartida (`club_titles`), de donde salen el ranking de cada web y el título que se puede poner el jugador.
 */
interface TitleRace {
    key: string
    /** en los enlaces */
    slug: string
    name: string
    what: string
    stat: "goals" | "assists" | "passesSuccess" | "rating" | "cleanSheet" | "manOfTheMatch" | "redCards"
    one: string
    many: string
    /** solo cuentan los partidos jugados en esa posición: en total, entradas y pases los ganan los delanteros */
    position?: "goalkeeper" | "defender" | "midfielder"
    /** «de defensa»: cómo se dicen esos partidos */
    as?: string
    /** la media por partido, con dos decimales, y no la suma */
    average?: boolean
    /** solo la de la temporada: por meses, sería demasiado fácil forzarla */
    seasonOnly?: boolean
}
export const TITLE_RACES = [
    { key: "goals", slug: "pichichi", name: "Pichichi", what: "Más goles", stat: "goals", one: "gol", many: "goles" },
    { key: "assists", slug: "asistente", name: "Asistente", what: "Más asistencias", stat: "assists", one: "asistencia", many: "asistencias" },
    { key: "passes", slug: "cerebro", name: "Cerebro", what: "Más pases buenos de medio", stat: "passesSuccess", one: "pase bueno", many: "pases buenos", position: "midfielder", as: "de medio" },
    { key: "defending", slug: "mariscal", name: "Mariscal", what: "Mejor nota media de defensa", stat: "rating", one: "de media", many: "de media", position: "defender", as: "de defensa", average: true },
    { key: "cleanSheets", slug: "muro", name: "Muro", what: "Más porterías a cero de defensa", stat: "cleanSheet", one: "portería a cero", many: "porterías a cero", position: "defender", as: "de defensa" },
    { key: "keeping", slug: "zamora", name: "Zamora", what: "Más porterías a cero de portero", stat: "cleanSheet", one: "portería a cero", many: "porterías a cero", position: "goalkeeper", as: "de portero" },
    { key: "motm", slug: "mvp", name: "MVP", what: "Más veces mejor del partido", stat: "manOfTheMatch", one: "vez mejor del partido", many: "veces mejor del partido" },
    { key: "redCards", slug: "mas-buscado", name: "El más buscado", what: "Más tarjetas rojas", stat: "redCards", one: "roja", many: "rojas", seasonOnly: true },
] as const satisfies readonly TitleRace[]
export type TitleRaceKey = (typeof TITLE_RACES)[number]["key"]
export const titleRace = (key: TitleRaceKey): TitleRace & { key: TitleRaceKey } => TITLE_RACES.find((r) => r.key === key)!
/** Las que se disputan en un periodo (SEASON.key o un mes) */
export const racesIn = (period: string) => TITLE_RACES.filter(({ key }) => period === SEASON.key || !titleRace(key).seasonOnly)
/** Por como va en los enlaces (`?titulo=pichichi`) */
export const raceBySlug = (slug: unknown) => TITLE_RACES.find((r) => r.slug === slug) ?? null
/** El número solo: «17», «8,30» */
export const raceNumber = (key: TitleRaceKey, n: number) => (titleRace(key).average ? n.toFixed(2).replace(".", ",") : String(n))
/** De qué es: «goles», «portería a cero», «de media» */
export const raceUnit = (key: TitleRaceKey, n: number) => (n === 1 ? titleRace(key).one : titleRace(key).many)
/** «17 goles», «1 portería a cero», «8,30 de media» */
export const raceValue = (key: TitleRaceKey, n: number) => `${raceNumber(key, n)} ${raceUnit(key, n)}`
/** «5 partidos», «1 partido de defensa» */
export const raceGames = (key: TitleRaceKey, n: number) => [n, n === 1 ? "partido" : "partidos", titleRace(key).as].filter(Boolean).join(" ")

/** La temporada es el juego entero: con cada FC se empieza con una base nueva */
export const SEASON = { key: "fc27", name: "FC 27" } as const
/** Partidos que hay que jugar para optar, para que no gane quien tuvo una buena tarde */
export const TITLE_MIN_GAMES = { month: 5, season: 20, seasonPosition: 10 } as const
/** En los de una posición, los partidos son los jugados en ella */
export const minGamesOf = (period: string, race: TitleRaceKey) =>
    period !== SEASON.key ? TITLE_MIN_GAMES.month : titleRace(race).position ? TITLE_MIN_GAMES.seasonPosition : TITLE_MIN_GAMES.season

/** El mes de un momento, YYYY-MM, en hora local del club */
export const monthOf = (at: Date | number) => localDay(Number(at) / 1000).key.slice(0, 7)
export const isMonth = (period: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(period)
/** Un mes que ya ha pasado: sus títulos ya no cambian de manos */
export const isClosed = (period: string, now: Date | number = Date.now()) => isMonth(period) && period < monthOf(now)

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
/** «diciembre 2026»; la temporada, por su nombre */
export function periodName(period: string): string {
    if (!isMonth(period)) return SEASON.name
    return `${MONTHS[Number(period.slice(5)) - 1]} ${period.slice(0, 4)}`
}

export interface TitleRow {
    playerId: string
    /** el último nombre con el que ha jugado */
    playerName: string
    value: number
    /** en los de una posición, los jugados en ella */
    gamesPlayed: number
}
export interface TitleHolder extends TitleRow {
    /** ISO: el partido con el que se lo llevó */
    since: string
}
export interface TitleStanding {
    /** null: nadie con los partidos mínimos ha sumado nada */
    holder: TitleHolder | null
    /** de más a menos, con quien lo tiene por delante en los empates. Incluye a quien no llega al mínimo de partidos (en las medias, al final) */
    table: TitleRow[]
}
export interface ITitlePeriod {
    /** YYYY-MM o SEASON.key */
    period: string
    /** partidos del club que cuentan */
    games: number
    races: Record<TitleRaceKey, TitleStanding>
}
/** Lo que hizo un jugador en un mes en un club, para la votación del jugador del mes (monthAward.ts) */
export interface MonthPlayer {
    playerId: string
    playerName: string
    games: number
    goals: number
    assists: number
    ratingSum: number
    motm: number
    /** por puesto y con todo lo demás (monthStats.ts). Falta hasta que el worker recalcula */
    detail?: MonthPlayerDetail
}
/** Lo que calcula el worker: en los meses, además, lo de todos los que jugaron */
export interface TitlePeriodData extends ITitlePeriod { players?: MonthPlayer[] }
/** Lo que hay en la base: un periodo de un club */
export interface IClubTitlePeriod extends TitlePeriodData {
    /** id de EA */
    clubId: number
    clubName: string
}

/** Como mucho, en cada tabla */
export const TITLE_TABLE_SIZE = 30

const racesOf = <T>(make: (key: TitleRaceKey) => T) => Object.fromEntries(TITLE_RACES.map((r) => [r.key, make(r.key)])) as Record<TitleRaceKey, T>
export const emptyTitlePeriod = (period: string): ITitlePeriod => ({ period, games: 0, races: racesOf(() => ({ holder: null, table: [] })) })

/** Un partido que cuenta (no nulo), con los nuestros */
export interface TitleSource {
    /** segundos */
    timestamp: number
    /** para el mejor partido del mes de cada uno */
    matchId?: number
    rival?: string
    result?: MatchResult
    /** los nuestros y los suyos */
    score?: [number, number]
    players: {
        playerId: string
        playerName: string
        position?: string | null
        secondsPlayed?: number | null
        goals?: number | null
        assists?: number | null
        cleanSheet?: boolean | null
        manOfTheMatch?: boolean | null
        rating?: number | null
        passesSuccess?: number | null
        redCards?: number | null
        shots?: number | null
        passesMade?: number | null
        tacklesMade?: number | null
        tacklesSuccess?: number | null
        goalsConceded?: number | null
        saves?: number | null
    }[]
}

/**
 * Cómo van (o cómo acabaron) la temporada y cada mes, del más nuevo al más viejo. Repasa los partidos por
 * orden porque el empate se lo queda quien ya lo tenía: para quitarlo hay que pasarle.
 */
export function titlePeriods(matches: readonly TitleSource[]): TitlePeriodData[] {
    interface Sum { playerId: string; playerName: string; month: MonthPlayer & { detail: MonthPlayerDetail }; games: Record<TitleRaceKey, number>; sums: Record<TitleRaceKey, number> }
    interface State { games: number; players: Map<string, Sum>; holders: Record<TitleRaceKey, { playerId: string; since: string } | null> }
    const states = new Map<string, State>()
    const valueOf = (p: Sum, key: TitleRaceKey) => (titleRace(key).average ? Math.round((p.sums[key] / Math.max(p.games[key], 1)) * 100) / 100 : p.sums[key])

    for (const match of [...matches].sort((a, b) => a.timestamp - b.timestamp)) {
        const since = new Date(match.timestamp * 1000).toISOString()
        for (const period of [SEASON.key, monthOf(match.timestamp * 1000)]) {
            const state = states.get(period) ?? { games: 0, players: new Map<string, Sum>(), holders: racesOf(() => null) }
            states.set(period, state)
            state.games += 1
            for (const p of match.players) {
                if (!p.playerId || !countsForPlayerStats(p)) continue
                const sum = state.players.get(p.playerId) ?? { playerId: p.playerId, playerName: p.playerName, month: { playerId: p.playerId, playerName: p.playerName, games: 0, goals: 0, assists: 0, ratingSum: 0, motm: 0, detail: emptyMonthDetail() }, games: racesOf(() => 0), sums: racesOf(() => 0) }
                state.players.set(p.playerId, sum)
                sum.playerName = sum.month.playerName = p.playerName
                sum.month.games += 1
                sum.month.goals += Number(p.goals) || 0
                sum.month.assists += Number(p.assists) || 0
                sum.month.ratingSum += Number(p.rating) || 0
                sum.month.motm += p.manOfTheMatch ? 1 : 0
                if (period !== SEASON.key) addMonthMatch(sum.month.detail, match, p)
                for (const { key } of TITLE_RACES) {
                    const { stat, position } = titleRace(key)
                    if (position && p.position !== position) continue
                    sum.games[key] += 1
                    sum.sums[key] += Number(p[stat]) || 0
                }
            }
            for (const { key } of racesIn(period)) {
                const holder = state.holders[key]
                const able = [...state.players.values()].filter((p) => p.games[key] >= minGamesOf(period, key))
                // A igualdad entre los que se lo quitan a la vez, el que ha jugado menos
                const best = able.reduce<Sum | null>((top, p) => {
                    if (!top) return p
                    const more = valueOf(p, key) - valueOf(top, key)
                    return more > 0 || (more === 0 && p.games[key] < top.games[key]) ? p : top
                }, null)
                const toBeat = holder ? valueOf(state.players.get(holder.playerId)!, key) : 0
                if (best && valueOf(best, key) > toBeat && best.playerId !== holder?.playerId) state.holders[key] = { playerId: best.playerId, since }
            }
        }
    }

    const order = (period: string) => (period === SEASON.key ? "9999" : period)
    return [...states].sort(([a], [b]) => order(b).localeCompare(order(a))).map(([period, state]) => ({
        period, games: state.games, ...(period === SEASON.key ? {} : { players: [...state.players.values()].map((p) => p.month) }),
        races: racesOf((key) => {
            if (period !== SEASON.key && titleRace(key).seasonOnly) return { holder: null, table: [] }
            const holder = state.holders[key]
            const row = (p: Sum): TitleRow => ({ playerId: p.playerId, playerName: p.playerName, value: valueOf(p, key), gamesPlayed: p.games[key] })
            // En una media, quien ha jugado un partido y bordado saldría primero sin poder optar: van al final
            const late = (r: TitleRow) => Number(!!titleRace(key).average && r.gamesPlayed < minGamesOf(period, key))
            const table = [...state.players.values()].map(row).filter((r) => r.value > 0)
                .sort((a, b) => late(a) - late(b) || b.value - a.value || Number(b.playerId === holder?.playerId) - Number(a.playerId === holder?.playerId) || a.gamesPlayed - b.gamesPlayed || a.playerName.localeCompare(b.playerName, "es"))
                .slice(0, TITLE_TABLE_SIZE)
            return { holder: holder && { ...row(state.players.get(holder.playerId)!), since: holder.since }, table }
        }),
    }))
}

export interface TitleRankRow extends TitleRow {
    /** su puesto entre los que optan; null si aún no llega al mínimo de partidos */
    rank: number | null
    /** partidos que le faltan para optar */
    missing: number
}
/** La tabla con el puesto de cada uno. Empatado con quien lo lleva se va segundo: para quitárselo hay que pasarle */
export function titleRows({ holder, table }: TitleStanding, period: string, race: TitleRaceKey): TitleRankRow[] {
    const min = minGamesOf(period, race)
    const able = table.filter((r) => r.gamesPlayed >= min)
    return table.map((r) => ({
        ...r, missing: Math.max(0, min - r.gamesPlayed),
        rank: r.gamesPlayed < min ? null : r.playerId === holder?.playerId ? 1 : Math.max(holder ? 2 : 1, able.filter((x) => x.value > r.value).length + 1),
    }))
}
/** El podio: los tres primeros de los que optan */
export const titlePodium = (standing: TitleStanding, period: string, race: TitleRaceKey) => titleRows(standing, period, race).filter((r) => r.rank !== null).slice(0, 3)

/**
 * El ranking de títulos en la web del club: `ver` es la temporada, un mes (YYYY-MM) o, sin nada, el de ahora, y
 * `titulo`, uno solo. `fixed`: con el mes puesto aunque sea el de ahora, para que un enlace compartido no cambie al
 * acabar el mes.
 */
export function titleRankingPath(period?: string | null, race?: TitleRaceKey | null, { now = Date.now(), fixed = false }: { now?: Date | number; fixed?: boolean } = {}): string {
    const query = new URLSearchParams()
    if (period === SEASON.key || (race && titleRace(race).seasonOnly)) query.set("ver", "temporada")
    else if (period && (fixed || isClosed(period, now))) query.set("ver", period)
    if (race) query.set("titulo", titleRace(race).slug)
    return `/ranking${query.size ? `?${query}` : ""}`
}

// ── El título que se lleva puesto ──

/** El nombre corto de un club de la comunidad: «Casemuro City» → «City» */
export const clubShortName = (name: string) => {
    const short = name.replace(/^Casemuro\s+/i, "")
    return short === short.toUpperCase() ? short.charAt(0) + short.slice(1).toLowerCase() : short
}
/** El mismo club, venga su nombre de EA («CASEMURO CITY») o de la web */
export const sameClub = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/**
 * Clave de un título: `<carrera>:<month|season|YYYY-MM>:<club>`. Los de `month` y `season` son los que están en
 * juego (cambian de manos); los que llevan un mes, ya ganados.
 */
const TITLE_KEY = new RegExp(`^(${TITLE_RACES.map((r) => r.key).join("|")}):(month|season|\\d{4}-\\d{2}):(\\d+)$`)
export const raceTitleKey = (race: TitleRaceKey, period: string, clubId: number, now: Date | number = Date.now()) =>
    `${race}:${period === SEASON.key ? "season" : isClosed(period, now) ? period : "month"}:${clubId}`
/** «Jugador del mes», que se vota (monthAward.ts): su título es `vote:<YYYY-MM>`, de un mes y de ningún club */
export const MONTH_AWARD = { key: "vote", slug: "jugador-del-mes", name: "Jugador del mes" } as const
/**
 * Lo que se gana en el TOTM del derbi (totm.ts), con su mes: `totm:<YYYY-MM>` por salir en el once, `totmStar:…` por
 * ser la estrella y los tres de la cara B
 */
export const TOTM_TITLE = { totm: "En el once", totmStar: "Estrella del derbi", sieve: "El colador", popgun: "Escopeta de feria", jinx: "El gafe" } as const
export type TotmTitleKey = keyof typeof TOTM_TITLE
export const isTotmTitle = (race: string): race is TotmTitleKey => Object.hasOwn(TOTM_TITLE, race)
const AWARD_KEY = new RegExp(`^(${[MONTH_AWARD.key, ...Object.keys(TOTM_TITLE)].join("|")}):\\d{4}-\\d{2}$`)
const AWARD_RARITY: Record<string, AchievementRarity> = { [MONTH_AWARD.key]: "legendary", totmStar: "legendary", totm: "epic" }
/** Uno de los que se ganan compitiendo o por votación, y no con un logro */
export const isRaceTitle = (key: unknown): key is string => typeof key === "string" && (TITLE_KEY.test(key) || AWARD_KEY.test(key))
/** En juego: se puede perder */
export const isLiveTitle = (key: unknown): boolean => isRaceTitle(key) && /:(month|season):/.test(key)
export const raceTitleRarity = (key: string): AchievementRarity =>
    key.includes(":season:") ? "legendary" : AWARD_KEY.test(key) ? AWARD_RARITY[key.split(":")[0]!] ?? "rare" : "epic"

/** «Pichichi de diciembre · City», en juego o ya ganado. El de la temporada: «Pichichi del City» */
export function raceTitleName(race: TitleRaceKey, period: string, clubName: string): string {
    const { name } = titleRace(race)
    const club = clubShortName(clubName)
    if (period === SEASON.key) return `${name} del ${club}`
    // Sin el año: en un mismo FC los meses no se repiten
    return `${name} de ${periodName(period).split(" ")[0]} · ${club}`
}

export interface HeldTitle {
    key: string
    name: string
    rarity: AchievementRarity
    /** `vote`: jugador del mes; los de `TOTM_TITLE`: el once del mes del derbi, su estrella y la cara B */
    race: TitleRaceKey | typeof MONTH_AWARD.key | TotmTitleKey
    period: string
    /** en juego; si no, ganado para siempre */
    live: boolean
    /** null en el jugador del mes y en los del derbi, que son de todos los clubes */
    clubId: number | null
    /** los goles, asistencias…, los votos o, en los del derbi, la nota media */
    value: number
    since: string
    /** el jugador del mes o el once del derbi vigente: mientras lo sea, puede llevar su marco */
    current?: boolean
}
const heldPeriod = (t: HeldTitle) => (t.period === SEASON.key ? "9999" : t.period)
/** Primero el de la temporada y luego por mes, del último al primero */
export const heldOrder = (a: HeldTitle, b: HeldTitle) => heldPeriod(b).localeCompare(heldPeriod(a))

/** Los títulos que tiene cada jugador ahora, de todos los clubes: primero los que están en juego y luego los ganados, del último al primero */
export function heldTitles(periods: readonly Pick<IClubTitlePeriod, "clubId" | "clubName" | "period" | "races">[], now: Date | number = Date.now()): Map<string, HeldTitle[]> {
    const held = new Map<string, HeldTitle[]>()
    for (const { clubId, clubName, period, races } of periods) {
        for (const { key: race } of TITLE_RACES) {
            const holder = races?.[race]?.holder
            if (!holder) continue
            const key = raceTitleKey(race, period, clubId, now)
            const title: HeldTitle = { key, name: raceTitleName(race, period, clubName), rarity: raceTitleRarity(key), race, period, live: isLiveTitle(key), clubId, value: holder.value, since: holder.since }
            held.set(holder.playerId, [...(held.get(holder.playerId) ?? []), title])
        }
    }
    for (const list of held.values()) list.sort(heldOrder)
    return held
}

/** El que se enseña con esa clave: si estaba en juego y ya no es suyo, el último mes que lo ganó. null: ninguno */
export function shownRaceTitle(key: string, held: readonly HeldTitle[]): HeldTitle | null {
    const now = held.find((t) => t.key === key)
    if (now || !isLiveTitle(key)) return now ?? null
    const [race, , clubId] = key.split(":")
    return held.find((t) => !t.live && t.race === race && t.clubId === Number(clubId)) ?? null
}

/** `GET /titles`: cómo va el mes y la temporada, y quién ganó cada mes ya acabado (del último al primero) */
export interface IClubTitles {
    month: ITitlePeriod
    season: ITitlePeriod
    winners: { period: string; holders: Record<TitleRaceKey, TitleHolder | null> }[]
}
