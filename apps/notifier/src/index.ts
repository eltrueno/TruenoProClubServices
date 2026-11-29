import express, { type Request, type Response, type NextFunction } from "express"
import { MqConnection } from "@trueno-proclub-services/mq"
import { UserRole, type IAuthUser, type LiveEvent } from "@trueno-proclub-services/shared"
import dotenv from "dotenv"
import { parseClubs, parseList } from "./config.js"
import { Hub, type Client } from "./hub.js"
import { mapEvent, SUBSCRIBED_KEYS } from "./mapEvent.js"
dotenv.config()

/**
 * Notifier: lo que pasa en cada club, en directo, a los navegadores (SSE). Escucha el RabbitMQ de
 * cada club (cola propia y temporal: no le quita nada al bot ni al worker) y reenvía:
 * - `GET /events?clubs=city,united`: lo público (partidos con sus momentos, TOTW, logros, el aviso
 *   de la web). Sin sesión.
 * - `GET /events/admin`: además lo del worker (trabajos del panel, sincronizaciones) de todos los
 *   clubes. Con sesión de admin (la cookie de .casemuro.stream, validada contra el auth).
 * - `GET /health`: clubes conectados y clientes.
 * Un comentario cada 25 s mantiene viva la conexión (Cloudflare corta a los 100 s sin datos) y
 * `Last-Event-ID` recupera lo perdido al reconectar (ver hub.ts).
 */

const PORT = Number(process.env.PORT) || 3500
const CLUBS = parseClubs(process.env.CLUBS, (part) => console.warn(`[Notifier] CLUBS: ignorado "${part}" (formato: id=amqp://usuario:contraseña@host:5672/vhost;id=...)`))
const ALLOWED_ORIGINS = parseList(process.env.ALLOWED_ORIGINS)
const AUTH_URL = (process.env.AUTH_URL || "https://auth.casemuro.stream").replace(/\/+$/, "")
const MAX_CLIENTS = Number(process.env.MAX_CLIENTS) || 2000
const HEARTBEAT_MS = 25_000

const hub = new Hub()
const connections = new Map<string, MqConnection>()

// ── RabbitMQ de cada club ──
for (const club of CLUBS) {
    const mq = new MqConnection({ url: club.url, name: `notifier:${club.id}` })
    connections.set(club.id, mq)
    void mq.subscribe(SUBSCRIBED_KEYS, (key, content) => {
        const mapped = mapEvent(club.id, key, content)
        if (!mapped) return
        const n = hub.publish(mapped.event, mapped.audience)
        console.info(`[Notifier] ${club.id} · ${mapped.event.type} → ${n} cliente(s)`)
    })
    void mq.start()
}
if (!CLUBS.length) console.warn("[Notifier] Sin clubes (CLUBS vacío): no hay nada que reenviar")

const app = express()
app.disable("x-powered-by")

// CORS: solo las webs de la comunidad; con credenciales (la cookie de sesión para /events/admin)
app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin
    if (origin && ALLOWED_ORIGINS.includes(origin)) {
        res.setHeader("Access-Control-Allow-Origin", origin)
        res.setHeader("Access-Control-Allow-Credentials", "true")
        res.setHeader("Vary", "Origin")
    }
    if (req.method === "OPTIONS") {
        res.setHeader("Access-Control-Allow-Headers", "Last-Event-ID, Cache-Control")
        res.sendStatus(204)
        return
    }
    next()
})

/** Abre el flujo SSE y lo engancha al reparto */
function openStream(req: Request, res: Response, client: Omit<Client, "send">) {
    if (hub.size >= MAX_CLIENTS) {
        res.status(503).json({ status: { code: 503, message: "TOO_MANY_CLIENTS" } })
        return
    }
    res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        // Sin buffer en proxies (nginx / Cloudflare): cada evento sale al momento
        "X-Accel-Buffering": "no",
    })
    // Reconexión del navegador a los 5 s si se corta
    res.write("retry: 5000\n\n")
    // Sin id: no se guarda ni mueve el Last-Event-ID del navegador (los de presencia)
    const send = (id: string | null, event: LiveEvent) => { res.write(`${id ? `id: ${id}\n` : ""}event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`) }
    const lastEventId = (req.headers["last-event-id"] as string | undefined) ?? (typeof req.query.lastEventId === "string" ? req.query.lastEventId : null)
    const { id: clientId, remove } = hub.add({ ...client, send }, lastEventId)
    // clientId: para decir qué se está viendo (POST /presence); cambia en cada conexión
    res.write(`event: ready\ndata: ${JSON.stringify({ clubs: client.clubs.size ? [...client.clubs] : CLUBS.map((c) => c.id), admin: client.admin, clientId })}\n\n`)
    const beat = setInterval(() => res.write(": ping\n\n"), HEARTBEAT_MS)
    req.on("close", () => {
        clearInterval(beat)
        remove()
    })
}

/** GET /events?clubs=city,united: lo público de esos clubes (sin `clubs`, de todos) */
app.get("/events", (req, res) => {
    const known = new Set(CLUBS.map((c) => c.id))
    const asked = typeof req.query.clubs === "string" ? parseList(req.query.clubs.toLowerCase()).filter((c) => known.has(c)) : []
    openStream(req, res, { clubs: new Set(asked), admin: false })
})

/** La sesión del navegador (cookie), validada contra el auth como hace el api */
async function sessionUser(req: Request): Promise<IAuthUser | null> {
    const r = await fetch(`${AUTH_URL}/api/auth/get-session`, { headers: { cookie: req.headers.cookie ?? "" }, signal: AbortSignal.timeout(8000) })
    if (!r.ok) return null
    return ((await r.json()) as { user?: IAuthUser } | null)?.user ?? null
}

/** GET /events/admin: todo, de todos los clubes (solo admins) */
app.get("/events/admin", async (req, res) => {
    let user: IAuthUser | null
    try {
        user = await sessionUser(req)
    } catch {
        res.status(502).json({ status: { code: 502, message: "AUTH_UNAVAILABLE" } })
        return
    }
    if (!user) {
        res.status(401).json({ status: { code: 401, message: "UNAUTHORIZED" } })
        return
    }
    if (user.role !== UserRole.admin) {
        res.status(403).json({ status: { code: 403, message: "FORBIDDEN" } })
        return
    }
    openStream(req, res, { clubs: new Set(), admin: true })
})

/**
 * POST /presence?client=<id>&topic=match:123 (sin topic: ya no ve nada). Sin cuerpo ni cabeceras
 * propias: es una petición «simple» y el navegador no manda preflight. Solo vale para conexiones de
 * un club (las de la web); el id es el del `ready` de esa conexión.
 */
app.post("/presence", (req, res) => {
    const client = typeof req.query.client === "string" ? req.query.client : ""
    const topic = typeof req.query.topic === "string" && req.query.topic ? req.query.topic : null
    res.sendStatus(hub.setTopic(client, topic) ? 204 : 400)
})

app.get("/health", (_req, res) => {
    res.json({
        status: { code: 200, message: "Ok" },
        response: { clients: hub.size, clubs: Object.fromEntries([...connections].map(([id, mq]) => [id, mq.connected])) },
    })
})

app.listen(PORT, () => console.log(`[Notifier] Escuchando en :${PORT} · clubes: ${CLUBS.map((c) => c.id).join(", ") || "ninguno"} · orígenes: ${ALLOWED_ORIGINS.join(", ") || "ninguno"}`))
