import { timingSafeEqual } from "node:crypto"
import express, { type Request, type Response, type NextFunction } from "express"
import mongoose from "mongoose"
import { MqConnection } from "@trueno-proclub-services/mq"
import { EVENT_KEYS, NOTIFY_COMMUNITY, NOTIFY_PREFS_DEFAULTS, UserRole, type IAuthUser, type INotification, type IStreamInfo, type LiveEvent } from "@trueno-proclub-services/shared"
import dotenv from "dotenv"
import { parseClubs, parseList } from "./config.js"
import { Hub, type Client } from "./hub.js"
import { mapEvent, SUBSCRIBED_KEYS } from "./mapEvent.js"
import { parseBroadcast } from "./broadcast.js"
import { parseUserAgent } from "./clientInfo.js"
import { authSender, PushQueue } from "./push.js"
import { draftsFor, INBOX_KEYS, linkRequestDrafts, marketDraft, parseMarketRequest, type Draft, type PushUrls } from "./notifications.js"
import { authAdmins, authDiscordAccounts } from "./accounts.js"
import { authPrefs } from "./prefs.js"
import { authStream, claimStream, isFresh, streamDraft, streamPush, StreamWatch, STREAM_POLL_MS, touchStream } from "./stream.js"
import * as store from "./store.js"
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
 * - `POST /leave`: la web se despide (se cierra o abre otra conexión).
 * - `POST /alive`: la web sigue ahí, y si está en segundo plano (cada minuto); las que dejan de decirlo se cortan (ver hub.ts).
 * - `GET /clients`: las conexiones a las webs, con su cuenta, IP y navegador (solo admins; no se guarda).
 * - `POST /broadcast`: aviso puntual desde el panel (solo admins).
 * - `GET /notifications`, `POST /notifications/read`: las notificaciones de la cuenta (con sesión).
 * - `GET /notifications/history`: el historial entero, leídas o no (accounts › /notificaciones).
 * - `POST /inbox/market`: lo de tus anuncios del mercado, del bot del mercado (con `MARKET_INBOX_TOKEN`).
 * - `GET /stream`: el directo de Twitch de ahora (null: no hay). A las webs les llega solo (evento `stream`, ver stream.ts).
 * - `GET /health`: clubes conectados y clientes.
 *
 * **Notificaciones de cada cuenta** (notifications.ts): de los eventos de cada club (logros, tu
 * partido y tus rachas, las del equipo, el TOTW, tu cuenta), según lo que tenga encendido cada una
 * (prefs.ts, del auth): se guardan (store.ts, con `MONGO_URL`), se mandan en directo a sus pestañas y
 * por push (push.ts, por el auth con `AUTH_API_TOKEN`). Llegan por una cola durable compartida
 * (`notifier.inbox`): con varias réplicas, cada evento lo trata una sola. Lo que va a las pestañas de
 * una cuenta (y lo leído) se reparte a todas las réplicas por RabbitMQ (`notifier.user` / `notifier.read`).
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
/** Sin `POST /alive` en este tiempo, la conexión de una web se da por muerta y se corta (la web lo manda cada minuto) */
const ALIVE_TIMEOUT_MS = 210_000
/** Push: token de API del auth (creado en el panel con nombre «notifier»); sin él no se manda ninguno */
const AUTH_API_TOKEN = process.env.AUTH_API_TOKEN || ""
const PUSH_URLS: PushUrls = {
    accounts: (process.env.ACCOUNTS_URL || "https://accounts.casemuro.stream").replace(/\/+$/, ""),
    clubWeb: (club) => (process.env.CLUB_WEB_URL || "https://{club}.casemuro.stream").replace("{club}", club).replace(/\/+$/, ""),
}
const sendPush = authSender(AUTH_URL, AUTH_API_TOKEN)
const push = AUTH_API_TOKEN ? new PushQueue(sendPush) : null
const readPrefs = authPrefs(AUTH_URL, AUTH_API_TOKEN)
/** La base (la compartida cuelga de esta conexión): sin ella no se guardan notificaciones (el push sí sale) */
const MONGO_URL = process.env.MONGO_URL || ""
const inboxOn = !!MONGO_URL
/** El bot del mercado: con este token (Bearer) manda lo de los anuncios de cada uno (`POST /inbox/market`) */
const MARKET_INBOX_TOKEN = process.env.MARKET_INBOX_TOKEN || ""
const discordAccount = authDiscordAccounts(AUTH_URL, AUTH_API_TOKEN)
const readAdmins = authAdmins(AUTH_URL, AUTH_API_TOKEN)
/** Entre un aviso puntual y el siguiente, como poco */
const BROADCAST_GAP_MS = 5_000

const hub = new Hub()
const streamWatch = new StreamWatch()
const streamEvent = (): LiveEvent => ({ type: "stream", club: "*", stream: streamWatch.current })
const connections = new Map<string, MqConnection>()

// ── RabbitMQ de cada club ──
/** Lo de una cuenta, a sus pestañas abiertas (en esta réplica) */
function deliver(key: string, payload: unknown) {
    const p = payload as { userId?: string; club?: string; item?: INotification; replaces?: string | null; ids?: string[] | null; at?: string } | null
    if (!p?.userId) return
    if (key === EVENT_KEYS.notifierUser && p.item) hub.sendToUser(p.userId, { type: "notification", club: p.item.club, item: p.item, replaces: p.replaces ?? null })
    else if (key === EVENT_KEYS.notifierRead) hub.sendToUser(p.userId, { type: "notification.read", club: p.club ?? "*", ids: p.ids ?? null, at: p.at ?? new Date().toISOString() })
}

/**
 * A todas las réplicas (también esta): se publica en el RabbitMQ de un club (todas escuchan todos).
 * Si no hay ninguno conectado, al menos a las pestañas de esta réplica
 */
async function fanOut(club: string | null, key: string, payload: unknown) {
    const order = [...connections].sort(([a], [b]) => Number(b === club) - Number(a === club))
    for (const [, mq] of order) if (mq.connected && (await mq.publish(key, payload))) return
    deliver(key, payload)
}

/** Un evento para las cuentas (cola durable): se guarda, se manda a sus pestañas y por push */
async function handleInbox(club: string, key: string, content: unknown) {
    const drafts = key === EVENT_KEYS.linkRequest
        ? linkRequestDrafts(await readAdmins(), content, PUSH_URLS)
        : draftsFor(club, key, content, PUSH_URLS)
    await sendDrafts(club, key, drafts)
}

/** A cada cuenta, según lo que tenga encendido: se guarda (y a sus pestañas) y por push */
async function sendDrafts(from: string, label: string, drafts: Draft[]) {
    if (!drafts.length) return
    const prefs = await readPrefs(drafts.map((d) => d.userId))
    let saved = 0, pushed = 0
    for (const d of drafts) {
        const club = d.community ? NOTIFY_COMMUNITY : from
        const p = prefs.get(d.userId) ?? NOTIFY_PREFS_DEFAULTS
        const kind = d.notification.kind
        if (inboxOn && p.web[kind]) {
            try {
                const { item, replaces } = await store.save(club, d)
                await fanOut(club, EVENT_KEYS.notifierUser, { userId: d.userId, item, replaces })
                saved++
            } catch (err) {
                console.error(`[Notifier] no se ha podido guardar una notificación (${kind}):`, err instanceof Error ? err.message : err)
            }
        }
        if (push && d.push && p.push[kind]) {
            push.add({ userId: d.userId, kind, ...d.push })
            pushed++
        }
    }
    console.info(`[Notifier] ${from} · ${label} → ${saved} guardada(s), ${pushed} push`)
}

for (const club of CLUBS) {
    const mq = new MqConnection({ url: club.url, name: `notifier:${club.id}` })
    connections.set(club.id, mq)
    // Lo que pasa, a las webs (cola temporal de esta réplica) y lo de cada cuenta de todas las réplicas
    void mq.subscribe([...SUBSCRIBED_KEYS, EVENT_KEYS.notifierUser, EVENT_KEYS.notifierRead], (key, content) => {
        if (key === EVENT_KEYS.notifierUser || key === EVENT_KEYS.notifierRead) return deliver(key, content)
        const mapped = mapEvent(club.id, key, content)
        if (!mapped) return
        const n = hub.publish(mapped.event, mapped.audience)
        console.info(`[Notifier] ${club.id} · ${mapped.event.type} → ${n} cliente(s)`)
    })
    // Lo de las cuentas: cola durable compartida por las réplicas (cada evento, una sola vez)
    if (inboxOn || push) void mq.consumeKeys("notifier.inbox", INBOX_KEYS, (key, content) => handleInbox(club.id, key, content))
    void mq.start()
}
if (!CLUBS.length) console.warn("[Notifier] Sin clubes (CLUBS vacío): no hay nada que reenviar")
if (!push) console.warn("[Notifier] Sin AUTH_API_TOKEN: no se mandan notificaciones push (ni se saben las preferencias)")
if (inboxOn) {
    mongoose.connect(MONGO_URL)
        .then(() => console.info("[Notifier] MongoDB conectado: notificaciones de las cuentas activadas"))
        .catch((err) => console.error("[Notifier] MongoDB:", err instanceof Error ? err.message : err))
} else console.warn("[Notifier] Sin MONGO_URL: no se guardan las notificaciones de las cuentas (la campana)")

// ── El directo de Twitch ──
const twitch = authStream(AUTH_URL, AUTH_API_TOKEN)
const PUSH_CHUNK = 200

/** Acaba de empezar un directo: a quien lo haya pedido, en la campana y por push */
async function announceStream(s: IStreamInfo) {
    const { web, push: pushTo } = await twitch.audience()
    if (inboxOn) {
        for (const userId of web) {
            try {
                const { item, replaces } = await store.save(NOTIFY_COMMUNITY, streamDraft(userId, s))
                await fanOut(null, EVENT_KEYS.notifierUser, { userId, item, replaces })
            } catch (err) {
                console.error("[Notifier] no se ha podido guardar el aviso del directo:", err instanceof Error ? err.message : err)
            }
        }
    }
    for (let i = 0; i < pushTo.length; i += PUSH_CHUNK) {
        await sendPush({ userIds: pushTo.slice(i, i + PUSH_CHUNK), ...streamPush(s) })
            .catch((err) => console.warn("[Notifier] push (stream) no enviado:", err instanceof Error ? err.message : err))
    }
    console.info(`[Notifier] directo «${s.title}» → ${web.length} en la campana, ${pushTo.length} por push`)
}

let streamError = ""
/** Los que ya se han mirado para avisar en este arranque (uno que falla no se reintenta: llegaría tarde) */
let announcedId = ""
async function pollStream() {
    let next: IStreamInfo | null | undefined
    try {
        next = await twitch.current()
        streamError = ""
    } catch (err) {
        // Solo la primera vez de cada error: si Twitch se cae, no llenar el log cada minuto
        const message = err instanceof Error ? err.message : String(err)
        if (message !== streamError) console.warn("[Notifier] directo de Twitch:", message)
        streamError = message
    }
    const before = streamWatch.current?.id ?? null
    if (streamWatch.update(next)) hub.sendNow(streamEvent(), "public")
    const s = streamWatch.current
    if ((s?.id ?? null) !== before) console.info(s ? `[Notifier] en directo: «${s.title}»` : "[Notifier] el directo ha acabado")
    if (!s || !next) return
    try {
        // Sin base no se sabe si ya se avisó: solo se evita repetirlo en este arranque
        const claim = s.id !== announcedId && isFresh(s) && (!inboxOn || (await claimStream(s.id)))
        announcedId = s.id
        if (inboxOn) await touchStream()
        if (claim) await announceStream(s)
    } catch (err) {
        console.error("[Notifier] aviso del directo:", err instanceof Error ? err.message : err)
    }
}
if (AUTH_API_TOKEN) {
    const loop = () => void pollStream().finally(() => setTimeout(loop, STREAM_POLL_MS).unref())
    loop()
} else console.warn("[Notifier] Sin AUTH_API_TOKEN: no se sabe si hay directo en Twitch")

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
    // end: la corta `sweep` si la web deja de decir que sigue ahí (destroy: la conexión puede estar colgada)
    const end = () => { res.end(); res.destroy() }
    const { id: clientId, complete, remove } = hub.add({ ...client, send, end }, lastEventId)
    // clientId: para decir qué se está viendo (POST /presence); cambia en cada conexión.
    // missed: no se ha podido reponer todo lo perdido desde lastEventId: la web debe volver a cargar lo que enseña
    // user: llegan las notificaciones de la cuenta (conexión con sesión)
    // alive: esta conexión se corta si la web no dice cada minuto que sigue ahí (POST /alive)
    res.write(`event: ready\ndata: ${JSON.stringify({ clubs: client.clubs.size ? [...client.clubs] : CLUBS.map((c) => c.id), admin: client.admin, clientId, missed: !complete, user: !!client.userId, alive: !!client.alive })}\n\n`)
    // El directo de Twitch de ahora: a cada conexión, porque no se guarda con los demás eventos
    if (streamWatch.known) send(null, streamEvent())
    onOpen?.(send)
    // Latido: un evento `ping` sin id (no un comentario, que el navegador no enseña): así la web sabe que
    // la conexión sigue viva y, si deja de llegar, reconecta. Las webs antiguas lo ignoran
    const beat = setInterval(() => res.write("event: ping\ndata: {}\n\n"), HEARTBEAT_MS)
    req.on("close", () => {
        clearInterval(beat)
        remove()
    })
}

/** La IP de quien conecta: todo entra por Cloudflare, que la pone en esta cabecera */
const clientIp = (req: Request): string | null => {
    const cf = req.headers["cf-connecting-ip"]
    return (typeof cf === "string" && cf) || req.socket.remoteAddress || null
}

/** Trae la cookie de sesión del auth (sin ella no se le pregunta) */
const hasSession = (req: Request) => /session_token=/.test(req.headers.cookie ?? "")

/**
 * GET /events?clubs=city,united: lo público de esos clubes (sin `clubs`, de todos). Con sesión
 * (la cookie), además las notificaciones de la cuenta
 */
app.get("/events", async (req, res) => {
    const known = new Set(CLUBS.map((c) => c.id))
    const asked = typeof req.query.clubs === "string" ? parseList(req.query.clubs.toLowerCase()).filter((c) => known.has(c)) : []
    const user = hasSession(req) ? await sessionUser(req).catch(() => null) : null
    const info = { account: user ? { id: user.id, name: user.name } : null, ip: clientIp(req), ...parseUserAgent(req.headers["user-agent"]) }
    // alive=1: la web dirá cada minuto que sigue ahí (POST /alive); si deja de hacerlo, se corta
    openStream(req, res, { clubs: new Set(asked), admin: false, userId: inboxOn ? user?.id ?? null : null, alive: req.query.alive === "1", info })
})

/** La sesión del navegador (cookie), validada contra el auth como hace el api */
async function sessionUser(req: Request): Promise<IAuthUser | null> {
    const r = await fetch(`${AUTH_URL}/api/auth/get-session`, { headers: { cookie: req.headers.cookie ?? "" }, signal: AbortSignal.timeout(8000) })
    if (!r.ok) return null
    return ((await r.json()) as { user?: IAuthUser } | null)?.user ?? null
}

/** La cuenta de la sesión; sin sesión, contesta el error y devuelve null */
async function requireUser(req: Request, res: Response): Promise<IAuthUser | null> {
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
    return user
}

/** El admin de la sesión; si no lo es, contesta el error y devuelve null */
async function requireAdmin(req: Request, res: Response): Promise<IAuthUser | null> {
    const user = await requireUser(req, res)
    if (!user) return null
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

/** GET /clients: las conexiones a las webs, una a una (solo admins). Solo cuando se pide; no se guarda ni se registra */
app.get("/clients", async (req, res) => {
    if (!(await requireAdmin(req, res))) return
    res.setHeader("Cache-Control", "no-store")
    res.json({ status: { code: 200, message: "Ok" }, response: hub.list() })
})

/** GET /events/admin: todo, de todos los clubes, y «En directo ahora» (solo admins) */
app.get("/events/admin", async (req, res) => {
    const user = await requireAdmin(req, res)
    if (!user) return
    // Al entrar, lo de ahora (sin esperar al siguiente cambio)
    openStream(req, res, { clubs: new Set(), admin: true, userId: inboxOn ? user.id : null }, (send) => send(null, liveStats()))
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

/** POST /leave?client=<id>: la web se cierra o abre otra conexión (sendBeacon). Cloudflare puede tardar en cerrar la vieja */
app.post("/leave", (req, res) => {
    if (typeof req.query.client === "string") hub.disconnect(req.query.client)
    res.sendStatus(204)
})

/**
 * POST /alive?client=<id>&hidden=1: la web sigue ahí (cada minuto, y al pasar a segundo plano o volver:
 * `hidden`; petición simple). 404: esa conexión ya no
 * existe (se ha cortado o el notifier se ha reiniciado) y la web reconecta
 */
app.post("/alive", (req, res) => {
    const client = typeof req.query.client === "string" ? req.query.client : ""
    const known = hub.touch(client)
    if (known) hub.setHidden(client, req.query.hidden === "1")
    res.sendStatus(known ? 204 : 404)
})

// Las conexiones de webs que ya no dicen que siguen ahí (colgadas en el proxy): fuera
setInterval(() => {
    const n = hub.sweep(ALIVE_TIMEOUT_MS)
    if (n) console.info(`[Notifier] ${n} conexión(es) sin señal cortada(s)`)
}, 30_000).unref()

// ── Notificaciones de la cuenta (con sesión) ──
const clubParam = (v: unknown): string | null => {
    const c = typeof v === "string" ? v.toLowerCase() : ""
    return CLUBS.some((x) => x.id === c) ? c : null
}
const inboxDisabled = (res: Response) => res.status(503).json({ status: { code: 503, message: "INBOX_DISABLED" } })

/** GET /notifications?club=city&before=<ISO>: las de la cuenta (de ese club o de todos), de 30 en 30 */
app.get("/notifications", async (req, res) => {
    if (!inboxOn) return inboxDisabled(res)
    const user = await requireUser(req, res)
    if (!user) return
    const before = typeof req.query.before === "string" ? new Date(req.query.before) : null
    try {
        const response = await store.list(user.id, { club: clubParam(req.query.club), before: before && !isNaN(before.getTime()) ? before : null })
        res.json({ status: { code: 200, message: "Ok" }, response })
    } catch (err) {
        console.error("[Notifier] lista de notificaciones:", err)
        res.status(500).json({ status: { code: 500, message: "INTERNAL" } })
    }
})

/**
 * GET /notifications/history?of=<club>|market|account&unread=1&cursor=: todas las de la cuenta, leídas o
 * no, de 30 en 30 (`next`: el cursor de las siguientes)
 */
app.get("/notifications/history", async (req, res) => {
    if (!inboxOn) return inboxDisabled(res)
    const user = await requireUser(req, res)
    if (!user) return
    const of = req.query.of === "market" || req.query.of === "account" ? req.query.of : clubParam(req.query.of)
    // Un filtro o un cursor que no vale es un error: sin él, saldría otra cosa como si nada
    const cursor = store.parseCursor(req.query.cursor)
    if ((req.query.of && !of) || (req.query.cursor && !cursor)) return res.status(400).json({ status: { code: 400, message: "BAD_REQUEST" } })
    try {
        const response = await store.history(user.id, { of, unreadOnly: req.query.unread === "1", cursor })
        res.json({ status: { code: 200, message: "Ok" }, response })
    } catch (err) {
        console.error("[Notifier] historial de notificaciones:", err)
        res.status(500).json({ status: { code: 500, message: "INTERNAL" } })
    }
})

/**
 * POST /notifications/read { ids } | { all: true, club? }: las marca como leídas, también en las
 * demás pestañas y dispositivos de la cuenta (en directo). Devuelve las que quedan sin leer
 */
app.post("/notifications/read", express.json({ limit: "8kb" }), async (req, res) => {
    if (!inboxOn) return inboxDisabled(res)
    const user = await requireUser(req, res)
    if (!user) return
    const body = (req.body ?? {}) as { ids?: unknown; all?: unknown; club?: unknown }
    const club = clubParam(body.club)
    const ids = body.all === true ? null : store.parseIds(body.ids)
    if (body.all !== true && !ids) return res.status(400).json({ status: { code: 400, message: "BAD_REQUEST" } })
    try {
        const unread = await store.markRead(user.id, ids ? { ids } : { club })
        await fanOut(club, EVENT_KEYS.notifierRead, { userId: user.id, club: ids ? "*" : club ?? "*", ids, at: new Date().toISOString() })
        res.json({ status: { code: 200, message: "Ok" }, response: { unread } })
    } catch (err) {
        console.error("[Notifier] marcar como leídas:", err)
        res.status(500).json({ status: { code: 500, message: "INTERNAL" } })
    }
})

// ── El mercado de fichajes (del bot del mercado) ──
const bearerOk = (req: Request, token: string) => {
    const got = Buffer.from((req.headers.authorization ?? "").replace(/^Bearer\s+/i, ""))
    const want = Buffer.from(token)
    return !!token && got.length === want.length && timingSafeEqual(got, want)
}

/**
 * POST /inbox/market { discordId, event, listingId, listingKind, title, who?, section?, url? }: algo de
 * los anuncios de alguien (le han escrito, encaja uno, caduca, lo ha movido o borrado un admin). Si su
 * Discord está vinculado a una cuenta, le llega como el resto (campana de todos los clubes y push).
 * 202 aunque no tenga cuenta (no es un error del bot)
 */
app.post("/inbox/market", express.json({ limit: "4kb" }), async (req, res) => {
    if (!MARKET_INBOX_TOKEN) return res.status(503).json({ status: { code: 503, message: "MARKET_DISABLED" } })
    if (!bearerOk(req, MARKET_INBOX_TOKEN)) return res.status(401).json({ status: { code: 401, message: "UNAUTHORIZED" } })
    const r = parseMarketRequest(req.body)
    if (!r) return res.status(400).json({ status: { code: 400, message: "BAD_REQUEST" } })
    const userId = await discordAccount(r.discordId)
    if (userId) await sendDrafts(NOTIFY_COMMUNITY, `market.${r.event}`, [marketDraft(userId, r, PUSH_URLS)])
    res.status(202).json({ status: { code: 202, message: "Accepted" }, response: { delivered: !!userId } })
})
if (!MARKET_INBOX_TOKEN) console.warn("[Notifier] Sin MARKET_INBOX_TOKEN: no llegan las notificaciones del mercado")

/** GET /stream: el directo de Twitch de ahora (`null`: no hay, o no se sabe todavía) */
app.get("/stream", (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=30")
    res.json({ status: { code: 200, message: "Ok" }, response: streamWatch.current })
})

app.get("/health", (_req, res) => {
    res.json({
        status: { code: 200, message: "Ok" },
        response: {
            clients: hub.size,
            clubs: Object.fromEntries([...connections].map(([id, mq]) => [id, mq.connected])),
            inbox: inboxOn ? mongoose.connection.readyState === 1 : null,
        },
    })
})

app.listen(PORT, () => console.log(`[Notifier] Escuchando en :${PORT} · clubes: ${CLUBS.map((c) => c.id).join(", ") || "ninguno"} · orígenes: ${ALLOWED_ORIGINS.join(", ") || "ninguno"}`))
