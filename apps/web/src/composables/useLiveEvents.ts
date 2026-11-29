import { ref, type Ref } from "vue"
import type { LiveEvent, LiveEventType } from "@trueno-proclub-services/shared"
import { CLUB } from "@/config/club"

/**
 * Eventos en directo del club (apps/notifier, SSE): partidos nuevos, logros, el aviso de la web…
 * Una sola conexión por visita, compartida por todas las islas y que sigue viva al cambiar de
 * página (ClientRouter). El navegador se reconecta solo y, con `Last-Event-ID`, el notifier le manda
 * lo que se perdió. Sin `PUBLIC_NOTIFIER_URL` no hace nada (la web va igual, sin directo).
 *
 * También dice qué se está viendo (`watch`), para enseñar cuántos más lo están viendo.
 */

const NOTIFIER_URL = (import.meta.env.PUBLIC_NOTIFIER_URL || "").replace(/\/+$/, "")
const TYPES: LiveEventType[] = ["match.new", "totw.new", "achievement", "notice", "presence"]

/** `id`: el del evento (`<arranque>-<n>`), vacío en los que no se guardan (presencia) */
type Handler = (event: LiveEvent, id: string) => void
const handlers = new Set<Handler>()
let source: EventSource | null = null

export const liveEnabled = !!NOTIFIER_URL

// ── Presencia ──
/** Lo que se está viendo ahora (`match:<id>`, `player:<id>`, `totw`) y cuántos lo ven (con uno mismo) */
let topic: string | null = null
let clientId: string | null = null
let sentTopic: string | null | undefined
let sendTimer: ReturnType<typeof setTimeout> | null = null
const watchers = ref(0)

/** Se lo dice al notifier; agrupado por si se sale de una página y se entra en otra a la vez */
function sendTopic() {
    if (sendTimer) clearTimeout(sendTimer)
    sendTimer = setTimeout(() => {
        sendTimer = null
        if (!clientId || sentTopic === topic) return
        sentTopic = topic
        const q = new URLSearchParams({ client: clientId })
        if (topic) q.set("topic", topic)
        // Petición simple (sin cuerpo ni cabeceras): sin preflight. Si falla, no se ve el contador y ya
        fetch(`${NOTIFIER_URL}/presence?${q}`, { method: "POST", keepalive: true }).catch(() => {})
    }, 150)
}

function connect() {
    if (!NOTIFIER_URL || source || typeof window === "undefined" || typeof EventSource === "undefined") return
    source = new EventSource(`${NOTIFIER_URL}/events?clubs=${encodeURIComponent(CLUB.id)}`)
    // Cada conexión (también al reconectar) trae un id nuevo: se vuelve a decir qué se está viendo
    source.addEventListener("ready", (m) => {
        try {
            clientId = (JSON.parse((m as MessageEvent<string>).data) as { clientId?: string }).clientId ?? null
        } catch {
            clientId = null
        }
        sentTopic = undefined
        if (topic) sendTopic()
    })
    for (const type of TYPES) {
        source.addEventListener(type, (m) => {
            const msg = m as MessageEvent<string>
            let event: LiveEvent
            try {
                event = JSON.parse(msg.data) as LiveEvent
            } catch {
                return
            }
            if (event.type === "presence") {
                if (event.club === CLUB.id && event.topic === topic) watchers.value = event.count
                return
            }
            for (const h of handlers) {
                try {
                    h(event, msg.lastEventId)
                } catch (err) {
                    console.error("[live]", err)
                }
            }
        })
    }
}

/** Escucha los eventos en directo; devuelve la función para dejar de escuchar */
export function onLiveEvent(handler: Handler): () => void {
    handlers.add(handler)
    connect()
    return () => { handlers.delete(handler) }
}

/**
 * Dice qué se está viendo y devuelve cuántos lo ven (con uno mismo) y cómo dejar de verlo. Uno a la
 * vez: lo último que se pide manda.
 */
export function watchTopic(next: string): { count: Ref<number>; stop: () => void } {
    topic = next
    watchers.value = 0
    connect()
    sendTopic()
    return {
        count: watchers,
        stop: () => {
            if (topic !== next) return
            topic = null
            watchers.value = 0
            sendTopic()
        },
    }
}

