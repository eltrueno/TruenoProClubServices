import {
    EVENT_KEYS, MIN_SECONDS_PLAYED, activeStreaks, countsForStats, endedStreaks,
    type EndedStreak, type IAccountEventPayload, type IMatch, type IPlayerMatchEvent, type ITeamStreakEvent, type ITOTW, type ITotwPlayerEvent, type Streak, type StreakMatch,
} from "@trueno-proclub-services/shared"
import { ClubMemberModel, MatchModel, PlayerIdentityModel } from "@trueno-proclub-services/shared/models"
import { isRecent, ourSide, summarizeMatch } from "./matchAnnouncement.js"
import { getMqManager } from "../events/index.js"
import type { MonthVoteNotice } from "./monthAward.service.js"
import type { TitleNotice } from "./titles.service.js"

/**
 * Lo que el notifier convierte en notificaciones de cada cuenta (campana y push), calculado aquí al
 * procesar cada partido, **en orden** (las rachas dependen de él):
 * - `player.match`: a cada jugador vinculado que ha jugado (y le cuenta), su partido y sus rachas;
 * - `team.streak`: las rachas del equipo (victorias y sin perder), para las cuentas del club;
 * - `totw.player`: a cada jugador vinculado del equipo de la semana;
 * - `account.update` (`level`): a quien sube de nivel de CasePuntos (ver accountAchievement.service);
 * - `account.update` (`title`, `titleLost`, `titleWon`): los títulos en juego (ver titles.service);
 * - `account.update` (`voteOpen`, `voteWon`): el jugador del mes (ver monthAward.service).
 * Solo de partidos recientes (como `match.new`): al ponerse al día tras días sin sincronizar no se
 * avisa de lo viejo. Lo puro (rachas a partir de los partidos) tiene tests.
 */

/** Partidos del club que se miran hacia atrás para las rachas (de sobra para cualquier racha razonable) */
const STREAK_WINDOW = 200

/** Un partido, con lo justo para las rachas: el resultado y los nuestros */
export interface StreakSource {
    timestamp: number
    result: StreakMatch["result"]
    players: { playerId: string; secondsPlayed?: number | null; goals?: number | null; assists?: number | null; manOfTheMatch?: boolean | null }[]
}

/** Los partidos de un jugador que le cuentan (jugó lo mínimo), para sus rachas */
export function playerRows(matches: StreakSource[], playerId: string): StreakMatch[] {
    return matches.flatMap((m) => {
        const p = m.players.find((x) => x.playerId === playerId)
        if (!p || (p.secondsPlayed ?? 0) < MIN_SECONDS_PLAYED) return []
        return [{ timestamp: m.timestamp, result: m.result, goals: Number(p.goals) || 0, assists: Number(p.assists) || 0, mvp: !!p.manOfTheMatch }]
    })
}

/** Del equipo solo el resultado: así solo salen victorias y sin perder */
export const teamRows = (matches: StreakSource[]): StreakMatch[] =>
    matches.map((m) => ({ timestamp: m.timestamp, result: m.result, goals: 0, assists: 0, mvp: false }))

/** Las rachas tras el último de `rows` (en marcha y cortadas por él) */
export function streaksOf(rows: StreakMatch[]): { active: Streak[]; ended: EndedStreak[] } {
    return { active: activeStreaks(rows), ended: endedStreaks(rows) }
}

/** Los partidos que cuentan hasta este (incluido), del más reciente al más antiguo */
async function recentMatches(upTo: number): Promise<StreakSource[]> {
    const docs = await MatchModel.find(
        { timestamp: { $lte: upTo }, voided: { $ne: true } },
        { timestamp: 1, result: 1, localTeam: 1, "localClub.players": 1, "awayClub.players": 1 },
    ).sort({ timestamp: -1 }).limit(STREAK_WINDOW).lean<IMatch[]>()
    return docs.map((m) => ({ timestamp: m.timestamp, result: m.result, players: ourSide(m).players ?? [] }))
}

/** playerId → cuenta vinculada, de esos jugadores */
async function linkedAccounts(playerIds: string[]): Promise<Map<string, string>> {
    if (!playerIds.length) return new Map()
    const rows = await PlayerIdentityModel.find({ playerId: { $in: playerIds }, userId: { $type: "string" } }, { _id: 0, playerId: 1, userId: 1 }).lean()
    return new Map(rows.flatMap((r) => (r.userId ? [[r.playerId, r.userId] as [string, string]] : [])))
}

const publish = async (key: string, payload: unknown) => {
    const ok = await getMqManager().publish(key, payload)
    if (!ok) console.warn(`[Notify] '${key}' NO publicado`)
    return ok
}

/** Tras procesar un partido: sus avisos para las cuentas (no falla: avisa y sigue) */
export async function publishMatchNotifications(match: IMatch): Promise<void> {
    if (!countsForStats(match) || !isRecent(match)) return
    try {
        const history = await recentMatches(match.timestamp)
        const summary = summarizeMatch(match)
        const { matchId, timestamp, matchType, result, us, them } = summary

        // Cada jugador vinculado que ha jugado lo mínimo
        const played = summary.players.filter((p) => p.counts)
        const accounts = await linkedAccounts(played.map((p) => p.playerId))
        for (const p of played) {
            const userId = accounts.get(p.playerId)
            if (!userId) continue
            const event: IPlayerMatchEvent = {
                userId, playerId: p.playerId, playerName: p.playerName,
                match: { matchId, timestamp, matchType, result, us, them },
                goals: p.goals, assists: p.assists, rating: p.rating, mvp: p.manOfTheMatch,
                streaks: streaksOf(playerRows(history, p.playerId)),
            }
            await publish(EVENT_KEYS.playerMatch, event)
        }

        // El equipo, a las cuentas del club (si hay alguna racha que contar)
        const team = streaksOf(teamRows(history))
        if (team.active.length || team.ended.length) {
            const members = await ClubMemberModel.distinct("playerId")
            const userIds = [...new Set((await linkedAccounts(members as string[])).values())]
            if (userIds.length) {
                const event: ITeamStreakEvent = { matchId, timestamp, userIds, active: team.active, ended: team.ended }
                await publish(EVENT_KEYS.teamStreak, event)
            }
        }
    } catch (err) {
        console.error("[Notify] Avisos del partido", match.matchId, err)
    }
}

/** A quien ha subido de nivel */
export async function publishLevelUps(ups: Pick<IAccountEventPayload, "userId" | "playerId" | "level" | "points">[]): Promise<void> {
    if (!ups.length) return
    // Puede no jugar en este club: entonces va sin nombre
    const members = await ClubMemberModel.find({ playerId: { $in: ups.map((u) => u.playerId) } }, { playerId: 1, playerName: 1 }).lean()
    const nameOf = new Map(members.map((m) => [m.playerId, m.playerName]))
    for (const up of ups) {
        const event: IAccountEventPayload = { kind: "level", ...up, playerName: nameOf.get(up.playerId) ?? "", at: new Date().toISOString() }
        await publish(EVENT_KEYS.accountUpdate, event)
    }
}

/** A quien se lleva un título en juego, a quien se lo quitan y a quien lo gana al acabar el mes, si tienen cuenta */
export async function publishTitleNotices(notices: TitleNotice[]): Promise<void> {
    if (!notices.length) return
    const accounts = await linkedAccounts([...new Set(notices.map((n) => n.playerId))])
    for (const notice of notices) {
        const userId = accounts.get(notice.playerId)
        if (!userId) continue
        const event: IAccountEventPayload = { ...notice, userId, at: new Date().toISOString() }
        await publish(EVENT_KEYS.accountUpdate, event)
    }
}

/** La votación del jugador del mes: a todas las cuentas con jugador cuando abre, y a quien gana. false: no ha salido ninguno */
export async function publishMonthVoteNotices(notices: MonthVoteNotice[]): Promise<boolean> {
    let sent = false
    for (const notice of notices) {
        const event: IAccountEventPayload = { ...notice, at: new Date().toISOString() }
        if (await publish(EVENT_KEYS.accountUpdate, event)) sent = true
    }
    return sent
}

/** Tras guardar un TOTW: a cada jugador vinculado del equipo de la semana (no falla) */
export async function publishTotwNotifications(totw: ITOTW): Promise<void> {
    try {
        const best = totw.bestPlayers ?? []
        const accounts = await linkedAccounts(best.map((p) => p.playerId))
        for (const p of best) {
            const userId = accounts.get(p.playerId)
            if (!userId) continue
            const event: ITotwPlayerEvent = {
                userId, playerId: p.playerId, playerName: p.playerName, weekIso: totw.weekIso, weekNumber: totw.weekNumber,
                position: p.position, avgRating: p.avgRating,
            }
            await publish(EVENT_KEYS.totwPlayer, event)
        }
    } catch (err) {
        console.error("[Notify] Avisos del TOTW", totw.weekIso, err)
    }
}
