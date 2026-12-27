import {
    ACCOUNT_ACHIEVEMENT_DEFINITIONS, BACKGROUNDS, BACKGROUND_SHAPES, LEVELS, LEVEL_ART_KINDS, PLAYER_TITLES,
    backgroundOf, backgroundSvg, cleanStyle, isSecretUnlock, levelArtSvg, levelColor, levelProgress, lookOf, unlockLabel,
    type BackgroundImages, type BackgroundKey, type BackgroundShape, type IPlayerAppearance, type IStyleCatalog, type LevelArtKind, type LevelImages, type LevelKey
} from "@trueno-proclub-services/shared"
import { AccountAchievementUnlockedModel, PlayerClubTotalsModel, PlayerIdentityModel } from "@trueno-proclub-services/shared/models"

/**
 * El aspecto de los jugadores, para servicios que no comparten el código de las webs. Todo sale de la base
 * compartida y de las definiciones, así que el api de cualquier club responde lo mismo, juegue o no en él.
 * `base`: la URL pública del api, para las de los dibujos.
 */

const levelImages = (base: string, key: LevelKey) =>
    Object.fromEntries(LEVEL_ART_KINDS.map((kind) => [kind, `${base}/styles/art/level/${kind}/${key}.svg`])) as LevelImages
const backgroundImages = (base: string, key: BackgroundKey) =>
    Object.fromEntries(BACKGROUND_SHAPES.map((shape) => [shape, `${base}/styles/art/background/${shape}/${key}.svg`])) as BackgroundImages

/** Lo que hay, sin contar los secretos (el nivel y lo que da un logro oculto) */
export function getCatalog(base: string): IStyleCatalog {
    return {
        levels: LEVELS.filter((l) => !l.secret).map(({ key, name, min }) => ({ key, name, min, color: levelColor(key).base, images: levelImages(base, key) })),
        backgrounds: BACKGROUNDS.filter((b) => !isSecretUnlock(b.unlock))
            .map(({ key, name, unlock }) => ({ key, name, unlock, how: unlockLabel(unlock), images: backgroundImages(base, key) })),
        titles: PLAYER_TITLES.filter((t) => !isSecretUnlock(t.unlock))
            .map(({ key, name, rarity, unlock }) => ({ key, name, rarity, unlock, how: unlockLabel(unlock) })),
    }
}

/** Un dibujo (`level/ring/gold`, `background/face/flames`); null si no existe. Los secretos sí: quien los lleva los enseña */
export function getArt(type: string, variant: string, key: string): string | null {
    if (type === "level") {
        const level = LEVELS.find((l) => l.key === key)
        return level && LEVEL_ART_KINDS.includes(variant as LevelArtKind) ? levelArtSvg(variant as LevelArtKind, level.key) : null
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
    const fields = { _id: 0, playerId: 1, userId: 1, style: 1 }
    const identities = await PlayerIdentityModel.find("playerIds" in by ? { playerId: { $in: by.playerIds } } : { userId: { $in: by.userIds } }, fields).lean()
    const identityOf = new Map(identities.map((i) => [i.playerId, i]))
    const ids = "playerIds" in by ? by.playerIds : [...identityOf.keys()]
    const [totals, unlocks] = await Promise.all([
        PlayerClubTotalsModel.find({ playerId: { $in: ids } }, { _id: 0, playerId: 1, points: 1 }).lean(),
        AccountAchievementUnlockedModel.find({ userId: { $in: identities.flatMap((i) => i.userId ?? []) } }, { _id: 0, userId: 1, achievementId: 1 }).lean(),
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
        const look = lookOf(points, userId && identity?.style?.userId === userId ? cleanStyle(identity.style) : null)
        const { level, next, left } = levelProgress(points)
        const background = backgroundOf(look.background)
        return {
            playerId, userId, points,
            level: { key: level.key, name: level.name },
            next: next && { key: next.key, name: next.name, left },
            frame: { key: look.frame, name: LEVELS.find((l) => l.key === look.frame)!.name, color: levelColor(look.frame).base, images: levelImages(base, look.frame) },
            background: background && { key: background.key, name: background.name, images: backgroundImages(base, background.key) },
            title: look.title && { key: look.title.key, name: look.title.name, rarity: look.title.rarity },
        }
    })
}
