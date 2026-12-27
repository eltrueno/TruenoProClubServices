import { MONTH_VOTE, countMonthVotes, lastVotedPeriod, monthCandidates, voteWindow, votingPeriod, type IAccountEventPayload } from "@trueno-proclub-services/shared"
import { ClubTitlesModel, MonthAwardModel, MonthVoteModel, PlayerIdentityModel } from "@trueno-proclub-services/shared/models"
import { publishMonthVoteNotices } from "./notifyEvents.js"

/**
 * La votación del jugador del mes (shared/monthAward.ts): avisa de que se puede votar, cuenta los votos al
 * cerrar y avisa a quien gana. Es una para todos los clubes y hay un worker por club, así que cada paso lo
 * hace el primero que lo apunta en `month_awards`; el otro lo ve hecho.
 */

const DAY = 86_400_000
/** Si los workers han estado parados, el resultado se cuenta igual, pero ya no se avisa */
const NOTICE_MAX_AGE = 4 * DAY
export type MonthVoteNotice = Pick<IAccountEventPayload, "userId" | "playerId" | "playerName" | "month" | "votes"> & { kind: "voteOpen" | "voteWon" }

/** Apunta un paso si nadie lo ha hecho aún; true si nos toca a nosotros */
async function claim(period: string, field: "closedAt" | "openNoticeAt" | "wonNoticeAt", now: Date, set: Record<string, unknown> = {}): Promise<boolean> {
    // La fila, si no está. Los dos workers a la vez: uno choca con el índice único y sigue
    await MonthAwardModel.updateOne({ period }, { $setOnInsert: { period } }, { upsert: true }).catch((err) => { if (err?.code !== 11000) throw err })
    const { modifiedCount } = await MonthAwardModel.updateOne({ period, [field]: null }, { $set: { ...set, [field]: now } })
    return modifiedCount === 1
}

const candidatesOf = async (period: string) =>
    monthCandidates(await ClubTitlesModel.find({ period }, { _id: 0, clubId: 1, clubName: 1, players: 1 }).lean())
const linkedPlayers = (filter: Record<string, unknown> = {}) =>
    PlayerIdentityModel.find({ userId: { $type: "string" }, ...filter }, { _id: 0, playerId: 1, userId: 1 }).lean()

/** Cuenta los votos de un mes y guarda el resultado */
async function closeVote(period: string, now: Date): Promise<void> {
    const [candidates, votes] = await Promise.all([candidatesOf(period), MonthVoteModel.find({ period }, { _id: 0, userId: 1, candidateId: 1 }).lean()])
    const players = await linkedPlayers({ userId: { $in: votes.map((v) => v.userId) } })
    const { winner, voters } = countMonthVotes(candidates, votes, new Map(players.map((p) => [p.userId!, p.playerId])))
    if (await claim(period, "closedAt", now, { winner, voters }))
        console.info(`[Month award] ${period}: ${winner ? `${winner.playerName} gana con ${winner.votes} de ${voters} votos` : "sin votos"}`)
}

/** Lo que toque ahora; devuelve los avisos que nos toca mandar */
export async function runMonthVote(now = new Date()): Promise<MonthVoteNotice[]> {
    const notices: MonthVoteNotice[] = []
    const at = now.getTime()

    const voting = votingPeriod(now)
    if (voting && at >= voteWindow(voting).opensAt + MONTH_VOTE.noticeHour * 3_600_000 && (await candidatesOf(voting)).length && await claim(voting, "openNoticeAt", now))
        for (const { userId, playerId } of await linkedPlayers()) notices.push({ kind: "voteOpen", userId: userId!, playerId, playerName: "", month: voting })

    // La última cerrada, si alguien votó o se llegó a abrir (la primera vez que se despliega no hay ninguna), y cualquiera que se quedase a medias
    const last = lastVotedPeriod(now)
    const [pending, voted] = await Promise.all([
        MonthAwardModel.find({ closedAt: null, period: { $lte: last } }, { _id: 0, period: 1 }).lean(),
        MonthVoteModel.exists({ period: last }),
    ])
    const closed = voted ? await MonthAwardModel.exists({ period: last, closedAt: { $ne: null } }) : true
    for (const period of new Set([...pending.map((p) => p.period), ...(closed ? [] : [last])])) await closeVote(period, now)

    const { closesAt } = voteWindow(last)
    if (at >= closesAt + MONTH_VOTE.noticeHour * 3_600_000 && at < closesAt + NOTICE_MAX_AGE) {
        const award = await MonthAwardModel.findOne({ period: last, closedAt: { $ne: null }, wonNoticeAt: null }).lean()
        if (award?.winner && await claim(last, "wonNoticeAt", now)) {
            const { playerId, playerName, votes } = award.winner
            const [player] = await linkedPlayers({ playerId })
            if (player) notices.push({ kind: "voteWon", userId: player.userId!, playerId, playerName, month: last, votes })
        }
    }
    return notices
}

/** En qué punto está: mientras no cambie, no hay nada que mirar */
export function voteStage(now: Date | number = Date.now()): string {
    const at = Number(now), voting = votingPeriod(at), period = voting ?? lastVotedPeriod(at)
    const { opensAt, closesAt } = voteWindow(period)
    return `${voting ? "open" : "closed"}:${period}:${at >= (voting ? opensAt : closesAt) + MONTH_VOTE.noticeHour * 3_600_000}`
}

let done = ""
/** En cada vuelta del worker, después de los títulos (de ahí salen las cifras del mes). No tumba nada si falla: se reintenta */
export async function syncMonthVote(now = new Date()): Promise<void> {
    const stage = voteStage(now)
    if (stage === done) return
    try {
        const notices = await runMonthVote(now)
        if (notices.length && !(await publishMonthVoteNotices(notices))) {
            // Sin RabbitMQ no ha salido ninguno: que no se pierda el de todo el mes
            await MonthAwardModel.updateOne({ period: notices[0]!.month }, { $set: { [notices[0]!.kind === "voteOpen" ? "openNoticeAt" : "wonNoticeAt"]: null } })
            return
        }
        done = stage
    } catch (err) {
        console.error("[Month award] Error:", err instanceof Error ? err.message : err)
    }
}
