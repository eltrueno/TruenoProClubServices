import { countsForPlayerStats } from "./helpers.js"
import { heldOrder, isMonth, monthOf, periodName, raceTitleRarity, TOTM_TITLE, type HeldTitle, type TotmTitleKey } from "./titles.js"
import type { PlayerPosition } from "./constants.js"
import type { MonthFace } from "./monthAward.js"

/**
 * «TOTM del derbi»: el once del mes contando solo los partidos entre los clubes de la comunidad. Es uno para todos,
 * mezclando a quien juegue en cada lado, y se publica el último día del mes a las 21:00, o cuando
 * diga el panel (`TotmSchedule`).
 *
 * El worker de cada club deja sus derbis en la base compartida (`derby_matches`); de ahí sale el once mientras se juega
 * (lo calcula el api) y el definitivo, que cierra el primer worker que llega a la hora y ya no cambia solo.
 */
export const TOTM = {
    /** el primero: de antes no hay */
    first: "2027-01",
    /** cuándo se publica mientras no se cambie en el panel: el último día del mes a las 21:00 */
    schedule: { day: 0, hour: 21, minute: 0 } as TotmSchedule,
    /** derbis en el mes para que haya once */
    minMatches: 4,
    /** derbis en un puesto para optar: esta parte de los del mes, entre `min` y `max` */
    share: 0.2,
    min: 2,
    max: 5,
    /** puestos en los que se ve quién va primero antes de publicarlo; el resto, tapado (`teaseTotm`) */
    reveal: ["defender", "midfielder", "forward"] as readonly PlayerPosition[],
} as const

export const TOTM_LINES = [
    { position: "goalkeeper", size: 1 },
    { position: "defender", size: 3 },
    { position: "midfielder", size: 5 },
    { position: "forward", size: 2 },
] as const satisfies readonly { position: PlayerPosition; size: number }[]
export const TOTM_SIZE = TOTM_LINES.reduce((sum, l) => sum + l.size, 0)

// ── Cuándo sale ──

/** En hora de Madrid. `day`: días desde el último del mes (-1, el penúltimo; 1, el día 1 del siguiente) */
export interface TotmSchedule { day: number; hour: number; minute: number }
/** Un cambio desde el panel: vale desde ese mes. Los de antes conservan el suyo, que de él depende a qué mes va cada derbi */
export interface TotmScheduleChange extends TotmSchedule { from: string }
/** De más viejo a más nuevo (`derby_totm_settings`) */
export type TotmSchedules = readonly TotmScheduleChange[]
/** Cuánto se puede mover de día, hacia delante o hacia atrás */
export const TOTM_MAX_DAYS = 3
/** El cambio tiene que llegar antes de esto: los workers se preparan en su vuelta anterior, que es cada 5 minutos */
export const TOTM_NOTICE_MINUTES = 10
/** `GET` y `PUT /admin/totm/schedule` */
export interface ITotmScheduleInfo {
    /** el mes que se está jugando, que es el primero al que afecta un cambio */
    period: string
    schedule: TotmSchedule
    closesAt: string
    changes: TotmScheduleChange[]
}

/** null si no vale */
export function parseTotmSchedule(input: unknown): TotmSchedule | null {
    const { day, hour, minute } = (input ?? {}) as Record<string, unknown>
    const int = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max
    return int(day, -TOTM_MAX_DAYS, TOTM_MAX_DAYS) && int(hour, 0, 23) && int(minute, 0, 59) ? { day, hour, minute } : null
}
export function totmScheduleOf(period: string, schedules: TotmSchedules = []): TotmSchedule {
    const { day, hour, minute } = schedules.filter((s) => s.from <= period).sort((a, b) => b.from.localeCompare(a.from))[0] ?? TOTM.schedule
    return { day, hour, minute }
}
/** Cómo quedan los cambios con uno nuevo, desde el mes en juego. null si así tendría que haber salido ya o está al caer */
export function withTotmSchedule(next: TotmSchedule, schedules: TotmSchedules = [], now: Date | number = Date.now()): TotmScheduleChange[] | null {
    const from = totmPeriod(now, schedules)
    const list = [...schedules.filter((s) => s.from < from), { from, ...next }]
    return totmClosesAt(from, list) >= Number(now) + TOTM_NOTICE_MINUTES * 60_000 ? list : null
}

// ── El mes ──

const HOUR = 3_600_000
const madrid = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
/** Una hora de Madrid (ms). Prueba los dos desfases posibles: el último domingo de marzo y el de octubre cambia a mitad de día */
function madridTime(year: number, month: number, day: number, hour: number, minute: number): number {
    const utc = Date.UTC(year, month - 1, day, hour, minute)
    const want = new Date(utc).toISOString().slice(0, 16)
    const is = (at: number) => { const p = Object.fromEntries(madrid.formatToParts(at).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}` === want }
    // La que no existe (al adelantar el reloj) cae una hora después
    return [utc - 2 * HOUR, utc - HOUR].find(is) ?? utc - HOUR
}
const shift = (period: string, by: number) => {
    const [y, m] = period.split("-").map(Number)
    return new Date(Date.UTC(y!, m! - 1 + by, 1)).toISOString().slice(0, 7)
}
/** Cuándo se publica un mes (ms) */
export function totmClosesAt(period: string, schedules?: TotmSchedules): number {
    const [y, m] = period.split("-").map(Number)
    const { day, hour, minute } = totmScheduleOf(period, schedules)
    const date = new Date(Date.UTC(y!, m!, day))
    return madridTime(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), hour, minute)
}
/** Cada mes empieza donde acaba el anterior: lo que se juega después de publicarse ya es del siguiente */
export const totmOpensAt = (period: string, schedules?: TotmSchedules) => totmClosesAt(shift(period, -1), schedules)
/** El mes al que va un derbi de ese momento */
export function totmPeriod(at: Date | number = Date.now(), schedules?: TotmSchedules): string {
    // Desde el mes anterior, que puede cerrar ya dentro de este
    let period = shift(monthOf(at), -1)
    while (Number(at) >= totmClosesAt(period, schedules)) period = shift(period, 1)
    return period
}
export const nextTotm = (period: string) => shift(period, 1)
export const previousTotm = (period: string) => shift(period, -1)
/** Los que ya tocaba publicar, del último al primero */
export function dueTotms(now: Date | number = Date.now(), schedules?: TotmSchedules): string[] {
    const out: string[] = []
    for (let p = previousTotm(totmPeriod(now, schedules)); p >= TOTM.first; p = previousTotm(p)) out.push(p)
    return out
}
/** Vale en un enlace: es un mes y no es de antes del primero */
export const isTotmPeriod = (period: unknown): period is string => typeof period === "string" && isMonth(period) && period >= TOTM.first
/** En la web de cualquiera de los clubes; sin mes, el último publicado */
export const totmPath = (period?: string | null) => `/totm${period ? `?mes=${period}` : ""}`
/** «TOTM del derbi de enero» */
export const totmName = (period: string) => `TOTM del derbi de ${periodName(period).split(" ")[0]}`

// ── Los derbis ──

/** Lo que se guarda de cada jugador en un derbi */
export const DERBY_PLAYER_FIELDS = [
    "playerId", "playerName", "position", "secondsPlayed", "rating", "goals", "assists", "shots", "passesMade", "passesSuccess",
    "tacklesMade", "tacklesSuccess", "saves", "cleanSheet", "goalsConceded", "manOfTheMatch", "redCards",
] as const
export interface DerbyPlayer {
    playerId: string
    playerName: string
    position: PlayerPosition
    secondsPlayed: number
    rating: number
    goals: number
    assists: number
    shots: number
    passesMade: number
    passesSuccess: number
    tacklesMade: number
    tacklesSuccess: number
    saves: number
    cleanSheet: boolean
    goalsConceded: number
    manOfTheMatch: boolean
    redCards: number
}
export interface DerbySide { clubId: number; name: string; goals: number; players: DerbyPlayer[] }
/** Un derbi en la base compartida. Los dos clubes guardan el mismo, así que da igual qué worker lo escriba */
export interface Derby {
    matchId: number
    /** segundos */
    timestamp: number
    period: string
    /** por clubId, siempre en el mismo orden */
    sides: DerbySide[]
    /** quién ganó, también en los penaltis o por abandono; null: empate */
    winner: number | null
    /** los clubes en los que está marcado como nulo: con uno basta para que no cuente */
    voidedIn?: number[]
}

// ── El once ──

/** Lo que hizo alguien en los derbis del mes */
export interface TotmStats {
    games: number
    wins: number
    losses: number
    /** nota media */
    rating: number
    goals: number
    assists: number
    shots: number
    motm: number
    passesMade: number
    passesSuccess: number
    tacklesMade: number
    tacklesSuccess: number
    saves: number
    cleanSheets: number
    goalsConceded: number
    redCards: number
}
interface TotmClub { clubId: number; name: string; games: number }
export interface TotmPick {
    playerId: string
    playerName: string
    position: PlayerPosition
    /** lo que le saca a la media de su puesto */
    edge: number
    /** en los derbis que jugó en ese puesto: es por lo que entra */
    stats: TotmStats
    /** los que jugó en otro */
    otherGames: number
    /** con quién, primero con el que más */
    clubs: TotmClub[]
}

/** La cara B: el premio que nadie quiere. Como mucho uno por persona, y nunca a alguien del once */
export const TOTM_JOKES = [
    { key: "sieve", name: TOTM_TITLE.sieve, what: "Más goles encajados por derbi" },
    { key: "popgun", name: TOTM_TITLE.popgun, what: "Más tiros para menos goles" },
    { key: "jinx", name: TOTM_TITLE.jinx, what: "Más derbis perdidos" },
] as const
export type TotmJokeKey = (typeof TOTM_JOKES)[number]["key"]
export const totmJoke = (key: TotmJokeKey) => TOTM_JOKES.find((j) => j.key === key)!
export interface TotmJoke { key: TotmJokeKey; playerId: string; playerName: string; clubs: TotmClub[]; stats: TotmStats }
/** «13 tiros, 1 gol», «2,6 por derbi», «11 de 15» */
export function totmJokeText({ key, stats: s }: Pick<TotmJoke, "key" | "stats">): string {
    if (key === "popgun") return `${s.shots} tiros, ${s.goals ? `${s.goals} ${s.goals === 1 ? "gol" : "goles"}` : "ningún gol"}`
    if (key === "sieve") return `${(s.goalsConceded / s.games).toFixed(1).replace(".", ",")} goles por derbi`
    return `${s.losses} derrotas en ${s.games} derbis`
}

export interface TotmScore { clubId: number; name: string; wins: number; goals: number }
export interface TotmMatch { matchId: number; timestamp: number; /** en el orden de `score` */ goals: number[]; winner: number | null }
/** El once de un mes, tal y como queda guardado */
export interface TotmResult {
    period: string
    /** los clubes, siempre en el mismo orden */
    score: TotmScore[]
    draws: number
    /** los derbis que cuentan, del último al primero */
    matches: TotmMatch[]
    /** derbis en un puesto que hacen falta para optar */
    minGames: number
    /** de portero a delantero y, en cada línea, del mejor al peor. Con menos de `TOTM.minMatches` derbis, vacío */
    eleven: TotmPick[]
    /** quien más le saca a la media de su puesto */
    star: string | null
    jokes: TotmJoke[]
}

/** Derbis que hacen falta en un puesto, con los que se han jugado */
export const totmMinGames = (matches: number) => Math.min(TOTM.max, Math.max(TOTM.min, Math.ceil(matches * TOTM.share)))

type Sum = TotmStats & { ratingSum: number }
const empty = (): Sum => ({
    games: 0, wins: 0, losses: 0, rating: 0, goals: 0, assists: 0, shots: 0, motm: 0, passesMade: 0, passesSuccess: 0, tacklesMade: 0, tacklesSuccess: 0,
    saves: 0, cleanSheets: 0, goalsConceded: 0, redCards: 0, ratingSum: 0,
})
const ADDED = ["goals", "assists", "shots", "passesMade", "passesSuccess", "tacklesMade", "tacklesSuccess", "saves", "goalsConceded", "redCards"] as const
const round = (v: number, decimals: number) => Math.round(v * 10 ** decimals) / 10 ** decimals
const stats = ({ ratingSum, ...s }: Sum): TotmStats => ({ ...s, rating: round(ratingSum / s.games, 2) })

/**
 * El once de unos derbis. Cada uno compite en los puestos en los que llega al mínimo y entra una sola vez, en el que más
 * le saca a la media. Con la misma nota (a un decimal), quien ha jugado más. `skip`: sin premio de la cara B (los ocultos).
 */
export function buildTotm(period: string, derbies: readonly Derby[], skip: ReadonlySet<string> = new Set()): TotmResult {
    const valid = derbies.filter((d) => !d.voidedIn?.length).sort((a, b) => b.timestamp - a.timestamp)
    interface Person { playerId: string; playerName: string; all: Sum; at: Map<PlayerPosition, Sum>; clubs: Map<number, TotmClub> }
    const people = new Map<string, Person>(), lines = new Map<PlayerPosition, { games: number; ratingSum: number }>()
    const score = new Map<number, TotmScore>()

    // Del último al primero: el nombre que queda es el último con el que ha jugado
    for (const { sides, winner } of valid) {
        for (const { clubId, name, goals, players } of sides) {
            const s = score.get(clubId) ?? { clubId, name, wins: 0, goals: 0 }
            score.set(clubId, s)
            s.goals += goals
            s.wins += winner === clubId ? 1 : 0
            for (const p of players) {
                if (!p.playerId || !countsForPlayerStats(p)) continue
                const person = people.get(p.playerId) ?? { playerId: p.playerId, playerName: p.playerName, all: empty(), at: new Map(), clubs: new Map() }
                people.set(p.playerId, person)
                const club = person.clubs.get(clubId) ?? { clubId, name, games: 0 }
                person.clubs.set(clubId, club)
                club.games += 1
                const at = person.at.get(p.position) ?? empty()
                person.at.set(p.position, at)
                const line = lines.get(p.position) ?? { games: 0, ratingSum: 0 }
                lines.set(p.position, line)
                line.games += 1
                line.ratingSum += Number(p.rating) || 0
                for (const sum of [person.all, at]) {
                    sum.games += 1
                    sum.wins += winner === clubId ? 1 : 0
                    sum.losses += winner !== null && winner !== clubId ? 1 : 0
                    sum.ratingSum += Number(p.rating) || 0
                    sum.motm += p.manOfTheMatch ? 1 : 0
                    sum.cleanSheets += p.cleanSheet ? 1 : 0
                    for (const k of ADDED) sum[k] += Number(p[k]) || 0
                }
            }
        }
    }

    const minGames = totmMinGames(valid.length)
    const base = {
        period, draws: valid.filter((d) => d.winner === null).length, minGames,
        score: [...score.values()].sort((a, b) => a.clubId - b.clubId),
        matches: valid.map(({ matchId, timestamp, sides, winner }) => ({ matchId, timestamp, goals: [...sides].sort((a, b) => a.clubId - b.clubId).map((s) => s.goals), winner })),
    }
    if (valid.length < TOTM.minMatches) return { ...base, eleven: [], star: null, jokes: [] }

    const clubsOf = (p: Person) => [...p.clubs.values()].sort((a, b) => b.games - a.games || a.clubId - b.clubId)
    const able = [...people.values()].flatMap((p) => [...p.at].filter(([, sum]) => sum.games >= minGames).map(([position, sum]) => {
        const line = lines.get(position)!, mean = line.ratingSum / line.games, rating = sum.ratingSum / sum.games
        return { p, position, sum, rating, score: round(rating, 1) - mean, edge: round(rating - mean, 2) }
    })).sort((a, b) => b.score - a.score || b.sum.games - a.sum.games || b.rating - a.rating || a.p.playerId.localeCompare(b.p.playerId))
    const size = new Map<PlayerPosition, number>(TOTM_LINES.map((l) => [l.position, l.size]))
    const chosen = new Set<string>(), eleven: TotmPick[] = []
    for (const { p, position, sum, edge } of able) {
        if (chosen.has(p.playerId) || !size.get(position)) continue
        chosen.add(p.playerId)
        size.set(position, size.get(position)! - 1)
        eleven.push({ playerId: p.playerId, playerName: p.playerName, position, edge, stats: stats(sum), otherGames: p.all.games - sum.games, clubs: clubsOf(p) })
    }
    const star = eleven[0]?.playerId ?? null
    const order = (p: TotmPick) => TOTM_LINES.findIndex((l) => l.position === p.position)
    eleven.sort((a, b) => order(a) - order(b))

    // Cara B. El portero, primero: es para el que menos candidatos hay
    const rest = () => [...people.values()].filter((p) => !chosen.has(p.playerId) && !skip.has(p.playerId))
    const jokes: TotmJoke[] = []
    const give = (key: TotmJokeKey, sumOf: (p: Person) => Sum | undefined, fits: (s: Sum) => boolean, ...worst: ((s: Sum) => number)[]) => {
        const [first] = rest().flatMap((p) => { const sum = sumOf(p); return sum && fits(sum) ? [{ p, sum }] : [] })
            .sort((a, b) => worst.reduce((d, f) => d || f(b.sum) - f(a.sum), 0) || a.p.playerId.localeCompare(b.p.playerId))
        if (!first) return
        chosen.add(first.p.playerId)
        jokes.push({ key, playerId: first.p.playerId, playerName: first.p.playerName, clubs: clubsOf(first.p), stats: stats(first.sum) })
    }
    const total = (p: Person) => p.all
    give("sieve", (p) => p.at.get("goalkeeper"), (s) => s.games >= TOTM.min && s.goalsConceded > 0, (s) => s.goalsConceded / s.games, (s) => s.games)
    give("popgun", total, (s) => s.games >= minGames && s.shots >= Math.max(5, minGames * 2), (s) => -s.goals / s.shots, (s) => s.shots)
    give("jinx", total, (s) => s.games >= minGames && s.losses > s.wins, (s) => s.losses, (s) => s.losses / s.games)
    return { ...base, eleven, star, jokes }
}

/**
 * Lo que se enseña del mes en juego, para no destripar el final: el marcador y quien va primero en los puestos de `reveal`.
 * Ni la estrella ni la cara B. Un oculto (`skip`) no se destapa: saldría sin nombre
 */
export function teaseTotm(totm: TotmResult, skip: ReadonlySet<string> = new Set()): TotmResult & { secret: number } {
    const eleven = TOTM.reveal.flatMap((position) => totm.eleven.find((p) => p.position === position && !skip.has(p.playerId)) ?? [])
    return { ...totm, eleven, star: null, jokes: [], secret: totm.eleven.length - eleven.length }
}

/** Uno guardado (`derby_totms`) */
export interface TotmDocument extends TotmResult {
    /** null: sin publicar */
    closedAt: Date | string | null
}

/** «El colador de enero» */
export const totmTitleName = (key: TotmTitleKey, period: string) => `${TOTM_TITLE[key]} de ${periodName(period).split(" ")[0]}`
/**
 * Suma a los títulos de cada uno los onces en los que ha salido, los meses que ha sido la estrella y los premios de la
 * cara B. Los del último once publicado son los vigentes (`current`): llevan el marco
 */
export function addTotms(held: Map<string, HeldTitle[]>, totms: readonly (Pick<TotmDocument, "period" | "star" | "closedAt"> & { eleven: readonly { playerId: string; stats: Pick<TotmStats, "rating"> }[]; jokes?: readonly { key: TotmJokeKey; playerId: string; stats: Pick<TotmStats, "rating"> }[] })[]): Map<string, HeldTitle[]> {
    // Un mes sin once no le quita el marco a nadie
    const closed = totms.filter((t) => t.closedAt && t.eleven.length).sort((a, b) => b.period.localeCompare(a.period))
    for (const { period, star, eleven, jokes = [], closedAt } of closed) {
        const give = (playerId: string, rating: number, races: TotmTitleKey[], current: boolean) => {
            const won = races.map((race): HeldTitle => {
                const key = `${race}:${period}`
                return {
                    key, name: totmTitleName(race, period), rarity: raceTitleRarity(key), race, period, live: false, clubId: null,
                    value: rating, since: new Date(closedAt!).toISOString(), ...(current ? { current } : {}),
                }
            })
            held.set(playerId, [...won, ...(held.get(playerId) ?? [])].sort(heldOrder))
        }
        for (const { playerId, stats } of eleven) give(playerId, stats.rating, playerId === star ? ["totmStar", "totm"] : ["totm"], period === closed[0]!.period)
        for (const { playerId, key, stats } of jokes) give(playerId, stats.rating, [key], false)
    }
    return held
}

// ── Lo que da el api ──

export type ITotmPick = TotmPick & MonthFace
export type ITotmJoke = TotmJoke & MonthFace
/** `GET /totm/<mes>`: el once de un mes, con las fotos y el aspecto de cada uno ya resueltos. Igual en el api de todos los clubes */
export interface ITotm extends Omit<TotmResult, "eleven" | "jokes"> {
    /** ISO; null: se está jugando y puede cambiar. Entonces `eleven` trae solo a los que se enseñan, sin estrella ni cara B */
    closedAt: string | null
    /** los del once que aún no se enseñan; publicado, 0 */
    secret: number
    eleven: ITotmPick[]
    jokes: ITotmJoke[]
}
/** `GET /totm` */
export interface ITotmOverview {
    /** el mes que se está jugando: cuándo se publica y, mientras, un adelanto (sin once si aún hay pocos derbis) */
    now: { period: string; opensAt: string; closesAt: string; totm: ITotm }
    /** ha acabado y se está calculando; null si no */
    counting: string | null
    /** el último publicado; null si aún no hay */
    latest: ITotm | null
    /** los publicados, del último al primero, con su estrella (null si ese mes hubo pocos derbis) */
    months: { period: string; star: { playerId: string; playerName: string; imageUrl: string | null } | null }[]
}
/** Un once en el que sale un jugador, en su ficha */
export interface ITotmAppearance { period: string; position: PlayerPosition; rating: number; games: number; star: boolean }
