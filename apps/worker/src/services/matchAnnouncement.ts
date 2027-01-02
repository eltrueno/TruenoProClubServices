import { MIN_SECONDS_PLAYED, isCommunityClub, type IMatch, type IMatchAnnouncement, type IMatchMoment, type MatchResult } from "@trueno-proclub-services/shared"
import { MatchModel } from "@trueno-proclub-services/shared/models"

/**
 * El aviso de un partido nuevo para el bot (`match.new`): el resumen y sus momentos (debuts,
 * partido 100 de alguien, primer gol, hat-tricks, rachas del equipo). Lo puro (qué momentos salen
 * a partir del historial) va aparte de la consulta, y tiene tests.
 */

/** Partidos jugados que se celebran */
const GAMES_MILESTONES = new Set([10, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500, 750, 1000])
/** Rachas que se anuncian: a la 3ª, a la 5ª y luego cada 5 (no cada partido) */
const streakWorthIt = (n: number, from: number) => n === from || n === 5 || (n > 5 && n % 5 === 0)

export interface PlayerHistory {
    playerId: string
    playerName: string
    /** partidos que le contaron antes de este */
    prevGames: number
    /** goles antes de este */
    prevGoals: number
    goals: number
    /** le cuenta este partido (jugó lo mínimo) */
    counts: boolean
}

/**
 * Los momentos de un partido. `previousResults`: los resultados de los partidos anteriores que
 * cuentan, del más reciente al más antiguo.
 */
export function matchMoments(result: MatchResult, players: PlayerHistory[], previousResults: MatchResult[]): IMatchMoment[] {
    const out: IMatchMoment[] = []
    for (const p of players) {
        if (!p.counts) continue
        const who = { playerId: p.playerId, playerName: p.playerName }
        const games = p.prevGames + 1
        if (p.prevGames === 0) out.push({ kind: "debut", ...who })
        else if (GAMES_MILESTONES.has(games)) out.push({ kind: "games", ...who, value: games })
        if (p.goals > 0 && p.prevGoals === 0 && p.prevGames > 0) out.push({ kind: "firstGoal", ...who })
        if (p.goals >= 3) out.push({ kind: "hatTrick", ...who, value: p.goals })
    }
    // Rachas del equipo, contando este partido
    const run = (pred: (r: MatchResult) => boolean) => {
        if (!pred(result)) return 0
        let n = 1
        for (const r of previousResults) {
            if (!pred(r)) break
            n++
        }
        return n
    }
    const wins = run((r) => r === "win")
    const losses = run((r) => r === "loose")
    const unbeaten = run((r) => r !== "loose")
    if (wins >= 3 && streakWorthIt(wins, 3)) out.push({ kind: "winStreak", value: wins })
    else if (losses >= 3 && streakWorthIt(losses, 3)) out.push({ kind: "loseStreak", value: losses })
    // Invicto solo si no es ya racha de victorias (sería repetir), desde 10
    if (wins < 3 && unbeaten >= 10 && unbeaten % 5 === 0) out.push({ kind: "unbeaten", value: unbeaten })
    return out
}

export const ourSide = (m: Pick<IMatch, "localTeam" | "localClub" | "awayClub">) => (m.localTeam === false ? m.awayClub : m.localClub)
export const theirSide = (m: Pick<IMatch, "localTeam" | "localClub" | "awayClub">) => (m.localTeam === false ? m.localClub : m.awayClub)

/** El resumen para el bot (sin momentos) */
export function summarizeMatch(m: IMatch): Omit<IMatchAnnouncement, "moments"> {
    const us = ourSide(m), them = theirSide(m)
    const pens = (c: IMatch["localClub"]) => (m.winnerByPen && c.penaltiesScore != null ? { penalties: c.penaltiesScore } : {})
    return {
        matchId: m.matchId,
        timestamp: m.timestamp,
        matchType: m.matchType,
        result: m.result,
        isDerby: isCommunityClub(them.name),
        winnerByPen: !!m.winnerByPen,
        winnerByDnf: !!m.winnerByDnf,
        us: { name: us.name, goals: Number(us.matchStats.goals) || 0, ...pens(us) },
        them: { name: them.name, goals: Number(them.matchStats.goals) || 0, ...pens(them) },
        players: us.players.map((p) => ({
            playerId: p.playerId, playerName: p.playerName, goals: p.goals || 0, assists: p.assists || 0,
            rating: p.rating || 0, manOfTheMatch: !!p.manOfTheMatch,
            counts: !m.voided && (p.secondsPlayed ?? 0) >= MIN_SECONDS_PLAYED,
        })),
    }
}

/** Solo los partidos recientes se anuncian (tras días sin sincronizar no sale el atasco entero) */
export const ANNOUNCE_MAX_AGE_SEC = 12 * 3600
export const isRecent = (m: Pick<IMatch, "timestamp">, now = Date.now()) => now / 1000 - m.timestamp <= ANNOUNCE_MAX_AGE_SEC

/** El aviso completo de un partido ya guardado: resumen y momentos con su historial de la base */
export async function buildMatchAnnouncement(m: IMatch): Promise<IMatchAnnouncement> {
    const summary = summarizeMatch(m)
    // Los anteriores que cuentan (no nulos), del más reciente al más antiguo, con lo justo
    const previous = await MatchModel.find(
        { timestamp: { $lt: m.timestamp }, voided: { $ne: true } },
        { result: 1, localTeam: 1, "localClub.players.playerId": 1, "localClub.players.goals": 1, "localClub.players.secondsPlayed": 1,
            "awayClub.players.playerId": 1, "awayClub.players.goals": 1, "awayClub.players.secondsPlayed": 1 },
    ).sort({ timestamp: -1 }).lean<IMatch[]>()

    const history = new Map<string, { games: number; goals: number }>()
    for (const pm of previous) {
        for (const p of ourSide(pm).players ?? []) {
            if ((p.secondsPlayed ?? 0) < MIN_SECONDS_PLAYED) continue
            const h = history.get(p.playerId) ?? { games: 0, goals: 0 }
            h.games++
            h.goals += Number(p.goals) || 0
            history.set(p.playerId, h)
        }
    }
    const players: PlayerHistory[] = ourSide(m).players.map((p) => ({
        playerId: p.playerId,
        playerName: p.playerName,
        prevGames: history.get(p.playerId)?.games ?? 0,
        prevGoals: history.get(p.playerId)?.goals ?? 0,
        goals: Number(p.goals) || 0,
        counts: (p.secondsPlayed ?? 0) >= MIN_SECONDS_PLAYED,
    }))
    return { ...summary, moments: matchMoments(m.result, players, previous.map((pm) => pm.result)) }
}
