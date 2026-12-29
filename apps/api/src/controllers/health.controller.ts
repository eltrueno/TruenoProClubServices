import type { Request, Response } from "express"
import mongoose from "mongoose"
import type { IClubHealth, IWorkerStatus } from "@trueno-proclub-services/shared"
import { WorkerStatusModel, WORKER_STATUS_ID } from "@trueno-proclub-services/shared/models"

const CLUB_ID = Number(process.env.CLUBID) || 0
/** Lo que se espera a la base antes de darla por caída */
const TIMEOUT_MS = 3000

/** Con la base desconectada, mongoose deja las consultas esperando: por eso se mira antes y con tiempo máximo */
async function readSync(): Promise<IWorkerStatus | null> {
    if (mongoose.connection.readyState !== 1) throw new Error("sin conexión con la base")
    let timer: NodeJS.Timeout | undefined
    try {
        return await Promise.race([
            WorkerStatusModel.findById(WORKER_STATUS_ID, { lastSyncAt: 1, lastSyncOk: 1, intervalSec: 1 }).maxTimeMS(TIMEOUT_MS).lean<IWorkerStatus>(),
            new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("la base no contesta")), TIMEOUT_MS) }),
        ])
    } finally {
        clearTimeout(timer)
    }
}

/**
 * GET /health: si el api funciona y llega a su base, y cuándo se preguntó a EA por última vez. Lo mira la
 * página de estado (apps/status). Público: sin motivos ni nada interno. 503 si la base no contesta.
 */
export async function getHealth(_req: Request, res: Response) {
    res.setHeader("Cache-Control", "no-store")
    let health: IClubHealth
    try {
        const s = await readSync()
        health = {
            clubId: CLUB_ID,
            db: true,
            sync: s?.lastSyncAt ? { at: new Date(s.lastSyncAt).toISOString(), ok: s.lastSyncOk !== false, intervalSec: s.intervalSec ?? null } : null,
        }
    } catch (err) {
        console.error("[Health]", err instanceof Error ? err.message : err)
        health = { clubId: CLUB_ID, db: false, sync: null }
    }
    const code = health.db ? 200 : 503
    res.status(code).json({ status: { code, message: health.db ? "Ok" : "DB_UNAVAILABLE" }, response: health })
}
