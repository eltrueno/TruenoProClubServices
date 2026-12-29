import { ClubMemberModel, LinkRequestModel } from "@trueno-proclub-services/shared/models"
import type { IAuthUser, ILinkRequest, LinkRequestKind } from "@trueno-proclub-services/shared"
import * as ClubMemberService from "./clubMember.service.js"
import * as PlayerIdentityService from "./playerIdentity.service.js"

/** Las de antes de poder ocultarse no llevan `kind`: son de vincular */
const ofKind = (kind: LinkRequestKind) => ({ kind: kind === "hide" ? "hide" as const : { $ne: "hide" as const } })

/** Solicitud pendiente del usuario (como mucho una de cada tipo) */
const getPendingByUser = async (userId: string, kind: LinkRequestKind = "link"): Promise<ILinkRequest | null> => {
    const doc = await LinkRequestModel.findOne({ userId, status: "pending", ...ofKind(kind) })
    return doc ? (doc.toJSON() as ILinkRequest) : null
}

/**
 * Crea (o sustituye) la solicitud pendiente del usuario para `playerId`.
 * Lanza `ALREADY_LINKED` si la cuenta ya tiene jugador y `PLAYER_TAKEN` si el jugador ya tiene cuenta.
 * El vínculo es global, así que ambas cosas se miran en todos los clubes, no solo en este.
 */
const create = async (user: IAuthUser, playerId: string): Promise<ILinkRequest> => {
    const [member, mine, identity] = await Promise.all([
        ClubMemberModel.findOne({ playerId }),
        PlayerIdentityService.getByUserId(user.id),
        PlayerIdentityService.getByPlayerId(playerId)
    ])
    if (!member) throw new Error("ERROR_NOT_FOUND")
    if (mine?.userId) throw new Error("ALREADY_LINKED")
    if (identity?.userId) throw new Error("PLAYER_TAKEN")

    return save(user, member, "link")
}

/** Solo una pendiente por usuario y tipo: la anterior (si la había) se descarta */
const save = async (user: IAuthUser, { playerId, playerName }: { playerId: string; playerName: string }, kind: LinkRequestKind): Promise<ILinkRequest> => {
    await cancel(user.id, kind)
    const doc = await LinkRequestModel.create({ userId: user.id, userName: user.name, userImage: user.image ?? null, playerId, playerName, kind, status: "pending" })
    return doc.toJSON() as ILinkRequest
}

/** La de ocultar el jugador que tiene vinculado. Lanza `NOT_LINKED` si no tiene, y ERROR_NOT_FOUND si no juega en este club */
const createHide = async (user: IAuthUser): Promise<ILinkRequest> => {
    const mine = await PlayerIdentityService.getByUserId(user.id)
    if (!mine) throw new Error("NOT_LINKED")
    const member = await ClubMemberModel.findOne({ playerId: mine.playerId })
    if (!member) throw new Error("ERROR_NOT_FOUND")
    return save(user, member, "hide")
}

const cancel = async (userId: string, kind: LinkRequestKind = "link") => {
    const res = await LinkRequestModel.deleteMany({ userId, status: "pending", ...ofKind(kind) })
    return res.deletedCount > 0
}

/** Pendientes de jugadores de este club. Las solicitudes son globales, pero cada
 *  panel solo puede resolver las de su plantilla (un jugador puede estar en varios). */
const getAllPending = async (): Promise<ILinkRequest[]> => {
    const docs = await LinkRequestModel.find({ status: "pending" }).sort({ createdAt: 1 })
    if (docs.length === 0) return []
    const inClub = await ClubMemberModel.find({ playerId: { $in: docs.map((d) => d.playerId) } }, { _id: 0, playerId: 1 }).lean<{ playerId: string }[]>()
    const playerIds = new Set(inClub.map((m) => m.playerId))
    return docs.filter((d) => playerIds.has(d.playerId)).map((d) => d.toJSON() as ILinkRequest)
}

/** Aprobar = vincular la cuenta al jugador (misma lógica que el PATCH admin). Las de ocultar, en hiddenPlayers.service */
const approve = async (id: string, adminId: string) => {
    const req = await LinkRequestModel.findOne({ _id: id, status: "pending", ...ofKind("link") })
    if (!req) return null
    const member = await ClubMemberService.adminPatch(req.playerId, { userId: req.userId })
    if (!member) throw new Error("ERROR_NOT_FOUND")
    req.status = "approved"
    req.resolvedAt = new Date()
    req.resolvedBy = adminId
    await req.save()
    // Otras solicitudes pendientes del mismo usuario o para el mismo jugador ya no tienen sentido
    await LinkRequestModel.updateMany(
        { _id: { $ne: req._id }, status: "pending", ...ofKind("link"), $or: [{ userId: req.userId }, { playerId: req.playerId }] },
        { $set: { status: "rejected", resolvedAt: new Date(), resolvedBy: adminId } }
    )
    return { request: req.toJSON() as ILinkRequest, member }
}

const reject = async (id: string, adminId: string): Promise<ILinkRequest | null> => {
    const req = await LinkRequestModel.findOneAndUpdate(
        { _id: id, status: "pending" },
        { $set: { status: "rejected", resolvedAt: new Date(), resolvedBy: adminId } },
        { new: true }
    )
    return req ? (req.toJSON() as ILinkRequest) : null
}

export { getPendingByUser, create, createHide, cancel, getAllPending, approve, reject }
