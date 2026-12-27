import { ObjectId } from "mongodb"
import {
    NOTIFY_PREFS_DEFAULTS, notifyPrefsOf,
    type INotifyPrefs, type NotifyChannel, type NotifyKind,
} from "@trueno-proclub-services/shared"
import { db } from "../db/index.js"

/**
 * Qué notificaciones quiere cada cuenta y dónde (la campana de las webs y el push), en un solo
 * sitio: `notify_prefs` (`{ _id: userId, web: {…}, push: {…} }`). Lo cambia el usuario en accounts
 * › Notificaciones (`/api/notify/prefs`); lo leen el notifier (qué guarda y qué manda por push,
 * `/api/v1/notify/prefs`) y el propio envío de push.
 *
 * Antes iban por separado (en la cuenta, `notifyAchievements`/`notifyStreaks`/`notifyTeamStreaks`,
 * y el push en `push_prefs`): quien aún no ha guardado nada aquí parte de eso (`fromLegacy`), y al
 * cambiar algo se guarda todo aquí.
 */

interface PrefsDoc {
    _id: string
    web?: Partial<Record<NotifyKind, boolean>>
    push?: Partial<Record<NotifyKind, boolean>>
    updatedAt: Date
}
interface LegacyUser { _id: ObjectId; notifyAchievements?: boolean | null; notifyStreaks?: boolean | null; notifyTeamStreaks?: boolean | null }
interface LegacyPush { _id: string; achievement?: boolean; account?: boolean }

const col = () => db.collection<PrefsDoc>("notify_prefs")
const users = () => db.collection<LegacyUser>("user")
const legacyPush = () => db.collection<LegacyPush>("push_prefs")

const bool = (v: unknown) => (typeof v === "boolean" ? v : undefined)

/** Lo de antes (campos de la cuenta y `push_prefs`) a las preferencias de ahora. Puro: tiene tests */
export function fromLegacy(user: Omit<LegacyUser, "_id"> | null, push: Omit<LegacyPush, "_id"> | null): INotifyPrefs {
    return notifyPrefsOf({
        web: {
            achievement: bool(user?.notifyAchievements),
            streak: bool(user?.notifyStreaks),
            teamStreak: bool(user?.notifyTeamStreaks),
        },
        push: { achievement: bool(push?.achievement), account: bool(push?.account) },
    })
}

/** De muchas cuentas a la vez (las que no tienen nada guardado, a partir de lo de antes) */
async function readMany(userIds: string[]): Promise<Map<string, INotifyPrefs>> {
    const ids = [...new Set(userIds)]
    const out = new Map<string, INotifyPrefs>()
    if (!ids.length) return out
    for (const d of await col().find({ _id: { $in: ids } }).toArray()) out.set(d._id, notifyPrefsOf(d))
    const missing = ids.filter((id) => !out.has(id))
    if (missing.length) {
        const oids = missing.filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id))
        const [legacyUsers, pushes] = await Promise.all([
            oids.length ? users().find({ _id: { $in: oids } }, { projection: { notifyAchievements: 1, notifyStreaks: 1, notifyTeamStreaks: 1 } }).toArray() : [],
            legacyPush().find({ _id: { $in: missing } }).toArray(),
        ])
        const u = new Map(legacyUsers.map((d) => [d._id.toString(), d]))
        const p = new Map(pushes.map((d) => [d._id, d]))
        for (const id of missing) out.set(id, fromLegacy(u.get(id) ?? null, p.get(id) ?? null))
    }
    return out
}

export const notifyPrefsService = {
    async get(userId: string): Promise<INotifyPrefs> {
        return (await readMany([userId])).get(userId) ?? NOTIFY_PREFS_DEFAULTS
    },

    getMany: readMany,

    /** Un interruptor. La primera vez se guarda todo (lo de antes con el cambio) */
    async set(userId: string, channel: NotifyChannel, kind: NotifyKind, value: boolean): Promise<INotifyPrefs> {
        const current = await this.get(userId)
        const next: INotifyPrefs = { ...current, [channel]: { ...current[channel], [kind]: value } }
        await col().updateOne({ _id: userId }, { $set: { web: next.web, push: next.push, updatedAt: new Date() } }, { upsert: true })
        return next
    },

    /** Las cuentas de `userIds` que quieren ese tipo por ese sitio */
    async wanting(userIds: string[], channel: NotifyChannel, kind: NotifyKind): Promise<string[]> {
        const prefs = await readMany(userIds)
        return [...prefs].filter(([, p]) => p[channel][kind]).map(([id]) => id)
    },

    /** Todas las cuentas que han encendido ese tipo, por sitio. Solo tiene sentido con los apagados por defecto */
    async audience(kind: NotifyKind): Promise<Record<NotifyChannel, string[]>> {
        const ids = async (channel: NotifyChannel) =>
            (await col().find({ [`${channel}.${kind}`]: true }, { projection: { _id: 1 } }).toArray()).map((d) => d._id)
        const [web, push] = await Promise.all([ids("web"), ids("push")])
        return { web, push }
    },

    /** Al borrar la cuenta (también lo de antes) */
    async removeUser(userId: string) {
        await col().deleteOne({ _id: userId })
        await legacyPush().deleteOne({ _id: userId })
    },
}
