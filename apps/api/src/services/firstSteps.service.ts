import { FIRST_STEPS, FIRST_STEPS_ACHIEVEMENT, firstStepsDone, votingPeriod, type FirstStepKey, type IFirstSteps } from "@trueno-proclub-services/shared"
import { AccountAchievementUnlockedModel, ClubMemberModel, PlayerIdentityModel } from "@trueno-proclub-services/shared/models"
import { publishAccountEvent } from "./events.service.js"
import { clearRankingCache } from "./ranking.service.js"

/**
 * Primeros pasos (packages/shared/src/firstSteps.ts). Se apuntan en el jugador, en la base compartida. Al hacer el
 * último se da el logro aquí mismo, sin esperar al worker (que también lo mira, por si esto falla a medias).
 */

const FIELDS = { _id: 0, playerId: 1, userId: 1, style: 1, steps: 1 } as const
const load = (userId: string) => PlayerIdentityModel.findOne({ userId }, FIELDS).lean()

/** Lo que lleva la cuenta; sin jugador vinculado, nada */
export async function getMine(userId: string): Promise<IFirstSteps> {
    const [identity, unlocked] = await Promise.all([
        load(userId),
        AccountAchievementUnlockedModel.findOne({ userId, achievementId: FIRST_STEPS_ACHIEVEMENT }, { _id: 0, unlockedAt: 1 }).lean(),
    ])
    return { done: firstStepsDone(identity), completedAt: unlocked ? new Date(unlocked.unlockedAt).toISOString() : null }
}

/** Mientras se vota, pasarse no basta: cuenta al votar */
export const monthStepNeedsVote = (now = new Date()): boolean => !!votingPeriod(now)

/** Apunta un paso y, si era el último, da el logro. null si la cuenta no tiene jugador */
export async function markStep(userId: string, step: FirstStepKey, now = new Date()): Promise<IFirstSteps | null> {
    const add = () => PlayerIdentityModel.updateOne({ userId, "steps.userId": userId }, { $addToSet: { "steps.done": step } })
    // Los primeros de esta cuenta (los de otra que tuviera antes al jugador no valen). Si a la vez los crea otra petición, se suma a ellos
    if (!(await add()).matchedCount) {
        const created = await PlayerIdentityModel.updateOne({ userId, "steps.userId": { $ne: userId } }, { $set: { steps: { userId, done: [step] } } })
        if (!created.matchedCount) await add()
    }
    const identity = await load(userId)
    if (!identity) return null
    if (firstStepsDone(identity).length === FIRST_STEPS.length) await award(userId, identity.playerId, now)
    return getMine(userId)
}

async function award(userId: string, playerId: string, now: Date) {
    const { upsertedCount } = await AccountAchievementUnlockedModel.updateOne(
        { userId, achievementId: FIRST_STEPS_ACHIEVEMENT },
        { $setOnInsert: { userId, playerId, achievementId: FIRST_STEPS_ACHIEVEMENT, unlockedAt: now } },
        { upsert: true }
    ).catch((err) => { if (err?.code === 11000) return { upsertedCount: 0 }; throw err })
    if (!upsertedCount) return
    clearRankingCache()
    const member = await ClubMemberModel.findOne({ playerId }, { playerName: 1 }).lean()
    publishAccountEvent("firstSteps", userId, { playerId, playerName: member?.playerName ?? "" })
}
