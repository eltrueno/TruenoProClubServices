import {
    COMMUNITY_CLUB_NAMES, DERBY_PLAYER_FIELDS, TOTM, buildTotm, dueTotms, maskHidden, nextTotm, totmClosesAt, totmOpensAt, totmPeriod,
    type Derby, type IAdminTotm, type IMatch, type IMatchClub, type ITotmPlayerEvent, type TotmDocument, type TotmResult, type TotmSchedules
} from "@trueno-proclub-services/shared"
import { DerbyModel, MatchModel, TotmModel, hiddenPlayerIds, loadTotmSchedules } from "@trueno-proclub-services/shared/models"
import { ourSide, theirSide } from "./matchAnnouncement.js"
import { publishTotm, publishTotmNotices } from "./notifyEvents.js"

/**
 * El TOTM del derbi (shared/totm.ts): apunta los derbis de este club en la base compartida, cierra el mes a su hora
 * y avisa. Es uno para todos los clubes y hay un worker por club: lo cierra el primero que llega y el otro lo ve hecho.
 */

const DAY = 86_400_000
/** Si los workers han estado parados, el once sale igual, pero ya no se avisa */
const NOTICE_MAX_AGE = 4 * DAY

const derbyFilter = () => {
    const name = { $in: COMMUNITY_CLUB_NAMES.map((n) => new RegExp(`^\\s*${n}\\s*$`, "i")) }
    return { "localClub.name": name, "awayClub.name": name, timestamp: { $gte: totmOpensAt(TOTM.first) / 1000 } }
}
/** Un partido, como derbi: los dos clubes guardan lo mismo */
export function derbyOf(m: IMatch): Omit<Derby, "period" | "voidedIn"> {
    const us = ourSide(m), them = theirSide(m)
    const side = (c: IMatchClub) => ({
        clubId: Number(c.id), name: c.name, goals: c.matchStats?.goals ?? 0,
        players: (c.players ?? []).map((p) => Object.fromEntries(DERBY_PLAYER_FIELDS.map((f) => [f, p[f as keyof typeof p] ?? null]))) as unknown as Derby["sides"][number]["players"],
    })
    return {
        matchId: m.matchId, timestamp: m.timestamp, sides: [side(us), side(them)].sort((a, b) => a.clubId - b.clubId),
        // El resultado, y no los goles: también sabe de penaltis y abandonos
        winner: m.result === "win" ? Number(us.id) : m.result === "loose" ? Number(them.id) : null,
    }
}

/** El mes de un derbi: el suyo o, si ya se publicó sin él (se acaba de jugar o llega tarde), el siguiente */
async function periodFor({ matchId, timestamp }: Pick<Derby, "matchId" | "timestamp">, schedules: TotmSchedules): Promise<string> {
    let period = totmPeriod(timestamp * 1000, schedules)
    while (await TotmModel.exists({ period, closedAt: { $ne: null }, "matches.matchId": { $ne: matchId } })) period = nextTotm(period)
    return period
}

/** Apunta los que falten y quita o pone los que este club haya marcado como nulos. Devuelve cuántos ha cambiado */
export async function syncDerbies(clubId: number): Promise<number> {
    const [matches, rows, schedules] = await Promise.all([
        MatchModel.find(derbyFilter(), { matchId: 1, voided: 1 }).sort({ timestamp: 1 }).lean<Pick<IMatch, "matchId" | "voided">[]>(),
        DerbyModel.find({}, { _id: 0, matchId: 1, voidedIn: 1 }).lean(),
        loadTotmSchedules(),
    ])
    const saved = new Map(rows.map((r) => [r.matchId, r.voidedIn ?? []]))
    const fresh = matches.filter((m) => !saved.has(m.matchId)).map((m) => m.matchId)
    for (const match of fresh.length ? await MatchModel.find({ matchId: { $in: fresh } }).sort({ timestamp: 1 }).lean<IMatch[]>() : []) {
        const derby = derbyOf(match), period = await periodFor(derby, schedules)
        // Los dos workers a la vez: uno choca con el índice único y sigue
        await DerbyModel.updateOne({ matchId: derby.matchId }, { $setOnInsert: { ...derby, period } }, { upsert: true }).catch((err) => { if (err?.code !== 11000) throw err })
        // Si el mes se ha cerrado entremedias, al siguiente
        const now = await periodFor(derby, schedules)
        if (now !== period) await DerbyModel.updateOne({ matchId: derby.matchId, period }, { $set: { period: now } })
    }
    let changed = fresh.length
    for (const { matchId, voided } of matches) {
        if (!!voided === !!saved.get(matchId)?.includes(clubId)) continue
        await DerbyModel.updateOne({ matchId }, voided ? { $addToSet: { voidedIn: clubId } } : { $pull: { voidedIn: clubId } })
        changed++
    }
    return changed
}

const compute = async (period: string): Promise<TotmResult> => {
    const [derbies, hidden] = await Promise.all([DerbyModel.find({ period }, { _id: 0 }).lean<Derby[]>(), hiddenPlayerIds()])
    return buildTotm(period, derbies, hidden)
}
const ensureRow = (period: string) =>
    TotmModel.updateOne({ period }, { $setOnInsert: { period } }, { upsert: true }).catch((err) => { if (err?.code !== 11000) throw err })

/** A quién avisar: a los del once y a los de la cara B (solo llega a quien tiene la cuenta vinculada). `before`: los que ya estaban, que no se repiten */
function picksToNotify(t: TotmResult, before?: Pick<TotmResult, "eleven" | "jokes"> | null): Omit<ITotmPlayerEvent, "userId">[] {
    const all = (r: Pick<TotmResult, "eleven" | "jokes">) => [
        ...(r.eleven ?? []).map((p) => ({ playerId: p.playerId, playerName: p.playerName, period: t.period, position: p.position, rating: p.stats.rating, star: p.playerId === t.star })),
        ...(r.jokes ?? []).map((j) => ({ playerId: j.playerId, playerName: j.playerName, period: t.period, rating: j.stats.rating, star: false, joke: j.key })),
    ] satisfies Omit<ITotmPlayerEvent, "userId">[]
    const keyOf = (p: { playerId: string; joke?: string }) => `${p.playerId}:${p.joke ?? ""}`
    const had = new Set(before ? all(before).map(keyOf) : [])
    return all(t).filter((p) => !had.has(keyOf(p)))
}

/** Cierra los meses que ya tocaba publicar. Devuelve los que ha cerrado este worker */
export async function closeTotms(now = new Date()): Promise<string[]> {
    const due = dueTotms(now, await loadTotmSchedules())
    if (!due.length) return []
    const done = new Set((await TotmModel.find({ period: { $in: due }, closedAt: { $ne: null } }, { _id: 0, period: 1 }).lean()).map((t) => t.period))
    const mine: string[] = []
    // Del más viejo al más nuevo
    for (const period of due.filter((p) => !done.has(p)).reverse()) {
        const result = await compute(period)
        await ensureRow(period)
        const { modifiedCount } = await TotmModel.updateOne({ period, closedAt: null }, { $set: { ...result, closedAt: now } })
        if (!modifiedCount) continue
        mine.push(period)
        console.info(`[TOTM] ${period}: ${result.eleven.length ? `${result.eleven.length} en el once, con ${result.matches.length} derbis` : `sin once (${result.matches.length} derbis)`}`)
    }
    return mine
}

/** Los avisos que falten del último publicado: a los del once y la cara B, uno por persona; y el anuncio, uno por club */
export async function announceTotm(clubId: number, now = new Date()): Promise<void> {
    const schedules = await loadTotmSchedules(), [period] = dueTotms(now, schedules)
    if (!period || now.getTime() >= totmClosesAt(period, schedules) + NOTICE_MAX_AGE) return
    const totm = await TotmModel.findOne({ period, closedAt: { $ne: null } }, { _id: 0 }).lean()
    if (!totm?.eleven.length) return
    // Si RabbitMQ no lo acepta, se deja sin apuntar: se reintenta en la siguiente vuelta
    if (!totm.noticeAt && (await TotmModel.updateOne({ period, noticeAt: null }, { $set: { noticeAt: now } })).modifiedCount && !(await publishTotmNotices(picksToNotify(totm))))
        await TotmModel.updateOne({ period }, { $set: { noticeAt: null } })
    if (!totm.announcedIn?.includes(clubId) && await publishResult(totm)) await TotmModel.updateOne({ period }, { $addToSet: { announcedIn: clubId } })
}

/** A las webs abiertas y al bot de este club */
async function publishResult({ period, score, draws, matches, minGames, eleven, star, jokes, closedAt }: TotmDocument): Promise<boolean> {
    return publishTotm(maskHidden({ period, score, draws, matches, minGames, eleven, star, jokes, closedAt: new Date(closedAt!).toISOString() }, await hiddenPlayerIds()))
}

/** En cada vuelta, tras procesar partidos y tras recalcular. No tumba nada si falla (p. ej. sin la base compartida): se reintenta */
export async function syncTotm(clubId: number, now = new Date()): Promise<void> {
    try {
        await syncDerbies(clubId)
        await closeTotms(now)
        await announceTotm(clubId, now)
    } catch (err) {
        console.error("[TOTM] Error:", err instanceof Error ? err.message : err)
    }
}

/** Cuánto falta para publicar, si es antes de la siguiente vuelta: para salir a la hora y no unos minutos después */
export async function totmDelay(within: number, now = Date.now()): Promise<number | null> {
    const schedules = await loadTotmSchedules()
    const left = totmClosesAt(totmPeriod(now, schedules), schedules) - now
    return left <= within ? left + 1000 : null
}

/** Para el panel: los meses que ya tocaba publicar */
export async function listTotms(now = new Date()): Promise<IAdminTotm[]> {
    const [saved, schedules] = await Promise.all([TotmModel.find({ closedAt: { $ne: null } }, { _id: 0 }).lean(), loadTotmSchedules()])
    const rows = new Map(saved.map((t) => [t.period, t]))
    return dueTotms(now, schedules).slice(0, 12).map((period) => {
        const t = rows.get(period)
        return {
            period, closedAt: t ? new Date(t.closedAt!).toISOString() : null, matches: t?.matches.length ?? 0, players: t?.eleven.length ?? 0,
            star: t?.eleven.find((p) => p.playerId === t.star)?.playerName ?? null,
        }
    })
}

/** Rehace un mes ya publicado (p. ej. con un derbi marcado como nulo después). Solo avisa a quien entra nuevo; `announce`: otra vez al Discord de este club */
export async function redoTotm(clubId: number, period: string, announce: boolean, now = new Date()): Promise<{ players: number; joined: number; announced: boolean }> {
    await syncDerbies(clubId)
    const result = await compute(period)
    await ensureRow(period)
    await TotmModel.updateOne({ period, closedAt: null }, { $set: { closedAt: now } })
    // De una vez y con lo que había: si lo rehacen los dos workers a la vez, solo uno ve caras nuevas
    const before = await TotmModel.findOneAndUpdate({ period }, { $set: { ...result, noticeAt: now } }, { returnDocument: "before", projection: { _id: 0, closedAt: 1, eleven: 1, jokes: 1 } }).lean()
    const closedAt = before?.closedAt ?? now
    const fresh = picksToNotify(result, before), joined = fresh.filter((p) => !p.joke)
    await publishTotmNotices(fresh)
    const announced = announce && result.eleven.length > 0 && await publishResult({ ...result, closedAt })
    if (announced) await TotmModel.updateOne({ period }, { $addToSet: { announcedIn: clubId } })
    return { players: result.eleven.length, joined: joined.length, announced }
}
