import type { LiveEvent, LiveEventType } from "@trueno-proclub-services/shared"
import { CLUB } from "@/config/club"

/**
 * Eventos en directo del club (apps/notifier, SSE): partidos nuevos, logros, el aviso de la web…
 * Una sola conexión por visita, compartida por todas las islas y que sigue viva al cambiar de
 * página (ClientRouter). El navegador se reconecta solo y, con `Last-Event-ID`, el notifier le manda
 * lo que se perdió. Sin `PUBLIC_NOTIFIER_URL` no hace nada (la web va igual, sin directo).
 */

const NOTIFIER_URL = (import.meta.env.PUBLIC_NOTIFIER_URL || "").replace(/\/+$/, "")
const TYPES: LiveEventType[] = ["match.new", "totw.new", "achievement", "notice"]

type Handler = (event: LiveEvent) => void
const handlers = new Set<Handler>()
let source: EventSource | null = null

export const liveEnabled = !!NOTIFIER_URL

function connect() {
    if (!NOTIFIER_URL || source || typeof window === "undefined" || typeof EventSource === "undefined") return
    source = new EventSource(`${NOTIFIER_URL}/events?clubs=${encodeURIComponent(CLUB.id)}`)
    for (const type of TYPES) {
        source.addEventListener(type, (m) => {
            let event: LiveEvent
            try {
                event = JSON.parse((m as MessageEvent<string>).data) as LiveEvent
            } catch {
                return
            }
            for (const h of handlers) {
                try {
                    h(event)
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
