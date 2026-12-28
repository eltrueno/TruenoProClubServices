/**
 * Las cuentas de los admins (`GET /api/v1/notify/admins` del auth), para avisarles de una solicitud de
 * vinculación. Si el auth no contesta, las de la última vez.
 */
export function authAdmins(authUrl: string, token: string, fetcher: typeof fetch = fetch): () => Promise<string[]> {
    let last: string[] = []
    return async () => {
        if (!token) return last
        try {
            const r = await fetcher(`${authUrl}/api/v1/notify/admins`, {
                headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
                signal: AbortSignal.timeout(8000),
            })
            if (!r.ok) throw new Error(`auth respondió ${r.status}`)
            const data = ((await r.json()) as { data?: unknown }).data
            if (Array.isArray(data)) last = data.filter((id): id is string => typeof id === "string" && !!id)
        } catch (err) {
            console.warn("[Notifier] admins:", err instanceof Error ? err.message : err)
        }
        return last
    }
}

/**
 * De un Discord a la cuenta de la comunidad que lo tiene vinculado (para lo que llega del bot del
 * mercado, que solo sabe el Discord). Del auth (`GET /api/v1/accounts?discordIds=`, con el token del
 * notifier), 10 min en caché (también el «no tiene cuenta»). Si el auth no contesta, null y no se guarda.
 */
const CACHE_MS = 10 * 60_000
const MAX_CACHE = 2000

export type DiscordAccountReader = (discordId: string) => Promise<string | null>

export function authDiscordAccounts(authUrl: string, token: string, fetcher: typeof fetch = fetch): DiscordAccountReader {
    const cache = new Map<string, { at: number; userId: string | null }>()
    return async (discordId) => {
        if (!token) return null
        const hit = cache.get(discordId)
        if (hit && Date.now() - hit.at < CACHE_MS) return hit.userId
        try {
            const r = await fetcher(`${authUrl}/api/v1/accounts?discordIds=${encodeURIComponent(discordId)}`, {
                headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
                signal: AbortSignal.timeout(8000),
            })
            if (!r.ok) throw new Error(`auth respondió ${r.status}`)
            const data = ((await r.json()) as { data?: { id?: string; discordId?: string | null }[] }).data ?? []
            const userId = data.find((a) => a.discordId === discordId)?.id ?? null
            cache.set(discordId, { at: Date.now(), userId })
            if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value as string)
            return userId
        } catch (err) {
            console.warn("[Notifier] cuenta de un Discord:", err instanceof Error ? err.message : err)
            return null
        }
    }
}
