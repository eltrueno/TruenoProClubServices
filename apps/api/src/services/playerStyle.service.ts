import {
    BACKGROUNDS, PLAYER_TITLES, SPECIAL_FRAMES, backgroundOf, cleanStyle, isUnlocked, shownStyle, specialFrameOf, subMonths, titleOf, LEVEL_KEYS,
    type FrameKey, type IMyPlayerStyle, type IPlayerStyle, type LevelKey, type Unlock
} from "@trueno-proclub-services/shared"
import { AchievementUnlockedModel, ClubMemberModel, PlayerIdentityModel } from "@trueno-proclub-services/shared/models"
import * as AccountAchievementsService from "./accountAchievements.service.js"
import { clearRankingCache } from "./ranking.service.js"

/**
 * El aspecto (marco, fondo y título) que la cuenta elige para su jugador. Se guarda en la base compartida y
 * vale en todos los clubes. Cada api solo ve los logros de su club, así que solo deja elegir lo que consta
 * aquí: accounts junta lo de todos y manda cada cosa al club donde se consiguió.
 *
 * Lo de sub (`sub`) solo se puede elegir y solo se ve mientras lo es, pero no se borra: si vuelve, sale solo.
 */

const REWARDED = [...new Set([...SPECIAL_FRAMES, ...BACKGROUNDS, ...PLAYER_TITLES].flatMap(({ unlock }) => ("achievement" in unlock ? [unlock.achievement] : [])))]

export type StylePatch = Partial<IPlayerStyle>

/** null si la cuenta no tiene jugador. `saved`: lo elegido tal cual, con lo de sub aunque ya no lo sea */
async function load(userId: string): Promise<{ mine: IMyPlayerStyle; saved: IPlayerStyle } | null> {
    const identity = await PlayerIdentityModel.findOne({ userId }, { _id: 0, playerId: 1, imageUrl: 1, style: 1, sub: 1 }).lean()
    if (!identity) return null
    const { playerId } = identity
    const [member, club, account] = await Promise.all([
        ClubMemberModel.findOne({ playerId }, { playerName: 1, imageUrl: 1 }).lean(),
        AchievementUnlockedModel.distinct("achievementId", { playerId, achievementId: { $in: REWARDED } }),
        AccountAchievementsService.getFor(userId, playerId),
    ])
    if (!account) throw new Error("SHARED_DB_UNAVAILABLE")
    // Lo que eligió otra cuenta para este jugador no se hereda
    const saved = cleanStyle(identity.style?.userId === userId ? identity.style : null)
    const months = subMonths(identity.sub, userId)
    const mine: IMyPlayerStyle = {
        playerId,
        playerName: member?.playerName ?? null,
        imageUrl: member?.imageUrl || identity.imageUrl || null,
        points: account.points.total,
        unlocked: [...club.map(String), ...account.achievements.map((a) => a.achievementId).filter((id) => REWARDED.includes(id))],
        subMonths: months,
        style: shown(saved, months),
    }
    return { mine, saved }
}

const shown = (style: IPlayerStyle, months: number | null): IPlayerStyle => {
    const { frame, background, title } = shownStyle(style, months)
    return { frame, background, title }
}

/** null si la cuenta no tiene jugador */
export const getMine = async (userId: string): Promise<IMyPlayerStyle | null> => (await load(userId))?.mine ?? null

/** Lee lo que manda la web; null si trae algo que no existe */
export function parsePatch(body: unknown): StylePatch | null {
    if (!body || typeof body !== "object") return null
    const { frame, background, title } = body as Record<string, unknown>
    const patch: StylePatch = {}
    if (frame !== undefined) {
        if (frame !== null && !LEVEL_KEYS.includes(frame as LevelKey) && !specialFrameOf(String(frame))) return null
        patch.frame = frame as FrameKey | null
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
    const found = await load(userId)
    if (!found) return null
    const { mine, saved } = found
    const unlocked = new Set(mine.unlocked)
    const allowed = (unlock: Unlock | undefined) => !!unlock && isUnlocked(unlock, mine.points, unlocked, !!mine.subMonths)
    if (patch.frame && !allowed(specialFrameOf(patch.frame)?.unlock ?? { level: patch.frame as LevelKey })) throw new Error("STYLE_LOCKED")
    if (patch.background && !allowed(backgroundOf(patch.background)?.unlock)) throw new Error("STYLE_LOCKED")
    if (patch.title && !allowed(titleOf(patch.title)?.unlock)) throw new Error("STYLE_LOCKED")

    const style = { ...saved, ...patch }
    await PlayerIdentityModel.updateOne({ playerId: mine.playerId, userId }, { $set: { style: { ...style, userId } } })
    clearRankingCache()
    return { ...mine, style: shown(style, mine.subMonths ?? null) }
}
