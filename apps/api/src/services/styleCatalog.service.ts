import {
    ACCOUNT_ACHIEVEMENT_DEFINITIONS, BACKGROUNDS, BACKGROUND_SHAPES, FRAME_ART_KINDS, LEVELS, LEVEL_ART_KINDS, PLAYER_TITLES, SPECIAL_FRAMES,
    backgroundOf, backgroundSvg, cleanStyle, frameName, isSecretUnlock, levelArtSvg, levelColor, levelProgress, lookOf, shownStyle, specialFrameOf, subMonths, unlockLabel,
    type FrameArtKind, type FrameImages, type FrameKey, type BackgroundImages, type BackgroundKey, type BackgroundShape, type IPlayerAppearance, type IStyleCatalog, type LevelArtKind, type LevelImages, type LevelKey
} from "@trueno-proclub-services/shared"
import { AccountAchievementUnlockedModel, PlayerClubTotalsModel, PlayerIdentityModel } from "@trueno-proclub-services/shared/models"
import { getHeldTitles } from "./titles.service.js"

/**
 * El aspecto de los jugadores, para servicios que no comparten el código de las webs. Todo sale de la base
 * compartida y de las definiciones, así que el api de cualquier club responde lo mismo, juegue o no en él.
 * `base`: la URL pública del api, para las de los dibujos.
 */

const levelImages = (base: string, key: LevelKey) =>
    Object.fromEntries(LEVEL_ART_KINDS.map((kind) => [kind, `${base}/styles/art/level/${kind}/${key}.svg`])) as LevelImages
/** Los de un marco: los de un logro no tienen escudo, así que llevan el del nivel de quien lo tiene puesto */
const frameImages = (base: string, key: FrameKey) =>
    Object.fromEntries(FRAME_ART_KINDS.map((kind) => [kind, `${base}/styles/art/level/${kind}/${key}.svg`])) as FrameImages
const backgroundImages = (base: string, key: BackgroundKey) =>
    Object.fromEntries(BACKGROUND_SHAPES.map((shape) => [shape, `${base}/styles/art/background/${shape}/${key}.svg`])) as BackgroundImages

/** Lo que hay, sin contar los secretos (el nivel y lo que da un logro oculto) */
export function getCatalog(base: string): IStyleCatalog {
    return {
        levels: LEVELS.filter((l) => !l.secret).map(({ key, name, min }) => ({ key, name, min, color: levelColor(key).base, images: levelImages(base, key) })),
        backgrounds: BACKGROUNDS.filter((b) => !isSecretUnlock(b.unlock))
            .map(({ key, name, unlock, group }) => ({ key, name, group: group ?? null, unlock, how: unlockLabel(unlock), images: backgroundImages(base, key) })),
        frames: SPECIAL_FRAMES.filter((f) => !isSecretUnlock(f.unlock))
            .map(({ key, name, unlock }) => ({ key, name, color: levelColor(key).base, unlock, how: unlockLabel(unlock), images: frameImages(base, key) })),
        titles: PLAYER_TITLES.filter((t) => !isSecretUnlock(t.unlock))
            .map(({ key, name, rarity, unlock }) => ({ key, name, rarity, unlock, how: unlockLabel(unlock) })),
    }
}

/** Un dibujo (`level/ring/gold`, `background/face/flames`); null si no existe. Los secretos sí: quien los lleva los enseña */
export function getArt(type: string, variant: string, key: string): string | null {
    if (type === "level") {
        const special = specialFrameOf(key)
        if (special) return FRAME_ART_KINDS.includes(variant as FrameArtKind) ? levelArtSvg(variant as FrameArtKind, special.key) : null
        const level = LEVELS.find((l) => l.key === key)
        return level && LEVEL_ART_KINDS.includes(variant as LevelArtKind) ? (variant === "badge" ? levelArtSvg(variant, level.key) : levelArtSvg(variant as FrameArtKind, level.key)) : null
    }
    if (type === "background") {
        const background = backgroundOf(key)
        return background && BACKGROUND_SHAPES.includes(variant as BackgroundShape) ? backgroundSvg(background.key, variant as BackgroundShape) : null
    }
    return null
}

const accountPoints = new Map(ACCOUNT_ACHIEVEMENT_DEFINITIONS.map((d) => [d._id, d.points]))

/** Cómo se pinta cada jugador, por su id o por el de su cuenta. Los que no existen no vienen */
export async function getAppearances(by: { playerIds: string[] } | { userIds: string[] }, base: string): Promise<IPlayerAppearance[]> {
    const fields = { _id: 0, playerId: 1, userId: 1, style: 1, sub: 1 }
    const identities = await PlayerIdentityModel.find("playerIds" in by ? { playerId: { $in: by.playerIds } } : { userId: { $in: by.userIds } }, fields).lean()
    const identityOf = new Map(identities.map((i) => [i.playerId, i]))
    const ids = "playerIds" in by ? by.playerIds : [...identityOf.keys()]
    const [totals, unlocks, held] = await Promise.all([
        PlayerClubTotalsModel.find({ playerId: { $in: ids } }, { _id: 0, playerId: 1, points: 1 }).lean(),
        AccountAchievementUnlockedModel.find({ userId: { $in: identities.flatMap((i) => i.userId ?? []) } }, { _id: 0, userId: 1, achievementId: 1 }).lean(),
        getHeldTitles(),
    ])
    const clubPoints = new Map<string, number>()
    for (const t of totals) clubPoints.set(t.playerId, (clubPoints.get(t.playerId) ?? 0) + (t.points ?? 0))
    const ofAccount = new Map<string, number>()
    for (const u of unlocks) ofAccount.set(u.userId, (ofAccount.get(u.userId) ?? 0) + (accountPoints.get(u.achievementId) ?? 0))

    return ids.filter((id) => identityOf.has(id) || clubPoints.has(id)).map((playerId) => {
        const identity = identityOf.get(playerId)
        const userId = identity?.userId ?? null
        const points = (clubPoints.get(playerId) ?? 0) + (userId ? ofAccount.get(userId) ?? 0 : 0)
        // Lo que eligió una cuenta que ya no es la suya no vale
        const look = lookOf(points, userId && identity?.style?.userId === userId ? shownStyle(cleanStyle(identity.style), subMonths(identity.sub, userId), held.get(playerId)) : null)
        const { level, next, left } = levelProgress(points)
        const background = backgroundOf(look.background)
        return {
            playerId, userId, points,
            level: { key: level.key, name: level.name },
            next: next && { key: next.key, name: next.name, left },
            frame: { key: look.frame, name: frameName(look.frame), color: levelColor(look.frame).base, images: { ...frameImages(base, look.frame), badge: levelImages(base, specialFrameOf(look.frame) ? level.key : look.frame as LevelKey).badge } },
            background: background && { key: background.key, name: background.name, images: backgroundImages(base, background.key) },
            title: look.title && { key: look.title.key, name: look.title.name, rarity: look.title.rarity },
            held: held.get(playerId) ?? [],
        }
    })
}
