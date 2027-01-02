import { Schema } from "mongoose"
import type { Derby, TotmDocument, TotmScheduleChange, TotmSchedules } from "../totm.js"
import { sharedDb } from "./sharedDb.js"

/** Los derbis, de los que sale el TOTM (totm.ts). Cada worker escribe los suyos, que son los mismos: se pisan sin duplicarse */
const derbySchema = new Schema<Derby>(
    {
        matchId: { type: Number, required: true, unique: true },
        timestamp: { type: Number, required: true },
        // Solo al crearlo: uno que llega con su mes ya publicado cuenta para el siguiente
        period: { type: String, required: true, index: true },
        sides: { type: Schema.Types.Mixed, default: [] },
        winner: { type: Number, default: null },
        voidedIn: { type: [Number], default: [] }
    },
    { timestamps: true, versionKey: false, collection: "derby_matches" }
)
export const DerbyModel = sharedDb.model<Derby>("derby_matches", derbySchema)

/** `noticeAt`: avisados los del once. `announcedIn`: clubes cuyo worker ya lo ha anunciado (webs abiertas y Discord) */
export interface ITotmModel extends TotmDocument {
    noticeAt?: Date | null
    announcedIn?: number[]
}
const totmSchema = new Schema<ITotmModel>(
    {
        period: { type: String, required: true, unique: true },
        score: { type: Schema.Types.Mixed, default: [] },
        draws: { type: Number, default: 0 },
        matches: { type: Schema.Types.Mixed, default: [] },
        minGames: { type: Number, default: 0 },
        eleven: { type: Schema.Types.Mixed, default: [] },
        star: { type: String, default: null },
        jokes: { type: Schema.Types.Mixed, default: [] },
        closedAt: { type: Date, default: null },
        noticeAt: { type: Date, default: null },
        announcedIn: { type: [Number], default: [] }
    },
    { timestamps: true, versionKey: false, collection: "derby_totms" }
)
totmSchema.index({ "eleven.playerId": 1 })
/** Una fila por mes publicado. Es de todos los clubes: la cierra el worker del que llegue primero */
export const TotmModel = sharedDb.model<ITotmModel>("derby_totms", totmSchema)

/** Cuándo se publica, si se ha cambiado en el panel (un solo doc). Es de todos los clubes, como el once */
const totmSettingsSchema = new Schema<{ _id: string; changes: TotmScheduleChange[]; updatedAt: Date | null; updatedBy: string | null }>(
    { _id: { type: String }, changes: { type: Schema.Types.Mixed, default: [] }, updatedAt: { type: Date, default: null }, updatedBy: { type: String, default: null } },
    { versionKey: false, collection: "derby_totm_settings" }
)
export const TotmSettingsModel = sharedDb.model("derby_totm_settings", totmSettingsSchema)
const SCHEDULE_ID = "schedule"
export const loadTotmSchedules = async (): Promise<TotmSchedules> => (await TotmSettingsModel.findById(SCHEDULE_ID, { changes: 1 }).lean())?.changes ?? []
export const saveTotmSchedules = async (changes: TotmScheduleChange[], updatedBy: string | null): Promise<void> => {
    await TotmSettingsModel.updateOne({ _id: SCHEDULE_ID }, { $set: { changes, updatedAt: new Date(), updatedBy } }, { upsert: true })
}
