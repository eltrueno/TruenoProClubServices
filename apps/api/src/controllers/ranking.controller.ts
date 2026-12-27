import type { NextFunction, Request, Response } from "express"
import { getRanking } from "../services/ranking.service.js"

/** Ranking de CasePuntos de los jugadores del club (público) */
async function getClubRanking(_req: Request, res: Response, next: NextFunction) {
    try {
        const response = await getRanking()
        res.set("Cache-Control", "public, max-age=60")
        res.json({ status: { code: 200, message: "Ok" }, response })
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_RANKING"))
    }
}

export { getClubRanking }
