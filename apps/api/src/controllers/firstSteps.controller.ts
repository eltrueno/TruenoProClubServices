import type { NextFunction, Request, Response } from "express"
import { isVisitStep } from "@trueno-proclub-services/shared"
import * as FirstStepsService from "../services/firstSteps.service.js"

const fail = (res: Response, code: number, message: string) => { res.status(code).json({ status: { code, message } }) }

/** GET /members/me/steps: los primeros pasos que ya ha hecho mi cuenta */
async function getMySteps(req: Request, res: Response, next: NextFunction) {
    try {
        res.json({ status: { code: 200, message: "Ok" }, response: await FirstStepsService.getMine(req.user!.id) })
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_MEMBER"))
    }
}

/** POST /members/me/steps { step }: solo los de visitar un sitio; los demás los apunta el api al hacerlos */
async function markMyStep(req: Request, res: Response, next: NextFunction) {
    const step = (req.body as { step?: unknown } | undefined)?.step
    if (!isVisitStep(step)) return next(new Error("ERROR_BAD_REQUEST"))
    try {
        if (step === "month" && FirstStepsService.monthStepNeedsVote()) return fail(res, 409, "VOTE_OPEN")
        const response = await FirstStepsService.markStep(req.user!.id, step)
        if (!response) return fail(res, 409, "NOT_LINKED")
        res.json({ status: { code: 200, message: "Ok" }, response })
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_UPDATING_MEMBER"))
    }
}

export { getMySteps, markMyStep }
