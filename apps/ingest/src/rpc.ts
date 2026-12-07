import { readFileSync } from "node:fs"
import { hostname } from "node:os"
import { RpcServer, type MqConnection } from "@trueno-proclub-services/mq"
import type { IIngestPing, IngestRpc } from "@trueno-proclub-services/shared"
import { getJob, ingestReplicaQueue, INGEST_RPC_QUEUE, recentJobs, replicaName, startJob } from "@trueno-proclub-services/shared/jobs"
import { CLUBID, INTERVAL_SEC } from "./config/env.js"
import { isSyncing, runSync } from "./sync.js"

/**
 * Lo que el api puede pedir al ingest por RPC, en la cola `ingest.rpc`. La comparten todas las
 * réplicas (no es exclusiva): cada petición la atiende una.
 * - ping: vivo, versión, qué réplica y si está preguntando a EA;
 * - sincronizar ya: se acepta al momento como trabajo y el panel lo sigue con `ingest.job`.
 *
 * Los trabajos viven en la memoria de la réplica que los lleva: su id es `réplica~uuid` y cada réplica
 * contesta `ingest.job` también en su propia cola (`ingest.rpc.<réplica>`, exclusiva), que es donde
 * pregunta el api. Así, con varias réplicas, no responde por él otra que no lo conoce.
 */
export const REPLICA = replicaName(hostname())

const STARTED_AT = new Date()
const VERSION = (() => {
    try {
        return (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version?: string }).version ?? "?"
    } catch {
        return "?"
    }
})()

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function ingestPing(): IIngestPing {
    return {
        clubId: CLUBID,
        version: VERSION,
        node: process.version,
        instance: REPLICA,
        startedAt: STARTED_AT.toISOString(),
        uptimeSec: Math.round(process.uptime()),
        intervalSec: INTERVAL_SEC,
        syncing: isSyncing(),
        jobs: recentJobs(5),
    }
}

export async function setupRpc(mq: MqConnection): Promise<void> {
    const rpc = new RpcServer<IngestRpc>(mq, { queue: INGEST_RPC_QUEUE, exclusive: false })
    rpc.handle("ingest.ping", () => ingestPing())
    rpc.handle("ingest.sync", ({ requestedBy }) => startJob("sync", "Sincronizar con EA", requestedBy, async (started) => {
        started()
        console.info(`[Sync] Sincronización pedida desde el panel${requestedBy ? ` por ${requestedBy}` : ""}`)
        const r = await runSync("panel")
        if (r.error) throw new Error(r.error)
        return { summary: r.inserted ? plural(r.inserted, "partido nuevo", "partidos nuevos") : "Sin partidos nuevos", inserted: r.inserted }
    }, { idPrefix: `${REPLICA}~` }))
    rpc.handle("ingest.job", ({ id }) => getJob(id))
    await rpc.init()

    const own = new RpcServer<IngestRpc>(mq, { queue: ingestReplicaQueue(REPLICA), exclusive: true })
    own.handle("ingest.job", ({ id }) => getJob(id))
    await own.init()
}
