import { Router } from "express"
import { BELL_MAX_READ, type IBellMergeRequest } from "@trueno-proclub-services/shared"
import { bellService, isClubId, parseKeys } from "../services/bellService.js"

const router = Router()

/**
 * La campana de las webs de los clubes (protegido en index.ts con requireAuth): lo leído, por cuenta
 * y club, para que se quite en todos los dispositivos. La web la pide al cargar y al volver a la pestaña.
 */

const fail = (res: any, code: number, message: string) => res.status(code).json({ status: "error", code: message, message })

/** GET /api/bell/:club: lo guardado (null si nunca se ha usado la campana de ese club) */
router.get("/:club", async (req, res) => {
    const club = req.params.club
    if (!isClubId(club)) return fail(res, 400, "BAD_CLUB")
    try {
        res.json({ status: "success", data: await bellService.get(req.user!.id, club) })
    } catch (error) {
        console.error("[bell] leer:", error)
        fail(res, 500, "INTERNAL")
    }
})

/** PUT /api/bell/:club { since?, read? }: junta lo de este navegador con lo guardado (la primera vez) */
router.put("/:club", async (req, res) => {
    const club = req.params.club
    if (!isClubId(club)) return fail(res, 400, "BAD_CLUB")
    const body = (req.body ?? {}) as IBellMergeRequest
    const read = parseKeys(body.read, BELL_MAX_READ)
    if (!read) return fail(res, 400, "BAD_KEYS")
    try {
        res.json({ status: "success", data: await bellService.merge(req.user!.id, club, typeof body.since === "number" ? body.since : undefined, read) })
    } catch (error) {
        console.error("[bell] juntar:", error)
        fail(res, 500, "INTERNAL")
    }
})

/** POST /api/bell/:club/read { keys }: marca como leídas */
router.post("/:club/read", async (req, res) => {
    const club = req.params.club
    if (!isClubId(club)) return fail(res, 400, "BAD_CLUB")
    const keys = parseKeys(req.body?.keys)
    if (!keys?.length) return fail(res, 400, "BAD_KEYS")
    try {
        res.json({ status: "success", data: await bellService.markRead(req.user!.id, club, keys) })
    } catch (error) {
        console.error("[bell] marcar:", error)
        fail(res, 500, "INTERNAL")
    }
})

export default router
