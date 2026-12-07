import { BELL_MAX_KEYS_PER_CALL, BELL_MAX_READ, type IBellState } from "@trueno-proclub-services/shared"
import { db } from "../db/index.js"

/**
 * Lo leído en la campana de las webs de los clubes, por cuenta y club (ver routes/bellRoutes.ts).
 * Un documento por cuenta y club: desde cuándo cuentan las novedades y las últimas claves leídas.
 */
interface BellDoc {
    /** `${userId}:${club}` */
    _id: string
    userId: string
    club: string
    since: number
    read: string[]
    updatedAt: Date
}

const col = () => db.collection<BellDoc>("bell_state")

/** Ids de club: los de la config (city, united…) */
export const isClubId = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9-]{1,32}$/.test(v)

/** Claves válidas (texto corto), sin repetir y como mucho las de una petición */
export function parseKeys(v: unknown, max = BELL_MAX_KEYS_PER_CALL): string[] | null {
    if (v === undefined) return []
    if (!Array.isArray(v) || v.length > max) return null
    const keys = v.filter((k): k is string => typeof k === "string" && k.length > 0 && k.length <= 160)
    return keys.length === v.length ? [...new Set(keys)] : null
}

const toState = (d: BellDoc | null): IBellState | null => (d ? { since: d.since, read: d.read } : null)

/**
 * Una sola actualización (atómica): `since`, el más antiguo, y a las leídas se añaden las nuevas que
 * no estuvieran, en orden, quedándose las BELL_MAX_READ más recientes.
 */
async function upsert(userId: string, club: string, since: number, keys: string[]): Promise<IBellState> {
    const prev = { $ifNull: ["$read", []] }
    const doc = await col().findOneAndUpdate(
        { _id: `${userId}:${club}` },
        [
            {
                $set: {
                    userId,
                    club,
                    since: { $min: [{ $ifNull: ["$since", since] }, since] },
                    read: {
                        $slice: [
                            { $concatArrays: [prev, { $filter: { input: { $literal: keys }, cond: { $not: [{ $in: ["$$this", prev] }] } } }] },
                            -BELL_MAX_READ,
                        ],
                    },
                    updatedAt: new Date(),
                },
            },
        ],
        { upsert: true, returnDocument: "after" }
    )
    return toState(doc)!
}

export const bellService = {
    async ensureIndexes() {
        await col().createIndex({ userId: 1 })
    },

    async get(userId: string, club: string): Promise<IBellState | null> {
        return toState(await col().findOne({ _id: `${userId}:${club}` }))
    },

    /**
     * Junta lo que trae un navegador con lo guardado: `since`, el más antiguo (la primera visita en
     * cualquier sitio; si no trae, ahora) y sus leídas.
     */
    merge(userId: string, club: string, since: number | undefined, read: string[]): Promise<IBellState> {
        const now = Date.now()
        const start = typeof since === "number" && Number.isFinite(since) && since > 0 && since <= now ? since : now
        return upsert(userId, club, start, read)
    },

    /** Marca como leídas */
    markRead(userId: string, club: string, keys: string[]): Promise<IBellState> {
        return upsert(userId, club, Date.now(), keys)
    },

    async removeUser(userId: string) {
        await col().deleteMany({ userId })
    },
}
