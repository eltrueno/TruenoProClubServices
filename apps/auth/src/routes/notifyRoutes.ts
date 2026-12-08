import { Router } from "express"
import { isNotifyChannel, isNotifyKind, type INotifyPrefs } from "@trueno-proclub-services/shared"
import { notifyPrefsService } from "../services/notifyPrefsService.js"

const router = Router()

/**
 * Qué notificaciones quiere la cuenta con sesión y dónde (accounts › Ajustes › Notificaciones).
 * Protegido en index.ts con requireAuth. Ver services/notifyPrefsService.ts.
 */

const fail = (res: any, code: number, message: string) => res.status(code).json({ status: "error", code: message, message })

/** GET /api/notify/prefs */
router.get("/prefs", async (req, res) => {
    try {
        res.json({ status: "success", data: (await notifyPrefsService.get(req.user!.id)) satisfies INotifyPrefs })
    } catch (error) {
        console.error("[notify] leer preferencias:", error)
        fail(res, 500, "INTERNAL")
    }
})

/** PATCH /api/notify/prefs { channel: "web"|"push", kind, value }: un interruptor; devuelve todas */
router.patch("/prefs", async (req, res) => {
    const { channel, kind, value } = (req.body ?? {}) as Record<string, unknown>
    if (!isNotifyChannel(channel) || !isNotifyKind(kind) || typeof value !== "boolean") return fail(res, 400, "BAD_REQUEST")
    try {
        res.json({ status: "success", data: await notifyPrefsService.set(req.user!.id, channel, kind, value) })
    } catch (error) {
        console.error("[notify] guardar preferencias:", error)
        fail(res, 500, "INTERNAL")
    }
})

export default router
