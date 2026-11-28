import type { MqConnection } from "@trueno-proclub-services/mq";
import { EVENT_KEYS, type IAchievementUnlocked, type IAchievementDefinition } from "@trueno-proclub-services/shared"

export interface IAchievementPublishPayload extends IAchievementUnlocked, Omit<IAchievementDefinition, "_id"> { }

/** Logro de una vez recién conseguido (el bot decide si lo anuncia: ajustes del club) */
export class UniqueAchievementEvent {
    constructor(private mqManager: MqConnection) { }

    async publish(payload: IAchievementPublishPayload) {
        const ok = await this.mqManager.publish(EVENT_KEYS.achievementOneTime, payload)
        if (!ok) console.warn(`[Event System] '${EVENT_KEYS.achievementOneTime}' NOT published for ${payload.playerName}: ${payload.achievementId}`)
    }
}
