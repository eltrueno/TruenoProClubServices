import { Schema, model } from "mongoose"
import { MATCH_RESULTS, MATCH_TYPES, MATCH_VOIDED_BY, PLAYER_POSITIONS } from "../constants.js"
import type { IMatch, IMatchClub, IMatchPlayer } from "../types/match.js"

const matchPlayerSchema = new Schema<IMatchPlayer>(
    {
        playerId: { type: String, required: true },
        playerName: { type: String, required: true },
        rating: { type: Number },
        secondsPlayed: { type: Number },
        redCards: { type: Number },
        position: { type: String, enum: PLAYER_POSITIONS },
        assists: { type: Number },
        goals: { type: Number },
        shots: { type: Number },
        goalsConceded: { type: Number },
        manOfTheMatch: { type: Boolean },
        passesMade: { type: Number },
        passesSuccess: { type: Number },
        tacklesMade: { type: Number },
        tacklesSuccess: { type: Number },
        cleanSheet: { type: Boolean },
        ballDiveSaves: { type: Number },
        crossSaves: { type: Number },
        goodDirectionSaves: { type: Number },
        parrySaves: { type: Number },
        punchSaves: { type: Number },
        reflexSaves: { type: Number },
        saves: { type: Number },
        matchEventsRaw: { type: String },
        matchEvents: { type: Schema.Types.Mixed }
    },
    { _id: false }
)

const matchClubSchema = new Schema<IMatchClub>(
    {
        id: { type: Number, required: true },
        name: { type: String, required: true },
        matchStats: {
            goals: { type: Number, required: true },
            shots: { type: Number, required: true },
            passesMade: { type: Number, required: true },
            passesSuccess: { type: Number, required: true },
            redCards: { type: Number, required: true },
            tacklesMade: { type: Number, required: true },
            tackleSuccess: { type: Number, required: true }
        },
        penaltiesScore: { type: Number },
        players: { type: [matchPlayerSchema], required: true }
    },
    { _id: false }
)

/**
 * `processedAt`: cuándo lo procesó el worker (stats, logros, aviso). El ingest lo guarda con `null`
 * y el worker coge los pendientes por orden de fecha. No es parte de IMatch (no sale en el api).
 * `processingAt`: el worker ha empezado a sumar sus stats. Si sigue ahí con el partido pendiente, se quedó
 * a medias (un error, un reinicio): no se puede volver a sumar encima, hay que recalcular.
 */
export type MatchDocument = IMatch & { _id: number; processedAt?: Date | null; processingAt?: Date | null }

// _id === matchId (lo fija el worker al insertar); matchId se mantiene como campo consultable.
const matchSchema = new Schema<MatchDocument>(
    {
        _id: { type: Number },
        matchId: { type: Number, required: true },
        matchType: { type: String, enum: MATCH_TYPES, required: true },
        timestamp: { type: Number, required: true },
        result: { type: String, enum: MATCH_RESULTS, required: true },
        winnerByDnf: { type: Boolean, required: true },
        winnerByPen: { type: Boolean, default: false },
        localTeam: { type: Boolean, default: true },
        localClub: { type: matchClubSchema, required: true },
        awayClub: { type: matchClubSchema, required: true },
        // Nulo: se guarda y se ve, pero no cuenta para nada (ver IMatch.voided)
        voided: { type: Boolean, default: false },
        voidedBy: { type: String, enum: [...MATCH_VOIDED_BY, null], default: null },
        processedAt: { type: Date, select: false },
        processingAt: { type: Date, select: false }
    },
    { timestamps: true, versionKey: false, collection: "matches" }
)

matchSchema.index({ matchId: 1 }, { unique: true })
matchSchema.index({ timestamp: -1 })
// Los partidos de un jugador (ficha y química)
matchSchema.index({ "localClub.players.playerId": 1, timestamp: -1 })
matchSchema.index({ "awayClub.players.playerId": 1, timestamp: -1 })

export const MatchModel = model<MatchDocument>("matches", matchSchema)
