import { randomBytes } from "node:crypto"
import { MAX_PRESENCE_LABEL, PRESENCE_TOPIC_RE, type ILiveClient, type ILiveClubStats, type LiveEvent } from "@trueno-proclub-services/shared"
import type { Audience } from "./mapEvent.js"

/**
 * Reparto de eventos a los navegadores conectados (sin HTTP: tiene tests).
 *
 * - Cada cliente dice de qué clubes quiere enterarse; los de admin reciben también lo de admin, de
 *   todos los clubes.
 * - Cada evento lleva un id `<arranque>-<n>`. Se guardan los últimos (`bufferSize`, una hora como
 *   mucho): si un navegador se reconecta con `Last-Event-ID` del mismo arranque, recibe lo que se
 *   perdió mientras estaba desconectado. Tras reiniciar el notifier no hay nada que recuperar.
 * - **Quién está viendo** (`setTopic`): cada cliente puede decir qué está mirando (`match:<id>`,
 *   `player:<id>`, `totw`). Los que miran lo mismo reciben un `presence` con cuántos son; se agrupa
 *   (`schedule`) para no mandar uno por cada cliente que entra o sale. La web manda también cómo
 *   se llama lo que mira (`label`: «City 4-1 Rival», «AlbertoSG_97»), solo para el panel.
 * - **En directo ahora** (`stats`): cuántos hay en cada web y qué miran, para los admins.
 * - **Conexiones fantasma** (`touch`, `sweep`): si un móvil se duerme o cambia de red, Cloudflare puede
 *   dejar abierta la conexión con el notifier sin que se cierre nunca (y el contador solo subía). Las webs
 *   se despiden al cerrarse (`disconnect`), y las que conectan con `alive` dicen cada minuto que siguen ahí (`POST /alive`); las que llevan un rato sin
 *   decirlo se cortan. Las que no lo piden (webs viejas, otros clientes) no se cortan.
 *   Las pestañas en segundo plano (`setHidden`) siguen recibiendo todo, pero se cuentan aparte y no salen
 *   como mirando nada: es lo último que dice un móvil antes de cerrar o congelar la web.
 *   Los robots (`info.bot`) van aparte y no cuentan. `list`: cada conexión, con su cuenta, IP y
 *   navegador, solo cuando un admin lo pide; vive en memoria mientras dura la conexión.
 * - **De una cuenta** (`sendToUser`): las notificaciones de una cuenta solo a sus conexiones (las que
 *   llegaron con sesión), sin guardarlas: la web vuelve a pedir la lista al conectar.
 */

export type ClientInfo = Pick<ILiveClient, "account" | "ip" | "browser" | "os" | "bot">

export interface Client {
    /** clubes de los que quiere los eventos públicos (vacío: todos) */
    clubs: Set<string>
    admin: boolean
    /** la cuenta de la sesión con la que se conectó (null: sin sesión) */
    userId?: string | null
    /** id sin id: un evento que no se guarda (presence) y no mueve el Last-Event-ID del navegador */
    send: (id: string | null, event: LiveEvent) => void
    /** Dice cada poco que sigue ahí (`touch`): si deja de hacerlo, `sweep` la corta */
    alive?: boolean
    /** Quién es, para el panel (solo en memoria) */
    info?: ClientInfo
    /** Corta la conexión (la de una web que ya no dice que sigue ahí) */
    end?: () => void
}

interface Stored { seq: number; at: number; event: LiveEvent; audience: Audience }
interface Entry { client: Client; id: string; topic: string | null; label: string | null; hidden: boolean; seenAt: number; since: number; remove: () => void }

/** Lo que manda la web como nombre de lo que mira: texto corto y sin caracteres de control */
export const cleanLabel = (v: unknown): string | null => {
    if (typeof v !== "string") return null
    const s = v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_PRESENCE_LABEL)
    return s || null
}

export interface HubOptions {
    bufferSize?: number
    maxAgeMs?: number
    /** Cómo se agrupan los avisos de presencia (por defecto, medio segundo) */
    schedule?: (fn: () => void) => void
}

export class Hub {
    readonly boot = randomBytes(4).toString("hex")
    private seq = 0
    private readonly buffer: Stored[] = []
    private readonly clients = new Map<Client, Entry>()
    private readonly byId = new Map<string, Entry>()
    /** `club:topic` → quiénes lo están viendo */
    private readonly watching = new Map<string, Set<Entry>>()
    private readonly dirty = new Set<string>()
    private flushQueued = false
    private readonly bufferSize: number
    private readonly maxAgeMs: number
    private readonly schedule: (fn: () => void) => void

    constructor(opts: HubOptions = {}) {
        this.bufferSize = opts.bufferSize ?? 200
        this.maxAgeMs = opts.maxAgeMs ?? 3600_000
        this.schedule = opts.schedule ?? ((fn) => { setTimeout(fn, 500).unref?.() })
    }

    get size(): number { return this.clients.size }

    static wants(c: Client, event: LiveEvent, audience: Audience): boolean {
        if (audience === "admin") return c.admin
        // `*`: no es de ningún club (el directo de Twitch), va a todos
        return c.admin || event.club === "*" || c.clubs.size === 0 || c.clubs.has(event.club)
    }

    /** Engancha un cliente; devuelve su id (para `setTopic`) y cómo quitarlo */
    add(c: Client, lastEventId?: string | null, now = Date.now()): { id: string; complete: boolean; remove: () => void } {
        const entry: Entry = {
            client: c, id: randomBytes(12).toString("hex"), topic: null, label: null, hidden: false, seenAt: now, since: now,
            // Se puede llamar más de una vez (al cortarla `sweep` y luego al cerrarse)
            remove: () => {
                this.setEntryTopic(entry, null)
                this.clients.delete(c)
                this.byId.delete(entry.id)
            },
        }
        this.clients.set(c, entry)
        this.byId.set(entry.id, entry)
        const complete = this.replay(c, lastEventId)
        /** complete: se ha repuesto todo lo perdido (ver replay) */
        return { id: entry.id, complete, remove: entry.remove }
    }

    /** La web dice que sigue ahí. false: esa conexión ya no existe (la web debe reconectar) */
    touch(clientId: string, now = Date.now()): boolean {
        const entry = this.byId.get(clientId)
        if (!entry) return false
        entry.seenAt = now
        return true
    }

    /** La web pasa a segundo plano o vuelve: en segundo plano no cuenta como mirando lo que tenía */
    setHidden(clientId: string, hidden: boolean) {
        const entry = this.byId.get(clientId)
        if (!entry || entry.hidden === hidden) return
        if (hidden) this.leave(entry)
        entry.hidden = hidden
        if (!hidden) this.join(entry)
    }

    /** La web se despide (se cierra o abre otra conexión): fuera ya, sin esperar a que el proxy lo note */
    disconnect(clientId: string) {
        const entry = this.byId.get(clientId)
        if (!entry) return
        entry.remove()
        try { entry.client.end?.() } catch { /* ya estaba rota */ }
    }

    /**
     * Corta las conexiones con `alive` que llevan más de `maxIdleMs` sin decir que siguen ahí (las que
     * se han quedado colgadas en el proxy). Devuelve cuántas
     */
    sweep(maxIdleMs: number, now = Date.now()): number {
        let n = 0
        for (const entry of [...this.clients.values()]) {
            if (!entry.client.alive || now - entry.seenAt <= maxIdleMs) continue
            entry.remove()
            try { entry.client.end?.() } catch { /* ya estaba rota */ }
            n++
        }
        return n
    }

    /** Un evento nuevo: a los que lo quieren y al buffer. Devuelve a cuántos ha llegado */
    publish(event: LiveEvent, audience: Audience, now = Date.now()): number {
        const seq = ++this.seq
        this.buffer.push({ seq, at: now, event, audience })
        while (this.buffer.length > this.bufferSize) this.buffer.shift()
        let n = 0
        for (const c of this.clients.keys()) {
            if (!Hub.wants(c, event, audience)) continue
            try {
                c.send(`${this.boot}-${seq}`, event)
                n++
            } catch {
                // Conexión rota: la quita su propio cierre
            }
        }
        return n
    }

    /**
     * Qué está viendo un cliente (`null`: nada). Solo para los de un único club, que es el de su web.
     * Devuelve false si el cliente no existe o el tema no vale.
     */
    setTopic(clientId: string, topic: string | null, label?: unknown): boolean {
        const entry = this.byId.get(clientId)
        if (!entry || entry.client.admin || entry.client.clubs.size !== 1) return false
        entry.seenAt = Date.now()
        if (entry.client.info?.bot) return true // un robot no cuenta como alguien mirando
        if (topic !== null && !PRESENCE_TOPIC_RE.test(topic)) return false
        entry.label = topic ? cleanLabel(label) : null
        if (entry.topic === topic) return true
        this.setEntryTopic(entry, topic)
        return true
    }

    /**
     * Quién hay ahora mismo en cada web (los de un club: las webs de los clubes) y qué miran, de más
     * a menos gente. `admins`: paneles conectados.
     */
    stats(): { clubs: Record<string, ILiveClubStats>; admins: number } {
        const clubs: Record<string, ILiveClubStats> = {}
        let admins = 0
        for (const e of this.clients.values()) {
            if (e.client.admin) { admins++; continue }
            if (e.client.clubs.size !== 1) continue
            const club = [...e.client.clubs][0]
            const s = (clubs[club] ??= { clients: 0, background: 0, bots: 0, watching: [] })
            if (e.client.info?.bot) s.bots++
            else if (e.hidden) s.background++
            else s.clients++
        }
        for (const [key, set] of this.watching) {
            const i = key.indexOf(":")
            const club = key.slice(0, i)
            // El nombre, el que mande alguno de los que miran (todos dicen lo mismo)
            const label = [...set].find((e) => e.label)?.label ?? null
            ;(clubs[club] ??= { clients: 0, background: 0, bots: 0, watching: [] }).watching.push({ topic: key.slice(i + 1), label, count: set.size })
        }
        for (const c of Object.values(clubs)) c.watching.sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic))
        return { clubs, admins }
    }

    /** Cada conexión a las webs (las de un club), de la más nueva a la más vieja: solo para admins */
    list(): ILiveClient[] {
        return [...this.clients.values()]
            .filter((e) => !e.client.admin && e.client.clubs.size === 1)
            .sort((a, b) => b.since - a.since)
            .map((e) => ({
                // Recortado: el id entero sirve para hablar en nombre de esa conexión
                id: e.id.slice(0, 8),
                club: [...e.client.clubs][0]!,
                account: null, ip: null, browser: null, os: null, bot: false,
                ...e.client.info,
                hidden: e.hidden,
                topic: e.topic, label: e.label,
                since: new Date(e.since).toISOString(),
            }))
    }

    /**
     * A los que lo quieren ahora, sin guardarlo ni darle id: no se repite al reconectar (el estado
     * de ahora para los paneles, o un aviso puntual que no tiene sentido recibir tarde). `webOnly`:
     * sin los paneles ni los robots (el aviso puntual es para las webs, y así cuenta solo a quien lo ve)
     */
    sendNow(event: LiveEvent, audience: Audience, opts: { webOnly?: boolean } = {}): number {
        let n = 0
        for (const c of this.clients.keys()) {
            if (!Hub.wants(c, event, audience) || (opts.webOnly && (c.admin || c.info?.bot))) continue
            try { c.send(null, event); n++ } catch { /* la quita su cierre */ }
        }
        return n
    }

    /**
     * A las conexiones de esa cuenta (de ese club, o de todos con `club: "*"`), sin guardarlo. Devuelve
     * a cuántas ha llegado
     */
    sendToUser(userId: string, event: LiveEvent): number {
        let n = 0
        for (const c of this.clients.keys()) {
            if (!c.userId || c.userId !== userId) continue
            if (event.club !== "*" && c.clubs.size && !c.clubs.has(event.club)) continue
            try { c.send(null, event); n++ } catch { /* la quita su cierre */ }
        }
        return n
    }

    get hasAdmins(): boolean {
        for (const c of this.clients.keys()) if (c.admin) return true
        return false
    }

    /** Cuántos están viendo algo ahora mismo (para /health y los tests) */
    watchers(club: string, topic: string): number {
        return this.watching.get(`${club}:${topic}`)?.size ?? 0
    }

    private key(entry: Entry, topic: string): string {
        return `${[...entry.client.clubs][0]}:${topic}`
    }

    private setEntryTopic(entry: Entry, topic: string | null) {
        this.leave(entry)
        entry.topic = topic
        this.join(entry)
    }

    /** Entra en el grupo de los que miran lo suyo (si mira algo y está a la vista) */
    private join(entry: Entry) {
        if (!entry.topic || entry.hidden) return
        const key = this.key(entry, entry.topic)
        const set = this.watching.get(key) ?? new Set()
        set.add(entry)
        this.watching.set(key, set)
        this.markDirty(key)
    }

    /** Sale del grupo (sigue recordando qué miraba) */
    private leave(entry: Entry) {
        if (!entry.topic) return
        const key = this.key(entry, entry.topic)
        const set = this.watching.get(key)
        set?.delete(entry)
        if (set && !set.size) this.watching.delete(key)
        this.markDirty(key)
    }

    private markDirty(key: string) {
        this.dirty.add(key)
        if (this.flushQueued) return
        this.flushQueued = true
        this.schedule(() => this.flush())
    }

    /** Manda a cada grupo cuántos son ahora (a los que siguen en él) */
    private flush() {
        this.flushQueued = false
        const keys = [...this.dirty]
        this.dirty.clear()
        for (const key of keys) {
            const set = this.watching.get(key)
            if (!set?.size) continue
            const i = key.indexOf(":")
            const event: LiveEvent = { type: "presence", club: key.slice(0, i), topic: key.slice(i + 1), count: set.size }
            for (const entry of set) {
                try {
                    entry.client.send(null, event)
                } catch {
                    // Conexión rota: la quita su propio cierre
                }
            }
        }
    }

    /**
     * Lo que se perdió desde `lastEventId` (solo si es de este arranque y no tiene más de una hora).
     * Devuelve si se ha podido mandar todo: false si el id es de otro arranque (el notifier se ha
     * reiniciado), si el buffer ya no llega tan atrás o si hay algo demasiado viejo. Así el navegador sabe
     * que tiene un hueco y vuelve a pedir lo que enseña. Sin `lastEventId` (conexión nueva): true.
     */
    replay(c: Client, lastEventId?: string | null, now = Date.now()): boolean {
        if (!lastEventId) return true
        const m = /^([0-9a-f]+)-(\d+)$/.exec(lastEventId)
        if (!m || m[1] !== this.boot) return false
        const after = Number(m[2])
        let complete = !this.buffer.length || this.buffer[0]!.seq <= after + 1
        for (const s of this.buffer) {
            if (s.seq <= after) continue
            if (now - s.at > this.maxAgeMs) { complete = false; continue }
            if (!Hub.wants(c, s.event, s.audience)) continue
            c.send(`${this.boot}-${s.seq}`, s.event)
        }
        return complete
    }
}
