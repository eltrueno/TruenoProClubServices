import type { IMatch } from "@trueno-proclub-services/shared"
import { MatchModel } from "@trueno-proclub-services/shared/models"
import { accumulateStatsFromMatch, recalculateAllPlayerStats } from "./playerStats.service.js"
import { upsertMembersFromMatch } from "./member.service.js"
import { computePlayerStatsAverages } from "./averageStats.service.js"
import { syncAccountAchievements } from "./accountAchievement.service.js"
import { buildMatchAnnouncement, isRecent } from "./matchAnnouncement.js"
import { getMatchProducer } from "../events/index.js"
import { publishMatchNotifications } from "./notifyEvents.js"
import { syncTitles } from "./titles.service.js"
import { syncTotm } from "./totm.service.js"
import { runExclusive } from "../utils/exclusive.js"

/**
 * Procesar los partidos que ha guardado el ingest (`processedAt: null`), **por orden de fecha**: las
 * rachas y los logros de calendario dependen del orden. Lo despierta `match.ingested`, y también se
 * mira al arrancar y cada intervalo (por si un aviso se ha perdido): el orden lo da la base, no la cola.
 *
 * Por cada partido: socios (el partido es lo único que trae el `playerId`), stats y logros (con sus
 * avisos), el aviso del partido para el bot y el notifier y los de las cuentas (su partido, sus
 * rachas y las del equipo: notifyEvents.ts). Al final, medias y logros de cuenta.
 *
 * Sumar un partido no se puede repetir (contaría dos veces). Por eso se apunta antes de empezar
 * (`processingAt`): si se queda a medias, por un error o porque el worker se cae, las stats se rehacen
 * enteras desde los partidos. Los logros de esos partidos salen igual, pero sin anunciarse. Si tampoco se
 * puede recalcular, lanza y los partidos siguen pendientes: el aviso se reintenta (packages/mq).
 */

/** Sin la cola de runExclusive: para quien ya está dentro (recálculo, arranque) */
export async function drainPending(clubId: number): Promise<number> {
    const pending = await MatchModel.find({ processedAt: null }).select("+processingAt").sort({ timestamp: 1 }).lean<(IMatch & { processingAt?: Date | null })[]>()
    if (!pending.length) return 0
    console.info(`[Processor] ${pending.length} partido(s) por procesar`)

    // true: las stats ya se han rehecho con todos los pendientes dentro; no se suman otra vez
    let recounted = false
    const recount = async (why: string) => {
        console.warn(`[Processor] ${why}: se rehacen las stats desde los partidos`)
        await recalculateAllPlayerStats(clubId)
        recounted = true
    }
    const halfDone = pending.find((m) => m.processingAt)
    if (halfDone) await recount(`El partido ${halfDone.matchId} se quedó a medias`)

    for (const match of pending) {
        try {
            await upsertMembersFromMatch(match, clubId)
        } catch (err) {
            console.error("[Processor] Socios del partido", match.matchId, err)
        }
        if (!recounted) {
            await MatchModel.updateOne({ _id: match.matchId }, { $set: { processingAt: new Date() } })
            try {
                await accumulateStatsFromMatch(match, clubId)
            } catch (err) {
                console.error("[Processor] Stats del partido", match.matchId, err)
                await recount(`Ha fallado el partido ${match.matchId}`)
            }
        }
        await MatchModel.updateOne({ _id: match.matchId }, { $set: { processedAt: new Date() }, $unset: { processingAt: 1 } })

        // Los nulos no se anuncian, ni los viejos (tras días sin sincronizar). Los amistosos sí: el bot
        // decide con los ajustes del club (todos, solo oficiales o solo derbis)
        if (!match.voided && isRecent(match)) {
            try {
                await getMatchProducer().publish(await buildMatchAnnouncement(match))
            } catch (err) {
                console.error("[Processor] No se ha podido anunciar el partido", match.matchId, err)
            }
        }
        // Para las cuentas (campana y push): el partido de cada uno, sus rachas y las del equipo
        await publishMatchNotifications(match)
    }

    await computePlayerStatsAverages().catch((err) => console.error("[Processor] Medias:", err))
    // Resumen del club a la base compartida y logros de cuenta (no falla: avisa y sigue)
    await syncAccountAchievements(clubId)
    await syncTitles(clubId)
    await syncTotm(clubId)
    console.info(`[Processor] ${pending.length} partido(s) procesado(s)`)
    return pending.length
}

/** Por la cola de lo que toca stats (no se pisa con un recálculo) */
export const processPending = (clubId: number) => runExclusive(() => drainPending(clubId), "process")

/**
 * Una sola vez por base: los partidos de antes de separar el ingest (sin `processedAt`) ya los
 * procesó el worker al guardarlos. Los del ingest llegan con `null`, así que no se tocan.
 */
export async function markLegacyProcessed(): Promise<void> {
    const r = await MatchModel.updateMany({ processedAt: { $exists: false } }, { $set: { processedAt: new Date() } })
    if (r.modifiedCount) console.info(`[Processor] ${r.modifiedCount} partido(s) de antes del ingest marcados como procesados`)
}
