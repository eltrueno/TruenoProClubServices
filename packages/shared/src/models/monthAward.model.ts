import { Schema } from "mongoose"
import type { MonthAwardResult, MonthVoteSplit } from "../monthAward.js"
import { sharedDb } from "./sharedDb.js"

/** Los votos se borran solos a los… (días): para contar solo hacen falta hasta que cierra */
const VOTES_TTL_DAYS = 60

/** El voto de una cuenta en un mes. No sale en ningún api: solo se cuentan */
export interface IMonthVoteDocument {
    period: string
    userId: string
    candidateId: string
    updatedAt?: Date
}
const monthVoteSchema = new Schema<IMonthVoteDocument>(
    {
        period: { type: String, required: true },
        userId: { type: String, required: true },
        candidateId: { type: String, required: true }
    },
    { timestamps: true, versionKey: false, collection: "month_votes" }
)
// Uno por cuenta y mes
monthVoteSchema.index({ period: 1, userId: 1 }, { unique: true })
monthVoteSchema.index({ userId: 1 })
monthVoteSchema.index({ updatedAt: 1 }, { expireAfterSeconds: VOTES_TTL_DAYS * 86_400 })
export const MonthVoteModel = sharedDb.model<IMonthVoteDocument>("month_votes", monthVoteSchema)

/** `openNoticeAt` y `wonNoticeAt`: ya se ha avisado. Los pone el worker que llega primero, para que no avisen los dos */
export interface IMonthAwardDocument extends MonthAwardResult {
    openNoticeAt?: Date | null
    wonNoticeAt?: Date | null
    /** el último reparto enseñado mientras se vota y su día (hora local): lo guarda y lo renueva el api */
    split?: (MonthVoteSplit & { at: Date; day: string }) | null
}
const monthAwardSchema = new Schema<IMonthAwardDocument>(
    {
        period: { type: String, required: true, unique: true },
        winner: { type: Schema.Types.Mixed, default: null },
        voters: { type: Number, default: 0 },
        closedAt: { type: Date, default: null },
        openNoticeAt: { type: Date, default: null },
        wonNoticeAt: { type: Date, default: null },
        split: { type: Schema.Types.Mixed, default: null }
    },
    { timestamps: true, versionKey: false, collection: "month_awards" }
)
/** Una fila por mes votado, con el resultado cuando cierra. Es de todos los clubes: la cierra el worker de cualquiera */
export const MonthAwardModel = sharedDb.model<IMonthAwardDocument>("month_awards", monthAwardSchema)
