/*
 * Service worker de accounts.casemuro.stream: notificaciones push (ver src/lib/push.ts) y la página de
 * «no conseguimos conectar» (/sw-offline.js, ver packages/ui/src/lib/offline.ts). No guarda nada en caché,
 * así que cada despliegue se ve al momento.
 *
 * - `push`: enseña la notificación que manda el auth ({ title, body, url, tag, icon, kind }).
 * - `notificationclick`: abre (o enfoca, si ya está abierta) la página de la notificación.
 * - `pushsubscriptionchange`: el navegador ha renovado la suscripción; se le manda la nueva al auth
 *   (con la cookie de sesión de .casemuro.stream; si no hay sesión, se activa otra vez a mano).
 * La URL del auth llega en el registro: /sw.js?auth=https://auth.casemuro.stream
 */

const AUTH_URL = new URL(self.location.href).searchParams.get("auth") || "https://auth.casemuro.stream"

importScripts("/sw-offline.js")

self.addEventListener("install", () => self.skipWaiting())
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()))

self.addEventListener("push", (event) => {
    let data = {}
    try {
        data = event.data ? event.data.json() : {}
    } catch {
        data = { title: "Casemuro", body: event.data ? event.data.text() : "" }
    }
    const title = data.title || "Casemuro"
    event.waitUntil(
        self.registration.showNotification(title, {
            body: data.body || "",
            icon: data.icon || "/icons/icon-192.png",
            // Android: el icono pequeño de la barra (blanco sobre transparente)
            badge: "/icons/badge-96.png",
            tag: data.tag || undefined,
            // Con la misma etiqueta, la nueva sustituye a la anterior y vuelve a avisar
            renotify: !!data.tag,
            lang: "es",
            data: { url: data.url || "/" },
        })
    )
})

self.addEventListener("notificationclick", (event) => {
    event.notification.close()
    const target = new URL(event.notification.data?.url || "/", self.location.origin).href
    event.waitUntil((async () => {
        const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true })
        // Si ya está abierta esa página, se enfoca; si es de esta web, se lleva ahí; si no, se abre
        const same = windows.find((w) => w.url === target)
        if (same) return same.focus()
        const ours = new URL(target).origin === self.location.origin ? windows[0] : null
        if (ours && "navigate" in ours) {
            const w = await ours.navigate(target).catch(() => null)
            if (w) return w.focus()
        }
        return self.clients.openWindow(target)
    })())
})

self.addEventListener("pushsubscriptionchange", (event) => {
    event.waitUntil((async () => {
        const options = event.oldSubscription?.options
        const sub = event.newSubscription || (options ? await self.registration.pushManager.subscribe(options) : null)
        if (!sub) return
        await fetch(`${AUTH_URL}/api/push/subscriptions`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ subscription: sub.toJSON() }),
        }).catch(() => {})
    })())
})
