import { ObjectId } from "mongodb"
import { sendNotification, setVapidDetails, WebPushError } from "web-push"
import { PUSH_DEFAULTS, PUSH_PREF_KINDS, type IPushDevice, type IPushMessage, type IPushPrefs, type IPushSendResult, type PushKind } from "@trueno-proclub-services/shared"
import { db } from "../db/index.js"

/**
 * Notificaciones push (Web Push con VAPID). Las suscripciones se crean en accounts.casemuro.stream
 * (con sesión) y aquí se guardan; el notifier pide los envíos con su token de API.
 *
 * - Sin `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` no hay push (la web lo dice y no deja activarlo).
 *   Se generan una vez con `npx web-push generate-vapid-keys`; si cambian, todas las suscripciones
 *   dejan de valer (hay que volver a activarlo en cada dispositivo).
 * - Una suscripción que el navegador ya no tiene (404/410) se borra al intentar mandarle algo.
 * - Cada usuario puede apagar cada tipo (`push_prefs`; sin nada guardado, PUSH_DEFAULTS).
 */

const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || ""
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || ""
/** Contacto para los servicios de push (Google, Mozilla, Apple): una URL o `mailto:` */
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || "https://accounts.casemuro.stream"
/** Dispositivos por cuenta: al pasarse, se quita el más viejo */
const MAX_DEVICES = 10
/** Cuánto aguanta un push en el servicio si el dispositivo está apagado */
const TTL_SECONDS = 24 * 3600
/** Envíos a la vez (cada uno es una petición HTTP al servicio de push del navegador) */
const CONCURRENCY = 10

let enabled = false
if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
    try {
        setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)
        enabled = true
    } catch (err) {
        console.error("[push] Claves VAPID no válidas, push desactivado:", err instanceof Error ? err.message : err)
    }
}
export const isPushEnabled = () => enabled
export const pushPublicKey = () => (enabled ? VAPID_PUBLIC_KEY : null)

interface SubscriptionDoc {
    _id: ObjectId
    userId: string
    endpoint: string
    keys: { p256dh: string; auth: string }
    label: string
    createdAt: Date
    lastSentAt: Date | null
}
interface PrefsDoc extends Partial<IPushPrefs> {
    _id: string
    updatedAt: Date
}

const subs = () => db.collection<SubscriptionDoc>("push_subscriptions")
const prefsCol = () => db.collection<PrefsDoc>("push_prefs")

const toDevice = (d: SubscriptionDoc): IPushDevice => ({
    id: d._id.toString(),
    label: d.label,
    createdAt: d.createdAt.toISOString(),
    lastSentAt: d.lastSentAt?.toISOString() ?? null,
})

/** «Chrome · Android» a partir del user-agent (solo para reconocerlo en la lista) */
export function deviceLabel(ua: string): string {
    const browser =
        /Edg\//.test(ua) ? "Edge"
        : /OPR\/|Opera/.test(ua) ? "Opera"
        : /SamsungBrowser/.test(ua) ? "Samsung Internet"
        : /Firefox\//.test(ua) ? "Firefox"
        : /Chrome\/|CriOS/.test(ua) ? "Chrome"
        : /Safari\//.test(ua) ? "Safari"
        : "Navegador"
    const os =
        /iPhone|iPod/.test(ua) ? "iPhone"
        : /iPad/.test(ua) ? "iPad"
        : /Android/.test(ua) ? "Android"
        : /Windows/.test(ua) ? "Windows"
        : /Mac OS X|Macintosh/.test(ua) ? "Mac"
        : /CrOS/.test(ua) ? "ChromeOS"
        : /Linux/.test(ua) ? "Linux"
        : ""
    return os ? `${browser} · ${os}` : browser
}

/** Lo que manda `PushSubscription.toJSON()`: https y las dos claves */
export function parseSubscription(v: unknown): { endpoint: string; keys: { p256dh: string; auth: string } } | null {
    if (!v || typeof v !== "object") return null
    const s = v as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }
    if (typeof s.endpoint !== "string" || s.endpoint.length > 2048) return null
    try {
        if (new URL(s.endpoint).protocol !== "https:") return null
    } catch {
        return null
    }
    const p256dh = s.keys?.p256dh
    const auth = s.keys?.auth
    const b64 = /^[A-Za-z0-9_-]+={0,2}$/
    if (typeof p256dh !== "string" || typeof auth !== "string" || !b64.test(p256dh) || !b64.test(auth) || p256dh.length > 200 || auth.length > 100) return null
    return { endpoint: s.endpoint, keys: { p256dh, auth } }
}

/** Corre `fn` sobre todos, como mucho `n` a la vez */
async function pool<T>(items: T[], n: number, fn: (item: T) => Promise<void>) {
    let i = 0
    const worker = async () => { while (i < items.length) await fn(items[i++]!) }
    await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker))
}

export const pushService = {
    async ensureIndexes() {
        await subs().createIndex({ endpoint: 1 }, { unique: true })
        await subs().createIndex({ userId: 1 })
    },

    async devices(userId: string): Promise<IPushDevice[]> {
        return (await subs().find({ userId }).sort({ createdAt: -1 }).toArray()).map(toDevice)
    },

    async prefs(userId: string): Promise<IPushPrefs> {
        const d = await prefsCol().findOne({ _id: userId })
        return Object.fromEntries(PUSH_PREF_KINDS.map((k) => [k, typeof d?.[k] === "boolean" ? d[k] : PUSH_DEFAULTS[k]])) as unknown as IPushPrefs
    },

    async setPrefs(userId: string, patch: Partial<IPushPrefs>): Promise<IPushPrefs> {
        const $set: Partial<PrefsDoc> = { updatedAt: new Date() }
        for (const k of PUSH_PREF_KINDS) if (typeof patch[k] === "boolean") $set[k] = patch[k]
        await prefsCol().updateOne({ _id: userId }, { $set }, { upsert: true })
        return this.prefs(userId)
    },

    /**
     * Guarda la suscripción de este navegador. Si el endpoint ya existía (otra cuenta en el mismo
     * navegador, o se vuelve a activar), pasa a ser de esta cuenta: un navegador, una cuenta.
     */
    async subscribe(userId: string, sub: { endpoint: string; keys: { p256dh: string; auth: string } }, userAgent: string): Promise<IPushDevice> {
        const now = new Date()
        await subs().updateOne(
            { endpoint: sub.endpoint },
            { $set: { userId, keys: sub.keys, label: deviceLabel(userAgent) }, $setOnInsert: { _id: new ObjectId(), createdAt: now, lastSentAt: null } },
            { upsert: true }
        )
        // Tope de dispositivos: fuera los más viejos
        const extra = await subs().find({ userId }).sort({ createdAt: -1 }).skip(MAX_DEVICES).project<{ _id: ObjectId }>({ _id: 1 }).toArray()
        if (extra.length) await subs().deleteMany({ _id: { $in: extra.map((d) => d._id) } })
        const doc = await subs().findOne({ endpoint: sub.endpoint })
        return toDevice(doc!)
    },

    /** Quita un dispositivo de la cuenta (por id, desde la lista) */
    async remove(userId: string, id: string): Promise<boolean> {
        if (!ObjectId.isValid(id)) return false
        return (await subs().deleteOne({ _id: new ObjectId(id), userId })).deletedCount > 0
    },

    /** Quita la suscripción de este navegador (al desactivarlo en él) */
    async removeEndpoint(userId: string, endpoint: string): Promise<boolean> {
        return (await subs().deleteOne({ endpoint, userId })).deletedCount > 0
    },

    /** Al borrar la cuenta */
    async removeUser(userId: string) {
        await subs().deleteMany({ userId })
        await prefsCol().deleteOne({ _id: userId })
    },

    /**
     * Manda un push a esas cuentas (a todos sus dispositivos), salvo a quien tenga ese tipo apagado.
     * `test` no mira las preferencias (lo pide el propio usuario). Las suscripciones caducadas se borran.
     */
    async send(userIds: string[], kind: PushKind, message: IPushMessage): Promise<IPushSendResult> {
        const result: IPushSendResult = { users: 0, sent: 0, failed: 0, removed: 0 }
        if (!enabled || !userIds.length) return result

        let targets = [...new Set(userIds)]
        if (kind !== "test") {
            const off = await prefsCol().find({ _id: { $in: targets }, [kind]: false }).project<{ _id: string }>({ _id: 1 }).toArray()
            const offIds = new Set(off.map((d) => d._id))
            targets = targets.filter((id) => !offIds.has(id))
        }
        const docs = await subs().find({ userId: { $in: targets } }).toArray()
        result.users = new Set(docs.map((d) => d.userId)).size
        const payload = JSON.stringify({ ...message, kind })
        const dead: ObjectId[] = []
        const delivered: ObjectId[] = []

        await pool(docs, CONCURRENCY, async (d) => {
            try {
                await sendNotification({ endpoint: d.endpoint, keys: d.keys }, payload, {
                    TTL: TTL_SECONDS,
                    urgency: kind === "test" ? "high" : "normal",
                    timeout: 10_000,
                })
                delivered.push(d._id)
                result.sent++
            } catch (err) {
                const status = err instanceof WebPushError ? err.statusCode : 0
                // 404/410: el navegador ya no tiene la suscripción (la han quitado, o ha caducado)
                if (status === 404 || status === 410) dead.push(d._id)
                else {
                    result.failed++
                    console.warn(`[push] envío fallido (${status || "sin respuesta"}) a ${d.label} de ${d.userId}:`, err instanceof Error ? err.message : err)
                }
            }
        })

        if (dead.length) {
            await subs().deleteMany({ _id: { $in: dead } })
            result.removed = dead.length
        }
        if (delivered.length) await subs().updateMany({ _id: { $in: delivered } }, { $set: { lastSentAt: new Date() } })
        return result
    },
}
