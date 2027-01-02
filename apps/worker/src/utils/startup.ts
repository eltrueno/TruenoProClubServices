import { recalculateAllPlayerStats } from "../services/playerStats.service.js";
import { syncAchievementDefinitions } from "../services/achievement.service.js";
import { PlayerStatsOfficialModel } from "@trueno-proclub-services/shared/models"
import { computePlayerStatsAverages } from "../services/averageStats.service.js";
import { migrateVoidMatches } from "../services/voidMatches.service.js";
import { syncAccountAchievements } from "../services/accountAchievement.service.js";
import { syncMonthVote } from "../services/monthAward.service.js";
import { syncTitles, titlesDue } from "../services/titles.service.js";
import { syncTotm, totmDelay } from "../services/totm.service.js";
import { runExclusive } from "./exclusive.js";
import { setWorkerStatus } from "../services/workerStatus.service.js";
import { drainPending, markLegacyProcessed } from "../services/processor.service.js";
import dotenv from "dotenv"

dotenv.config()
const CLUBID: number = Number(process.env.CLUBID) || 290776;
/** Cada cuánto mira si queda algo por procesar y los logros de cuenta (s) */
const WORKER_INTERVAL = Number(process.env.WORKER_INTERVAL) || 300;
const FORCE_RECALCULATE = process.env.FORCE_RECALCULATE === 'true';

/**
 * Arranque del worker y su vuelta periódica. Preguntar a EA ya no es suyo (apps/ingest): aquí se
 * procesa lo que guarda el ingest (services/processor.service.ts).
 */
function startWorker() {
    console.log("[Worker] Started!")
    setWorkerStatus({ clubId: CLUBID, startedAt: new Date() })

    // Al arrancar: definiciones de logros, lo pendiente del ingest y recalcular si hace falta
    // Todo lo que toca stats va por runExclusive (ver utils/exclusive.ts)
    runExclusive(async () => {
        // true = cambian logros que ya existían: los desbloqueados se rehacen desde cero
        const achievementsChanged = await syncAchievementDefinitions()
        // Lo de antes del ingest ya está procesado (una vez por base; no toca lo del ingest)
        await markLegacyProcessed()

        // Una sola vez: partidos nulos / abandonos de amistosos ya guardados (recalcula si la hace)
        const migrated = await migrateVoidMatches(CLUBID).catch((err) => {
            console.error("[Void matches] Migration error:", err)
            return false
        })

        // Lo que haya guardado el ingest mientras el worker estaba parado (antes de decidir si se recalcula:
        // el recálculo da por procesado lo pendiente, y así no se pierden sus socios ni su aviso)
        const drained = await drainPending(CLUBID)

        const statsCount = await PlayerStatsOfficialModel.countDocuments();

        if (migrated) {
            console.info("[Player Stats] Already recalculated by the void-matches migration.")
        } else if (statsCount === 0 || FORCE_RECALCULATE || achievementsChanged) {
            console.info(achievementsChanged
                ? "[Player Stats] Achievement definitions changed: recalculating stats and achievements from match history..."
                : "[Player Stats] Performing startup recalculation from match history...")
            await recalculateAllPlayerStats(CLUBID).catch(err =>
                console.error("[Player Stats] Recalculation error:", err)
            )
        } else {
            console.info("[Player Stats] Stats already present, skipping full recalculation. (Set FORCE_RECALCULATE=true to force it)");
        }

        console.info("[Average Stats] Performing startup recalculation...")
        await computePlayerStatsAverages().catch(err =>
            console.error("[Average Stats] Recalculation error:", err)
        )
        console.info("[Average Stats] Player averages recalculated")

        // Resumen de este club a la base compartida y logros de cuenta (no falla: avisa y sigue; si había
        // pendientes, ya lo ha hecho drainPending)
        if (!drained) await syncAccountAchievements(CLUBID)
        if (titlesDue()) await syncTitles(CLUBID)
        await syncMonthVote()
        await syncTotm(CLUBID)
    }, "startup").catch((err: unknown) => {
        console.error("[Worker] Startup error:", err)
    })

    // Cada intervalo: lo pendiente (por si se ha perdido algún aviso del ingest) y los logros de cuenta,
    // que cambian sin partidos (alguien se vincula, conecta Discord o se suscribe)
    setInterval(() => {
        void runExclusive(async () => {
            if (!(await drainPending(CLUBID))) await syncAccountAchievements(CLUBID)
            // Sin partidos nuevos, solo si ha cambiado el mes o hay un aviso esperando
            if (titlesDue()) await syncTitles(CLUBID)
            await syncMonthVote()
            await syncTotm(CLUBID)
        }, "periodic").catch((err: unknown) => console.error("[Worker] Vuelta periódica:", err))
        // El TOTM del derbi sale a su hora, no cuando toque la vuelta
        void totmDelay(WORKER_INTERVAL * 1000).then((delay) => {
            if (delay !== null) setTimeout(() => void runExclusive(() => syncTotm(CLUBID), "totm").catch((err: unknown) => console.error("[TOTM]", err)), delay)
        }).catch((err: unknown) => console.error("[TOTM] No se sabe cuándo sale:", err))
    }, WORKER_INTERVAL * 1000)
}

export { startWorker }
