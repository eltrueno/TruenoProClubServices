import { NOTIFY_PREFS_DEFAULTS, notifyPrefsOf, type INotifyPrefs } from "@trueno-proclub-services/shared"

/**
 * Qué tiene encendido cada cuenta (campana y push), del auth (`POST /api/v1/notify/prefs`, con el
 * token del notifier). Si no se puede saber (sin token, el auth no contesta), los valores por
 * defecto: mejor una notificación de más que perderla.
 */
const CHUNK = 200

export type PrefsReader = (userIds: string[]) => Promise<Map<string, INotifyPrefs>>

export function authPrefs(authUrl: string, token: string): PrefsReader {
    return async (userIds) => {
        const ids = [...new Set(userIds)]
        const out = new Map<string, INotifyPrefs>(ids.map((id) => [id, NOTIFY_PREFS_DEFAULTS]))
        if (!token) return out
        for (let i = 0; i < ids.length; i += CHUNK) {
            try {
                const r = await fetch(`${authUrl}/api/v1/notify/prefs`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                    body: JSON.stringify({ userIds: ids.slice(i, i + CHUNK) }),
                    signal: AbortSignal.timeout(10_000),
                })
                if (!r.ok) throw new Error(`auth respondió ${r.status}`)
                const data = ((await r.json()) as { data?: Record<string, unknown> }).data ?? {}
                for (const [id, p] of Object.entries(data)) if (out.has(id)) out.set(id, notifyPrefsOf(p as Parameters<typeof notifyPrefsOf>[0]))
            } catch (err) {
                console.warn("[Notifier] preferencias de notificaciones (se usan las de por defecto):", err instanceof Error ? err.message : err)
            }
        }
        return out
    }
}
