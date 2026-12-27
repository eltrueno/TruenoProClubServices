import { localDay } from "./achievementMetrics.js"
import { MONTH_AWARD, heldOrder, monthOf, periodName, raceTitleRarity, type HeldTitle, type MonthPlayer } from "./titles.js"
import type { PlayerLook } from "./playerStyle.js"

/**
 * «Jugador del mes»: uno solo entre todos los clubes, por votación de las cuentas con jugador vinculado. Los
 * primeros días de cada mes se vota el anterior; hasta que cierra solo se dice cuánta gente ha votado.
 *
 * Quien gana se queda para siempre el título de ese mes y, mientras no haya otro ganador, un marco que no se
 * consigue de otra forma. Las cifras salen de lo que deja el worker de cada club en `club_titles` (titles.ts).
 */
export const MONTH_VOTE = {
    /** partidos en el mes, sumando todos los clubes, para poder recibir votos */
    minGames: 8,
    /** se vota del día 1 a este, incluido, en hora local del club */
    lastDay: 5,
    /** los avisos esperan a esta hora: abre y cierra a medianoche */
    noticeHour: 10,
} as const

const HOUR = 3_600_000
const madridHour = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", hourCycle: "h23" })
/** Las 00:00 de un día en hora de Madrid (a medianoche UTC allí son la 1 o las 2) */
function madridMidnight(year: number, month: number, day: number): number {
    const utc = Date.UTC(year, month - 1, day)
    return utc - Number(madridHour.format(utc)) * HOUR
}
const shiftMonth = (period: string, by: number) => {
    const [y, m] = period.split("-").map(Number)
    return new Date(Date.UTC(y!, m! - 1 + by, 1)).toISOString().slice(0, 7)
}
export const previousMonth = (period: string) => shiftMonth(period, -1)

/** Cuándo se vota un mes (ms): desde que acaba hasta las 00:00 de `closesAt` */
export function voteWindow(period: string): { opensAt: number; closesAt: number } {
    const [y, m] = shiftMonth(period, 1).split("-").map(Number)
    return { opensAt: madridMidnight(y!, m!, 1), closesAt: madridMidnight(y!, m!, MONTH_VOTE.lastDay + 1) }
}
/** El mes que se está votando; null si no toca */
export const votingPeriod = (now: Date | number = Date.now()): string | null =>
    localDay(Number(now) / 1000).day <= MONTH_VOTE.lastDay ? previousMonth(monthOf(now)) : null
/** El último mes cuya votación ya ha acabado */
export const lastVotedPeriod = (now: Date | number = Date.now()): string => previousMonth(votingPeriod(now) ?? monthOf(now))
/** «5 de enero»: el último día para votar */
export const lastVoteDay = (period: string) => `${MONTH_VOTE.lastDay} de ${periodName(shiftMonth(period, 1)).split(" ")[0]}`
/** «Quedan 3 días», «Acaba hoy a medianoche»: lo que falta de la votación abierta */
export function voteTimeLeft(now: Date | number = Date.now()): string {
    const left = MONTH_VOTE.lastDay - localDay(Number(now) / 1000).day
    return left <= 0 ? "Acaba hoy a medianoche" : left === 1 ? "Acaba mañana a medianoche" : `Quedan ${left} días`
}
/** «diciembre» */
export const monthWord = (period: string) => periodName(period).split(" ")[0]!
export const monthAwardName = (period: string) => `Jugador del mes de ${monthWord(period)}`
/** El ganador de un mes en el ranking de la web de un club. En los enlaces va como un título más */
export const monthAwardPath = (period: string) => `/ranking?ver=${period}&titulo=${MONTH_AWARD.slug}`

/** Un candidato con lo que hizo en el mes, sumando todos los clubes */
export interface MonthCandidate {
    playerId: string
    playerName: string
    games: number
    goals: number
    assists: number
    /** nota media */
    rating: number
    /** veces mejor del partido */
    motm: number
    /** en qué clubes jugó, primero en el que más */
    clubs: { clubId: number; name: string; games: number }[]
}
export interface MonthWinner extends MonthCandidate { votes: number }

/** Quién puede recibir votos, por orden alfabético: así la lista no empuja a nadie */
export function monthCandidates(rows: readonly { clubId: number; clubName: string; players?: readonly MonthPlayer[] | null }[]): MonthCandidate[] {
    const all = new Map<string, MonthCandidate & { ratingSum: number }>()
    for (const { clubId, clubName, players } of rows) {
        for (const p of players ?? []) {
            const c = all.get(p.playerId) ?? { playerId: p.playerId, playerName: p.playerName, games: 0, goals: 0, assists: 0, rating: 0, motm: 0, clubs: [], ratingSum: 0 }
            all.set(p.playerId, c)
            c.clubs.push({ clubId, name: clubName, games: p.games })
            // Su nombre en el club en el que más ha jugado
            if (c.clubs.every((x) => x.games <= p.games)) c.playerName = p.playerName
            for (const k of ["games", "goals", "assists", "motm", "ratingSum"] as const) c[k] += p[k]
        }
    }
    return [...all.values()].filter((c) => c.games >= MONTH_VOTE.minGames)
        .map(({ ratingSum, ...c }) => ({ ...c, rating: Math.round((ratingSum / c.games) * 100) / 100, clubs: c.clubs.sort((a, b) => b.games - a.games) }))
        .sort((a, b) => a.playerName.localeCompare(b.playerName, "es", { sensitivity: "base" }) || a.playerId.localeCompare(b.playerId))
}

/**
 * El recuento. Solo valen los votos de cuentas que siguen teniendo jugador, y no a sí mismas: así, cambiar de
 * cuenta a mitad de votación no da dos votos. Empate: más veces MVP y, si no, mejor nota media.
 */
export function countMonthVotes(candidates: readonly MonthCandidate[], votes: readonly { userId: string; candidateId: string }[], playerOf: ReadonlyMap<string, string>): { winner: MonthWinner | null; voters: number } {
    const count = new Map(candidates.map((c) => [c.playerId, 0]))
    let voters = 0
    for (const { userId, candidateId } of votes) {
        const voter = playerOf.get(userId)
        if (!voter || voter === candidateId || !count.has(candidateId)) continue
        count.set(candidateId, count.get(candidateId)! + 1)
        voters += 1
    }
    const [first] = candidates.map((c) => ({ ...c, votes: count.get(c.playerId)! })).filter((c) => c.votes)
        .sort((a, b) => b.votes - a.votes || b.motm - a.motm || b.rating - a.rating || b.games - a.games || a.playerId.localeCompare(b.playerId))
    return { winner: first ?? null, voters }
}

/** Una votación en la base compartida (`month_awards`) */
export interface MonthAwardResult {
    period: string
    /** null: nadie votó, o aún no se ha contado */
    winner: MonthWinner | null
    /** votos que han valido */
    voters: number
    /** null: sin contar */
    closedAt: Date | string | null
}

/** Suma a los títulos de cada uno (de `heldTitles`) los meses que ha ganado. El último cerrado es el vigente (`current`): lleva el marco */
export function addMonthAwards(held: Map<string, HeldTitle[]>, awards: readonly Pick<MonthAwardResult, "period" | "winner" | "closedAt">[]): Map<string, HeldTitle[]> {
    const closed = awards.filter((a) => a.closedAt).sort((a, b) => b.period.localeCompare(a.period))
    for (const { period, winner, closedAt } of closed) {
        if (!winner) continue
        const key = `${MONTH_AWARD.key}:${period}`
        const title: HeldTitle = {
            key, name: monthAwardName(period), rarity: raceTitleRarity(key), race: MONTH_AWARD.key, period, live: false, clubId: null,
            value: winner.votes, since: new Date(closedAt!).toISOString(), ...(period === closed[0]!.period ? { current: true } : {}),
        }
        held.set(winner.playerId, [title, ...(held.get(winner.playerId) ?? [])].sort(heldOrder))
    }
    return held
}

/** Con la foto y el aspecto ya resueltos: quien mira la web de un club puede no tener al jugador en ella */
export interface MonthFace {
    imageUrl: string | null
    /** CasePuntos, para el escudo del nivel */
    points: number
    look: PlayerLook
}
export type IMonthCandidate = MonthCandidate & MonthFace
export type IMonthWinner = MonthWinner & MonthFace & { period: string; /** votos en total */ voters: number }

/** `GET /player-of-the-month`: igual en el api de todos los clubes */
export interface IMonthAward {
    /** la votación abierta ahora; null si no toca */
    voting: { period: string; /** ISO */ opensAt: string; closesAt: string; /** cuánta gente ha votado */ voters: number; candidates: IMonthCandidate[] } | null
    /** la siguiente en abrir */
    next: { period: string; opensAt: string }
    /** acaba de cerrar y se está contando; null si no */
    counting: string | null
    /** el vigente, que lleva el marco; null si el último mes se quedó sin ganador */
    current: IMonthWinner | null
    /** todos, del último al primero */
    winners: IMonthWinner[]
}
/** `GET` y `PUT /player-of-the-month/vote` (sesión) */
export interface IMyMonthVote {
    /** el mes que se vota; null si no hay votación */
    period: string | null
    /** mi jugador; null: sin vincular, no puedo votar */
    playerId: string | null
    /** a quién he votado */
    candidateId: string | null
    voters: number
}
