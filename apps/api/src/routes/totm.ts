import { Router, type NextFunction, type Request, type Response } from "express"
import * as TotmService from "../services/totm.service.js"

/** TOTM del derbi: ver docs/API.md */
const router = Router()

router.get("/", async (_req: Request, res: Response, next: NextFunction) => {
    try {
        const response = await TotmService.getTotms()
        res.set("Cache-Control", "public, max-age=30")
        res.json({ status: { code: 200, message: "Ok" }, response })
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_TOTM"))
    }
})

/** Un mes (YYYY-MM), con la foto y el aspecto de cada uno */
router.get("/:period", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const response = await TotmService.getTotm(String(req.params.period))
        if (!response) return next(new Error("ERROR_NOT_FOUND"))
        res.set("Cache-Control", "public, max-age=30")
        res.json({ status: { code: 200, message: "Ok" }, response })
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_TOTM"))
    }
})

export default router
