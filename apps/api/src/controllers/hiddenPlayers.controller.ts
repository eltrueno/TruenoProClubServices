import type { NextFunction, Request, Response } from "express"
import * as HiddenPlayersService from "../services/hiddenPlayers.service.js"
import * as LinkRequestService from "../services/linkRequest.service.js"
import { logAdminAction } from "../services/adminAudit.service.js"
import { publishAccountEvent, publishLinkRequest } from "../services/events.service.js"
import * as PlayerIdentityService from "../services/playerIdentity.service.js"

const ok = (res: Response, response: unknown) => res.json({ status: { code: 200, message: "Ok" }, response })
const CONFLICTS = ["NOT_LINKED", "ALREADY_HIDDEN"]

/** GET /members/me/visibility */
export async function getMyVisibility(req: Request, res: Response, next: NextFunction) {
    try {
        ok(res, await HiddenPlayersService.getMine(req.user!.id))
    } catch (err) {
        next(err)
    }
}

/** PUT /members/me/visibility { hidden }: ocultarse crea la solicitud; volver a salir es inmediato */
export async function setMyVisibility(req: Request, res: Response, next: NextFunction) {
    try {
        const { hidden } = req.body ?? {}
        if (typeof hidden !== "boolean") return next(new Error("ERROR_BAD_REQUEST"))
        if (!hidden) return void ok(res, await HiddenPlayersService.showMine(req.user!.id))
        const { hidden: already } = await HiddenPlayersService.getMine(req.user!.id)
        if (already) throw new Error("ALREADY_HIDDEN")
        const request = await LinkRequestService.createHide(req.user!)
        publishLinkRequest(request)
        ok(res, { hidden: false, request })
    } catch (err) {
        const message = err instanceof Error ? err.message : ""
        if (CONFLICTS.includes(message)) return void res.status(409).json({ status: { code: 409, message } })
        next(err)
    }
}

/** GET /admin/hidden-players */
export async function getHiddenPlayers(_req: Request, res: Response, next: NextFunction) {
    try {
        ok(res, await HiddenPlayersService.list())
    } catch (err) {
        next(err)
    }
}

/** GET /admin/players/search?name= */
export async function searchPlayers(req: Request, res: Response, next: NextFunction) {
    try {
        const name = typeof req.query.name === "string" ? req.query.name.trim() : ""
        if (!name || name.length > 60) return next(new Error("ERROR_BAD_REQUEST"))
        ok(res, await HiddenPlayersService.search(name))
    } catch (err) {
        next(err)
    }
}

/** PUT /admin/players/:playerId/hidden { hidden } */
export async function setPlayerHidden(req: Request, res: Response, next: NextFunction) {
    try {
        const playerId = String(req.params.playerId)
        const { hidden } = req.body ?? {}
        if (typeof hidden !== "boolean") return next(new Error("ERROR_BAD_REQUEST"))
        const player = await HiddenPlayersService.setHidden(playerId, hidden, req.user!.id)
        if (!player) return next(new Error("ERROR_NOT_FOUND"))
        await logAdminAction(req, hidden ? "player.hide" : "player.show", { target: playerId, targetName: player.playerName, global: true })
        const owner = (await PlayerIdentityService.getByPlayerId(playerId))?.userId
        if (hidden) {
            // Si lo había pedido, ya está hecho
            if (owner) await LinkRequestService.cancel(owner, "hide")
            publishAccountEvent("hidden", owner, player)
        }
        ok(res, { ...player, hidden })
    } catch (err) {
        next(err)
    }
}
