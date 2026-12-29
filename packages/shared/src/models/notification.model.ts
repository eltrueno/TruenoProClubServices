import { Schema, type Types } from "mongoose"
import { NOTIFICATIONS_TTL_DAYS, type NotifyKind } from "../types/notification.js"
import { sharedDb } from "./sharedDb.js"

/**
 * Las notificaciones de cada cuenta (la campana de las webs), en la base compartida: las escribe el
 * notifier al recibir los eventos de los clubes y las lee y marca el propio notifier (con la sesión).
 * Ver INotification en types/notification.ts. Se borran solas a los NOTIFICATIONS_TTL_DAYS días.
 */
export interface INotificationDoc {
    _id: Types.ObjectId
    userId: string
    club: string
    kind: NotifyKind
    /** las del mismo grupo (cuenta y club) se pisan mientras no se leen: queda la última */
    group: string | null
    data: Record<string, unknown>
    createdAt: Date
    readAt: Date | null
    /** de qué evento viene: si se repite (un reintento), no se guarda otra vez */
    eventKey?: string
}

const notificationSchema = new Schema<INotificationDoc>(
    {
        userId: { type: String, required: true },
        club: { type: String, required: true },
        kind: { type: String, required: true },
        group: { type: String, default: null },
        data: { type: Schema.Types.Mixed, default: {} },
        createdAt: { type: Date, default: () => new Date(), expires: 60 * 60 * 24 * NOTIFICATIONS_TTL_DAYS },
        readAt: { type: Date, default: null },
        eventKey: { type: String },
    },
    { versionKey: false, collection: "notifications", minimize: false }
)
// La lista (de un club o de todos) y las sin leer
notificationSchema.index({ userId: 1, club: 1, createdAt: -1 })
notificationSchema.index({ userId: 1, createdAt: -1 })
notificationSchema.index({ userId: 1, readAt: 1 })
// Las sin leer y el historial (las últimas leídas) de un club
notificationSchema.index({ userId: 1, club: 1, readAt: -1 })
// Para pisar las del mismo grupo
notificationSchema.index({ userId: 1, club: 1, group: 1 }, { partialFilterExpression: { group: { $type: "string" } } })
// Un evento repetido no la duplica
notificationSchema.index({ eventKey: 1 }, { unique: true, partialFilterExpression: { eventKey: { $type: "string" } } })

export const NotificationModel = sharedDb.model<INotificationDoc>("notifications", notificationSchema)
