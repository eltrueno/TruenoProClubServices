import type { IMatch, IMatchClub, IMatchPlayer } from "./types/match.js"

/**
 * El partido aligerado para las listas largas (`/matches?view=list`): lo que enseñan la portada, /partidos y
 * el historial de un partido. La lista completa crece con cada partido y casi todo lo que traía (las stats de
 * los rivales, los tipos de parada…) no se usaba. Puro: tiene tests.
 */

/** Alguien pasó de ~117 min: hubo prórroga (el mismo umbral que EXTRA_TIME_SECONDS en packages/eafcapi) */
const EXTRA_TIME_SECONDS = 7000

export const MATCH_LIST_PLAYER_FIELDS = [
    "playerId", "playerName", "rating", "secondsPlayed", "goals", "assists", "manOfTheMatch",
    "shots", "passesMade", "passesSuccess", "tacklesMade", "tacklesSuccess", "saves",
] as const satisfies readonly (keyof IMatchPlayer)[]

export type IMatchListPlayer = Pick<IMatchPlayer, (typeof MATCH_LIST_PLAYER_FIELDS)[number]>
export type IMatchListClub = Omit<IMatchClub, "players"> & { players: IMatchListPlayer[] }

/** Del rival solo van en `players` quienes marcaron y el MVP */
export type IMatchListItem = Omit<IMatch, "localClub" | "awayClub"> & {
    localClub: IMatchListClub
    awayClub: IMatchListClub
    /** hubo prórroga (con los minutos de los dos equipos) */
    extraTime: boolean
}

const listPlayer = (p: IMatchPlayer) =>
    Object.fromEntries(MATCH_LIST_PLAYER_FIELDS.filter((f) => p[f] !== undefined).map((f) => [f, p[f]])) as unknown as IMatchListPlayer

export function toMatchListItem(m: IMatch): IMatchListItem {
    const localTeam = m.localTeam ?? true
    const club = (c: IMatchClub, ours: boolean): IMatchListClub => ({
        id: c.id,
        name: c.name,
        matchStats: c.matchStats,
        ...(c.penaltiesScore === undefined ? {} : { penaltiesScore: c.penaltiesScore }),
        players: (ours ? c.players : c.players.filter((p) => p.goals > 0 || p.manOfTheMatch)).map(listPlayer),
    })
    return {
        matchId: m.matchId,
        matchType: m.matchType,
        timestamp: m.timestamp,
        result: m.result,
        winnerByDnf: m.winnerByDnf,
        winnerByPen: m.winnerByPen ?? false,
        localTeam,
        voided: m.voided ?? false,
        voidedBy: m.voidedBy ?? null,
        extraTime: [...m.localClub.players, ...m.awayClub.players].some((p) => p.secondsPlayed >= EXTRA_TIME_SECONDS),
        localClub: club(m.localClub, localTeam),
        awayClub: club(m.awayClub, !localTeam),
    }
}
