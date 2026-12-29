import type { MqConnection } from "@trueno-proclub-services/mq";
import { EVENT_KEYS, maskHidden, type IMatchAnnouncement } from "@trueno-proclub-services/shared"
import { hiddenPlayerIds } from "@trueno-proclub-services/shared/models"

/**
 * `match.new`: un partido nuevo ya resumido, con sus momentos (services/matchAnnouncement.ts). El bot
 * decide si lo anuncia y dónde (ajustes del club). Los jugadores ocultos van sin nombre y sin sus momentos.
 */
export class NewMatchEvent {
    constructor(private mqManager: MqConnection) { }

    async publish(announcement: IMatchAnnouncement) {
        const hidden = await hiddenPlayerIds()
        const match = maskHidden({ ...announcement, moments: announcement.moments.filter((m) => !m.playerId || !hidden.has(m.playerId)) }, hidden)
        const ok = await this.mqManager.publish(EVENT_KEYS.matchNew, match)
        if (ok) console.info(`[Event System] '${EVENT_KEYS.matchNew}' published: ${match.matchId} (${match.moments.length} momentos)`)
        else console.warn(`[Event System] '${EVENT_KEYS.matchNew}' NOT published: ${match.matchId}`)
    }
}
