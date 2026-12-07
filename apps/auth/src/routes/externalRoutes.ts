import express, { Router } from "express"
import type { IPushSendRequest } from "@trueno-proclub-services/shared"
import { accountLookupService, MAX_LOOKUP } from "../services/accountLookupService.js"
import { isPushEnabled, pushService } from "../services/pushService.js"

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
    const kind = b.kind === "achievement" || b.kind === "account" ? b.kind : null
    const title = text(b.title, 120)
    const body = text(b.body, 300)
    if (!userIds.length || userIds.length > MAX_PUSH_USERS || !kind || !title) {
        return res.status(400).json({ status: "error", code: "BAD_REQUEST", message: `userIds (1-${MAX_PUSH_USERS}), kind (achievement|account) and title are required` })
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

export default router
