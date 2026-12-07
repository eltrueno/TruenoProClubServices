import { randomUUID } from "node:crypto"
import type { IWorkerJob, WorkerJobKind } from "./types/admin.js"

/**
 * Trabajos largos pedidos desde el panel (sincronizar, recalcular, aplicar un mantenimiento). El RPC
 * contesta al momento con el trabajo "en cola" y el panel lo va consultando (`worker.job` o
 * `ingest.job`) hasta que acaba. En memoria, en cada proceso: si se reinicia, se pierden (el panel lo
 * dice así). Lo usan el worker y el ingest (`@trueno-proclub-services/shared/jobs`, solo Node).
 *
 * Quien lanza el trabajo pasa `run(started)`: lo mete él en la cola de runExclusive y llama a
 * `started()` cuando de verdad empieza (hasta entonces sigue "en cola").
 */

const MAX_KEPT = 30
const jobs = new Map<string, IWorkerJob>()

/** Quien quiera enterarse de cada cambio de estado (el worker lo publica para el notifier) */
let onChange: ((job: IWorkerJob) => void) | null = null
export const onJobChange = (fn: (job: IWorkerJob) => void) => { onChange = fn }
const changed = (job: IWorkerJob) => {
    try {
        onChange?.(copy(job))
    } catch (err) {
        console.warn("[Jobs] Aviso de cambio fallido:", err)
    }
}

export type JobResult = { summary: string; [key: string]: unknown }

const copy = (j: IWorkerJob): IWorkerJob => ({ ...j, result: j.result ? { ...j.result } : j.result })

function keep(job: IWorkerJob) {
    jobs.set(job.id, job)
    // Los más viejos fuera (el Map guarda el orden de entrada)
    while (jobs.size > MAX_KEPT) jobs.delete(jobs.keys().next().value!)
}

/**
 * Lanza un trabajo y lo devuelve ya, en cola. Si ya hay uno igual esperando (mismo tipo y misma
 * etiqueta, aún sin empezar), devuelve ese: pulsar dos veces no encola dos. `idPrefix`: el ingest pone
 * delante su réplica (`réplica~uuid`), para que el api sepa a cuál preguntar por él.
 */
export function startJob(kind: WorkerJobKind, label: string, requestedBy: string | null, run: (started: () => void) => Promise<JobResult>, opts: { idPrefix?: string } = {}): IWorkerJob {
    const waiting = [...jobs.values()].find((j) => j.kind === kind && j.label === label && j.state === "queued")
    if (waiting) return copy(waiting)

    const job: IWorkerJob = {
        id: `${opts.idPrefix ?? ""}${randomUUID()}`, kind, label, state: "queued", requestedBy,
        queuedAt: new Date().toISOString(), startedAt: null, finishedAt: null, result: null, error: null,
    }
    keep(job)
    changed(job)
    const started = () => {
        job.state = "running"
        job.startedAt = new Date().toISOString()
        changed(job)
    }
    run(started).then(
        (result) => { job.state = "done"; job.result = result },
        (err: unknown) => {
            job.state = "failed"
            job.error = err instanceof Error ? err.message : String(err)
            console.error(`[Jobs] ${label} falló:`, err)
        },
    ).finally(() => {
        job.finishedAt = new Date().toISOString()
        changed(job)
    })
    return copy(job)
}

export const getJob = (id: string): IWorkerJob | null => {
    const j = jobs.get(id)
    return j ? copy(j) : null
}

/** Los últimos, del más reciente al más antiguo */
export const recentJobs = (n = 5): IWorkerJob[] => [...jobs.values()].slice(-n).reverse().map(copy)

/** Para los tests */
export const clearJobs = () => jobs.clear()

// ── Réplicas del ingest: cada una contesta también en su propia cola, para lo que solo sabe ella ──
/** La cola que comparten todas las réplicas del ingest (ping, sincronizar) */
export const INGEST_RPC_QUEUE = "ingest.rpc"
/** Nombre de réplica apto para cola e id (el hostname del contenedor, sin raros) */
export const replicaName = (host: string) => host.replace(/[^\w.-]/g, "-").slice(0, 60) || "ingest"
/** La cola propia de una réplica (`ingest.rpc.<réplica>`): ahí se pregunta por sus trabajos */
export const ingestReplicaQueue = (replica: string) => `${INGEST_RPC_QUEUE}.${replica}`
/** La réplica de un trabajo del ingest (`réplica~uuid`), o null si es del worker */
export const jobReplica = (id: string): string | null => {
    const i = id.indexOf("~")
    return i > 0 ? id.slice(0, i) : null
}
