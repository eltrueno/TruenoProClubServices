import { PlayerIdentityModel } from "./playerIdentity.model.js"

const TTL = 30_000
let ids: ReadonlySet<string> = new Set()
let readAt = -Infinity
let reading: Promise<ReadonlySet<string>> | null = null

/** Para que un cambio se vea sin esperar (en este proceso; los demás, en medio minuto) */
export const clearHiddenPlayers = () => { readAt = -Infinity }

/**
 * Los `playerId` ocultos (ver hiddenPlayers.ts), leídos como mucho cada medio minuto. Si la base compartida no
 * responde, los últimos que se leyeron: que falle no puede volver a enseñar a nadie.
 */
export async function hiddenPlayerIds(): Promise<ReadonlySet<string>> {
    if (Date.now() - readAt < TTL) return ids
    reading ??= PlayerIdentityModel.distinct("playerId", { "hidden.at": { $exists: true } })
        .then((found) => { ids = new Set(found as string[]); readAt = Date.now(); return ids })
        .catch((err) => {
            console.warn("[hidden players] Base compartida no disponible, valen los últimos leídos:", err instanceof Error ? err.message : err)
            return ids
        })
        .finally(() => { reading = null })
    return reading
}
