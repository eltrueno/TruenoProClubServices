import { Schema } from "mongoose"
import type { INotificationStream, IStreamInfo, NotifyChannel } from "@trueno-proclub-services/shared"
import { sharedDb } from "@trueno-proclub-services/shared/models"
import type { Draft } from "./notifications.js"

/**
 * El directo de Twitch del canal: si está en marcha, para las webs (evento `stream`), y el aviso al
 * empezar a quien lo haya pedido. Lo de Twitch lo pregunta el auth (`GET /api/v1/twitch/stream`), que ya
 * tiene las claves de la app; aquí, qué ha cambiado y si toca avisar.
 */

/** Cada cuánto se mira */
export const STREAM_POLL_MS = 60_000
/** Sin poder preguntar en este tiempo, se deja de decir que hay directo */
const LOST_MS = 10 * 60_000
/** Solo se avisa si acaba de empezar: no al arrancar el notifier a mitad de un directo */
const FRESH_MS = 20 * 60_000
/** Si se corta y vuelve antes de esto es el mismo directo (Twitch le da otro id): no se avisa otra vez */
const SAME_SHOW_MS = 60 * 60_000

/** Lo que se sabe del directo, a partir de cada consulta (puro: tiene tests) */
export class StreamWatch {
    current: IStreamInfo | null = null
    /** ya se ha podido preguntar alguna vez */
    known = false
    private misses = 0
    private okAt = 0

    /** Lo que ha contestado Twitch (`undefined`: no se ha podido saber). Devuelve si ha cambiado algo */
    update(next: IStreamInfo | null | undefined, now = Date.now()): boolean {
        if (next === undefined) {
            if (!this.current || now - this.okAt < LOST_MS) return false
            return this.set(null)
        }
        this.okAt = now
        // Twitch a veces lo da por acabado un momento: hasta la segunda vez seguida no se cree
        if (!next && this.current && ++this.misses < 2) return false
        this.misses = 0
        return this.set(next)
    }

    private set(next: IStreamInfo | null): boolean {
        const changed = !this.known || JSON.stringify(next) !== JSON.stringify(this.current)
        this.known = true
        this.current = next
        return changed
    }
}

export const isFresh = (s: IStreamInfo, now = Date.now()) => now - new Date(s.startedAt).getTime() < FRESH_MS

/** El último directo visto, en la base compartida: para avisar una sola vez aunque haya varias réplicas o se reinicie */
interface StreamStateDoc { _id: string; streamId: string; seenAt: Date }
const StreamState = sharedDb.model<StreamStateDoc>("stream_state", new Schema<StreamStateDoc>(
    { _id: String, streamId: { type: String, required: true }, seenAt: { type: Date, required: true } },
    { versionKey: false, collection: "stream_state" },
))
const ID = "twitch"

/** Sigue en marcha: para saber, si se corta, cuánto lleva cortado */
export async function touchStream(now = new Date()) {
    await StreamState.updateOne({ _id: ID }, { $max: { seenAt: now } })
}

/** ¿Me toca avisar de este directo? true solo a la primera réplica que lo pregunta, y si no es el mismo de hace un rato */
export async function claimStream(streamId: string, now = new Date()): Promise<boolean> {
    try {
        await StreamState.updateOne(
            { _id: ID, streamId: { $ne: streamId }, seenAt: { $lt: new Date(now.getTime() - SAME_SHOW_MS) } },
            { $set: { streamId, seenAt: now } },
            { upsert: true },
        )
        return true
    } catch (err) {
        // Ya hay uno que no cumple (el mismo, u otro de hace poco): el upsert choca con su _id
        if ((err as { code?: number }).code === 11000) return false
        throw err
    }
}

const dataOf = (s: IStreamInfo): INotificationStream => ({ streamId: s.id, name: s.name, title: s.title, game: s.game, url: s.url })

/** La notificación de la campana. Se pisan: si no has leído la del último directo, queda la de este */
export const streamDraft = (userId: string, s: IStreamInfo): Draft => ({
    userId, group: "stream", notification: { kind: "stream", data: dataOf(s) }, push: null,
})

export const streamPush = (s: IStreamInfo) => ({
    kind: "stream" as const,
    title: `🔴 ${s.name} está en directo`,
    body: [s.title, s.game].filter(Boolean).join(" · "),
    url: s.url,
    tag: "stream",
})

/** Lo que se le pregunta al auth (con el token del notifier) */
export function authStream(authUrl: string, token: string, fetcher: typeof fetch = fetch) {
    const get = async <T>(path: string): Promise<T> => {
        const r = await fetcher(`${authUrl}/api/v1${path}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, signal: AbortSignal.timeout(12_000) })
        if (!r.ok) throw new Error(`auth respondió ${r.status}`)
        return ((await r.json()) as { data: T }).data
    }
    return {
        /** El directo de ahora; null: no hay */
        current: () => get<IStreamInfo | null>("/twitch/stream"),
        /** Las cuentas que quieren que se les avise, por sitio */
        audience: () => get<Record<NotifyChannel, string[]>>("/notify/audience?kind=stream"),
    }
}
