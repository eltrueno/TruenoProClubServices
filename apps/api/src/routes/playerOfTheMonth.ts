import { Router, type NextFunction, type Request, type Response } from "express"
import { requireAuth } from "../middleware/requireAdmin.js"
import * as MonthAwardService from "../services/monthAward.service.js"

/** Jugador del mes, por votación: ver docs/API.md */
const router = Router()

router.get("/", async (_req: Request, res: Response, next: NextFunction) => {
    try {
        const response = await MonthAwardService.getMonthAward()
        res.set("Cache-Control", "public, max-age=30")
        res.json({ status: { code: 200, message: "Ok" }, response })
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_MONTH_AWARD"))
    }
})

/** Los candidatos con detalle: por puesto y por club */
router.get("/candidates", async (_req: Request, res: Response, next: NextFunction) => {
    try {
        const response = await MonthAwardService.getMonthDetails()
        res.set("Cache-Control", "public, max-age=30")
        res.json({ status: { code: 200, message: "Ok" }, response })
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_MONTH_AWARD"))
    }
})

router.get("/vote", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
        res.set("Cache-Control", "private, no-store")
        res.json({ status: { code: 200, message: "Ok" }, response: await MonthAwardService.getMyVote(req.user!.id) })
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_MONTH_AWARD"))
    }
})

/** PUT { playerId } */
router.put("/vote", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    const playerId = (req.body as { playerId?: unknown } | undefined)?.playerId
    if (typeof playerId !== "string" || !/^\d{1,20}$/.test(playerId)) return next(new Error("ERROR_BAD_REQUEST"))
    try {
        res.json({ status: { code: 200, message: "Ok" }, response: await MonthAwardService.castVote(req.user!.id, playerId) })
    } catch (err) {
        if (err instanceof MonthAwardService.VoteError) return void res.status(409).json({ status: { code: 409, message: err.message } })
        console.error(err)
        next(new Error("ERROR_SAVING_VOTE"))
    }
})

export default router
