import type { MqConnection } from "@trueno-proclub-services/mq";
import { EVENT_KEYS, type IMatchAnnouncement } from "@trueno-proclub-services/shared"

/**
 * `match.new`: un partido nuevo ya resumido, con sus momentos (services/matchAnnouncement.ts). El bot
 * decide si lo anuncia y dónde (ajustes del club).
 */
export class NewMatchEvent {
    constructor(private mqManager: MqConnection) { }

    async publish(match: IMatchAnnouncement) {
        const ok = await this.mqManager.publish(EVENT_KEYS.matchNew, match)
        if (ok) console.info(`[Event System] '${EVENT_KEYS.matchNew}' published: ${match.matchId} (${match.moments.length} momentos)`)
        else console.warn(`[Event System] '${EVENT_KEYS.matchNew}' NOT published: ${match.matchId}`)
    }
}
