import type { NextFunction, Request, Response } from "express"
import type { IClubMemberAdminPatch, ImageScope } from "@trueno-proclub-services/shared"
import * as ClubMemberService from "../services/clubMember.service.js"
import * as ImageStorage from "../services/imageStorage.service.js"
import * as MatchService from "../services/match.service.js"
import { publishAccountEvent, requestStatsRecalculation } from "../services/events.service.js"
import { logAdminAction } from "../services/adminAudit.service.js"

/** `imageScope` ausente = global; cualquier otro valor que no sea "club" es un error */
const parseScope = (value: unknown): ImageScope | null => {
    if (value === undefined || value === "global") return "global"
    if (value === "club") return "club"
    return null
}

const isHttpUrl = (value: string) => {
    try {
        const u = new URL(value)
        return u.protocol === "https:" || u.protocol === "http:"
    } catch {
        return false
    }
}

/**
 * PATCH /admin/members/:playerId  { imageUrl?: string | null, userId?: string | null, imageScope?: "global" | "club" }
 * `null` desvincula / quita la foto; un campo ausente no se toca.
 * `imageScope` (por defecto global) dice si la foto es la de todos los clubes o solo la de este.
 */
async function patchMember(req: Request, res: Response, next: NextFunction) {
    try {
        const playerId = String(req.params.playerId)
        const body = (req.body ?? {}) as Record<string, unknown>
        const patch: IClubMemberAdminPatch = {}

        if ("imageUrl" in body) {
            if (body.imageUrl === null || body.imageUrl === "") patch.imageUrl = null
            else if (typeof body.imageUrl === "string" && isHttpUrl(body.imageUrl)) patch.imageUrl = body.imageUrl
            else return next(new Error("ERROR_BAD_REQUEST"))
            const scope = parseScope(body.imageScope)
            if (!scope) return next(new Error("ERROR_BAD_REQUEST"))
            patch.imageScope = scope
        }

        if ("userId" in body) {
            if (body.userId === null || body.userId === "") patch.userId = null
            else if (typeof body.userId === "string") patch.userId = body.userId
            else return next(new Error("ERROR_BAD_REQUEST"))
        }

        if (Object.keys(patch).length === 0) return next(new Error("ERROR_BAD_REQUEST"))

        // La cuenta vinculada antes del cambio: si se desvincula (o pasa a otra), se le avisa
        const previousUserId = "userId" in patch ? (await ClubMemberService.getMerged(playerId))?.userId ?? null : null
        const updated = await ClubMemberService.adminPatch(playerId, patch)
        if (!updated) return next(new Error("ERROR_NOT_FOUND"))

        const who = { target: playerId, targetName: updated.playerName }
        if ("userId" in patch) await logAdminAction(req, patch.userId ? "member.link" : "member.unlink", { ...who, global: true, details: { userId: patch.userId ?? null } })
        if ("imageUrl" in patch) await logAdminAction(req, "member.photo", { ...who, global: patch.imageScope !== "club", details: { imageUrl: patch.imageUrl ?? null, scope: patch.imageScope } })

        // Push al dueño de la cuenta (por el notifier)
        if ("userId" in patch && previousUserId !== (patch.userId ?? null)) {
            if (previousUserId) publishAccountEvent("unlinked", previousUserId, updated)
            if (patch.userId) publishAccountEvent("linked", patch.userId, updated)
        }
        // Una foto nueva (no al quitarla)
        if (patch.imageUrl) publishAccountEvent("photo", updated.userId, updated)

        res.json({ status: { code: 200, message: "Ok" }, response: updated })
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_UPDATING_MEMBER"))
    }
}

const MAX_IMAGE_BYTES = 4 * 1024 * 1024

/**
 * POST /admin/members/:playerId/image  { image: "data:image/png;base64,...", scope?: "global" | "club" }
 * La web ya manda el PNG recortado a 400x450; aquí se sube a R2 y se guarda la URL
 * como foto global (por defecto) o solo de este club.
 */
async function uploadMemberImage(req: Request, res: Response, next: NextFunction) {
    try {
        const playerId = String(req.params.playerId)
        if (!ImageStorage.PLAYER_ID_RE.test(playerId)) return next(new Error("ERROR_BAD_REQUEST"))
        // El miembro tiene que existir antes de escribir nada en el bucket
        if (!(await ClubMemberService.exists(playerId))) return next(new Error("ERROR_NOT_FOUND"))

        const image = typeof req.body?.image === "string" ? req.body.image : ""
        const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(image)
        if (!match) return next(new Error("ERROR_BAD_REQUEST"))
        const png = Buffer.from(match[1], "base64")
        if (png.length === 0 || png.length > MAX_IMAGE_BYTES || ImageStorage.sniffImageType(png) !== "image/png") return next(new Error("ERROR_BAD_REQUEST"))

        const scope = parseScope(req.body?.scope)
        if (!scope) return next(new Error("ERROR_BAD_REQUEST"))

        const imageUrl = await ImageStorage.uploadPlayerImage(playerId, png, scope)
        const updated = await ClubMemberService.adminPatch(playerId, { imageUrl, imageScope: scope })
        if (!updated) return next(new Error("ERROR_NOT_FOUND"))
        await logAdminAction(req, "member.photo.upload", { target: playerId, targetName: updated.playerName, global: scope !== "club", details: { imageUrl, scope } })
        publishAccountEvent("photo", updated.userId, updated)
        res.json({ status: { code: 200, message: "Ok" }, response: updated })
    } catch (err) {
        if (err instanceof Error && err.message === "IMAGE_STORAGE_NOT_CONFIGURED") {
            res.status(503).json({ status: { code: 503, message: err.message } })
            return
        }
        console.error(err)
        next(new Error("ERROR_UPLOADING_IMAGE"))
    }
}

/**
 * POST /admin/image-proxy  { url }
 * Devuelve la imagen remota (el editor la necesita sin CORS). Es POST+JSON a propósito: obliga
 * al preflight de CORS, así ningún <img src> de otra web puede disparar descargas con la cookie del admin.
 */
async function imageProxy(req: Request, res: Response, next: NextFunction) {
    try {
        const url = typeof req.body?.url === "string" ? req.body.url : ""
        if (!url || url.length > 2048) return next(new Error("ERROR_BAD_REQUEST"))
        const { contentType, body } = await ImageStorage.fetchRemoteImage(url)
        // El tipo sale de la firma del fichero; nosniff + CSP por si alguien abre la respuesta directamente
        res.setHeader("Content-Type", contentType)
        res.setHeader("Content-Length", String(body.length))
        res.setHeader("Content-Disposition", "inline; filename=\"image\"")
        res.setHeader("X-Content-Type-Options", "nosniff")
        res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox")
        res.setHeader("Cache-Control", "no-store")
        res.send(body)
    } catch (err) {
        next(err instanceof Error ? err : new Error("ERROR_FETCHING_IMAGE"))
    }
}

/**
 * PUT /admin/matches/:matchId/voided  { voided: true | false | null }
 * Marca (true) o desmarca (false) un partido como nulo a mano; `null` lo devuelve al criterio
 * automático. Avisa al worker por RabbitMQ para que recalcule stats, logros y medias al momento.
 * Responde `{ match, recalculation: "queued" | "unavailable" }`: si RabbitMQ no responde, el
 * cambio queda guardado igualmente pero las stats no se rehacen hasta el próximo recálculo.
 */
async function setMatchVoided(req: Request, res: Response, next: NextFunction) {
    try {
        const matchId = Number(req.params.matchId)
        const voided = req.body?.voided
        if (!Number.isFinite(matchId) || !(voided === true || voided === false || voided === null)) {
            return next(new Error("ERROR_BAD_REQUEST"))
        }
        const match = voided === null
            ? await MatchService.resetVoided(matchId)
            : await MatchService.setVoided(matchId, voided)
        if (!match) return next(new Error("ERROR_NOT_FOUND"))

        const queued = await requestStatsRecalculation({
            requestedBy: req.user?.id ?? null,
            reason: voided === null ? "match-void-reset" : voided ? "match-voided" : "match-unvoided",
            matchId
        })
        const score = (c: { name?: string; matchStats?: { goals?: number } } | undefined) => c?.matchStats?.goals ?? "?"
        await logAdminAction(req, voided === null ? "match.voidAuto" : voided ? "match.void" : "match.unvoid", {
            target: String(matchId),
            targetName: `${match.localClub?.name ?? "?"} ${score(match.localClub)}–${score(match.awayClub)} ${match.awayClub?.name ?? "?"}`,
        })
        if (!queued) console.warn(`[Admin] Partido ${matchId}: nulo guardado, pero no se ha podido avisar al worker (RabbitMQ)`)

        res.json({ status: { code: 200, message: "Ok" }, response: { match, recalculation: queued ? "queued" : "unavailable" } })
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_UPDATING_MATCH"))
    }
}

export { patchMember, uploadMemberImage, imageProxy, setMatchVoided }
