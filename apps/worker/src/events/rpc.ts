import { readFileSync } from "node:fs"
import { RpcError, RpcServer, type MqConnection } from "@trueno-proclub-services/mq"
import { dueTotms, totmName, type IWorkerPing, type WorkerRpc } from "@trueno-proclub-services/shared"
import { exclusiveState, runExclusive } from "../utils/exclusive.js"
import { loadTotmSchedules } from "@trueno-proclub-services/shared/models"
import { getJob, recentJobs, startJob } from "../utils/jobs.js"
import { recalculateEverything } from "../services/voidMatches.service.js"
import { applyMaintenance, listMaintenance, maintenanceDeletes, maintenanceRecalculates, maintenanceTitle, previewMaintenance } from "../services/maintenance.js"
import { listTotms, redoTotm } from "../services/totm.service.js"

/**
 * Lo que el api puede pedir al worker por RPC (packages/mq, tipos en shared `WorkerRpc`):
 * - ping: vivo, versión, qué tiene en la cola y los últimos trabajos;
 * - recalcular: se acepta al momento como trabajo (utils/jobs.ts) y el panel lo sigue con
 *   `worker.job` (sincronizar con EA es del ingest, `ingest.sync`);
 * - mantenimientos y borrados (services/maintenance.ts): lista, vista previa y aplicar (también como trabajo);
 * - TOTM del derbi: los meses publicados y rehacer uno (como trabajo; sin volver a anunciarlo, salvo que se pida).
 */

const STARTED_AT = new Date()
/** Versión del package.json del worker (src/events o dist/events: los dos a dos niveles) */
const VERSION = (() => {
    try {
        return (JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version?: string }).version ?? "?"
    } catch {
        return "?"
    }
})()

export function workerPing(clubId: number): IWorkerPing {
    return {
        clubId,
        version: VERSION,
        node: process.version,
        startedAt: STARTED_AT.toISOString(),
        uptimeSec: Math.round(process.uptime()),
        queue: exclusiveState(),
        jobs: recentJobs(5),
    }
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export async function setupRpc(mq: MqConnection, clubId: number): Promise<void> {
    const rpc = new RpcServer<WorkerRpc>(mq)

    rpc.handle("worker.ping", () => workerPing(clubId))

    rpc.handle("worker.recalculate", ({ requestedBy }) => startJob("recalculate", "Recalcular stats", requestedBy, (started) =>
        runExclusive(async () => {
            started()
            console.info(`[Stats] Recálculo pedido desde el panel${requestedBy ? ` por ${requestedBy}` : ""}`)
            await recalculateEverything(clubId)
            return { summary: "Stats, logros y medias rehechos" }
        }, "recalculate")))

    rpc.handle("worker.job", ({ id }) => getJob(id))

    rpc.handle("maintenance.list", () => listMaintenance())
    rpc.handle("maintenance.preview", ({ name }) => previewMaintenance(name))
    rpc.handle("maintenance.apply", async ({ name, expected, requestedBy }) => {
        // Antes de aceptarlo: si ya no son los de la vista previa, se dice ya (no tras la cola)
        const now = await previewMaintenance(name)
        if (now.affected !== expected) throw new RpcError("bad_request", `Ha cambiado desde la vista previa (${expected} → ${now.affected}): vuelve a mirarlo`)
        const title = maintenanceTitle(name)
        return startJob("maintenance", title, requestedBy, (started) => runExclusive(async () => {
            started()
            const { changed } = await applyMaintenance(name, expected)
            if (changed && maintenanceRecalculates(name)) await recalculateEverything(clubId)
            if (maintenanceDeletes(name)) return { summary: changed ? `${plural(changed, "registro borrado", "registros borrados")}` : "Nada que borrar", changed }
            return {
                summary: changed ? `${plural(changed, "partido arreglado", "partidos arreglados")}${maintenanceRecalculates(name) ? " y stats recalculadas" : ""}` : "Nada que arreglar",
                changed,
            }
        }, "maintenance"))
    })

    rpc.handle("totm.list", () => listTotms())
    rpc.handle("totm.redo", async ({ period, announce, requestedBy }) => {
        if (!dueTotms(Date.now(), await loadTotmSchedules()).includes(period)) throw new RpcError("bad_request", `Mes no válido: ${period} (aaaa-mm, ya publicado)`)
        return startJob("totm", totmName(period), requestedBy, (started) => runExclusive(async () => {
            started()
            console.info(`[TOTM] Rehacer ${period} pedido desde el panel${requestedBy ? ` por ${requestedBy}` : ""}${announce ? " (se anuncia)" : ""}`)
            const { players, joined, announced } = await redoTotm(clubId, period, announce)
            if (!players) return { summary: "Pocos derbis ese mes: no hay once", players }
            return { summary: `Rehecho: ${players} en el once, ${joined ? plural(joined, "nuevo", "nuevos") : "los mismos"}${announced ? ". Anunciado en Discord" : ""}`, players, joined }
        }, "totm"))
    })

    await rpc.init()
}
