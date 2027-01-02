import {
    TITLE_RACES, isClosed, maskHidden, monthOf, raceTitleName, titlePeriods,
    type AccountEventKind, type IAccountEventTitle, type IMatch, type ITitlePeriod, type TitleHolder, type TitleRaceKey, type TitleSource,
} from "@trueno-proclub-services/shared"
import { ClubTitlesModel, MatchModel, hiddenPlayerIds, type TitleNoticeState } from "@trueno-proclub-services/shared/models"
import { ourSide, theirSide } from "./matchAnnouncement.js"
import { publishTitleNotices } from "./notifyEvents.js"

/**
 * Títulos en juego del club (Pichichi, Mariscal, Zamora…), del mes y de la temporada: ver TITLE_RACES en shared/titles.ts.
 *
 * Se rehacen enteros desde los partidos y se guardan en la base compartida, así que un recálculo o un partido
 * nulo los deja bien solos. Lo único que no sale de los partidos es a quién se ha avisado (`notices`).
 */

/** Como mucho, un aviso al día por título: con dos muy igualados cambiaría de manos en cada partido */
const NOTICE_EVERY = 86_400_000

export interface TitleNotice {
    kind: Extract<AccountEventKind, "title" | "titleLost" | "titleWon">
    playerId: string
    playerName: string
    title: IAccountEventTitle
    rival?: string
}
type Notices = Partial<Record<TitleRaceKey, TitleNoticeState>>

/**
 * A quién avisar de un periodo. `silent`: la primera vez que se calculan en un club, solo se apunta.
 * `retryAt`: cuándo volver a mirar si hay un cambio que ha tenido que esperar.
 */
export function titleNotices({ period, races }: Pick<ITitlePeriod, "period" | "races">, clubName: string, before: Notices, now: Date, silent: boolean) {
    const closed = isClosed(period, now)
    const notices: Notices = {}
    const out: TitleNotice[] = []
    let retryAt = Infinity
    // El mes que acaba de terminar; de los de antes no se avisa (p. ej. un recálculo que cambia noviembre en marzo)
    const justClosed = closed && period === monthOf(new Date(now).setDate(0))

    for (const { key: race } of TITLE_RACES) {
        const holder: TitleHolder | null = races[race].holder
        const known = before[race]
        if (known) notices[race] = known
        const say = (kind: TitleNotice["kind"], who: { playerId: string; playerName: string }, rival?: string) =>
            holder && out.push({ kind, playerId: who.playerId, playerName: who.playerName, title: { race, period, name: raceTitleName(race, period, clubName), value: holder.value }, ...(rival ? { rival } : {}) })

        if (closed) {
            if (known?.closed) continue
            if (holder && justClosed && !silent) say("titleWon", holder)
            notices[race] = { playerId: holder?.playerId ?? null, at: now, closed: true }
            continue
        }
        if (!holder || holder.playerId === known?.playerId) continue
        if (silent) { notices[race] = { playerId: holder.playerId, at: null }; continue }
        const wait = known?.at ? new Date(known.at).getTime() + NOTICE_EVERY : 0
        if (wait > now.getTime()) { retryAt = Math.min(retryAt, wait); continue }
        say("title", holder)
        if (known?.playerId) say("titleLost", { playerId: known.playerId, playerName: "" }, holder.playerName)
        notices[race] = { playerId: holder.playerId, at: now }
    }
    return { notices, out, retryAt }
}

/** Cuándo hay que volver a hacerlo aunque no haya partidos: cambia el mes o hay un aviso esperando */
let due = { month: "", at: 0 }
export const titlesDue = (now = new Date()) => monthOf(now) !== due.month || now.getTime() >= due.at

/** Un partido como lo mira `titlePeriods`: los nuestros y contra quién */
export function titleSource(m: IMatch): TitleSource {
    const us = ourSide(m), them = theirSide(m)
    return { matchId: m.matchId, timestamp: m.timestamp, result: m.result, rival: them.name, score: [us.matchStats?.goals ?? 0, them.matchStats?.goals ?? 0], players: us.players ?? [] }
}

/** Los calcula, los guarda y devuelve los avisos que tocan */
export async function computeTitles(clubId: number, now = new Date()): Promise<TitleNotice[]> {
    const player = Object.fromEntries(["playerId", "playerName", "position", "secondsPlayed", "rating", "passesSuccess", "goals", "assists", "cleanSheet", "manOfTheMatch", "redCards", "shots", "passesMade", "tacklesMade", "tacklesSuccess", "goalsConceded", "saves"]
        .flatMap((f) => [[`localClub.players.${f}`, 1], [`awayClub.players.${f}`, 1]]))
    const [matches, saved] = await Promise.all([
        MatchModel.find({ voided: { $ne: true } }, { _id: 0, matchId: 1, timestamp: 1, result: 1, localTeam: 1, "localClub.name": 1, "awayClub.name": 1, "localClub.matchStats.goals": 1, "awayClub.matchStats.goals": 1, ...player }).sort({ timestamp: 1 }).lean<IMatch[]>(),
        ClubTitlesModel.find({ clubId }, { _id: 0, period: 1, notices: 1 }).lean(),
    ])
    const last = matches.at(-1)
    const periods = titlePeriods(matches.map(titleSource))
    const clubName = last ? ourSide(last).name : ""
    const before = new Map(saved.map((s) => [s.period, s.notices ?? {}]))

    const all: TitleNotice[] = []
    // El aviso al que pierde un título dice quién se lo ha quitado
    const hidden = await hiddenPlayerIds()
    let at = Infinity
    const writes = periods.map((p) => {
        const { notices, out, retryAt } = titleNotices(maskHidden(p, hidden), clubName, before.get(p.period) ?? {}, now, saved.length === 0)
        all.push(...out)
        at = Math.min(at, retryAt)
        return { updateOne: { filter: { clubId, period: p.period }, update: { $set: { ...p, clubId, clubName, notices } }, upsert: true } }
    })
    if (writes.length) await ClubTitlesModel.bulkWrite(writes as Parameters<typeof ClubTitlesModel.bulkWrite>[0])
    // Un mes que se ha quedado sin partidos (todos nulos)
    await ClubTitlesModel.deleteMany({ clubId, period: { $nin: periods.map((p) => p.period) } })
    due = { month: monthOf(now), at }
    return all
}

/** Tras procesar partidos, recalcular o cambiar de mes. No tumba nada si falla (p. ej. sin la base compartida): avisa y se reintenta */
export async function syncTitles(clubId: number): Promise<void> {
    try {
        await publishTitleNotices(await computeTitles(clubId))
    } catch (err) {
        due = { month: "", at: 0 }
        console.error("[Titles] Error:", err instanceof Error ? err.message : err)
    }
}
