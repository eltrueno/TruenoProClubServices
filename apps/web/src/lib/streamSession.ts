import type { ClubMatchListEntity } from "@/model/match/ClubMatchEntity"

/** Lo que lleva el club en un directo (LiveNow). Sin red ni Vue: tiene tests */
export interface StreamPlayer { playerId: string; name: string; matches: number; goals: number; assists: number }
export interface StreamSession {
    /** del más nuevo al más viejo, también los nulos */
    matches: ClubMatchListEntity[]
    wins: number
    ties: number
    losses: number
    goalsFor: number
    goalsAgainst: number
    /** quién ha jugado, el que más partidos lleva primero */
    players: StreamPlayer[]
}

/** Los partidos que han acabado desde que empezó el directo. Los nulos salen, pero no cuentan en el balance */
export function streamSession(list: ClubMatchListEntity[], startedAt: string): StreamSession {
    const since = new Date(startedAt).getTime() / 1000
    const matches = list.filter((m) => m.timestamp >= since).sort((a, b) => b.timestamp - a.timestamp)
    const s: StreamSession = { matches, wins: 0, ties: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, players: [] }
    const byId = new Map<string, StreamPlayer>()
    for (const m of matches) {
        if (!m.counts) continue
        if (m.result === "win") s.wins++
        else if (m.result === "loose") s.losses++
        else s.ties++
        s.goalsFor += m.ourClub.matchStats.goals
        s.goalsAgainst += m.opponentClub.matchStats.goals
        for (const p of m.ourClub.players) {
            if (!p.playerId || !p.played) continue
            // Del más nuevo al más viejo: el nombre que queda es el último que usó
            const player = byId.get(p.playerId) ?? { playerId: p.playerId, name: p.playerName, matches: 0, goals: 0, assists: 0 }
            player.matches++
            player.goals += p.goals
            player.assists += p.assists
            byId.set(p.playerId, player)
        }
    }
    s.players = [...byId.values()].sort((a, b) => b.matches - a.matches || b.goals + b.assists - (a.goals + a.assists) || a.name.localeCompare(b.name))
    return s
}

/** Cuánto lleva: «12 min», «2 h 05 min» */
export function streamTime(startedAt: string, now: number): string {
    const min = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 60_000))
    return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`
}
