import {
    BACKGROUNDS, PLAYER_TITLES, backgroundOf, cleanStyle, hasLevel, isUnlocked, titleOf, LEVEL_KEYS,
    type IMyPlayerStyle, type IPlayerStyle, type LevelKey, type Unlock
} from "@trueno-proclub-services/shared"
import { AchievementUnlockedModel, ClubMemberModel, PlayerIdentityModel } from "@trueno-proclub-services/shared/models"
import * as AccountAchievementsService from "./accountAchievements.service.js"
import { clearRankingCache } from "./ranking.service.js"

/**
 * El aspecto (marco, fondo y título) que la cuenta elige para su jugador. Se guarda en la base compartida y
 * vale en todos los clubes. Cada api solo ve los logros de su club, así que solo deja elegir lo que consta
 * aquí: accounts junta lo de todos y manda cada cosa al club donde se consiguió.
 */

const REWARDED = [...new Set([...BACKGROUNDS, ...PLAYER_TITLES].flatMap(({ unlock }) => ("achievement" in unlock ? [unlock.achievement] : [])))]

export type StylePatch = Partial<IPlayerStyle>

/** null si la cuenta no tiene jugador */
export async function getMine(userId: string): Promise<IMyPlayerStyle | null> {
    const identity = await PlayerIdentityModel.findOne({ userId }, { _id: 0, playerId: 1, imageUrl: 1, style: 1 }).lean()
    if (!identity) return null
    const { playerId } = identity
    const [member, club, account] = await Promise.all([
        ClubMemberModel.findOne({ playerId }, { playerName: 1, imageUrl: 1 }).lean(),
        AchievementUnlockedModel.distinct("achievementId", { playerId, achievementId: { $in: REWARDED } }),
        AccountAchievementsService.getFor(userId, playerId),
    ])
    if (!account) throw new Error("SHARED_DB_UNAVAILABLE")
    return {
        playerId,
        playerName: member?.playerName ?? null,
        imageUrl: member?.imageUrl || identity.imageUrl || null,
        points: account.points.total,
        unlocked: [...club.map(String), ...account.achievements.map((a) => a.achievementId).filter((id) => REWARDED.includes(id))],
        // Lo que eligió otra cuenta para este jugador no se hereda
        style: cleanStyle(identity.style?.userId === userId ? identity.style : null),
    }
}

/** Lee lo que manda la web; null si trae algo que no existe */
export function parsePatch(body: unknown): StylePatch | null {
    if (!body || typeof body !== "object") return null
    const { frame, background, title } = body as Record<string, unknown>
    const patch: StylePatch = {}
    if (frame !== undefined) {
        if (frame !== null && !LEVEL_KEYS.includes(frame as LevelKey)) return null
        patch.frame = frame as LevelKey | null
    }
    if (background !== undefined) {
        const found = typeof background === "string" ? backgroundOf(background) : null
        if (background !== null && !found) return null
        patch.background = found?.key ?? null
    }
    if (title !== undefined) {
        const found = typeof title === "string" ? titleOf(title) : null
        if (title !== null && !found) return null
        patch.title = found?.key ?? null
    }
    return Object.keys(patch).length ? patch : null
}

/** Guarda lo que venga en `patch` (null: quitarlo). Lanza STYLE_LOCKED si algo no lo tiene desbloqueado */
export async function setMine(userId: string, patch: StylePatch): Promise<IMyPlayerStyle | null> {
    const mine = await getMine(userId)
    if (!mine) return null
    const unlocked = new Set(mine.unlocked)
    const allowed = (unlock: Unlock | undefined) => !!unlock && isUnlocked(unlock, mine.points, unlocked)
    if (patch.frame && !hasLevel(mine.points, patch.frame)) throw new Error("STYLE_LOCKED")
    if (patch.background && !allowed(backgroundOf(patch.background)?.unlock)) throw new Error("STYLE_LOCKED")
    if (patch.title && !allowed(titleOf(patch.title)?.unlock)) throw new Error("STYLE_LOCKED")

    const style = { ...mine.style, ...patch }
    await PlayerIdentityModel.updateOne({ playerId: mine.playerId, userId }, { $set: { style: { ...style, userId } } })
    clearRankingCache()
    return { ...mine, style }
}
