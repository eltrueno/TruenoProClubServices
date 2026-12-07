import { Router } from "express"
import type { IPushPrefs, IPushState } from "@trueno-proclub-services/shared"
import { isPushEnabled, parseSubscription, pushPublicKey, pushService } from "../services/pushService.js"

const router = Router()

/**
 * Push de la cuenta con sesión (accounts › Ajustes › Notificaciones). Protegido en index.ts con
 * requireAuth. Enviar lo pide el notifier por `/api/v1/push/send` (ver externalRoutes).
 */

/** Una prueba cada 10 s por cuenta, como mucho */
const TEST_GAP_MS = 10_000
const lastTest = new Map<string, number>()

const fail = (res: any, code: number, message: string) => res.status(code).json({ status: "error", code: message, message })

/** GET /api/push: si hay push, la clave pública, mis dispositivos y qué tengo encendido */
router.get("/", async (req, res) => {
    try {
        const userId = req.user!.id
        const [devices, prefs] = await Promise.all([pushService.devices(userId), pushService.prefs(userId)])
        res.json({ status: "success", data: { enabled: isPushEnabled(), publicKey: pushPublicKey(), devices, prefs } satisfies IPushState })
    } catch (error) {
        console.error("[push] estado:", error)
        fail(res, 500, "INTERNAL")
    }
})

/** POST /api/push/subscriptions { subscription }: activa el push en este navegador */
router.post("/subscriptions", async (req, res) => {
    if (!isPushEnabled()) return fail(res, 503, "PUSH_DISABLED")
    const sub = parseSubscription(req.body?.subscription)
    if (!sub) return fail(res, 400, "BAD_SUBSCRIPTION")
    try {
        const device = await pushService.subscribe(req.user!.id, sub, String(req.headers["user-agent"] ?? ""))
        res.json({ status: "success", data: device })
    } catch (error) {
        console.error("[push] suscribir:", error)
        fail(res, 500, "INTERNAL")
    }
})

/** POST /api/push/unsubscribe { endpoint }: lo desactiva en este navegador */
router.post("/unsubscribe", async (req, res) => {
    const endpoint = typeof req.body?.endpoint === "string" ? req.body.endpoint : ""
    if (!endpoint) return fail(res, 400, "BAD_REQUEST")
    try {
        res.json({ status: "success", data: { removed: await pushService.removeEndpoint(req.user!.id, endpoint) } })
    } catch (error) {
        console.error("[push] desactivar:", error)
        fail(res, 500, "INTERNAL")
    }
})

/** DELETE /api/push/subscriptions/:id: quita un dispositivo (desde la lista) */
router.delete("/subscriptions/:id", async (req, res) => {
    try {
        const removed = await pushService.remove(req.user!.id, String(req.params.id))
        if (!removed) return fail(res, 404, "NOT_FOUND")
        res.json({ status: "success", data: { removed } })
    } catch (error) {
        console.error("[push] quitar dispositivo:", error)
        fail(res, 500, "INTERNAL")
    }
})

/** PUT /api/push/prefs { achievement?, account? }: qué tipos de push quiero */
router.put("/prefs", async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>
    const patch: Partial<IPushPrefs> = {}
    for (const [k, v] of Object.entries(body)) if (typeof v === "boolean" && (k === "achievement" || k === "account")) patch[k] = v
    if (!Object.keys(patch).length) return fail(res, 400, "BAD_REQUEST")
    try {
        res.json({ status: "success", data: await pushService.setPrefs(req.user!.id, patch) })
    } catch (error) {
        console.error("[push] preferencias:", error)
        fail(res, 500, "INTERNAL")
    }
})

/** POST /api/push/test: una notificación de prueba a todos mis dispositivos */
router.post("/test", async (req, res) => {
    if (!isPushEnabled()) return fail(res, 503, "PUSH_DISABLED")
    const userId = req.user!.id
    const now = Date.now()
    if (now - (lastTest.get(userId) ?? 0) < TEST_GAP_MS) return fail(res, 429, "TOO_SOON")
    lastTest.set(userId, now)
    try {
        const result = await pushService.send([userId], "test", {
            title: "¡Funciona! 🔔",
            body: "Así te llegarán los avisos de Casemuro en este dispositivo.",
            url: "/#ajustes",
            tag: "test",
        })
        res.json({ status: "success", data: result })
    } catch (error) {
        console.error("[push] prueba:", error)
        fail(res, 500, "INTERNAL")
    }
})

export default router
