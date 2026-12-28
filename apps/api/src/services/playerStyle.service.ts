import {
    FIRST_STEPS_ACHIEVEMENT, BACKGROUNDS, PLAYER_TITLES, SPECIAL_FRAMES, backgroundOf, cleanStyle, isUnlocked, shownStyle, specialFrameOf, subMonths, titleOf, LEVEL_KEYS, isLiveTitle, isRaceTitle,
    type FrameKey, type IMyPlayerStyle, type IPlayerStyle, type ISavedStyle, type HeldTitle, type LevelKey, type Unlock
} from "@trueno-proclub-services/shared"
import { AchievementUnlockedModel, ClubMemberModel, PlayerIdentityModel } from "@trueno-proclub-services/shared/models"
import * as AccountAchievementsService from "./accountAchievements.service.js"
import { markStep } from "./firstSteps.service.js"
import { clearRankingCache } from "./ranking.service.js"
import { getHeldTitles } from "./titles.service.js"

/**
 * El aspecto (marco, fondo y título) que la cuenta elige para su jugador. Se guarda en la base compartida y
 * vale en todos los clubes. Cada api solo ve los logros de su club, así que solo deja elegir lo que consta
 * aquí: accounts junta lo de todos y manda cada cosa al club donde se consiguió.
 *
 * Los títulos en juego (Pichichi…) son de la base compartida: los puede comprobar cualquier api. Al ponerse uno
 * se guarda el de antes, para volver a él si se lo quitan. Igual los de jugador del mes; su marco, solo el vigente.
 * También va con uno el fondo «Se busca»: solo de quien lleva «El más buscado».
 *
 * Lo de sub (`sub`) solo se puede elegir y solo se ve mientras lo es, pero no se borra: si vuelve, sale solo.
 */

const REWARDED = [...new Set([...SPECIAL_FRAMES, ...BACKGROUNDS, ...PLAYER_TITLES].flatMap(({ unlock }) => ("achievement" in unlock ? [unlock.achievement] : [])))]

export type StylePatch = Partial<IPlayerStyle>

/** null si la cuenta no tiene jugador. `saved`: lo elegido tal cual, con lo de sub aunque ya no lo sea */
async function load(userId: string): Promise<{ mine: IMyPlayerStyle; saved: ISavedStyle } | null> {
    const identity = await PlayerIdentityModel.findOne({ userId }, { _id: 0, playerId: 1, imageUrl: 1, style: 1, sub: 1 }).lean()
    if (!identity) return null
    const { playerId } = identity
    const [member, club, account, held] = await Promise.all([
        ClubMemberModel.findOne({ playerId }, { playerName: 1, imageUrl: 1 }).lean(),
        AchievementUnlockedModel.distinct("achievementId", { playerId, achievementId: { $in: REWARDED } }),
        AccountAchievementsService.getFor(userId, playerId),
        getHeldTitles(),
    ])
    if (!account) throw new Error("SHARED_DB_UNAVAILABLE")
    // Lo que eligió otra cuenta para este jugador no se hereda
    const saved = cleanStyle(identity.style?.userId === userId ? identity.style : null)
    const months = subMonths(identity.sub, userId)
    const titles = held.get(playerId) ?? []
    const mine: IMyPlayerStyle = {
        playerId,
        playerName: member?.playerName ?? null,
        imageUrl: member?.imageUrl || identity.imageUrl || null,
        points: account.points.total,
        unlocked: [...club.map(String), ...account.achievements.map((a) => a.achievementId).filter((id) => REWARDED.includes(id))],
        subMonths: months,
        titles,
        style: shown(saved, months, titles),
    }
    return { mine, saved }
}

const shown = (style: ISavedStyle, months: number | null, held: readonly HeldTitle[]): IPlayerStyle => {
    const { frame, background, title } = shownStyle(style, months, held)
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
        const found = isRaceTitle(title) ? title : typeof title === "string" ? titleOf(title)?.key : null
        if (title !== null && !found) return null
        patch.title = found ?? null
    }
    return Object.keys(patch).length ? patch : null
}

/** Guarda lo que venga en `patch` (null: quitarlo). Lanza STYLE_LOCKED si algo no lo tiene desbloqueado */
export async function setMine(userId: string, patch: StylePatch): Promise<IMyPlayerStyle | null> {
    const found = await load(userId)
    if (!found) return null
    const { mine, saved } = found
    const unlocked = new Set(mine.unlocked)
    const allowed = (unlock: Unlock | undefined) => !!unlock && isUnlocked(unlock, mine.points, unlocked, !!mine.subMonths, mine.titles!)
    if (patch.frame && !allowed(specialFrameOf(patch.frame)?.unlock ?? { level: patch.frame as LevelKey })) throw new Error("STYLE_LOCKED")
    if (patch.background && !allowed(backgroundOf(patch.background)?.unlock)) throw new Error("STYLE_LOCKED")
    if (patch.title && !(isRaceTitle(patch.title) ? mine.titles!.some((t) => t.key === patch.title) : allowed(titleOf(patch.title)?.unlock))) throw new Error("STYLE_LOCKED")

    const style: ISavedStyle = { ...saved, ...patch }
    // Uno en juego se puede perder: se guarda el de antes. Con cualquier otro ya no hay a qué volver
    if (patch.title !== undefined) style.prevTitle = !isLiveTitle(patch.title) ? null : isLiveTitle(saved.title) ? saved.prevTitle ?? null : saved.title
    await PlayerIdentityModel.updateOne({ playerId: mine.playerId, userId }, { $set: { style: { ...style, userId } } })
    clearRankingCache()
    // Ponerse algo es uno de los primeros pasos. Si era el último, lo que gana ya sale en la respuesta. Lo guardado, guardado está
    const steps = patch.frame || patch.background || patch.title ? await markStep(userId, "card").catch((err) => { console.error("[first steps]", err); return null }) : null
    if (steps?.completedAt && !unlocked.has(FIRST_STEPS_ACHIEVEMENT)) mine.unlocked.push(FIRST_STEPS_ACHIEVEMENT)
    return { ...mine, style: shown(style, mine.subMonths ?? null, mine.titles!) }
}
