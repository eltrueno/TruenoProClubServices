import { Router, type NextFunction, type Request, type Response } from "express"
import * as TitlesService from "../services/titles.service.js"

/** Títulos en juego del club (público): ver docs/API.md */
const router = Router()
const clubId = () => Number(process.env.CLUBID)

router.get("/", async (_req: Request, res: Response, next: NextFunction) => {
    try {
        const response = await TitlesService.getClubTitles(clubId())
        res.set("Cache-Control", "public, max-age=60")
        res.json({ status: { code: 200, message: "Ok" }, response })
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_TITLES"))
    }
})

router.get("/:period", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const response = await TitlesService.getClubPeriod(clubId(), String(req.params.period))
        if (!response) return next(new Error("ERROR_NOT_FOUND"))
        res.set("Cache-Control", "public, max-age=60")
        res.json({ status: { code: 200, message: "Ok" }, response })
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_TITLES"))
    }
})

export default router
