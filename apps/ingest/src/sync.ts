import { EVENT_KEYS, type IMatchIngestedEvent, type IWorkerStatus, type IWorkerSyncEvent } from "@trueno-proclub-services/shared"
import { WORKER_STATUS_ID, WorkerStatusModel, loadClubSettings } from "@trueno-proclub-services/shared/models"
import type { MqConnection } from "@trueno-proclub-services/mq"
import { CLUBID, INTERVAL_SEC, PLATFORM } from "./config/env.js"
import { ingestRecentMatches } from "./matches.js"
import { syncMembersFromEA } from "./members.js"

/**
 * Una sincronización con EA: partidos y datos de los socios. La lanza el intervalo o el panel
 * («Sincronizar ahora», por RPC). En cada proceso, una cada vez: si llega otra mientras tanto, se
 * queda con la que está en marcha.
 */

export interface SyncResult { inserted: number; error?: string }

let mq: MqConnection | null = null
export const useMq = (conn: MqConnection) => { mq = conn }

/** Lo de la sincronización en el estado del club (lo lee el api para el panel). Nunca rompe nada */
const setStatus = (patch: Partial<IWorkerStatus>) =>
    WorkerStatusModel.updateOne({ _id: WORKER_STATUS_ID }, { $set: patch }, { upsert: true })
        .catch((err) => console.warn("[Status] No se ha podido guardar:", err instanceof Error ? err.message : err))

let running: Promise<SyncResult> | null = null
export const isSyncing = () => running !== null

export function runSync(trigger: string): Promise<SyncResult> {
    running ??= doSync(trigger).finally(() => { running = null })
    return running
}

async function doSync(trigger: string): Promise<SyncResult> {
    console.log(`[Sync] Preguntando a EA (${trigger})…`)
    let result: SyncResult = { inserted: 0 }
    try {
        const ids = await ingestRecentMatches(CLUBID, PLATFORM)
        result = { inserted: ids.length }
        if (ids.length) {
            console.info(`[Sync] ${ids.length} partido(s) nuevo(s): aviso al worker`)
            const event: IMatchIngestedEvent = { matchIds: ids, at: new Date().toISOString() }
            // Si RabbitMQ no está, el worker los coge igual al arrancar o con el siguiente aviso
            if (!(await mq?.publish(EVENT_KEYS.matchIngested, event))) console.warn("[Sync] No se ha podido avisar al worker (RabbitMQ)")
        }
        await syncMembersFromEA(CLUBID, PLATFORM)
    } catch (e) {
        result = { ...result, error: e instanceof Error ? e.message : String(e) }
        console.error("[Sync] Error:", e)
    }
    await setStatus({ clubId: CLUBID, intervalSec: INTERVAL_SEC, lastSyncAt: new Date(), lastSyncOk: !result.error, lastSyncError: result.error ?? null, lastSyncInserted: result.inserted })
    const done: IWorkerSyncEvent = { trigger, inserted: result.inserted, error: result.error ?? null, at: new Date().toISOString() }
    void mq?.publish(EVENT_KEYS.workerSync, done)
    return result
}

/** Cada INTERVAL_SEC, salvo con la sincronización en pausa (ajustes del club; «Sincronizar ahora» sí va) */
export function startScheduler(): void {
    let pausedLogged = false
    const tick = async () => {
        const settings = await loadClubSettings().catch(() => null)
        if (settings?.worker.syncPaused) {
            if (!pausedLogged) console.info("[Sync] Sincronización automática en pausa (ajustes del club)")
            pausedLogged = true
            return
        }
        pausedLogged = false
        void runSync("scheduled")
    }
    // Una al arrancar (tras un momento, con RabbitMQ ya listo) y luego cada intervalo
    setTimeout(() => void tick(), 5_000)
    setInterval(() => void tick(), INTERVAL_SEC * 1000)
}
