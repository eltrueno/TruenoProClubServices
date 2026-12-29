import { Schema } from "mongoose"
import type { IPlayerIdentity } from "../types/playerIdentity.js"
import { sharedDb } from "./sharedDb.js"

const playerIdentitySchema = new Schema<IPlayerIdentity>(
    {
        playerId: { type: String, required: true, unique: true },
        userId: { type: String, default: null },
        imageUrl: { type: String, default: null },
        style: {
            type: new Schema({ userId: String, frame: String, background: String, title: String, prevTitle: String }, { _id: false }),
            default: undefined
        },
        steps: { type: new Schema({ userId: String, done: { type: [String], default: [] } }, { _id: false }), default: undefined },
        notifiedLevel: { type: String, default: undefined },
        sub: {
            type: new Schema({ userId: String, since: { type: Date, default: null }, days: { type: Number, default: 0 } }, { _id: false }),
            default: undefined
        },
        hidden: {
            type: new Schema({ at: { type: Date, required: true }, by: { type: String, default: null }, name: { type: String, default: "" } }, { _id: false }),
            default: undefined
        }
    },
    { timestamps: true, versionKey: false, collection: "players" }
)

// Una cuenta solo puede estar vinculada a un jugador (los null no cuentan)
playerIdentitySchema.index(
    { userId: 1 },
    { unique: true, partialFilterExpression: { userId: { $type: "string" } } }
)

export const PlayerIdentityModel = sharedDb.model<IPlayerIdentity>("players", playerIdentitySchema)
