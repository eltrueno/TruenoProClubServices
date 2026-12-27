import { Schema } from "mongoose"
import type { IClubTitlePeriod, TitleRaceKey } from "../titles.js"
import { sharedDb } from "./sharedDb.js"

/** De quién se ha avisado que tiene un título, para no avisar dos veces ni más de una al día (lo lleva el worker) */
export interface TitleNoticeState {
    playerId: string | null
    /** null: apuntado sin avisar */
    at: Date | null
    /** ya se ha avisado a quien lo ganó al acabar el mes */
    closed?: boolean
}
export type ClubTitlesDocument = IClubTitlePeriod & { notices?: Partial<Record<TitleRaceKey, TitleNoticeState>> }

/**
 * Títulos en juego de cada club, en la base compartida: una fila por club y periodo (la temporada y cada mes).
 * Cada worker escribe solo las de su club; los apis las leen todas, porque el título se ve en cualquier web.
 */
const clubTitlesSchema = new Schema<ClubTitlesDocument>(
    {
        clubId: { type: Number, required: true },
        clubName: { type: String, required: true },
        period: { type: String, required: true },
        games: { type: Number, default: 0 },
        races: { type: Schema.Types.Mixed, required: true },
        // Solo en los meses: lo de todos los que jugaron, para la votación del jugador del mes
        players: { type: Schema.Types.Mixed },
        notices: { type: Schema.Types.Mixed }
    },
    { timestamps: true, versionKey: false, collection: "club_titles" }
)
clubTitlesSchema.index({ clubId: 1, period: 1 }, { unique: true })

export const ClubTitlesModel = sharedDb.model<ClubTitlesDocument>("club_titles", clubTitlesSchema)
