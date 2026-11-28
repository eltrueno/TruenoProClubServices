import type { MqConnection } from "@trueno-proclub-services/mq";
import { EVENT_KEYS, type IAchievementUnlocked, type IAchievementDefinition } from "@trueno-proclub-services/shared"

export interface IMilestonePublishPayload extends IAchievementUnlocked, Omit<IAchievementDefinition, "_id"> { }

/** Hito recién alcanzado (cada 25 goles, cada 50 partidos…); el bot decide si lo anuncia */
export class MilestoneEvent {
    constructor(private mqManager: MqConnection) { }

    async publish(payload: IMilestonePublishPayload) {
        const ok = await this.mqManager.publish(EVENT_KEYS.achievementMilestone, payload)
        if (!ok) console.warn(`[Event System] '${EVENT_KEYS.achievementMilestone}' NOT published for ${payload.playerName}: ${payload.achievementId} (${payload.reached})`)
    }
}
