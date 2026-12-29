import { Types } from "mongoose"
import { NOTIFICATIONS_HISTORY, NOTIFICATIONS_MAX_IDS, NOTIFICATIONS_PAGE, NOTIFY_COMMUNITY, type INotification, type INotificationHistory, type INotificationList, type NotificationSource } from "@trueno-proclub-services/shared"
import { NotificationModel, type INotificationDoc } from "@trueno-proclub-services/shared/models"
import type { Draft } from "./notifications.js"

/**
 * Las notificaciones de cada cuenta en la base compartida (`notifications`, ver NotificationModel):
 * guardar (pisando las del mismo grupo que sigan sin leer), la lista de la campana, el historial entero
 * y marcar como leídas.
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

export interface Saved { item: INotification; replaces: string | null }

/**
 * Guarda una; si es de un grupo, quita la anterior de ese grupo si sigue sin leer (devuelve su id:
 * `replaces`). Las leídas se quedan: son el historial
 */
export async function save(club: string, d: Draft, now = new Date(), eventKey?: string): Promise<Saved> {
    const doc = await NotificationModel.create({
        userId: d.userId, club, kind: d.notification.kind, group: d.group, data: d.notification.data, createdAt: now, readAt: null,
        ...(eventKey ? { eventKey } : {}),
    })
    const old = d.group
        ? await NotificationModel.findOneAndDelete({ userId: d.userId, club, group: d.group, readAt: null, _id: { $ne: doc._id } }, { projection: { _id: 1 } }).lean()
        : null
    return { item: toItem(doc.toObject()), replaces: old ? old._id.toString() : null }
}

/**
 * Como `save`, para algo que puede repetirse (un evento que se reintenta): null si ya estaba guardada
 * (`eventKey`) o si, desde que falló (`since`), ha llegado otra más nueva del mismo grupo.
 */
export async function saveOnce(club: string, d: Draft, eventKey: string, since: Date | null, now = new Date()): Promise<Saved | null> {
    if (since && d.group && (await NotificationModel.exists({ userId: d.userId, club, group: d.group, createdAt: { $gt: since }, eventKey: { $ne: eventKey } }))) return null
    try {
        return await save(club, d, now, eventKey)
    } catch (err) {
        if ((err as { code?: number }).code === 11000) return null
        throw err
    }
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

/** Por dónde iba el historial: la fecha y el id de la última (dos del mismo instante no se pierden) */
export const cursorOf = (d: { createdAt: Date; _id: { toString(): string } }) => `${d.createdAt.getTime()}_${d._id.toString()}`
export function parseCursor(v: unknown): { at: Date; id: Types.ObjectId } | null {
    const m = typeof v === "string" ? /^(\d{1,15})_([0-9a-f]{24})$/i.exec(v) : null
    return m ? { at: new Date(Number(m[1])), id: new Types.ObjectId(m[2]) } : null
}

/** Lo de la cuenta va aparte: no sale también en el club desde el que se hizo */
const sourceFilter = (of: NotificationSource | null | undefined) =>
    !of ? {} : of === "market" || of === "account" ? { kind: of } : { club: of, kind: { $ne: "account" as const } }

/** El historial: todas las de la cuenta, leídas o no, de la más nueva a la más vieja */
export async function history(userId: string, opts: { of?: NotificationSource | null; unreadOnly?: boolean; cursor?: ReturnType<typeof parseCursor>; limit?: number } = {}): Promise<INotificationHistory> {
    const limit = Math.min(Math.max(opts.limit ?? NOTIFICATIONS_PAGE, 1), NOTIFICATIONS_PAGE)
    const c = opts.cursor
    const [docs, unread] = await Promise.all([
        NotificationModel.find({
            userId, ...sourceFilter(opts.of),
            ...(opts.unreadOnly ? { readAt: null } : {}),
            ...(c ? { $or: [{ createdAt: { $lt: c.at } }, { createdAt: c.at, _id: { $lt: c.id } }] } : {}),
        }).sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean<INotificationDoc[]>(),
        NotificationModel.countDocuments({ userId, readAt: null }),
    ])
    const page = docs.slice(0, limit)
    return { items: page.map(toItem), next: docs.length > limit ? cursorOf(page[page.length - 1]!) : null, unread }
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
