import { EVENT_KEYS } from "@trueno-proclub-services/shared"
import { onJobChange } from "@trueno-proclub-services/shared/jobs"
import dbConnect from "./config/mongodb.config.js"
import { createMqConnection } from "./config/rabbitmq.config.js"
import { CLUBID, INTERVAL_SEC } from "./config/env.js"
import { setupRpc } from "./rpc.js"
import { startScheduler, useMq } from "./sync.js"

/**
 * Ingest de un club: pregunta a EA cada INTERVAL_SEC, guarda los partidos nuevos (sin procesar) y los
 * datos de los socios, y avisa al worker con `match.ingested`. Se puede tener más de una réplica:
 * guardar es idempotente y el worker procesa por orden de fecha.
 */
async function main() {
    await dbConnect()
    console.log("Connection to database: OK")
    const mq = createMqConnection()
    await mq.start()
    console.log("Connection to rabbitmq: OK")
    useMq(mq)
    // Para el notifier (panel admin en directo): cada cambio de estado de un trabajo del panel
    onJobChange((job) => { void mq.publish(EVENT_KEYS.workerJob, job) })
    await setupRpc(mq)
    startScheduler()
    console.log(`[Ingest] Club ${CLUBID}: preguntando a EA cada ${INTERVAL_SEC} s`)
}

main().catch((e) => {
    console.error("[Ingest] No ha podido arrancar:", e)
    process.exit(1)
})
