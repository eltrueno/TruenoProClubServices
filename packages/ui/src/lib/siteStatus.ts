/**
 * El aviso de la página de estado (apps/status) en las webs: «No se puede iniciar sesión», «Movistar está
 * bloqueando…». El texto lo decide el Worker según la web y el operador de quien pregunta; aquí solo se
 * pide y se pinta.
 */

/** La página de estado (en local, PUBLIC_STATUS_URL) */
export const STATUS_URL: string = (import.meta.env.PUBLIC_STATUS_URL || "https://status.casemuro.stream").replace(/\/+$/, "")
/**
 * Su segunda dirección, la de workers.dev: va por otras IPs, así que contesta aunque un operador corte las
 * del dominio. La usa la página de «no conseguimos conectar» (offline.ts)
 */
export const STATUS_BACKUP_URL: string = (import.meta.env.PUBLIC_STATUS_BACKUP_URL || "https://casemuro-status.el-trueno.workers.dev").replace(/\/+$/, "")

export type StatusSite = "city" | "united" | "accounts" | "market"
export interface StatusNotice { id: string; text: string }

const CACHE_KEY = "status-notice", CLOSED_KEY = "status-closed"
const CACHE_MS = 3 * 60_000

/** Sin almacenamiento (modo privado, bloqueado) todo sigue: se pregunta otra vez y ya */
function read(store: () => Storage, key: string): string | null {
    try { return store().getItem(key) } catch { return null }
}
function write(store: () => Storage, key: string, value: string) {
    try { store().setItem(key, value) } catch { /* nada */ }
}

let pending: Promise<StatusNotice | null> | null = null

/** Lo que haya que avisar en esta web. Una petición cada 3 min como mucho; si no contesta, nada */
export async function loadStatusNotice(site: StatusSite): Promise<StatusNotice | null> {
    try {
        const saved = JSON.parse(read(() => sessionStorage, CACHE_KEY) ?? "null") as { at: number; notice: StatusNotice | null } | null
        if (saved && Date.now() - saved.at < CACHE_MS) return saved.notice
    } catch { /* se pide */ }
    pending ??= fetch(`${STATUS_URL}/status.json?site=${site}`, { credentials: "omit", signal: AbortSignal.timeout(8000) })
        .then((r) => (r.ok ? r.json() : null))
        .then((s: { notice?: StatusNotice | null } | null) => (s?.notice?.text ? s.notice : null))
        .catch(() => null)
        .then((notice) => {
            write(() => sessionStorage, CACHE_KEY, JSON.stringify({ at: Date.now(), notice }))
            pending = null
            return notice
        })
    return pending
}

/** Cuando el navegador esté tranquilo: esto nunca compite con la carga de la página */
export const whenIdle = (fn: () => void) => {
    const idle = () => ("requestIdleCallback" in window ? requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 1500))
    if (document.readyState === "complete") idle()
    else window.addEventListener("load", idle, { once: true })
}

/**
 * Pinta el aviso en su barra (`[data-status-text]` y el botón `[data-status-close]`) o la esconde.
 * Cerrarla vale para esa incidencia; la siguiente vuelve a salir.
 */
export function paintStatusBar(bar: HTMLElement, notice: StatusNotice | null, onChange: () => void) {
    const hide = !notice || read(() => localStorage, CLOSED_KEY) === notice.id
    bar.hidden = hide
    if (!hide) {
        bar.querySelector("[data-status-text]")!.textContent = notice.text
        bar.querySelector<HTMLButtonElement>("[data-status-close]")!.onclick = () => {
            write(() => localStorage, CLOSED_KEY, notice.id)
            bar.hidden = true
            onChange()
        }
    }
    onChange()
}
