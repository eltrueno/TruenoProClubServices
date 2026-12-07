import { ClubMemberModel } from "@trueno-proclub-services/shared/models"
import type { IMatch } from "@trueno-proclub-services/shared"

/**
 * Da de alta / actualiza a los miembros de nuestro club a partir de un partido.
 * Es la única fuente del `playerId` (EA solo lo da aquí), así que la membresía
 * la definen los partidos: quien juega, existe. Mantiene el último nombre visto
 * y el histórico de nombres.
 */
const upsertMembersFromMatch = async (match: IMatch, clubId: number) => {
    const isLocal = Number(match.localClub.id) === Number(clubId)
    const ourPlayers = isLocal ? match.localClub.players : match.awayClub.players

    for (const player of ourPlayers) {
        if (!player.playerId) continue
        await ClubMemberModel.updateOne(
            { playerId: player.playerId },
            {
                $set: { playerName: player.playerName },
                $max: { lastSeenAt: match.timestamp },
                $addToSet: { nameHistory: player.playerName },
                $setOnInsert: { playerId: player.playerId }
            },
            { upsert: true }
        )
    }
}

// Los datos de EA de cada socio (proName, media…) los pone el ingest (apps/ingest/src/members.ts)

export { upsertMembersFromMatch }
