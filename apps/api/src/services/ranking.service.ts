import { ACCOUNT_ACHIEVEMENT_DEFINITIONS, cleanStyle, localDay, shownStyle, standingOf, subMonths, type IRanking, type IShownStyle } from "@trueno-proclub-services/shared"
import { AccountAchievementUnlockedModel, AchievementDefinitionModel, AchievementUnlockedModel, PlayerClubTotalsModel, PlayerIdentityModel } from "@trueno-proclub-services/shared/models"
import * as ClubMemberService from "./clubMember.service.js"
import { getHeldTitles } from "./titles.service.js"

/**
 * Ranking de CasePuntos de los jugadores de este club. Lo del club sale de sus logros; el total, además,
 * de lo que lleva cada uno en los demás clubes y en su cuenta (base compartida). Si esa base no responde,
 * el total se queda en lo de este club: mejor un ranking incompleto que ninguno.
 */

const accountPoints = new Map(ACCOUNT_ACHIEVEMENT_DEFINITIONS.map((d) => [d._id, d.points]))
const add = (map: Map<string, number>, key: string, points: number) => map.set(key, (map.get(key) ?? 0) + points)

/** Lo que suma cada jugador fuera de este club, juegue aquí o no, y el aspecto que ha elegido */
async function elsewhere(clubId: number): Promise<{ points: Map<string, number>; styles: Map<string, IShownStyle> }> {
    const points = new Map<string, number>()
    const styles = new Map<string, IShownStyle>()
    try {
        const [totals, unlocks, identities, held] = await Promise.all([
            PlayerClubTotalsModel.find({ clubId: { $ne: clubId }, points: { $gt: 0 } }, { _id: 0, playerId: 1, points: 1 }).lean(),
            AccountAchievementUnlockedModel.find({}, { _id: 0, userId: 1, achievementId: 1 }).lean(),
            PlayerIdentityModel.find({ userId: { $type: "string" } }, { _id: 0, playerId: 1, userId: 1, style: 1, sub: 1 }).lean(),
            getHeldTitles(),
        ])
        for (const t of totals) add(points, t.playerId, t.points)
        // Los de cuenta son de la cuenta: cuentan para el jugador que tiene vinculado ahora
        const playerOf = new Map(identities.map((i) => [i.userId, i.playerId]))
        for (const u of unlocks) {
            const playerId = playerOf.get(u.userId)
            if (playerId) add(points, playerId, accountPoints.get(u.achievementId) ?? 0)
        }
        // El de una cuenta que ya no es la suya no vale
        for (const i of identities) if (i.style && i.style.userId === i.userId) styles.set(i.playerId, shownStyle(cleanStyle(i.style), subMonths(i.sub, i.userId), held.get(i.playerId)))
        return { points, styles }
    } catch (err) {
        console.warn("[ranking] Base compartida no disponible, solo cuenta lo de este club:", err instanceof Error ? err.message : err)
        return { points: new Map(), styles: new Map() }
    }
}

export async function computeRanking(clubId: number, now = new Date()): Promise<IRanking> {
    const [members, unlocks, definitions, outside] = await Promise.all([
        ClubMemberService.getAll(),
        AchievementUnlockedModel.find({}, { _id: 0, playerId: 1, achievementId: 1, unlockedAt: 1 }).lean(),
        AchievementDefinitionModel.find({}, { points: 1 }).lean(),
        elsewhere(clubId),
    ])
    const pointsOf = new Map(definitions.map((d) => [String(d._id), Number(d.points) || 0]))
    const monthOf = (date: Date) => localDay(date.getTime() / 1000).key.slice(0, 7)
    const month = monthOf(now)
    // Mirar el mes local de cada logro es caro: solo los recientes
    const recent = now.getTime() - 32 * 86_400_000

    const club = new Map<string, number>()
    const inMonth = new Map<string, number>()
    for (const u of unlocks) {
        const points = pointsOf.get(u.achievementId) ?? 0
        add(club, u.playerId, points)
        const at = new Date(u.unlockedAt)
        if (at.getTime() >= recent && monthOf(at) === month) add(inMonth, u.playerId, points)
    }

    const totals = new Map(outside.points)
    for (const [playerId, points] of club) add(totals, playerId, points)
    const all = [...totals.values()].filter((p) => p > 0)

    const players = members.map((m) => {
        const total = totals.get(m.playerId) ?? 0
        return {
            playerId: m.playerId, playerName: m.playerName, imageUrl: m.imageUrl ?? null,
            total, club: club.get(m.playerId) ?? 0, month: inMonth.get(m.playerId) ?? 0,
            standing: total > 0 ? standingOf(total, all) : null,
            style: outside.styles.get(m.playerId) ?? null,
        }
    }).sort((a, b) => b.total - a.total || a.playerName.localeCompare(b.playerName, "es"))
    return { month, players }
}

const TTL = 60_000
let cached: { at: number; ranking: Promise<IRanking> } | null = null

/** Para que un cambio de aspecto se vea sin esperar al minuto */
export const clearRankingCache = () => { cached = null }

/** El ranking, recalculado como mucho una vez por minuto: lo piden casi todas las páginas */
export function getRanking(): Promise<IRanking> {
    if (!cached || Date.now() - cached.at > TTL) {
        const entry = { at: Date.now(), ranking: computeRanking(Number(process.env.CLUBID)) }
        entry.ranking.catch(() => { if (cached === entry) cached = null })
        cached = entry
    }
    return cached.ranking
}
