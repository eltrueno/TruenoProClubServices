import { authApi } from "@/lib/api"
import { AUTH_URL } from "@/config/site"

/**
 * Push en este navegador (Web Push): el service worker (`/sw.js`) recibe y enseña las
 * notificaciones; aquí se activa y desactiva. Las suscripciones las guarda el auth.
 *
 * - El permiso se pide solo al pulsar «Activar» (los navegadores bloquean el que sale solo).
 * - iPhone/iPad (iOS 16.4+): solo con la web instalada («Añadir a pantalla de inicio») y abierta
 *   desde ese icono. En Safari normal no existe `PushManager`.
 * - Se apunta en este navegador qué dispositivo de la lista es él (`DEVICE_KEY`).
 */

const DEVICE_KEY = "push-device-id"
/** Igual que en Layout.astro (si cambia la URL, el navegador lo toma como otro service worker) */
export const SW_URL = `/sw.js?auth=${encodeURIComponent(AUTH_URL)}`

export type PushSupport = "ok" | "ios-install" | "unsupported"

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
/** Abierta como app (instalada), no en una pestaña */
export const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

export function pushSupport(): PushSupport {
    if (typeof window === "undefined") return "unsupported"
    const has = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window
    if (has) return "ok"
    // En iOS sin instalar no hay PushManager: instalándola sí (16.4+)
    return isIos() && !isStandalone() ? "ios-install" : "unsupported"
}

export const permission = (): NotificationPermission => ("Notification" in window ? Notification.permission : "denied")

/** El service worker de la web (lo registra el layout en cada página; aquí, por si acaso) */
async function registration(): Promise<ServiceWorkerRegistration> {
    const existing = await navigator.serviceWorker.getRegistration("/")
    if (existing) return existing
    await navigator.serviceWorker.register(SW_URL, { scope: "/" })
    return navigator.serviceWorker.ready
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
    const pad = "=".repeat((4 - (base64url.length % 4)) % 4)
    const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"))
    const out = new Uint8Array(new ArrayBuffer(raw.length))
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
    return out
}

const sameKey = (sub: PushSubscription, key: Uint8Array) => {
    const current = sub.options.applicationServerKey
    if (!current) return false
    const a = new Uint8Array(current)
    return a.length === key.length && a.every((b, i) => b === key[i])
}

/** La suscripción de este navegador, si tiene */
export async function currentSubscription(): Promise<PushSubscription | null> {
    if (pushSupport() !== "ok") return null
    const reg = await navigator.serviceWorker.getRegistration("/")
    return (await reg?.pushManager.getSubscription()) ?? null
}

export const thisDeviceId = () => { try { return localStorage.getItem(DEVICE_KEY) } catch { return null } }
const setThisDeviceId = (id: string | null) => { try { if (id) localStorage.setItem(DEVICE_KEY, id); else localStorage.removeItem(DEVICE_KEY) } catch { /* nada */ } }

/**
 * Activa el push aquí: pide permiso, se suscribe con la clave del auth y se lo manda. Si había una
 * suscripción con otra clave (han cambiado las claves VAPID), se rehace. Devuelve el permiso final.
 */
export async function enableHere(publicKey: string): Promise<NotificationPermission> {
    const result = await Notification.requestPermission()
    if (result !== "granted") return result
    const reg = await registration()
    const key = keyBytes(publicKey)
    let sub = await reg.pushManager.getSubscription()
    if (sub && !sameKey(sub, key)) {
        await sub.unsubscribe().catch(() => {})
        sub = null
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
    const device = await authApi.pushSubscribe(sub.toJSON())
    setThisDeviceId(device.id)
    return result
}

/** Lo desactiva aquí (en el navegador y en la cuenta) */
export async function disableHere(): Promise<void> {
    const sub = await currentSubscription()
    if (sub) {
        await authApi.pushUnsubscribe(sub.endpoint).catch(() => {})
        await sub.unsubscribe().catch(() => {})
    }
    setThisDeviceId(null)
}

/** Ya no está en la cuenta (quitado desde otro dispositivo, o caducado): se olvida aquí también */
export async function forgetHere(): Promise<void> {
    const sub = await currentSubscription()
    await sub?.unsubscribe().catch(() => {})
    setThisDeviceId(null)
}

// ── Instalar como app (Android / escritorio con Chrome o Edge) ──
interface BeforeInstallPromptEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }
// El evento llega pronto, antes de que cargue esto: el layout lo guarda en `window.__installPrompt`
let installEvent: BeforeInstallPromptEvent | null = null
const installListeners = new Set<(can: boolean) => void>()
if (typeof window !== "undefined") {
    installEvent = (window as Window & { __installPrompt?: BeforeInstallPromptEvent }).__installPrompt ?? null
    // Sin preventDefault: el navegador puede seguir ofreciendo su propio «Instalar»
    window.addEventListener("beforeinstallprompt", (e) => {
        installEvent = e as BeforeInstallPromptEvent
        for (const fn of installListeners) fn(true)
    })
    window.addEventListener("appinstalled", () => {
        installEvent = null
        for (const fn of installListeners) fn(false)
    })
}

/** Avisa de si se puede ofrecer «Instalar» (el navegador lo decide); devuelve cómo dejar de escuchar */
export function onInstallable(fn: (can: boolean) => void): () => void {
    installListeners.add(fn)
    fn(!!installEvent)
    return () => { installListeners.delete(fn) }
}

export async function promptInstall(): Promise<boolean> {
    if (!installEvent) return false
    const e = installEvent
    installEvent = null
    await e.prompt()
    const { outcome } = await e.userChoice
    for (const fn of installListeners) fn(false)
    return outcome === "accepted"
}
