import { randomBytes } from "node:crypto"
import { PRESENCE_TOPIC_RE, type LiveEvent } from "@trueno-proclub-services/shared"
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
 *   (`schedule`) para no mandar uno por cada cliente que entra o sale.
 */

export interface Client {
    /** clubes de los que quiere los eventos públicos (vacío: todos) */
    clubs: Set<string>
    admin: boolean
    /** id sin id: un evento que no se guarda (presence) y no mueve el Last-Event-ID del navegador */
    send: (id: string | null, event: LiveEvent) => void
}

interface Stored { seq: number; at: number; event: LiveEvent; audience: Audience }
interface Entry { client: Client; id: string; topic: string | null }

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
        return c.admin || c.clubs.size === 0 || c.clubs.has(event.club)
    }

    /** Engancha un cliente; devuelve su id (para `setTopic`) y cómo quitarlo */
    add(c: Client, lastEventId?: string | null): { id: string; remove: () => void } {
        const entry: Entry = { client: c, id: randomBytes(12).toString("hex"), topic: null }
        this.clients.set(c, entry)
        this.byId.set(entry.id, entry)
        this.replay(c, lastEventId)
        return {
            id: entry.id,
            remove: () => {
                this.leave(entry)
                this.clients.delete(c)
                this.byId.delete(entry.id)
            },
        }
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
    setTopic(clientId: string, topic: string | null): boolean {
        const entry = this.byId.get(clientId)
        if (!entry || entry.client.admin || entry.client.clubs.size !== 1) return false
        if (topic !== null && !PRESENCE_TOPIC_RE.test(topic)) return false
        if (entry.topic === topic) return true
        this.leave(entry)
        entry.topic = topic
        if (topic) {
            const key = this.key(entry, topic)
            const set = this.watching.get(key) ?? new Set()
            set.add(entry)
            this.watching.set(key, set)
            this.markDirty(key)
        }
        return true
    }

    /** Cuántos están viendo algo ahora mismo (para /health y los tests) */
    watchers(club: string, topic: string): number {
        return this.watching.get(`${club}:${topic}`)?.size ?? 0
    }

    private key(entry: Entry, topic: string): string {
        return `${[...entry.client.clubs][0]}:${topic}`
    }

    private leave(entry: Entry) {
        if (!entry.topic) return
        const key = this.key(entry, entry.topic)
        const set = this.watching.get(key)
        set?.delete(entry)
        if (set && !set.size) this.watching.delete(key)
        entry.topic = null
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

    /** Lo que se perdió desde `lastEventId` (solo si es de este arranque y no tiene más de una hora) */
    private replay(c: Client, lastEventId?: string | null, now = Date.now()) {
        const m = /^([0-9a-f]+)-(\d+)$/.exec(lastEventId ?? "")
        if (!m || m[1] !== this.boot) return
        const after = Number(m[2])
        for (const s of this.buffer) {
            if (s.seq <= after || now - s.at > this.maxAgeMs || !Hub.wants(c, s.event, s.audience)) continue
            c.send(`${this.boot}-${s.seq}`, s.event)
        }
    }
}
