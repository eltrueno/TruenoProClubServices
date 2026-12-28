import express, { Router } from "express"
import { ObjectId } from "mongodb"
import { isNotifyKind, NOTIFY_KINDS, NOTIFY_PREFS_DEFAULTS, type IPushSendRequest } from "@trueno-proclub-services/shared"
import { accountLookupService, MAX_LOOKUP } from "../services/accountLookupService.js"
import { isPushEnabled, pushService } from "../services/pushService.js"
import { notifyPrefsService } from "../services/notifyPrefsService.js"
import { twitchStreamService } from "../services/twitchStreamService.js"
import { adminAuditService, EXTERNAL_AUDIT_ACTIONS, type ExternalAuditAction } from "../services/adminAuditService.js"
import { db } from "../db/index.js"

const router = Router()

const list = (value: unknown): string[] =>
    typeof value === "string" ? [...new Set(value.split(",").map((s) => s.trim()).filter(Boolean))] : []

/**
 * GET /api/v1/accounts?twitchIds=1,2&twitchLogins=a,b&discordIds=3,4&ids=x,y
 * Cuentas (con su jugador vinculado) a partir de su id de Twitch, su nombre de usuario de
 * Twitch, su id de Discord o su id de cuenta. Protegido en index.ts con requireApiToken. Las que no existen
 * simplemente no vienen en la respuesta.
 */
router.get("/accounts", async (req, res) => {
    const result = await accountLookupService.lookup({
        ids: list(req.query.ids),
        twitchIds: list(req.query.twitchIds),
        twitchLogins: list(req.query.twitchLogins),
        discordIds: list(req.query.discordIds),
    })

    if (!result.ok) {
        switch (result.error.code) {
            case "NO_VALID_PARAMS":
                return res.status(400).json({ status: "error", code: "NO_VALID_PARAMS", message: "Use twitchIds, twitchLogins, discordIds or ids (comma separated)" })
            case "TOO_MANY":
                return res.status(400).json({ status: "error", code: "TOO_MANY", message: `At most ${MAX_LOOKUP} accounts per request` })
            default:
                return res.status(502).json({ status: "error", code: "PLAYERS_UNAVAILABLE", message: "Linked players could not be fetched, try again later" })
        }
    }

    res.json({ status: "success", data: result.data })
})

/** Tokens (por nombre, como se crearon en el panel) que pueden mandar push: el del notifier */
const PUSH_TOKEN_NAMES = (process.env.PUSH_TOKEN_NAMES || "notifier").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)
const MAX_PUSH_USERS = 200
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "")

/**
 * POST /api/v1/push/send { userIds, kind, title, body, url?, tag?, icon? }
 * Push a esas cuentas (a todos sus dispositivos, salvo a quien tenga ese tipo apagado). Solo con
 * un token de PUSH_TOKEN_NAMES (el del notifier): cualquier otro recibe 403.
 */
router.post("/push/send", express.json({ limit: "16kb" }), async (req, res) => {
    if (!PUSH_TOKEN_NAMES.includes(req.apiToken!.name.trim().toLowerCase())) {
        return res.status(403).json({ status: "error", code: "FORBIDDEN", message: "This token can't send push notifications" })
    }
    if (!isPushEnabled()) return res.status(503).json({ status: "error", code: "PUSH_DISABLED", message: "Push is not configured (VAPID keys)" })

    const b = (req.body ?? {}) as Partial<IPushSendRequest>
    const userIds = Array.isArray(b.userIds) ? [...new Set(b.userIds.filter((id): id is string => typeof id === "string" && !!id && id.length <= 64))] : []
    const kind = isNotifyKind(b.kind) ? b.kind : null
    const title = text(b.title, 120)
    const body = text(b.body, 300)
    if (!userIds.length || userIds.length > MAX_PUSH_USERS || !kind || !title) {
        return res.status(400).json({ status: "error", code: "BAD_REQUEST", message: `userIds (1-${MAX_PUSH_USERS}), kind (${NOTIFY_KINDS.join("|")}) and title are required` })
    }
    const url = text(b.url, 500)
    try {
        const result = await pushService.send(userIds, kind, {
            title, body,
            url: /^https:\/\//.test(url) ? url : undefined,
            tag: text(b.tag, 100) || undefined,
            icon: /^https:\/\//.test(text(b.icon, 500)) ? text(b.icon, 500) : undefined,
        })
        res.json({ status: "success", data: result })
    } catch (error) {
        console.error("[push] send:", error)
        res.status(500).json({ status: "error", message: "Internal server error" })
    }
})

/**
 * POST /api/v1/notify/prefs { userIds }: qué tiene encendido cada una de esas cuentas (campana y push),
 * para que el notifier sepa qué guardar y qué mandar. Con los mismos tokens que el push.
 */
router.post("/notify/prefs", express.json({ limit: "16kb" }), async (req, res) => {
    if (!PUSH_TOKEN_NAMES.includes(req.apiToken!.name.trim().toLowerCase())) {
        return res.status(403).json({ status: "error", code: "FORBIDDEN", message: "This token can't read notification settings" })
    }
    const raw = (req.body as { userIds?: unknown } | null)?.userIds
    const userIds = Array.isArray(raw) ? [...new Set(raw.filter((id): id is string => typeof id === "string" && !!id && id.length <= 64))] : []
    if (!userIds.length || userIds.length > MAX_PUSH_USERS) {
        return res.status(400).json({ status: "error", code: "BAD_REQUEST", message: `userIds (1-${MAX_PUSH_USERS}) is required` })
    }
    try {
        res.json({ status: "success", data: Object.fromEntries(await notifyPrefsService.getMany(userIds)) })
    } catch (error) {
        console.error("[notify] prefs:", error)
        res.status(500).json({ status: "error", message: "Internal server error" })
    }
})

/**
 * GET /api/v1/notify/audience?kind=stream: qué cuentas quieren ese tipo, en la campana y por push. Para lo que
 * no es de nadie en concreto (un directo): solo vale para los tipos apagados por defecto, porque de los demás
 * serían casi todas. Con los mismos tokens que el push.
 */
router.get("/notify/audience", async (req, res) => {
    if (!PUSH_TOKEN_NAMES.includes(req.apiToken!.name.trim().toLowerCase())) {
        return res.status(403).json({ status: "error", code: "FORBIDDEN", message: "This token can't read notification settings" })
    }
    const kind = req.query.kind
    if (!isNotifyKind(kind) || NOTIFY_PREFS_DEFAULTS.web[kind] || NOTIFY_PREFS_DEFAULTS.push[kind]) {
        return res.status(400).json({ status: "error", code: "BAD_REQUEST", message: "kind must be an opt-in notification type" })
    }
    try {
        res.json({ status: "success", data: await notifyPrefsService.audience(kind) })
    } catch (error) {
        console.error("[notify] audience:", error)
        res.status(500).json({ status: "error", message: "Internal server error" })
    }
})

/**
 * GET /api/v1/notify/admins: las cuentas de los admins, para avisarles de lo que tienen que revisar (una
 * solicitud de vinculación). Con los mismos tokens que el push.
 */
router.get("/notify/admins", async (req, res) => {
    if (!PUSH_TOKEN_NAMES.includes(req.apiToken!.name.trim().toLowerCase())) {
        return res.status(403).json({ status: "error", code: "FORBIDDEN", message: "This token can't read notification settings" })
    }
    try {
        res.json({ status: "success", data: await accountLookupService.adminIds() })
    } catch (error) {
        console.error("[notify] admins:", error)
        res.status(500).json({ status: "error", message: "Internal server error" })
    }
})

/**
 * GET /api/v1/twitch/stream: el directo del canal ahora mismo (`null`: no hay). Con cualquier token de API.
 * 502 si Twitch no contesta: no es lo mismo que «no hay directo»
 */
router.get("/twitch/stream", async (_req, res) => {
    try {
        res.json({ status: "success", data: await twitchStreamService.current() })
    } catch (error) {
        console.warn("[twitch] directo:", error instanceof Error ? error.message : error)
        res.status(502).json({ status: "error", code: "TWITCH_UNAVAILABLE", message: "Twitch is not available" })
    }
})

/** Tokens (por nombre) que pueden apuntar en el registro de acciones: el del bot del mercado y el del notifier */
const AUDIT_TOKEN_NAMES = (process.env.AUDIT_TOKEN_NAMES || "market,notifier").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)

/**
 * POST /api/v1/audit { action, actor: { userId? | discordId? }, target?, targetName?, details? }
 * Apunta en el registro del panel lo que hace un admin en otro servicio: moderar el mercado
 * (`market.move`, `market.delete`, el bot) o mandar un aviso a las webs (`notice.broadcast`, el notifier). Quién: la cuenta (desde la web) o su Discord (desde el servidor; si no tiene cuenta con ese
 * Discord, se apunta con su nombre de Discord). Solo con un token de AUDIT_TOKEN_NAMES.
 */
router.post("/audit", express.json({ limit: "8kb" }), async (req, res) => {
    if (!AUDIT_TOKEN_NAMES.includes(req.apiToken!.name.trim().toLowerCase())) {
        return res.status(403).json({ status: "error", code: "FORBIDDEN", message: "This token can't write to the audit log" })
    }
    const b = (req.body ?? {}) as Record<string, any>
    const action = EXTERNAL_AUDIT_ACTIONS.includes(b.action) ? (b.action as ExternalAuditAction) : null
    const userId = text(b.actor?.userId, 64)
    const discordId = /^\d{1,20}$/.test(String(b.actor?.discordId ?? "")) ? String(b.actor.discordId) : ""
    if (!action || (!userId && !discordId)) {
        return res.status(400).json({ status: "error", code: "BAD_REQUEST", message: `action (${EXTERNAL_AUDIT_ACTIONS.join("|")}) and actor.userId or actor.discordId are required` })
    }
    // Detalles planos y cortos: es un registro, no un almacén
    const details: Record<string, string | number | boolean | null> = {}
    for (const [k, v] of Object.entries(b.details && typeof b.details === "object" ? b.details : {}).slice(0, 10)) {
        if (typeof v === "string") details[k.slice(0, 40)] = v.slice(0, 200)
        else if (typeof v === "number" || typeof v === "boolean" || v === null) details[k.slice(0, 40)] = v
    }
    try {
        const users = db.collection("user")
        const u = userId && ObjectId.isValid(userId)
            ? await users.findOne({ _id: new ObjectId(userId) }, { projection: { name: 1 } })
            : discordId ? await users.findOne({ discordId }, { projection: { name: 1 } }) : null
        const actorId = u ? u._id.toString() : null
        const actorName = (u?.name as string | undefined) ?? (text(b.actor?.name, 80) || (discordId ? `Discord ${discordId}` : null))
        await adminAuditService.log({ id: actorId ?? undefined, name: actorName ?? undefined }, action, {
            target: text(b.target, 64) || null,
            targetName: text(b.targetName, 120) || null,
            details: Object.keys(details).length ? details : null,
        })
        res.json({ status: "success" })
    } catch (error) {
        console.error("[audit] external:", error)
        res.status(500).json({ status: "error", message: "Internal server error" })
    }
})

export default router
