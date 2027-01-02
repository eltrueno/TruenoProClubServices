import { PLAYER_POSITIONS, type MatchResult, type PlayerPosition } from "./constants.js"
import type { MonthPlayer } from "./titles.js"

/**
 * Lo que hizo un jugador en un mes con detalle, para votar al jugador del mes: en total, en cada puesto y en cada
 * club. Lo suma el worker de cada club (`titlePeriods`) y lo junta el api (`monthDetails`). Puro: tiene tests.
 */
const SUMS = ["games", "wins", "ties", "losses", "minutes", "goals", "assists", "shots", "passesMade", "passesSuccess", "tacklesMade", "tacklesSuccess", "motm", "redCards", "cleanSheets", "goalsConceded", "saves"] as const

/** Las sumas de unos partidos. `cleanSheets` solo cuenta de portero y de defensa, como en EA */
export type MonthSums = Record<(typeof SUMS)[number], number> & { ratingSum: number }
/** Lo mismo con la nota media en vez de la suma */
export type IMonthStats = Record<(typeof SUMS)[number], number> & {
    rating: number
    /** de ellos, de portero, y lo que encajó en esos: las paradas solo se hacen ahí */
    keeperGames: number
    keeperConceded: number
    /** de ellos, de portero o de defensa: los que pueden acabar en portería a cero */
    backGames: number
}

/** El partido con mejor nota del mes. Empate: más goles y asistencias y, si no, el más reciente */
export interface MonthBestMatch {
    matchId: number
    /** segundos */
    timestamp: number
    rival: string
    result: MatchResult
    /** los nuestros y los suyos */
    score: [number, number]
    rating: number
    goals: number
    assists: number
    position: PlayerPosition | null
}
/** Lo que guarda el worker de cada jugador en un mes */
export interface MonthPlayerDetail {
    total: MonthSums
    positions: Partial<Record<PlayerPosition, MonthSums>>
    best: MonthBestMatch | null
}

interface DetailMatch { matchId?: number; timestamp: number; rival?: string; result?: MatchResult; score?: [number, number] }
type Num = number | null | undefined
interface DetailPlayer {
    position?: string | null; secondsPlayed?: Num; rating?: Num; goals?: Num; assists?: Num; shots?: Num; passesMade?: Num; passesSuccess?: Num; tacklesMade?: Num; tacklesSuccess?: Num
    redCards?: Num; goalsConceded?: Num; saves?: Num; cleanSheet?: boolean | null; manOfTheMatch?: boolean | null
}

const empty = (): MonthSums => ({ ...(Object.fromEntries(SUMS.map((k) => [k, 0])) as Record<(typeof SUMS)[number], number>), ratingSum: 0 })
const add = (to: MonthSums, from: MonthSums): MonthSums => { for (const k of [...SUMS, "ratingSum"] as const) to[k] += from[k] || 0; return to }
export const emptyMonthDetail = (): MonthPlayerDetail => ({ total: empty(), positions: {}, best: null })
const isPosition = (p: unknown): p is PlayerPosition => (PLAYER_POSITIONS as readonly unknown[]).includes(p)

const better = (a: MonthBestMatch, b: MonthBestMatch | null) =>
    !b || (a.rating - b.rating || (a.goals + a.assists) - (b.goals + b.assists) || a.timestamp - b.timestamp) > 0

/** Suma un partido suyo */
export function addMonthMatch(detail: MonthPlayerDetail, match: DetailMatch, p: DetailPlayer): void {
    const n = (v: Num) => Number(v) || 0
    const sums: MonthSums = {
        games: 1, wins: Number(match.result === "win"), ties: Number(match.result === "tie"), losses: Number(match.result === "loose"),
        minutes: Math.round(n(p.secondsPlayed) / 60), goals: n(p.goals), assists: n(p.assists), shots: n(p.shots),
        passesMade: n(p.passesMade), passesSuccess: n(p.passesSuccess), tacklesMade: n(p.tacklesMade), tacklesSuccess: n(p.tacklesSuccess),
        motm: Number(!!p.manOfTheMatch), redCards: n(p.redCards), cleanSheets: Number(!!p.cleanSheet), goalsConceded: n(p.goalsConceded), saves: n(p.saves), ratingSum: n(p.rating),
    }
    add(detail.total, sums)
    const position = isPosition(p.position) ? p.position : null
    if (position) detail.positions[position] = add(detail.positions[position] ?? empty(), sums)
    if (match.matchId === undefined || !match.result || !match.score) return
    const best: MonthBestMatch = { matchId: match.matchId, timestamp: match.timestamp, rival: match.rival ?? "", result: match.result, score: match.score, rating: sums.ratingSum, goals: sums.goals, assists: sums.assists, position }
    if (better(best, detail.best)) detail.best = best
}

export interface IMonthPositionStats extends IMonthStats { position: PlayerPosition }
export interface IMonthClubStats extends IMonthStats { clubId: number; name: string }
/** Un candidato con detalle. `positions` y `clubs`, primero donde más ha jugado */
export interface IMonthDetail {
    playerId: string
    total: IMonthStats
    positions: IMonthPositionStats[]
    clubs: IMonthClubStats[]
    best: (MonthBestMatch & { clubId: number }) | null
}
/** `GET /player-of-the-month/candidates` */
export interface IMonthDetails {
    /** el mes que se vota; null si no hay votación */
    period: string | null
    /** los mismos que `voting.candidates`, en el mismo orden */
    candidates: IMonthDetail[]
}

const resolve = ({ ratingSum, ...sums }: MonthSums, positions: MonthPlayerDetail["positions"]): IMonthStats => {
    const { goalkeeper, defender } = positions, keeperGames = goalkeeper?.games ?? 0
    return {
        ...sums, rating: sums.games ? Math.round((ratingSum / sums.games) * 100) / 100 : 0,
        keeperGames, keeperConceded: goalkeeper?.goalsConceded ?? 0, backGames: keeperGames + (defender?.games ?? 0),
    }
}
const mostGames = (a: { games: number }, b: { games: number }) => b.games - a.games

/** El detalle de unos jugadores (los candidatos), sumando los clubes. Sin quien tenga un club sin recalcular: saldrían números a medias */
export function monthDetails(rows: readonly { clubId: number; clubName: string; players?: readonly MonthPlayer[] | null }[], playerIds: readonly string[]): IMonthDetail[] {
    return playerIds.flatMap((playerId): IMonthDetail[] => {
        const parts = rows.flatMap(({ clubId, clubName, players }) => (players ?? []).filter((p) => p.playerId === playerId).map((p) => ({ clubId, name: clubName, detail: p.detail })))
        if (!parts.length) return []
        const total = empty(), positions: MonthPlayerDetail["positions"] = {}, clubs: IMonthClubStats[] = []
        let best: IMonthDetail["best"] = null
        for (const { clubId, name, detail } of parts) {
            if (!detail) return []
            add(total, detail.total)
            clubs.push({ clubId, name, ...resolve(detail.total, detail.positions) })
            for (const [position, sums] of Object.entries(detail.positions) as [PlayerPosition, MonthSums][]) positions[position] = add(positions[position] ?? empty(), sums)
            if (detail.best && better(detail.best, best)) best = { ...detail.best, clubId }
        }
        return [{
            playerId, total: resolve(total, positions),
            positions: (Object.entries(positions) as [PlayerPosition, MonthSums][]).map(([position, sums]) => ({ position, ...resolve(sums, { [position]: sums }) })).sort(mostGames),
            clubs: clubs.sort(mostGames), best,
        }]
    })
}

// ── Cómo se enseñan ──

export type MonthMetricKey = "games" | "winRate" | "goals" | "assists" | "rating" | "motm" | "shotAccuracy" | "passes" | "passAccuracy" | "tackles" | "tackleAccuracy" | "cleanSheets" | "conceded" | "saves"
export interface MonthMetric {
    key: MonthMetricKey
    /** en las cartas y la tabla */
    short: string
    label: string
    value: (s: IMonthStats) => number
    kind: "count" | "percent" | "average"
    /** cuanto menos, mejor */
    lowFirst?: boolean
}
const percent = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0)
export const MONTH_METRICS = {
    games: { key: "games", short: "PJ", label: "Partidos", value: (s) => s.games, kind: "count" },
    winRate: { key: "winRate", short: "% V", label: "Victorias", value: (s) => percent(s.wins, s.games), kind: "percent" },
    goals: { key: "goals", short: "Goles", label: "Goles", value: (s) => s.goals, kind: "count" },
    assists: { key: "assists", short: "Asist.", label: "Asistencias", value: (s) => s.assists, kind: "count" },
    rating: { key: "rating", short: "Nota", label: "Nota media", value: (s) => s.rating, kind: "average" },
    motm: { key: "motm", short: "MVP", label: "Veces MVP", value: (s) => s.motm, kind: "count" },
    shotAccuracy: { key: "shotAccuracy", short: "% Gol", label: "Tiros que acaban en gol", value: (s) => percent(s.goals, s.shots), kind: "percent" },
    passes: { key: "passes", short: "Pases", label: "Pases buenos", value: (s) => s.passesSuccess, kind: "count" },
    passAccuracy: { key: "passAccuracy", short: "% Pase", label: "Acierto en el pase", value: (s) => percent(s.passesSuccess, s.passesMade), kind: "percent" },
    tackles: { key: "tackles", short: "Entr.", label: "Entradas ganadas", value: (s) => s.tacklesSuccess, kind: "count" },
    tackleAccuracy: { key: "tackleAccuracy", short: "% Entr.", label: "Acierto en las entradas", value: (s) => percent(s.tacklesSuccess, s.tacklesMade), kind: "percent" },
    cleanSheets: { key: "cleanSheets", short: "P. a 0", label: "Porterías a cero", value: (s) => s.cleanSheets, kind: "count" },
    conceded: { key: "conceded", short: "Enc./PJ", label: "Encajados por partido", value: (s) => (s.keeperGames ? s.keeperConceded / s.keeperGames : 0), kind: "average", lowFirst: true },
    saves: { key: "saves", short: "Paradas", label: "Paradas", value: (s) => s.saves, kind: "count" },
} as const satisfies Record<MonthMetricKey, MonthMetric>

const perGame = (key: MonthMetricKey, short: string, label: string, of: (s: IMonthStats) => number, games = (s: IMonthStats) => s.games): MonthMetric =>
    ({ key, short: `${short}/PJ`, label: `${label} por partido`, value: (s) => (games(s) ? of(s) / games(s) : 0), kind: "average" })
/**
 * Los que se suman, repartidos entre los partidos: para comparar a quien ha jugado mucho con quien ha jugado poco.
 * MVP y porterías a cero, que son una por partido como mucho, en %. Lo de portero y de defensa, entre los partidos
 * que jugó ahí: quien también juega de otra cosa no sale perdiendo
 */
export const MONTH_METRICS_PER_GAME: Partial<Record<MonthMetricKey, MonthMetric>> = {
    goals: perGame("goals", "Goles", "Goles", (s) => s.goals),
    assists: perGame("assists", "Asist.", "Asistencias", (s) => s.assists),
    passes: perGame("passes", "Pases", "Pases buenos", (s) => s.passesSuccess),
    tackles: perGame("tackles", "Entr.", "Entradas ganadas", (s) => s.tacklesSuccess),
    saves: perGame("saves", "Parad.", "Paradas", (s) => s.saves, (s) => s.keeperGames),
    motm: { key: "motm", short: "% MVP", label: "Partidos como MVP", value: (s) => percent(s.motm, s.games), kind: "percent" },
    cleanSheets: { key: "cleanSheets", short: "% P. a 0", label: "Partidos con portería a cero", value: (s) => percent(s.cleanSheets, s.backGames), kind: "percent" },
}
/** Un número del mes: el total o, si se puede repartir, por partido */
export const monthMetric = (key: MonthMetricKey, byGame: boolean): MonthMetric => (byGame && MONTH_METRICS_PER_GAME[key]) || MONTH_METRICS[key]

/** Lo que más dice de cada puesto: seis en las cartas, en la tabla y para ordenar */
export const MONTH_POSITION_METRICS: Record<PlayerPosition | "all", readonly MonthMetricKey[]> = {
    all: ["games", "rating", "motm", "goals", "assists", "winRate"],
    goalkeeper: ["games", "rating", "motm", "saves", "cleanSheets", "conceded"],
    defender: ["games", "rating", "motm", "cleanSheets", "tackles", "tackleAccuracy"],
    midfielder: ["games", "rating", "motm", "assists", "passes", "passAccuracy"],
    forward: ["games", "rating", "motm", "goals", "assists", "shotAccuracy"],
}
/** «34», «61 %», «7,79» */
export function monthMetricText(metric: MonthMetric, s: IMonthStats): string {
    const v = metric.value(s)
    return metric.kind === "percent" ? `${Math.round(v)} %` : metric.kind === "average" ? v.toFixed(2).replace(".", ",") : String(v)
}
