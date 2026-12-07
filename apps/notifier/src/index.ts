import express, { type Request, type Response, type NextFunction } from "express"
import { MqConnection } from "@trueno-proclub-services/mq"
import { UserRole, type IAuthUser, type LiveEvent } from "@trueno-proclub-services/shared"
import dotenv from "dotenv"
import { parseClubs, parseList } from "./config.js"
import { Hub, type Client } from "./hub.js"
import { mapEvent, SUBSCRIBED_KEYS } from "./mapEvent.js"
import { parseBroadcast } from "./broadcast.js"
import { authSender, pushFor, PushQueue, type PushUrls } from "./push.js"
dotenv.config()

/**
 * Notifier: lo que pasa en cada club, en directo, a los navegadores (SSE). Escucha el RabbitMQ de
 * cada club (cola propia y temporal: no le quita nada al bot ni al worker) y reenvía:
 * - `GET /events?clubs=city,united`: lo público (partidos con sus momentos, TOTW, logros, el aviso
 *   de la web). Sin sesión.
 * - `GET /events/admin`: además lo del worker (trabajos del panel, sincronizaciones) de todos los
 *   clubes, y «En directo ahora» (`live.stats`). Con sesión de admin (la cookie de .casemuro.stream,
 *   validada contra el auth).
 * - `POST /presence`: qué está mirando cada navegador (para «N viendo» y el panel).
 * - `POST /broadcast`: aviso puntual desde el panel (solo admins).
 * - `GET /health`: clubes conectados y clientes.
 * Además, el push (push.ts): logros y cambios de cuenta al dueño, por el auth (con `AUTH_API_TOKEN`).
 * Un `ping` cada 25 s mantiene viva la conexión (Cloudflare corta a los 100 s sin datos) y
 * `Last-Event-ID` recupera lo perdido al reconectar (ver hub.ts).
 */

const PORT = Number(process.env.PORT) || 3500
const CLUBS = parseClubs(process.env.CLUBS, (part) => console.warn(`[Notifier] CLUBS: ignorado "${part}" (formato: id=amqp://usuario:contraseña@host:5672/vhost;id=...)`))
const ALLOWED_ORIGINS = parseList(process.env.ALLOWED_ORIGINS)
const AUTH_URL = (process.env.AUTH_URL || "https://auth.casemuro.stream").replace(/\/+$/, "")
const MAX_CLIENTS = Number(process.env.MAX_CLIENTS) || 2000
const HEARTBEAT_MS = 25_000
/** Cada cuánto se mira si ha cambiado «En directo ahora» (solo se manda si hay paneles y ha cambiado) */
const STATS_MS = 5_000
/** Push: token de API del auth (creado en el panel con nombre «notifier»); sin él no se manda ninguno */
const AUTH_API_TOKEN = process.env.AUTH_API_TOKEN || ""
const PUSH_URLS: PushUrls = {
    accounts: (process.env.ACCOUNTS_URL || "https://accounts.casemuro.stream").replace(/\/+$/, ""),
    clubWeb: (club) => (process.env.CLUB_WEB_URL || "https://{club}.casemuro.stream").replace("{club}", club).replace(/\/+$/, ""),
}
const push = AUTH_API_TOKEN ? new PushQueue(authSender(AUTH_URL, AUTH_API_TOKEN)) : null
/** Entre un aviso puntual y el siguiente, como poco */
const BROADCAST_GAP_MS = 5_000

const hub = new Hub()
const connections = new Map<string, MqConnection>()

// ── RabbitMQ de cada club ──
for (const club of CLUBS) {
    const mq = new MqConnection({ url: club.url, name: `notifier:${club.id}` })
    connections.set(club.id, mq)
    void mq.subscribe(SUBSCRIBED_KEYS, (key, content) => {
        const job = push ? pushFor(club.id, key, content, PUSH_URLS) : null
        if (job) push!.add(job)
        const mapped = mapEvent(club.id, key, content)
        if (!mapped) return
        const n = hub.publish(mapped.event, mapped.audience)
        console.info(`[Notifier] ${club.id} · ${mapped.event.type} → ${n} cliente(s)`)
    })
    void mq.start()
}
if (!CLUBS.length) console.warn("[Notifier] Sin clubes (CLUBS vacío): no hay nada que reenviar")
if (!push) console.warn("[Notifier] Sin AUTH_API_TOKEN: no se mandan notificaciones push")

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
        res.setHeader("Access-Control-Allow-Headers", "Last-Event-ID, Cache-Control, Content-Type")
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        res.sendStatus(204)
        return
    }
    next()
})

/** Abre el flujo SSE y lo engancha al reparto */
function openStream(req: Request, res: Response, client: Omit<Client, "send">, onOpen?: (send: Client["send"]) => void) {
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
    const { id: clientId, complete, remove } = hub.add({ ...client, send }, lastEventId)
    // clientId: para decir qué se está viendo (POST /presence); cambia en cada conexión.
    // missed: no se ha podido reponer todo lo perdido desde lastEventId: la web debe volver a cargar lo que enseña
    res.write(`event: ready\ndata: ${JSON.stringify({ clubs: client.clubs.size ? [...client.clubs] : CLUBS.map((c) => c.id), admin: client.admin, clientId, missed: !complete })}\n\n`)
    onOpen?.(send)
    // Latido: un evento `ping` sin id (no un comentario, que el navegador no enseña): así la web sabe que
    // la conexión sigue viva y, si deja de llegar, reconecta. Las webs antiguas lo ignoran
    const beat = setInterval(() => res.write("event: ping\ndata: {}\n\n"), HEARTBEAT_MS)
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

/** El admin de la sesión; si no lo es, contesta el error y devuelve null */
async function requireAdmin(req: Request, res: Response): Promise<IAuthUser | null> {
    let user: IAuthUser | null
    try {
        user = await sessionUser(req)
    } catch {
        res.status(502).json({ status: { code: 502, message: "AUTH_UNAVAILABLE" } })
        return null
    }
    if (!user) {
        res.status(401).json({ status: { code: 401, message: "UNAUTHORIZED" } })
        return null
    }
    if (user.role !== UserRole.admin) {
        res.status(403).json({ status: { code: 403, message: "FORBIDDEN" } })
        return null
    }
    return user
}

// ── En directo ahora (para los paneles) ──
const liveStats = (): LiveEvent => ({ type: "live.stats", club: "*", ...hub.stats(), at: new Date().toISOString() })
let lastStats = ""
setInterval(() => {
    if (!hub.hasAdmins) return
    const ev = liveStats()
    const key = JSON.stringify({ ...ev, at: "" })
    if (key === lastStats) return
    lastStats = key
    hub.sendNow(ev, "admin")
}, STATS_MS).unref()

/** GET /events/admin: todo, de todos los clubes, y «En directo ahora» (solo admins) */
app.get("/events/admin", async (req, res) => {
    if (!(await requireAdmin(req, res))) return
    // Al entrar, lo de ahora (sin esperar al siguiente cambio)
    openStream(req, res, { clubs: new Set(), admin: true }, (send) => send(null, liveStats()))
})

/** Al registro de acciones del panel (por el auth, con AUTH_API_TOKEN). Si falla, solo se avisa en el log */
function logBroadcast(userId: string, text: string, details: Record<string, string | number | null>) {
    if (!AUTH_API_TOKEN) return
    fetch(`${AUTH_URL}/api/v1/audit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${AUTH_API_TOKEN}` },
        body: JSON.stringify({ action: "notice.broadcast", actor: { userId }, targetName: text.slice(0, 120), details }),
        signal: AbortSignal.timeout(8000),
    })
        .then((r) => { if (!r.ok) console.warn(`[Notifier] registro del aviso: el auth respondió ${r.status}`) })
        .catch((err) => console.warn("[Notifier] registro del aviso:", err instanceof Error ? err.message : err))
}

/**
 * POST /broadcast { clubs?, text, url? }: aviso puntual a quien esté ahora en la web de esos clubes
 * (sin clubs, todos). Solo admins; uno cada BROADCAST_GAP_MS como mucho.
 */
let lastBroadcast = 0
app.post("/broadcast", express.json({ limit: "4kb" }), async (req, res) => {
    const user = await requireAdmin(req, res)
    if (!user) return
    const parsed = parseBroadcast(req.body, CLUBS.map((c) => c.id))
    if ("error" in parsed) {
        res.status(400).json({ status: { code: 400, message: parsed.error } })
        return
    }
    if (Date.now() - lastBroadcast < BROADCAST_GAP_MS) {
        res.status(429).json({ status: { code: 429, message: "TOO_SOON" } })
        return
    }
    lastBroadcast = Date.now()
    let reached = 0
    for (const club of parsed.clubs) reached += hub.sendNow({ type: "broadcast", club, text: parsed.text, url: parsed.url }, "public", { webOnly: true })
    console.info(`[Notifier] aviso de ${user.name ?? user.id} a ${parsed.clubs.join(", ")} → ${reached} cliente(s): ${parsed.text}`)
    logBroadcast(user.id, parsed.text, { clubs: parsed.clubs.join(", "), url: parsed.url ?? null, reached })
    res.json({ status: { code: 200, message: "Ok" }, response: { clubs: parsed.clubs, reached } })
})

/**
 * POST /presence?client=<id>&topic=match:123 (sin topic: ya no ve nada). Sin cuerpo ni cabeceras
 * propias: es una petición «simple» y el navegador no manda preflight. Solo vale para conexiones de
 * un club (las de la web); el id es el del `ready` de esa conexión.
 */
app.post("/presence", (req, res) => {
    const client = typeof req.query.client === "string" ? req.query.client : ""
    const topic = typeof req.query.topic === "string" && req.query.topic ? req.query.topic : null
    // label: cómo se llama lo que mira («City 4-1 Rival»), solo para «En directo ahora» del panel
    res.sendStatus(hub.setTopic(client, topic, req.query.label) ? 204 : 400)
})

app.get("/health", (_req, res) => {
    res.json({
        status: { code: 200, message: "Ok" },
        response: { clients: hub.size, clubs: Object.fromEntries([...connections].map(([id, mq]) => [id, mq.connected])) },
    })
})

app.listen(PORT, () => console.log(`[Notifier] Escuchando en :${PORT} · clubes: ${CLUBS.map((c) => c.id).join(", ") || "ninguno"} · orígenes: ${ALLOWED_ORIGINS.join(", ") || "ninguno"}`))
