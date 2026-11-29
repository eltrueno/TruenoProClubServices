import { randomBytes } from "node:crypto"
import type { LiveEvent } from "@trueno-proclub-services/shared"
import type { Audience } from "./mapEvent.js"

/**
 * Reparto de eventos a los navegadores conectados (sin HTTP: tiene tests).
 *
 * - Cada cliente dice de qué clubes quiere enterarse; los de admin reciben también lo de admin, de
 *   todos los clubes.
 * - Cada evento lleva un id `<arranque>-<n>`. Se guardan los últimos (`bufferSize`, una hora como
 *   mucho): si un navegador se reconecta con `Last-Event-ID` del mismo arranque, recibe lo que se
 *   perdió mientras estaba desconectado. Tras reiniciar el notifier no hay nada que recuperar.
 */

export interface Client {
    /** clubes de los que quiere los eventos públicos (vacío: todos) */
    clubs: Set<string>
    admin: boolean
    send: (id: string, event: LiveEvent) => void
}

interface Stored { seq: number; at: number; event: LiveEvent; audience: Audience }

export class Hub {
    readonly boot = randomBytes(4).toString("hex")
    private seq = 0
    private readonly buffer: Stored[] = []
    private readonly clients = new Set<Client>()

    constructor(private readonly bufferSize = 200, private readonly maxAgeMs = 3600_000) { }

    get size(): number { return this.clients.size }

    static wants(c: Client, event: LiveEvent, audience: Audience): boolean {
        if (audience === "admin") return c.admin
        return c.admin || c.clubs.size === 0 || c.clubs.has(event.club)
    }

    add(c: Client, lastEventId?: string | null): () => void {
        this.clients.add(c)
        this.replay(c, lastEventId)
        return () => { this.clients.delete(c) }
    }

    /** Un evento nuevo: a los que lo quieren y al buffer. Devuelve a cuántos ha llegado */
    publish(event: LiveEvent, audience: Audience, now = Date.now()): number {
        const seq = ++this.seq
        this.buffer.push({ seq, at: now, event, audience })
        while (this.buffer.length > this.bufferSize) this.buffer.shift()
        let n = 0
        for (const c of this.clients) {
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
