import {
    MONTH_VOTE, lastVotedPeriod, localDay, lookOf, monthCandidates, monthDetails, monthOf, splitVotes, voteWindow, votingPeriod,
    type IMonthAward, type IMonthDetails, type IMonthWinner, type IMyMonthVote, type MonthFace
} from "@trueno-proclub-services/shared"
import { ClubTitlesModel, MonthAwardModel, MonthVoteModel, PlayerIdentityModel, hiddenPlayerIds } from "@trueno-proclub-services/shared/models"
import type { IMonthAwardDocument } from "@trueno-proclub-services/shared/models"
import * as ClubMemberService from "./clubMember.service.js"
import { markStep } from "./firstSteps.service.js"
import { getAppearances } from "./styleCatalog.service.js"

/**
 * La votación del jugador del mes (shared/monthAward.ts). Todo está en la base compartida, así que el api de
 * cualquier club responde lo mismo y vale para votar. Quien cuenta los votos al cerrar es el worker.
 *
 * El voto es secreto: de aquí solo sale cuántos hay, cómo se reparten sin decir entre quiénes y, a cada cuenta, el suyo.
 */

const rowsOf = (period: string) => Promise.all([ClubTitlesModel.find({ period }, { _id: 0, clubId: 1, clubName: 1, players: 1 }).lean(), hiddenPlayerIds()])
/** Sin los ocultos: a quien no quiere salir en las webs no se le vota */
const visible = (clubs: Parameters<typeof monthCandidates>[0], hidden: ReadonlySet<string>) => monthCandidates(clubs).filter((c) => !hidden.has(c.playerId))
const candidatesOf = async (period: string) => {
    const [clubs, hidden] = await rowsOf(period)
    return visible(clubs, hidden)
}
const countVoters = (period: string) => MonthVoteModel.countDocuments({ period })
const iso = (ms: number) => new Date(ms).toISOString()

type Split = NonNullable<IMonthAwardDocument["split"]>
/**
 * El reparto que se enseña: el guardado, hasta que sea otro día y haya bastantes votos nuevos. Con menos, quien cambia
 * el suyo vería qué parte se mueve y sabría de quién es. Está en la base para que los dos api enseñen el mismo
 */
async function getSplit(period: string, candidates: ReturnType<typeof visible>, saved: Split | null, now: Date): Promise<Split | null> {
    const day = localDay(now.getTime() / 1000).key
    if (saved?.day === day) return saved
    const votes = await MonthVoteModel.find({ period }, { _id: 0, userId: 1, candidateId: 1 }).lean()
    const min = saved ? saved.voters + MONTH_VOTE.splitNew : MONTH_VOTE.splitMin
    if (votes.length < min) return saved
    const players = await PlayerIdentityModel.find({ userId: { $in: votes.map((v) => v.userId) } }, { _id: 0, playerId: 1, userId: 1 }).lean()
    const next = splitVotes(candidates, votes, new Map(players.map((p) => [p.userId!, p.playerId])))
    if (!next || next.voters < min) return saved
    const split: Split = { ...next, at: now, day }
    await MonthAwardModel.updateOne({ period }, { $setOnInsert: { period } }, { upsert: true }).catch((err) => { if (err?.code !== 11000) throw err })
    // El otro api puede haberlo guardado ya: vale el primero
    const { modifiedCount } = await MonthAwardModel.updateOne({ period, "split.day": saved?.day ?? null }, { $set: { split } })
    return modifiedCount ? split : (await MonthAwardModel.findOne({ period }, { _id: 0, split: 1 }).lean())?.split ?? saved
}

/** La foto y el aspecto de cada uno, jueguen o no en este club */
export async function getFaces(playerIds: string[]): Promise<(playerId: string) => MonthFace> {
    if (!playerIds.length) return () => ({ imageUrl: null, points: 0, look: lookOf(0) })
    const [images, appearances] = await Promise.all([ClubMemberService.getImages(playerIds), getAppearances({ playerIds }, "")])
    const byId = new Map(appearances.map((a) => [a.playerId, a]))
    return (playerId) => {
        const a = byId.get(playerId)
        return {
            imageUrl: images.get(playerId) ?? null, points: a?.points ?? 0,
            look: a ? { frame: a.frame.key, background: a.background?.key ?? null, title: a.title } : lookOf(0),
        }
    }
}

export async function computeMonthAward(now = new Date()): Promise<IMonthAward> {
    const period = votingPeriod(now), last = lastVotedPeriod(now)
    const [candidates, voters, awards, voted] = await Promise.all([
        period ? candidatesOf(period) : [],
        period ? countVoters(period) : 0,
        MonthAwardModel.find({}, { _id: 0, period: 1, winner: 1, voters: 1, closedAt: 1, split: 1 }).sort({ period: -1 }).lean(),
        MonthVoteModel.exists({ period: last }),
    ])
    const closed = awards.filter((a) => a.closedAt)
    const [face, split] = await Promise.all([
        getFaces([...new Set([...candidates, ...closed.flatMap((a) => a.winner ?? [])].map((p) => p.playerId))]),
        // Si falla, se vota igual sin él
        period ? getSplit(period, candidates, awards.find((a) => a.period === period)?.split ?? null, now).catch((err) => { console.error("[Month award]", err); return null }) : null,
    ])
    const winners = closed.flatMap(({ period, winner, voters }): IMonthWinner[] => (winner ? [{ ...winner, ...face(winner.playerId), period, voters }] : []))
    const next = monthOf(now)
    return {
        voting: period && candidates.length
            ? { period, opensAt: iso(voteWindow(period).opensAt), closesAt: iso(voteWindow(period).closesAt), voters, split: split && { shares: split.shares, voters: split.voters, at: new Date(split.at).toISOString() }, candidates: candidates.map((c) => ({ ...c, ...face(c.playerId) })) }
            : null,
        next: { period: next, opensAt: iso(voteWindow(next).opensAt) },
        counting: voted && !closed.some((a) => a.period === last) ? last : null,
        current: winners.find((w) => w.period === closed[0]?.period) ?? null,
        winners,
    }
}

const TTL = 30_000
let cached: { at: number; award: Promise<IMonthAward> } | null = null
export const clearMonthAwardCache = () => { cached = null; cachedDetails = null }
/** Recalculado como mucho cada medio minuto: mientras se vota lo piden las dos webs */
export function getMonthAward(): Promise<IMonthAward> {
    if (!cached || Date.now() - cached.at > TTL) {
        const entry = { at: Date.now(), award: computeMonthAward() }
        entry.award.catch(() => { if (cached === entry) cached = null })
        cached = entry
    }
    return cached.award
}

/**
 * Los números de cada candidato por puesto y por club. Aparte de la votación porque pesa bastante más y las webs
 * de los clubes la piden solo para avisar de que se puede votar
 */
export async function computeMonthDetails(now = new Date()): Promise<IMonthDetails> {
    const period = votingPeriod(now)
    if (!period) return { period: null, candidates: [] }
    const [clubs, hidden] = await rowsOf(period)
    return { period, candidates: monthDetails(clubs, visible(clubs, hidden).map((c) => c.playerId)) }
}
let cachedDetails: { at: number; details: Promise<IMonthDetails> } | null = null
/** Como mucho cada medio minuto. No cambian al votar */
export function getMonthDetails(): Promise<IMonthDetails> {
    if (!cachedDetails || Date.now() - cachedDetails.at > TTL) {
        const entry = { at: Date.now(), details: computeMonthDetails() }
        entry.details.catch(() => { if (cachedDetails === entry) cachedDetails = null })
        cachedDetails = entry
    }
    return cachedDetails.details
}

const playerOf = async (userId: string) => (await PlayerIdentityModel.findOne({ userId }, { _id: 0, playerId: 1 }).lean())?.playerId ?? null

/** Mi voto en la votación abierta */
export async function getMyVote(userId: string, now = new Date()): Promise<IMyMonthVote> {
    const period = votingPeriod(now)
    const [playerId, vote, voters] = await Promise.all([
        playerOf(userId),
        period ? MonthVoteModel.findOne({ period, userId }, { _id: 0, candidateId: 1 }).lean() : null,
        period ? countVoters(period) : 0,
    ])
    return { period, playerId, candidateId: vote?.candidateId ?? null, voters }
}

/** Por qué no se puede votar: VOTE_CLOSED, NOT_LINKED, SELF_VOTE o NOT_A_CANDIDATE */
export class VoteError extends Error {}

/** Vota, o cambia el voto. Lanza VoteError */
export async function castVote(userId: string, candidateId: string, now = new Date()): Promise<IMyMonthVote> {
    const period = votingPeriod(now)
    if (!period) throw new VoteError("VOTE_CLOSED")
    const [playerId, candidates] = await Promise.all([playerOf(userId), candidatesOf(period)])
    if (!playerId) throw new VoteError("NOT_LINKED")
    if (playerId === candidateId) throw new VoteError("SELF_VOTE")
    if (!candidates.some((c) => c.playerId === candidateId)) throw new VoteError("NOT_A_CANDIDATE")
    const save = () => MonthVoteModel.updateOne({ period, userId }, { $set: { candidateId } }, { upsert: true })
    // Dos a la vez de la misma cuenta: el índice único rechaza el segundo, que ya encuentra la fila
    await save().catch((err) => { if (err?.code !== 11000) throw err; return save() })
    cached = null
    await markStep(userId, "month").catch((err) => console.error("[first steps]", err))
    return { period, playerId, candidateId, voters: await countVoters(period) }
}
