import type { NextFunction, Request, Response } from "express"
import { TOTM_NOTICE_MINUTES, parseTotmSchedule, totmName } from "@trueno-proclub-services/shared"
import type { IAdminIngestHealth, IAdminStatus, IAdminWorkerHealth, IWorkerJob, IWorkerStatus } from "@trueno-proclub-services/shared"
import { RpcError } from "@trueno-proclub-services/mq"
import { ClubMemberModel, LinkRequestModel, MatchModel, WorkerStatusModel, WORKER_STATUS_ID } from "@trueno-proclub-services/shared/models"
import { ingestReplicaQueue, jobReplica } from "@trueno-proclub-services/shared/jobs"
import { eventsEnabled, failedEvents, ingestRpc, listFailedEvents, rpc } from "../services/events.service.js"
import { listAdminActions, logAdminAction } from "../services/adminAudit.service.js"
import * as TotmService from "../services/totm.service.js"

const ok = (res: Response, response: unknown) => res.json({ status: { code: 200, message: "Ok" }, response })
const CLUB_ID = Number(process.env.CLUBID) || 0

/** GET /admin/status: cómo está el club (worker, partidos, miembros, RabbitMQ) */
async function getStatus(_req: Request, res: Response, next: NextFunction) {
    try {
        const [worker, matches, members, last, failed] = await Promise.all([
            WorkerStatusModel.findById(WORKER_STATUS_ID).lean<IWorkerStatus & { _id?: string }>(),
            MatchModel.countDocuments(),
            ClubMemberModel.countDocuments(),
            MatchModel.findOne({}, { matchId: 1, timestamp: 1 }).sort({ timestamp: -1 }).lean<{ matchId: number; timestamp: number }>(),
            // Sin RabbitMQ no se sabe; el resto del estado sale igual
            failedEvents.count().catch(() => null),
        ])
        if (worker) delete worker._id
        const status: IAdminStatus = {
            clubId: CLUB_ID,
            worker: worker ?? null,
            matches,
            members,
            lastMatch: last ? { matchId: last.matchId, timestamp: last.timestamp } : null,
            events: eventsEnabled(),
            failedEvents: failed,
            serverTime: new Date().toISOString(),
        }
        ok(res, status)
    } catch (err) {
        next(err)
    }
}

/** Un ping por RPC (5 s como mucho) → `alive: true` con lo que diga, o `alive: false` con el motivo */
async function health<T extends object>(ping: () => Promise<T>): Promise<({ alive: true; latencyMs: number } & T) | { alive: false; reason: "disabled" | "unavailable" | "timeout" | "error"; message: string }> {
    const started = Date.now()
    try {
        const data = await ping()
        return { alive: true, latencyMs: Date.now() - started, ...data }
    } catch (err) {
        const code = err instanceof RpcError ? err.code : "error"
        const reason = !eventsEnabled() ? "disabled" : code === "timeout" ? "timeout" : code === "unavailable" ? "unavailable" : "error"
        return { alive: false, reason, message: err instanceof Error ? err.message : String(err) }
    }
}

/**
 * GET /admin/worker: ping al worker por RPC. Siempre 200: `alive: false` con el motivo si no contesta
 * (sin RabbitMQ, worker parado, no responde a tiempo).
 */
async function getWorkerHealth(_req: Request, res: Response, next: NextFunction) {
    try {
        const h: IAdminWorkerHealth = await health(() => rpc.call("worker.ping", undefined, { timeoutMs: 5000 }))
        ok(res, h)
    } catch (err) {
        next(err)
    }
}

/** GET /admin/ingest: lo mismo con el ingest (contesta una de sus réplicas) */
async function getIngestHealth(_req: Request, res: Response, next: NextFunction) {
    try {
        const h: IAdminIngestHealth = await health(() => ingestRpc.call("ingest.ping", undefined, { timeoutMs: 5000 }))
        ok(res, h)
    } catch (err) {
        next(err)
    }
}

/**
 * Error del RPC con el worker (o el ingest) → respuesta HTTP: 503 si no está o no contesta, 409 si la
 * petición ya no vale (p. ej. la vista previa de un mantenimiento ha cambiado), 500 si su handler ha
 * fallado. Va con `message` legible para el panel.
 */
function sendRpcError(res: Response, err: unknown, who: "WORKER" | "INGEST" | "EVENTS" = "WORKER"): boolean {
    if (!(err instanceof RpcError)) return false
    const [http, code] = err.code === "unavailable" ? [503, `${who}_UNAVAILABLE`]
        : err.code === "timeout" ? [503, `${who}_TIMEOUT`]
            : err.code === "bad_request" ? [409, `${who}_CONFLICT`]
                : err.code === "unknown_method" ? [501, `${who}_OUTDATED`]
                    : [500, `${who}_ERROR`]
    res.status(http).json({ status: { code: http, message: code }, message: err.message })
    return true
}

/** POST /admin/sync: el ingest pregunta ya a EA. Devuelve el trabajo (`IWorkerJob`), que se sigue con /admin/jobs/:id */
async function syncNow(req: Request, res: Response, next: NextFunction) {
    try {
        const job = await ingestRpc.call("ingest.sync", { requestedBy: req.user?.id ?? null })
        await logAdminAction(req, "worker.sync")
        ok(res, job)
    } catch (err) {
        if (!sendRpcError(res, err, "INGEST")) next(err)
    }
}

/** POST /admin/recalculate: el worker rehace stats, logros y medias. Devuelve el trabajo */
async function recalculate(req: Request, res: Response, next: NextFunction) {
    try {
        const job = await rpc.call("worker.recalculate", { requestedBy: req.user?.id ?? null })
        await logAdminAction(req, "worker.recalculate")
        ok(res, job)
    } catch (err) {
        if (!sendRpcError(res, err)) next(err)
    }
}

const jobNotFound = (res: Response) =>
    res.status(404).json({ status: { code: 404, message: "JOB_NOT_FOUND" }, message: "Nadie conoce ese trabajo (puede que se haya reiniciado)" })

/**
 * GET /admin/jobs/:id: cómo va un trabajo. Los del ingest (`réplica~uuid`) se preguntan a esa réplica,
 * en su cola; si ya no está, 404 (se ha reiniciado o la han quitado). Los demás, al worker (y, por si
 * es de un ingest de antes de las réplicas, a la cola común). 404 si nadie lo conoce; si nadie
 * contesta, el error del worker.
 */
async function getJob(req: Request, res: Response, next: NextFunction) {
    try {
        const id = String(req.params.id)
        const replica = jobReplica(id)
        if (replica) {
            try {
                const job = await ingestRpc.call("ingest.job", { id }, { timeoutMs: 5000, queue: ingestReplicaQueue(replica) })
                return void (job ? ok(res, job) : jobNotFound(res))
            } catch (err) {
                // Su cola ya no existe: esa réplica se ha ido, y el trabajo con ella
                if (err instanceof RpcError && err.code === "unavailable" && eventsEnabled()) return void jobNotFound(res)
                if (!sendRpcError(res, err, "INGEST")) next(err)
                return
            }
        }
        const [worker, ingest] = await Promise.allSettled([
            rpc.call("worker.job", { id }, { timeoutMs: 5000 }),
            ingestRpc.call("ingest.job", { id }, { timeoutMs: 5000 }),
        ])
        const job: IWorkerJob | null = (worker.status === "fulfilled" && worker.value) || (ingest.status === "fulfilled" && ingest.value) || null
        if (job) return void ok(res, job)
        if (worker.status === "rejected" && ingest.status === "rejected") {
            if (!sendRpcError(res, worker.reason)) next(worker.reason)
            return
        }
        jobNotFound(res)
    } catch (err) {
        if (!sendRpcError(res, err)) next(err)
    }
}

/** GET /admin/events/failed: los eventos que han fallado todas las veces, del último al primero (100 como mucho) */
async function getFailedEvents(_req: Request, res: Response, next: NextFunction) {
    try {
        ok(res, await listFailedEvents())
    } catch (err) {
        if (!sendRpcError(res, err, "EVENTS")) next(err)
    }
}

/** `{ ids: [...] }`, o `{ all: true }` para todos. null si no vale */
function failedTarget(body: unknown): { ids: string[] | null } | null {
    const b = (body ?? {}) as { ids?: unknown; all?: unknown }
    if (b.all === true) return { ids: null }
    if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > 100 || !b.ids.every((id) => typeof id === "string" && id.length <= 100)) return null
    return { ids: b.ids as string[] }
}

/**
 * POST /admin/events/failed/retry y /discard: los vuelve a mandar a quien falló, o los borra. Devuelve
 * cuántos (`count`): menos de los pedidos si otro admin se ha adelantado.
 */
const failedAction = (what: "retry" | "discard") => async (req: Request, res: Response, next: NextFunction) => {
    try {
        const target = failedTarget(req.body)
        if (!target) return next(new Error("ERROR_BAD_REQUEST"))
        const count = await failedEvents[what](target.ids)
        if (count) await logAdminAction(req, `events.${what}`, { details: { count } })
        ok(res, { count })
    } catch (err) {
        if (!sendRpcError(res, err, "EVENTS")) next(err)
    }
}
const retryFailedEvents = failedAction("retry")
const discardFailedEvents = failedAction("discard")

/** GET /admin/maintenance: los mantenimientos que se pueden lanzar */
async function listMaintenance(_req: Request, res: Response, next: NextFunction) {
    try {
        ok(res, await rpc.call("maintenance.list", undefined, { timeoutMs: 5000 }))
    } catch (err) {
        if (!sendRpcError(res, err)) next(err)
    }
}

/** POST /admin/maintenance/:name/preview: cuántos y qué partidos cambiaría (no toca nada) */
async function previewMaintenance(req: Request, res: Response, next: NextFunction) {
    try {
        ok(res, await rpc.call("maintenance.preview", { name: String(req.params.name) }, { timeoutMs: 30_000 }))
    } catch (err) {
        if (!sendRpcError(res, err)) next(err)
    }
}

/**
 * POST /admin/maintenance/:name/apply `{ expected }`: lo aplica si siguen siendo `expected` partidos
 * (los de la vista previa; si no, 409). Devuelve el trabajo.
 */
async function applyMaintenance(req: Request, res: Response, next: NextFunction) {
    try {
        const name = String(req.params.name)
        const expected = Number(req.body?.expected)
        if (!Number.isInteger(expected) || expected < 0) return next(new Error("ERROR_BAD_REQUEST"))
        const job = await rpc.call("maintenance.apply", { name, expected, requestedBy: req.user?.id ?? null }, { timeoutMs: 30_000 })
        await logAdminAction(req, "worker.maintenance", { target: name, targetName: job.label, details: { expected } })
        ok(res, job)
    } catch (err) {
        if (!sendRpcError(res, err)) next(err)
    }
}

/** GET /admin/totm: los meses del TOTM del derbi que ya tocaba publicar */
async function getTotms(_req: Request, res: Response, next: NextFunction) {
    try {
        ok(res, await rpc.call("totm.list", undefined, { timeoutMs: 10_000 }))
    } catch (err) {
        if (!sendRpcError(res, err)) next(err)
    }
}

/** GET /admin/totm/schedule: cuándo sale el TOTM del derbi del mes en juego (`ITotmScheduleInfo`). Es de todos los clubes */
async function getTotmSchedule(_req: Request, res: Response, next: NextFunction) {
    try {
        ok(res, await TotmService.getSchedule())
    } catch (err) {
        next(err)
    }
}

/** PUT /admin/totm/schedule `{ day, hour, minute }` (hora de Madrid): desde el mes en juego. 409 `TOTM_TOO_SOON` si faltan menos de 10 minutos para eso o ya ha pasado */
async function putTotmSchedule(req: Request, res: Response, next: NextFunction) {
    try {
        const schedule = parseTotmSchedule(req.body)
        if (!schedule) return next(new Error("ERROR_BAD_REQUEST"))
        const saved = await TotmService.setSchedule(schedule, req.user?.id ?? null)
        if (!saved) {
            res.status(409).json({ status: { code: 409, message: "TOTM_TOO_SOON" }, message: `Tiene que ser dentro de ${TOTM_NOTICE_MINUTES} minutos o más` })
            return
        }
        await logAdminAction(req, "totm.schedule", { target: saved.period, targetName: totmName(saved.period), details: { ...schedule, closesAt: saved.closesAt } })
        ok(res, saved)
    } catch (err) {
        next(err)
    }
}

/**
 * POST /admin/totm/:period/redo `{ announce? }`: rehace el TOTM de ese mes (YYYY-MM, ya publicado). `announce: true`
 * lo vuelve a anunciar en el Discord de este club (por defecto no). Devuelve el trabajo.
 */
async function redoTotm(req: Request, res: Response, next: NextFunction) {
    try {
        const period = String(req.params.period)
        const announce = req.body?.announce === true
        const job = await rpc.call("totm.redo", { period, announce, requestedBy: req.user?.id ?? null })
        await logAdminAction(req, "worker.totm", { target: period, targetName: job.label, details: { announce } })
        ok(res, job)
    } catch (err) {
        if (!sendRpcError(res, err)) next(err)
    }
}

/** GET /admin/audit?limit=&before= : registro de acciones (este club y las globales) */
async function getAudit(req: Request, res: Response, next: NextFunction) {
    try {
        const limit = Number(req.query.limit) || 100
        const before = typeof req.query.before === "string" ? req.query.before : undefined
        ok(res, await listAdminActions(limit, before))
    } catch (err) {
        next(err)
    }
}

/** GET /admin/link-requests/history?playerId= : solicitudes ya resueltas de un jugador (quién y cuándo) */
async function getLinkRequestHistory(req: Request, res: Response, next: NextFunction) {
    try {
        const playerId = typeof req.query.playerId === "string" ? req.query.playerId : ""
        if (!playerId) return next(new Error("ERROR_BAD_REQUEST"))
        const docs = await LinkRequestModel.find({ playerId, status: { $ne: "pending" } }).sort({ resolvedAt: -1, createdAt: -1 }).limit(50)
        ok(res, docs.map((d) => d.toJSON()))
    } catch (err) {
        next(err)
    }
}

export { getStatus, getWorkerHealth, getIngestHealth, syncNow, recalculate, getJob, getFailedEvents, retryFailedEvents, discardFailedEvents, listMaintenance, previewMaintenance, applyMaintenance, getTotms, getTotmSchedule, putTotmSchedule, redoTotm, getAudit, getLinkRequestHistory }
