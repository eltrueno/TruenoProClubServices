import { ref, type Ref } from "vue"
import type { LiveEvent, LiveEventType } from "@trueno-proclub-services/shared"
import { CLUB } from "@/config/club"
import { loadPublicSettings, setPublicSettings } from "@/lib/publicSettings"

/**
 * Eventos en directo del club (apps/notifier, SSE): partidos nuevos, logros, el aviso de la web…
 * Una sola conexión por visita, compartida por todas las islas y que sigue viva al cambiar de
 * página (ClientRouter). El navegador se reconecta solo y, con `Last-Event-ID`, el notifier le manda
 * lo que se perdió. Sin `PUBLIC_NOTIFIER_URL` no hace nada (la web va igual, sin directo).
 *
 * El directo se puede apagar desde el panel («Bot y avisos» › Directo en la web): antes de conectar se
 * miran los ajustes públicos y, si lo apagan con la web abierta, se corta la conexión.
 *
 * **Que no se quede muerta**: con la pestaña en segundo plano, el móvil bloqueado o el ordenador
 * suspendido, el navegador puede cortar o congelar la conexión sin avisar. Por eso:
 * - el notifier manda un `ping` cada 25 s; si pasan 70 s sin nada, se da por muerta y se reconecta;
 * - al volver a la pestaña (o recuperar la red) se comprueba y, si hace falta, se reconecta ya;
 * - si el navegador se rinde (conexión cerrada), se reintenta cada vez más espaciado (hasta 1 min);
 * - cada minuto se le dice al notifier que se sigue aquí (`POST /alive`): si un móvil se duerme, el
 *   proxy puede dejar la conexión colgada y el notifier la corta al ver que ya no llega. Si contesta que
 *   no conoce la conexión (404), se reconecta. También se le dice si la web pasa a segundo plano;
 * - al cerrar la web o cambiar de conexión, se despide de la vieja (`POST /leave`): Cloudflare puede
 *   tardar en avisar y mientras tanto saldría repetida;
 * - al reconectar se pide lo perdido (`lastEventId`, del mismo arranque y de la última hora) y, si se
 *   ha estado fuera más de 2 min o el notifier dice que no ha podido reponerlo todo (`missed`: se ha
 *   reiniciado, o era demasiado), se avisa (`onLiveResync`) para que lo cargado se ponga al día.
 *
 * El directo de Twitch (`stream`) es del canal, no de un club (`club: "*"`): ver useStream.
 *
 * También dice qué se está viendo (`watchTopic`), para enseñar cuántos más lo están viendo y, en el
 * panel, qué se mira ahora mismo (con su nombre: `label`).
 *
 * Con sesión (la cookie de .casemuro.stream va con la conexión), llegan además las notificaciones de
 * tu cuenta (`notification`, `notification.read`): ver useNotifications. En cada conexión se avisa
 * (`onLiveConnect`) para que la campana vuelva a pedir la lista (lo de la cuenta no se repone solo).
 */

const NOTIFIER_URL = (import.meta.env.PUBLIC_NOTIFIER_URL || "").replace(/\/+$/, "")
const TYPES: LiveEventType[] = ["match.new", "totm.new", "achievement", "notice", "presence", "broadcast", "notification", "notification.read", "stream"]
/** El notifier (también para pedir las notificaciones de la cuenta); vacío: no hay */
export const notifierUrl = NOTIFIER_URL

/** `id`: el del evento (`<arranque>-<n>`), vacío en los que no se guardan (presencia, avisos puntuales) */
type Handler = (event: LiveEvent, id: string) => void
const handlers = new Set<Handler>()
let source: EventSource | null = null
let connecting = false
/** Último evento con id (para pedir lo perdido al reconectar) y última señal de vida de la conexión */
let lastId = ""
let lastSeen = 0
/** Desde cuándo está caída (0: no lo está) y cuánto se espera para el siguiente intento */
let downSince = 0
let retryMs = 5_000
let retryTimer: ReturnType<typeof setTimeout> | null = null
/** El directo se ha apagado desde el panel: no se reconecta en esta visita */
let disabled = false
let watching = false
const STALE_MS = 70_000
const ALIVE_MS = 60_000
const RESYNC_AFTER_MS = 120_000
const resyncHandlers = new Set<() => void>()
const connectHandlers = new Set<(info: { user: boolean }) => void>()

export const liveEnabled = !!NOTIFIER_URL

// ── Presencia ──
/** Lo que se está viendo ahora (`match:<id>`, `player:<id>`, `totm`) y cuántos lo ven (con uno mismo) */
let topic: string | null = null
let topicLabel: string | null = null
let clientId: string | null = null
/** El notifier entiende `POST /alive` (lo dice en el `ready`; uno viejo no, y no se le manda) */
let aliveOn = false
/** La conexión lleva la sesión de la cuenta (null: aún no se sabe) y si hace falta que la lleve */
let withSession: boolean | null = null
let needSession = false
let sentKey: string | undefined
let sendTimer: ReturnType<typeof setTimeout> | null = null
const watchers = ref(0)

/** Se lo dice al notifier; agrupado por si se sale de una página y se entra en otra a la vez */
function sendTopic() {
    if (sendTimer) clearTimeout(sendTimer)
    sendTimer = setTimeout(() => {
        sendTimer = null
        const key = `${topic}|${topicLabel}`
        if (!clientId || sentKey === key) return
        sentKey = key
        const q = new URLSearchParams({ client: clientId })
        if (topic) q.set("topic", topic)
        if (topic && topicLabel) q.set("label", topicLabel)
        // Petición simple (sin cuerpo ni cabeceras): sin preflight. Si falla, no se ve el contador y ya
        fetch(`${NOTIFIER_URL}/presence?${q}`, { method: "POST", keepalive: true }).catch(() => {})
    }, 150)
}

function dispatch(event: LiveEvent, id: string) {
    for (const h of handlers) {
        try {
            h(event, id)
        } catch (err) {
            console.error("[live]", err)
        }
    }
}

function open() {
    // alive=1: se dirá cada minuto que se sigue aquí (si no, el notifier corta la conexión)
    const q = new URLSearchParams({ clubs: CLUB.id, alive: "1" })
    // Al reconectar a mano (EventSource nuevo) el navegador no manda Last-Event-ID: va en la URL
    if (lastId) q.set("lastEventId", lastId)
    // Con la cookie de sesión: así llegan también las notificaciones de la cuenta
    source = new EventSource(`${NOTIFIER_URL}/events?${q}`, { withCredentials: true })
    lastSeen = Date.now()
    source.addEventListener("ping", () => { lastSeen = Date.now() })
    source.addEventListener("error", () => {
        if (!downSince) downSince = Date.now()
        // El navegador se ha rendido (no reintenta solo): se reintenta aquí, cada vez más espaciado
        if (source?.readyState === EventSource.CLOSED) scheduleRetry()
    })
    // Cada conexión (también al reconectar) trae un id nuevo: se vuelve a decir qué se está viendo
    source.addEventListener("ready", (m) => {
        lastSeen = Date.now()
        retryMs = 5_000
        let data: { clientId?: string; missed?: boolean; user?: boolean; alive?: boolean } = {}
        try { data = JSON.parse((m as MessageEvent<string>).data) } catch { /* nada */ }
        // Lo cargado puede estar viejo si se ha estado fuera un buen rato o si el notifier dice que no ha
        // podido reponer todo lo perdido (se ha reiniciado, o era demasiado): se vuelve a pedir
        if ((downSince && Date.now() - downSince > RESYNC_AFTER_MS) || data.missed) for (const fn of resyncHandlers) { try { fn() } catch { /* nada */ } }
        downSince = 0
        for (const fn of connectHandlers) { try { fn({ user: !!data.user }) } catch { /* nada */ } }
        // El navegador ha reconectado solo: la anterior, fuera
        if (clientId && clientId !== data.clientId) sayBye(clientId)
        clientId = data.clientId ?? null
        aliveOn = !!data.alive
        withSession = !!data.user
        if (needSession) {
            needSession = false // una sola vez: si tampoco la lleva la siguiente, no se insiste
            if (!withSession) return reconnect()
        }
        if (document.visibilityState === "hidden") sendAlive()
        sentKey = undefined
        if (topic) sendTopic()
    })
    for (const type of TYPES) {
        source.addEventListener(type, (m) => {
            const msg = m as MessageEvent<string>
            lastSeen = Date.now()
            if (msg.lastEventId) lastId = msg.lastEventId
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
            // Los ajustes públicos de la web (aviso y directo): se guardan para el resto de la visita y,
            // si han apagado el directo, se corta aquí (después de avisar del cambio de aviso)
            if (event.type === "notice" && event.club === CLUB.id) {
                setPublicSettings({ notice: event.notice, live: event.live })
                dispatch(event, msg.lastEventId)
                if (event.live && !event.live.enabled) { disabled = true; close() }
                return
            }
            dispatch(event, msg.lastEventId)
        })
    }
}

/** Se despide de una conexión (sendBeacon: llega aunque la página se esté cerrando) */
function sayBye(id: string) {
    navigator.sendBeacon?.(`${NOTIFIER_URL}/leave?client=${encodeURIComponent(id)}`)
}

function close() {
    source?.close()
    if (clientId) sayBye(clientId)
    source = null
    clientId = null
    withSession = null
    watchers.value = 0
}

/** Cierra y vuelve a abrir (pidiendo lo perdido) */
function reconnect() {
    if (disabled || !NOTIFIER_URL) return
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null }
    if (!downSince) downSince = lastSeen || Date.now()
    close()
    open()
}

function scheduleRetry() {
    if (retryTimer || disabled) return
    retryTimer = setTimeout(() => { retryTimer = null; reconnect() }, retryMs)
    retryMs = Math.min(retryMs * 2, 60_000)
}

/** Que se sigue aquí, y si es en segundo plano (petición simple: sin preflight). 404: el notifier ya no tiene la conexión */
function sendAlive() {
    const id = clientId
    if (!id || !source || !aliveOn) return
    // Solo si sigue siendo la misma conexión (no una nueva abierta mientras tanto)
    fetch(`${NOTIFIER_URL}/alive?client=${encodeURIComponent(id)}&hidden=${document.visibilityState === "hidden" ? 1 : 0}`, { method: "POST", keepalive: true })
        .then((r) => { if (r.status === 404 && clientId === id) reconnect() })
        .catch(() => {})
}

const isStale = () => !source || source.readyState === EventSource.CLOSED || Date.now() - lastSeen > STALE_MS

/** Vigila la conexión: cada 15 s, al volver a la pestaña y al recuperar la red */
function watchConnection() {
    if (watching) return
    watching = true
    const check = () => { if (source || downSince) { if (isStale()) reconnect() } }
    setInterval(check, 15_000)
    setInterval(sendAlive, ALIVE_MS)
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(); sendAlive() })
    // Se cierra la web (o se guarda para «atrás»: pageshow la vuelve a conectar)
    window.addEventListener("pagehide", close)
    window.addEventListener("online", () => reconnect())
    window.addEventListener("pageshow", (e) => { if ((e as PageTransitionEvent).persisted) reconnect() })
}

/** Conecta si hay notifier y el directo está encendido para este club (una vez) */
function connect() {
    if (!NOTIFIER_URL || source || connecting || typeof window === "undefined" || typeof EventSource === "undefined") return
    connecting = true
    void loadPublicSettings().then((s) => {
        connecting = false
        if (s.live.enabled && !source) { open(); watchConnection() }
    })
}

/**
 * Se ha recuperado la conexión tras un buen rato fuera (más de 2 min): lo cargado puede estar viejo.
 * Devuelve cómo dejar de escuchar.
 */
export function onLiveResync(fn: () => void): () => void {
    resyncHandlers.add(fn)
    return () => { resyncHandlers.delete(fn) }
}

/**
 * Cada vez que se conecta (también al reconectar): `user`, si llegan las notificaciones de la cuenta.
 * Devuelve cómo dejar de escuchar.
 */
export function onLiveConnect(fn: (info: { user: boolean }) => void): () => void {
    connectHandlers.add(fn)
    connect()
    return () => { connectHandlers.delete(fn) }
}

/**
 * Ya se sabe que hay cuenta: la conexión tiene que llevar su sesión. Casi siempre la lleva (la cookie ya
 * estaba al conectar) y no se hace nada; si no, se reconecta una vez
 */
export function ensureLiveSession() {
    if (!source || withSession) return
    if (withSession === false) reconnect()
    else needSession = true
}

/** Vuelve a conectar si ya lo estaba (p. ej. al cambiar o salir de la cuenta: cambia la sesión) */
export function reconnectLive() {
    if (source) reconnect()
}

/** Escucha los eventos en directo; devuelve la función para dejar de escuchar */
export function onLiveEvent(handler: Handler): () => void {
    handlers.add(handler)
    connect()
    return () => { handlers.delete(handler) }
}

/**
 * Dice qué se está viendo (y cómo se llama, para el panel) y devuelve cuántos lo ven (con uno
 * mismo) y cómo dejar de verlo. Uno a la vez: lo último que se pide manda.
 */
export function watchTopic(next: string, label?: string | null): { count: Ref<number>; stop: () => void } {
    topic = next
    topicLabel = label ?? null
    watchers.value = 0
    connect()
    sendTopic()
    return {
        count: watchers,
        stop: () => {
            if (topic !== next) return
            topic = null
            topicLabel = null
            watchers.value = 0
            sendTopic()
        },
    }
}

/** Cambia el nombre de lo que se está viendo (llega después: cuando ha cargado el partido o la ficha) */
export function setWatchLabel(current: string, label: string | null) {
    if (topic !== current || topicLabel === label) return
    topicLabel = label
    sendTopic()
}
