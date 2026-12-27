import type { IPlayerStyle } from "./playerStyle.js"

/**
 * Ranking de CasePuntos. El api de cada club da sus jugadores (GET /ranking) y accounts junta los de todos.
 * Total: logros de todos los clubes más los de la cuenta. Mes: solo los de club, porque los de cuenta caen
 * todos de golpe al vincularse y darían la vuelta a la clasificación.
 */
export interface Standing {
    /** puesto; los empatados comparten el suyo (1, 2, 2, 4) */
    rank: number
    /** el puesto que tiene por encima y los CasePuntos que faltan para alcanzarlo; null si va el primero */
    next: { rank: number; left: number } | null
}

export interface IRankingPlayer {
    playerId: string
    playerName: string
    imageUrl: string | null
    /** CasePuntos de todos los clubes más los de la cuenta: de aquí sale el nivel */
    total: number
    /** los de este club */
    club: number
    /** los ganados este mes en este club */
    month: number
    /** su puesto por `total` entre todos los clubes; null si todavía no tiene CasePuntos */
    standing: Standing | null
    /** el marco, el fondo y el título que ha elegido; null si no ha elegido nada (o el api aún no lo da) */
    style?: IPlayerStyle | null
}

export interface IRanking {
    /** mes al que se refiere `month`, YYYY-MM */
    month: string
    /** de más a menos `total` */
    players: IRankingPlayer[]
}

/** Puesto de quien tiene `points` entre `all` (la lista incluye los suyos) */
export function standingOf(points: number, all: readonly number[]): Standing {
    let above = 0
    let next = Infinity
    for (const p of all) {
        if (p <= points) continue
        above += 1
        if (p < next) next = p
    }
    return { rank: above + 1, next: above ? { rank: all.filter((p) => p > next).length + 1, left: next - points } : null }
}

export interface MergedRankingPlayer extends Omit<IRankingPlayer, "club" | "standing"> {
    /** clubes en los que juega, por el índice de la lista recibida */
    clubs: number[]
}

/** Junta los rankings de varios clubes: el total ya es de todos (vale el mayor) y el mes se suma */
export function mergeRankings(rankings: readonly IRanking[]): MergedRankingPlayer[] {
    const byId = new Map<string, MergedRankingPlayer>()
    rankings.forEach(({ players }, club) => {
        for (const p of players) {
            const known = byId.get(p.playerId)
            if (!known) {
                byId.set(p.playerId, { playerId: p.playerId, playerName: p.playerName, imageUrl: p.imageUrl, total: p.total, month: p.month, style: p.style ?? null, clubs: [club] })
                continue
            }
            known.total = Math.max(known.total, p.total)
            known.month += p.month
            known.imageUrl ??= p.imageUrl
            known.style ??= p.style ?? null
            known.clubs.push(club)
        }
    })
    return [...byId.values()]
}

/** Clasificación por total o por mes: solo quien tiene algo, de más a menos y con su puesto */
export function rankPlayers<T extends { playerName: string; total: number; month: number }>(players: readonly T[], by: "total" | "month"): (T & Standing)[] {
    const list = players.filter((p) => p[by] > 0).sort((a, b) => b[by] - a[by] || a.playerName.localeCompare(b.playerName, "es"))
    const all = list.map((p) => p[by])
    return list.map((p) => ({ ...p, ...standingOf(p[by], all) }))
}
