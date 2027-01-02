import type { IFoundPlayer, IHiddenPlayer, ILinkRequest, IMyVisibility } from "@trueno-proclub-services/shared"
import { ClubMemberModel, LinkRequestModel, MatchModel, PlayerIdentityModel, clearHiddenPlayers } from "@trueno-proclub-services/shared/models"
import * as ClubMemberService from "./clubMember.service.js"
import * as LinkRequestService from "./linkRequest.service.js"
import * as PlayerIdentityService from "./playerIdentity.service.js"
import { clearMonthAwardCache } from "./monthAward.service.js"
import { clearTotmCache } from "./totm.service.js"

/**
 * Ocultar jugadores en las webs (shared/hiddenPlayers.ts). Quien tiene su jugador vinculado lo pide desde su
 * cuenta y lo aprueba un admin (la solicitud, en linkRequest.service); volver a salir es cosa suya. A quien no
 * tiene cuenta, también si es un rival, lo oculta un admin a mano. Los nombres los quita el middleware hidePlayers.
 */

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
const rowsOf = (match: Record<string, unknown>) => [
    { $match: match },
    { $project: { p: { $concatArrays: ["$localClub.players", "$awayClub.players"] }, timestamp: 1 } },
    { $unwind: "$p" },
]

/** Todos los que se han visto en los partidos del club con ese nombre, sin distinguir mayúsculas */
export async function search(name: string): Promise<IFoundPlayer[]> {
    const same = new RegExp(`^${escapeRegex(name.trim())}$`, "i")
    const found = await MatchModel.aggregate<{ _id: string; playerName: string; games: number }>([
        ...rowsOf({ $or: [{ "localClub.players.playerName": same }, { "awayClub.players.playerName": same }] }),
        { $match: { "p.playerName": same } },
        { $sort: { timestamp: 1 } },
        { $group: { _id: "$p.playerId", playerName: { $last: "$p.playerName" }, games: { $sum: 1 } } },
        { $sort: { games: -1 } },
        { $limit: 20 },
    ])
    const hidden = new Set(await PlayerIdentityModel.distinct("playerId", { playerId: { $in: found.map((f) => f._id) }, "hidden.at": { $exists: true } }) as string[])
    return found.map(({ _id, ...f }) => ({ playerId: _id, ...f, hidden: hidden.has(_id) }))
}

/** El nombre con el que se le ha visto en este club, sea suyo o rival; null si no ha salido en ningún partido */
async function nameOf(playerId: string): Promise<string | null> {
    const member = await ClubMemberModel.findOne({ playerId }, { _id: 0, playerName: 1 }).lean()
    if (member) return member.playerName
    const [last] = await MatchModel.aggregate<{ name: string }>([
        ...rowsOf({ $or: [{ "localClub.players.playerId": playerId }, { "awayClub.players.playerId": playerId }] }),
        { $match: { "p.playerId": playerId } },
        { $sort: { timestamp: -1 } },
        { $limit: 1 },
        { $project: { _id: 0, name: "$p.playerName" } },
    ])
    return last?.name ?? null
}

/** Lo oculta o lo vuelve a enseñar. null: no se le conoce en este club. `adminId` null: lo hace su dueño */
export async function setHidden(playerId: string, hidden: boolean, adminId: string | null): Promise<{ playerId: string; playerName: string } | null> {
    const before = await PlayerIdentityModel.findOne({ playerId }, { _id: 0, hidden: 1 }).lean()
    const playerName = before?.hidden?.name || await nameOf(playerId)
    if (!playerName) return null
    if (hidden) await PlayerIdentityModel.updateOne({ playerId }, { $set: { hidden: { at: new Date(), by: adminId, name: playerName } }, $setOnInsert: { playerId } }, { upsert: true })
    else await PlayerIdentityModel.updateOne({ playerId }, { $unset: { hidden: 1 } })
    clearHiddenPlayers()
    clearMonthAwardCache()
    clearTotmCache()
    return { playerId, playerName }
}

/** Los que hay ocultos, para el panel: aquí sí van con su nombre */
export async function list(): Promise<IHiddenPlayer[]> {
    const docs = await PlayerIdentityModel.find({ "hidden.at": { $exists: true } }, { _id: 0, playerId: 1, hidden: 1 }).lean()
    const members = await Promise.all(docs.map((d) => ClubMemberService.getMerged(d.playerId)))
    return docs.map((d, i) => ({ playerId: d.playerId, playerName: members[i]?.playerName ?? d.hidden!.name, hiddenAt: d.hidden!.at, member: members[i] ?? null }))
        .sort((a, b) => a.playerName.localeCompare(b.playerName, "es"))
}

export async function getMine(userId: string): Promise<IMyVisibility> {
    const [identity, request] = await Promise.all([
        PlayerIdentityModel.findOne({ userId }, { _id: 0, hidden: 1 }).lean(),
        LinkRequestService.getPendingByUser(userId, "hide"),
    ])
    return { hidden: !!identity?.hidden, request }
}

/** Vuelve a salir (o retira la solicitud): no hace falta que lo apruebe nadie */
export async function showMine(userId: string): Promise<IMyVisibility> {
    const identity = await PlayerIdentityService.getByUserId(userId)
    await LinkRequestService.cancel(userId, "hide")
    if (identity) await setHidden(identity.playerId, false, null)
    return getMine(userId)
}

/** Aprueba una solicitud de ocultar. null: no está pendiente. Lanza NOT_LINKED si el jugador ya no es de esa cuenta */
export async function approve(id: string, adminId: string) {
    const req = await LinkRequestModel.findOne({ _id: id, status: "pending", kind: "hide" })
    if (!req) return null
    const identity = await PlayerIdentityService.getByPlayerId(req.playerId)
    if (identity?.userId !== req.userId) throw new Error("NOT_LINKED")
    if (!(await setHidden(req.playerId, true, adminId))) throw new Error("ERROR_NOT_FOUND")
    req.set({ status: "approved", resolvedAt: new Date(), resolvedBy: adminId })
    await req.save()
    return req.toJSON() as ILinkRequest
}
