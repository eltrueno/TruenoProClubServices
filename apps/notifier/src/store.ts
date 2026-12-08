import { Types } from "mongoose"
import { NOTIFICATIONS_HISTORY, NOTIFICATIONS_MAX_IDS, NOTIFICATIONS_PAGE, NOTIFY_COMMUNITY, type INotification, type INotificationList } from "@trueno-proclub-services/shared"
import { NotificationModel, type INotificationDoc } from "@trueno-proclub-services/shared/models"
import type { Draft } from "./notifications.js"

/**
 * Las notificaciones de cada cuenta en la base compartida (`notifications`, ver NotificationModel):
 * guardar (pisando las del mismo grupo), la lista y marcar como leídas.
 *
 * Lo de la comunidad (`NOTIFY_COMMUNITY`: el mercado) va con lo de cada club: la campana de cualquier
 * web lo enseña, y «marcar todas» de un club también lo marca.
 */

/** Lo de un club (y lo de la comunidad), o todo */
const clubScope = (club: string | null | undefined) => (club ? { club: { $in: [club, NOTIFY_COMMUNITY] } } : {})

export const toItem = (d: INotificationDoc): INotification => ({
    id: d._id.toString(),
    club: d.club,
    kind: d.kind,
    group: d.group ?? null,
    data: d.data,
    createdAt: d.createdAt.toISOString(),
    readAt: d.readAt ? d.readAt.toISOString() : null,
} as unknown as INotification)

/** Guarda una; si es de un grupo, quita la anterior de ese grupo (devuelve su id: `replaces`) */
export async function save(club: string, d: Draft, now = new Date()): Promise<{ item: INotification; replaces: string | null }> {
    let replaces: string | null = null
    if (d.group) {
        const old = await NotificationModel.findOneAndDelete({ userId: d.userId, club, group: d.group }, { projection: { _id: 1 } }).lean()
        replaces = old ? old._id.toString() : null
    }
    const doc = await NotificationModel.create({
        userId: d.userId, club, kind: d.notification.kind, group: d.group, data: d.notification.data, createdAt: now, readAt: null,
    })
    return { item: toItem(doc.toObject()), replaces }
}

/**
 * Las de una cuenta (de un club o de todas): las sin leer, de la más nueva a la más vieja (`before`: las
 * anteriores a esa fecha), y las últimas leídas (el historial)
 */
export async function list(userId: string, opts: { club?: string | null; before?: Date | null; limit?: number } = {}): Promise<INotificationList> {
    const limit = Math.min(Math.max(opts.limit ?? NOTIFICATIONS_PAGE, 1), NOTIFICATIONS_PAGE)
    const scope = { userId, ...clubScope(opts.club) }
    const [docs, history, unread] = await Promise.all([
        NotificationModel.find({ ...scope, readAt: null, ...(opts.before ? { createdAt: { $lt: opts.before } } : {}) })
            .sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean<INotificationDoc[]>(),
        NotificationModel.find({ ...scope, readAt: { $ne: null } })
            .sort({ readAt: -1, _id: -1 }).limit(NOTIFICATIONS_HISTORY).lean<INotificationDoc[]>(),
        NotificationModel.countDocuments({ ...scope, readAt: null }),
    ])
    return { items: docs.slice(0, limit).map(toItem), history: history.map(toItem), unread, more: docs.length > limit }
}

/** Ids válidos (de Mongo), sin repetir y como mucho NOTIFICATIONS_MAX_IDS; null si no vale */
export function parseIds(v: unknown): string[] | null {
    if (!Array.isArray(v) || !v.length || v.length > NOTIFICATIONS_MAX_IDS) return null
    const ids = [...new Set(v.filter((x): x is string => typeof x === "string" && Types.ObjectId.isValid(x) && x.length === 24))]
    return ids.length ? ids : null
}

/** Marca como leídas unas (`ids`) o todas (de `club`, o de todos). Devuelve las que quedan sin leer */
export async function markRead(userId: string, what: { ids: string[] } | { club: string | null }, now = new Date()): Promise<number> {
    const filter = "ids" in what
        ? { userId, _id: { $in: what.ids.map((id) => new Types.ObjectId(id)) }, readAt: null }
        : { userId, readAt: null, ...clubScope(what.club) }
    await NotificationModel.updateMany(filter, { $set: { readAt: now } })
    return NotificationModel.countDocuments({ userId, readAt: null, ...clubScope("club" in what ? what.club : null) })
}
