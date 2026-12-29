import type { NextFunction, Request, Response } from "express"
import * as HiddenPlayersService from "../services/hiddenPlayers.service.js"
import * as LinkRequestService from "../services/linkRequest.service.js"
import { logAdminAction } from "../services/adminAudit.service.js"
import { publishAccountEvent, publishLinkRequest } from "../services/events.service.js"

const ok = (res: Response, response: unknown) => res.json({ status: { code: 200, message: "Ok" }, response })

/** GET /members/me/link-request */
async function getMyLinkRequest(req: Request, res: Response, next: NextFunction) {
    try {
        if (!req.user) return next(new Error("ERROR_BAD_REQUEST"))
        ok(res, await LinkRequestService.getPendingByUser(req.user.id))
    } catch (err) {
        next(err)
    }
}

/** POST /members/me/link-request { playerId } */
async function createMyLinkRequest(req: Request, res: Response, next: NextFunction) {
    try {
        if (!req.user) return next(new Error("ERROR_BAD_REQUEST"))
        const playerId = typeof req.body?.playerId === "string" ? req.body.playerId.trim() : ""
        if (!playerId) return next(new Error("ERROR_BAD_REQUEST"))
        const request = await LinkRequestService.create(req.user, playerId)
        publishLinkRequest(request)
        ok(res, request)
    } catch (err) {
        const msg = err instanceof Error ? err.message : ""
        if (msg === "ALREADY_LINKED" || msg === "PLAYER_TAKEN") {
            res.status(409).json({ status: { code: 409, message: msg } })
            return
        }
        next(err)
    }
}

/** DELETE /members/me/link-request */
async function cancelMyLinkRequest(req: Request, res: Response, next: NextFunction) {
    try {
        if (!req.user) return next(new Error("ERROR_BAD_REQUEST"))
        ok(res, { cancelled: await LinkRequestService.cancel(req.user.id) })
    } catch (err) {
        next(err)
    }
}

/** GET /admin/link-requests */
async function getPendingLinkRequests(_req: Request, res: Response, next: NextFunction) {
    try {
        ok(res, await LinkRequestService.getAllPending())
    } catch (err) {
        next(err)
    }
}

/** POST /admin/link-requests/:id/approve. Una de ocultar devuelve `member: null`: no cambia nada del vínculo */
async function approveLinkRequest(req: Request, res: Response, next: NextFunction) {
    try {
        const hide = await HiddenPlayersService.approve(String(req.params.id), req.user!.id)
        if (hide) {
            await logAdminAction(req, "player.hide", { target: hide.playerId, targetName: hide.playerName, global: true, details: { userId: hide.userId, userName: hide.userName } })
            publishAccountEvent("hidden", hide.userId, hide)
            return void ok(res, { request: hide, member: null })
        }
        const result = await LinkRequestService.approve(String(req.params.id), req.user!.id)
        if (!result) return next(new Error("ERROR_NOT_FOUND"))
        await logAdminAction(req, "linkRequest.approve", { target: result.request.playerId, targetName: result.request.playerName, global: true, details: { userId: result.request.userId, userName: result.request.userName } })
        publishAccountEvent("linked", result.request.userId, result.member)
        ok(res, result)
    } catch (err) {
        // Ha cambiado de cuenta desde que lo pidió
        if (err instanceof Error && err.message === "NOT_LINKED") return void res.status(409).json({ status: { code: 409, message: "NOT_LINKED" } })
        next(err)
    }
}

/** POST /admin/link-requests/:id/reject */
async function rejectLinkRequest(req: Request, res: Response, next: NextFunction) {
    try {
        const result = await LinkRequestService.reject(String(req.params.id), req.user!.id)
        if (!result) return next(new Error("ERROR_NOT_FOUND"))
        await logAdminAction(req, "linkRequest.reject", { target: result.playerId, targetName: result.playerName, global: true, details: { userId: result.userId, userName: result.userName, ...(result.kind === "hide" ? { kind: "hide" } : {}) } })
        publishAccountEvent(result.kind === "hide" ? "hideRejected" : "linkRejected", result.userId, result)
        ok(res, result)
    } catch (err) {
        next(err)
    }
}

export { getMyLinkRequest, createMyLinkRequest, cancelMyLinkRequest, getPendingLinkRequests, approveLinkRequest, rejectLinkRequest }
