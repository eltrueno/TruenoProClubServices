import type { NextFunction, Request, Response } from "express"
import * as PlayerStyleService from "../services/playerStyle.service.js"

const fail = (res: Response, code: number, message: string) => { res.status(code).json({ status: { code, message } }) }

/** GET /members/me/style: el aspecto de mi jugador y con qué lo puedo cambiar (null si no tengo jugador) */
async function getMyStyle(req: Request, res: Response, next: NextFunction) {
    try {
        if (!req.user) return next(new Error("ERROR_BAD_REQUEST"))
        res.json({ status: { code: 200, message: "Ok" }, response: await PlayerStyleService.getMine(req.user.id) })
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_MEMBER"))
    }
}

/** PATCH /members/me/style { frame?, background?, title? } (null: el de su nivel, o quitarlo) */
async function setMyStyle(req: Request, res: Response, next: NextFunction) {
    try {
        if (!req.user) return next(new Error("ERROR_BAD_REQUEST"))
        const patch = PlayerStyleService.parsePatch(req.body)
        if (!patch) return next(new Error("ERROR_BAD_REQUEST"))
        const response = await PlayerStyleService.setMine(req.user.id, patch)
        if (!response) return fail(res, 409, "NOT_LINKED")
        res.json({ status: { code: 200, message: "Ok" }, response })
    } catch (err) {
        if (err instanceof Error && err.message === "STYLE_LOCKED") return fail(res, 403, "STYLE_LOCKED")
        console.error(err)
        next(new Error("ERROR_UPDATING_MEMBER"))
    }
}

export { getMyStyle, setMyStyle }
