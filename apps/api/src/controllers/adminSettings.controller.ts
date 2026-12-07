import type { NextFunction, Request, Response } from "express"
import { RpcError } from "@trueno-proclub-services/mq"
import type { IAdminBotHealth, IClubSettings } from "@trueno-proclub-services/shared"
import { loadClubSettings, saveClubSettings } from "@trueno-proclub-services/shared/models"
import { botRpc, eventsEnabled, publishSettingsChanged } from "../services/events.service.js"
import { logAdminAction } from "../services/adminAudit.service.js"

/**
 * Pestaña «Bot y avisos» del panel: los ajustes del club (qué anuncia el bot y dónde, sincronizar
 * solo, TOTW del domingo, aviso en la web), el bot en directo (sus canales) y mensajes de prueba.
 * Y, sin sesión, lo público de los ajustes (el aviso de la web).
 */

const ok = (res: Response, response: unknown) => res.json({ status: { code: 200, message: "Ok" }, response })

/** GET /admin/settings */
async function getSettings(_req: Request, res: Response, next: NextFunction) {
    try {
        ok(res, await loadClubSettings())
    } catch (err) {
        next(err)
    }
}

/** Qué ha cambiado (rutas "bot.matches.enabled"…), para el registro de acciones */
function changedPaths(a: unknown, b: unknown, prefix = ""): string[] {
    if (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
        const keys = new Set([...Object.keys(a), ...Object.keys(b)])
        return [...keys].filter((k) => k !== "updatedAt" && k !== "updatedBy")
            .flatMap((k) => changedPaths((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], prefix ? `${prefix}.${k}` : k))
    }
    return JSON.stringify(a) === JSON.stringify(b) ? [] : [prefix]
}

/**
 * PUT /admin/settings: guarda los ajustes enteros (se validan: lo que no vale se queda por defecto) y
 * avisa al bot y a las webs (`settings.changed`; el ingest y el worker los leen de la base cuando les toca). Devuelve cómo han quedado y si el aviso ha salido.
 */
async function putSettings(req: Request, res: Response, next: NextFunction) {
    try {
        const before = await loadClubSettings()
        const saved: IClubSettings = await saveClubSettings(req.body, req.user?.id ?? null)
        const changed = changedPaths(before, saved)
        const notified = changed.length ? await publishSettingsChanged(saved) : true
        if (changed.length) await logAdminAction(req, "settings.update", { details: { changed } })
        ok(res, { settings: saved, notified })
    } catch (err) {
        next(err)
    }
}

const botDown = (err: unknown): IAdminBotHealth => {
    const code = err instanceof RpcError ? err.code : "error"
    const reason = !eventsEnabled() ? "disabled" : code === "timeout" ? "timeout" : code === "unavailable" ? "unavailable" : "error"
    return { alive: false, reason, message: err instanceof Error ? err.message : String(err) }
}

/** GET /admin/bot: el bot en directo (su usuario, servidores y canales de texto). Siempre 200 (`alive: false` si no contesta) */
async function getBot(_req: Request, res: Response, next: NextFunction) {
    try {
        const started = Date.now()
        let health: IAdminBotHealth
        try {
            const info = await botRpc.call("bot.info", undefined, { timeoutMs: 5000 })
            health = { alive: true, latencyMs: Date.now() - started, ...info }
        } catch (err) {
            health = botDown(err)
        }
        ok(res, health)
    } catch (err) {
        next(err)
    }
}

/** POST /admin/bot/test `{ channelId }`: el bot manda un mensaje de prueba a ese canal. 503 si no está; 409 si no puede escribir ahí */
async function testBotChannel(req: Request, res: Response, next: NextFunction) {
    try {
        const channelId = String(req.body?.channelId ?? "")
        if (!/^\d{15,22}$/.test(channelId)) return next(new Error("ERROR_BAD_REQUEST"))
        const r = await botRpc.call("bot.test", { channelId, requestedBy: req.user?.id ?? null }, { timeoutMs: 10_000 })
        await logAdminAction(req, "bot.test", { target: channelId, targetName: `#${r.channelName}` })
        ok(res, r)
    } catch (err) {
        if (err instanceof RpcError) {
            const http = err.code === "unavailable" || err.code === "timeout" ? 503 : err.code === "bad_request" ? 409 : 500
            const code = err.code === "unavailable" ? "BOT_UNAVAILABLE" : err.code === "timeout" ? "BOT_TIMEOUT" : err.code === "bad_request" ? "BOT_CANNOT_SEND" : "BOT_ERROR"
            res.status(http).json({ status: { code: http, message: code }, message: err.message })
            return
        }
        next(err)
    }
}

/** GET /settings/public: lo de los ajustes que ve cualquiera (el aviso y el directo de la web). Cacheado 1 min */
async function getPublicSettings(_req: Request, res: Response, next: NextFunction) {
    try {
        const s = await loadClubSettings()
        const notice = s.web.notice.enabled && s.web.notice.text ? { text: s.web.notice.text, tone: s.web.notice.tone } : null
        res.set("Cache-Control", "public, max-age=60")
        ok(res, { notice, live: s.web.live })
    } catch (err) {
        next(err)
    }
}

export { getSettings, putSettings, getBot, testBotChannel, getPublicSettings, changedPaths }
