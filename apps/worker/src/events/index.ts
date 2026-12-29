import type { MqConnection } from "@trueno-proclub-services/mq";
import { createMqConnection } from "../config/rabbitmq.config.js";
import { setupRpc } from "./rpc.js";
import { NewMatchEvent } from "./newMatchEvent.producer.js";
import { MilestoneEvent } from "./milestoneEvent.producer.js";
import { UniqueAchievementEvent } from "./achievementEvent.producer.js";
import { TOTWEvent } from "./totwEvent.producer.js";
import { EVENT_KEYS, EVENT_QUEUES, STATS_RECALCULATE_ROUTING_KEY, type IStatsRecalculatePayload } from "@trueno-proclub-services/shared";
import { onJobChange } from "../utils/jobs.js";
import { handleStatsRecalculate } from "../services/voidMatches.service.js";
import { runExclusive } from "../utils/exclusive.js";
import { processPending } from "../services/processor.service.js";

let mqManager: MqConnection
let matchProducer: NewMatchEvent
let milestoneProducer: MilestoneEvent
let uniqueAchievementProducer: UniqueAchievementEvent
let totwProducer: TOTWEvent

export async function setupRabbitmqProducers() {
    mqManager = createMqConnection()
    await mqManager.start()

    matchProducer = new NewMatchEvent(mqManager)
    milestoneProducer = new MilestoneEvent(mqManager)
    uniqueAchievementProducer = new UniqueAchievementEvent(mqManager)
    totwProducer = new TOTWEvent(mqManager)
    // Para el notifier (panel admin en directo): cada cambio de estado de un trabajo del panel
    onJobChange((job) => { void mqManager.publish(EVENT_KEYS.workerJob, job) })
}

/**
 * Avisos que el worker escucha, cada uno en su cola durable (si el worker está parado, esperan):
 * - `match.ingested` (del ingest): procesar los partidos pendientes;
 * - `stats.recalculate` (del api): recalcular, por la misma cola de runExclusive.
 * Los dos se pueden repetir sin contar nada dos veces: si fallan, se reintentan (packages/mq).
 */
export async function setupRabbitmqConsumers(clubId: number) {
    if (!mqManager) throw new Error('RabbitMQ not initialized');
    // RPC con el api (ping, sincronizar / recalcular desde el panel, mantenimientos): cola propia, aparte de los avisos
    await setupRpc(mqManager, clubId)
    // El aviso solo despierta: se procesa todo lo pendiente por orden de fecha (da igual cuál llegue)
    await mqManager.consume(EVENT_QUEUES.matchIngested, EVENT_KEYS.matchIngested, async () => { await processPending(clubId) })
    await mqManager.consume(EVENT_QUEUES.statsRecalculate, STATS_RECALCULATE_ROUTING_KEY, (content) =>
        runExclusive(() => handleStatsRecalculate(clubId, content as IStatsRecalculatePayload), "recalculate"))
}

/** La conexión, para los avisos sin productor propio (ver services/notifyEvents.ts) */
export function getMqManager() {
    if (!mqManager) throw new Error('RabbitMQ not initialized');
    return mqManager;
}

export function getMatchProducer() {
    if (!matchProducer) throw new Error('Match Producer not initialized');
    return matchProducer;
}

export function getMilestoneProducer() {
    if (!milestoneProducer) throw new Error('Milestone Producer not initialized');
    return milestoneProducer;
}

export function getAchievementProducer() {
    if (!uniqueAchievementProducer) throw new Error('Achievement Producer not initialized');
    return uniqueAchievementProducer;
}

export function getTOTWProducer() {
    if (!totwProducer) throw new Error('TOTW Producer not initialized');
    return totwProducer;
}
