import { countsForPlayerStats, countsForStats } from "./helpers.js"
import type { IMatch } from "./types/match.js"

/**
 * Química de un jugador con sus compañeros: con quién encaja mejor y con quién le cuesta más.
 * Sale de sus partidos (los que cuentan y en los que jugó): para cada compañero, cómo le va cuando
 * juegan juntos frente a cuando no está ese compañero (% de victorias y su nota media). Así el dato no
 * depende de lo bueno que sea él: se compara consigo mismo.
 *
 * Con pocos partidos juntos los porcentajes bailan mucho (un 100 % por un partido). Por eso:
 * - solo entran compañeros con `minGames` partidos juntos o más;
 * - para ordenar, la diferencia se "encoge" hacia 0 según los pocos partidos que haya
 *   (peso = juntos / (juntos + prior)): uno de 40 partidos con +15 pesa más que uno de 6 con +30.
 *
 * La usan la pestaña Química de la ficha y la imagen para compartirla (api): así dicen lo mismo.
 */

/** Partidos juntos para entrar en el ranking; con menos se avisa de que es poco fiable */
export const CHEMISTRY_MIN_GAMES = 5

export interface ChemistryMatch {
    counts: boolean
    result: string
    ourClub: { players: { playerId: string; playerName: string; played: boolean; rating: number }[] }
}

export interface Mate {
    playerId: string
    playerName: string
    /** partidos juntos */
    games: number
    wins: number
    ties: number
    losses: number
    /** % de victorias juntos (0-100) */
    winRate: number
    /** % de victorias de él cuando ese compañero no juega (null si siempre jugaron juntos) */
    winRateWithout: number | null
    /** su nota media juntos */
    rating: number
    /** su nota media sin ese compañero (null si siempre jugaron juntos) */
    ratingWithout: number | null
    /** diferencias juntos − sin él (0 si no hay "sin él") */
    winDelta: number
    ratingDelta: number
    /** para ordenar: diferencia combinada y encogida según los partidos juntos */
    score: number
}

export interface Chemistry {
    /** sus partidos que cuentan */
    games: number
    best: Mate[]
    worst: Mate[]
    /** todos los que llegan al mínimo, de mejor a peor química */
    all: Mate[]
    /** su % de victorias y su nota media en todos sus partidos */
    winRate: number
    rating: number
    /** compañeros que llegan al mínimo de partidos juntos */
    eligible: number
}

const avg = (sum: number, n: number) => (n ? sum / n : 0)

/** Los partidos, del más nuevo al más viejo (el nombre de cada compañero es el del primero que sale) */
export function chemistry(matches: readonly ChemistryMatch[], playerId: string, { minGames = CHEMISTRY_MIN_GAMES, prior = 8, limit = 3 } = {}): Chemistry {
    let games = 0, wins = 0, ratingSum = 0
    const byMate = new Map<string, { name: string; games: number; wins: number; ties: number; losses: number; rating: number }>()

    for (const m of matches) {
        if (!m.counts) continue
        const me = m.ourClub.players.find((p) => p.playerId === playerId)
        if (!me?.played) continue
        games++
        if (m.result === "win") wins++
        ratingSum += me.rating
        for (const p of m.ourClub.players) {
            if (p.playerId === playerId || !p.played || !p.playerId) continue
            const s = byMate.get(p.playerId) ?? { name: p.playerName, games: 0, wins: 0, ties: 0, losses: 0, rating: 0 }
            s.games++
            if (m.result === "win") s.wins++
            else if (m.result === "loose") s.losses++
            else s.ties++
            s.rating += me.rating
            byMate.set(p.playerId, s)
        }
    }

    const mates: Mate[] = []
    for (const [id, s] of byMate) {
        if (s.games < minGames) continue
        const without = games - s.games
        const winRate = avg(s.wins, s.games) * 100
        const rating = avg(s.rating, s.games)
        const winRateWithout = without ? avg(wins - s.wins, without) * 100 : null
        const ratingWithout = without ? avg(ratingSum - s.rating, without) : null
        const winDelta = winRateWithout === null ? 0 : winRate - winRateWithout
        const ratingDelta = ratingWithout === null ? 0 : rating - ratingWithout
        // Una décima de nota pesa como 2 puntos de % de victorias (0,5 de nota = 10 puntos)
        const weight = s.games / (s.games + prior)
        mates.push({
            playerId: id, playerName: s.name, games: s.games, wins: s.wins, ties: s.ties, losses: s.losses,
            winRate, winRateWithout, rating, ratingWithout, winDelta, ratingDelta,
            score: (winDelta + ratingDelta * 20) * weight,
        })
    }

    const sorted = [...mates].sort((a, b) => b.score - a.score || b.games - a.games)
    const best = sorted.filter((m) => m.score > 0).slice(0, limit)
    const worst = sorted.filter((m) => m.score < 0 && !best.includes(m)).reverse().slice(0, limit)
    return { games, best, worst, all: sorted, eligible: mates.length, winRate: avg(wins, games) * 100, rating: avg(ratingSum, games) }
}

/** Partidos tal como los da el api, listos para `chemistry` (los nulos y los de menos de 15' no cuentan) */
export const toChemistryMatches = (matches: readonly IMatch[]): ChemistryMatch[] => matches.map((m) => ({
    counts: countsForStats(m),
    result: m.result,
    ourClub: {
        players: ((m.localTeam ? m.localClub : m.awayClub).players ?? []).map((p) => ({
            playerId: p.playerId, playerName: p.playerName, rating: p.rating, played: countsForPlayerStats(p),
        })),
    },
}))

/** Encajan, les cuesta o da igual (casi sin diferencia, o sin partidos sin ese compañero para comparar) */
export type ChemistryKind = "good" | "bad" | "even"
export const chemistryKind = (m: Pick<Mate, "winRateWithout" | "score">): ChemistryKind =>
    m.winRateWithout === null || Math.abs(m.score) < 2 ? "even" : m.score > 0 ? "good" : "bad"
