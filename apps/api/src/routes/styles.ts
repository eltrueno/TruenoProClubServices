import { Router, type NextFunction, type Request, type Response } from "express"
import { publicBase } from "../services/publicBase.js"
import * as StyleCatalog from "../services/styleCatalog.service.js"

/** Aspecto de los jugadores (niveles, marcos, fondos y títulos), público y para cualquier servicio: ver docs/API.md */
const router = Router()

const MAX_IDS = 100
/** «a,b» → ids sin repetir; null si no hay o son demasiados */
const idList = (raw: unknown): string[] | null => {
    const ids = typeof raw === "string" ? [...new Set(raw.split(",").map((s) => s.trim()).filter(Boolean))] : []
    return ids.length > 0 && ids.length <= MAX_IDS ? ids : null
}

router.get("/", (req: Request, res: Response) => {
    res.set("Cache-Control", "public, max-age=3600")
    res.json({ status: { code: 200, message: "Ok" }, response: StyleCatalog.getCatalog(publicBase(req)) })
})

// ?ids= de jugadores o ?users= de cuentas
router.get("/players", async (req: Request, res: Response, next: NextFunction) => {
    const playerIds = idList(req.query.ids)
    const userIds = idList(req.query.users)
    if (!playerIds === !userIds) return next(new Error("ERROR_BAD_REQUEST"))
    try {
        const response = await StyleCatalog.getAppearances(playerIds ? { playerIds } : { userIds: userIds! }, publicBase(req))
        res.set("Cache-Control", "public, max-age=60")
        res.json({ status: { code: 200, message: "Ok" }, response })
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_STYLES"))
    }
})

router.get("/art/:type/:variant/:file", (req: Request, res: Response, next: NextFunction) => {
    const [, key] = /^([A-Za-z0-9]+)\.svg$/.exec(String(req.params.file)) ?? []
    const svg = key ? StyleCatalog.getArt(String(req.params.type), String(req.params.variant), key) : null
    if (!svg) return next(new Error("ERROR_NOT_FOUND"))
    res.set("Cache-Control", "public, max-age=86400")
    res.type("image/svg+xml").send(svg)
})

export default router
