import { MAX_BROADCAST_LENGTH } from "@trueno-proclub-services/shared"

/**
 * Aviso puntual del panel admin (POST /broadcast): sale una vez como aviso emergente en la web de
 * los clubes elegidos. Aquí solo se valida lo que manda el panel (puro: tiene tests).
 */
export interface Broadcast { clubs: string[]; text: string; url: string | null }

/**
 * `{ clubs, text, url }` → aviso válido, o el porqué no:
 * - `clubs`: de los que conoce el notifier; vacío o sin mandar, todos;
 * - `text`: sin saltos de línea, recortado a MAX_BROADCAST_LENGTH; obligatorio;
 * - `url`: opcional; solo `https://`.
 */
export function parseBroadcast(body: unknown, known: string[]): Broadcast | { error: string } {
    const b = body && typeof body === "object" ? (body as Record<string, unknown>) : {}
    const text = typeof b.text === "string" ? b.text.replace(/\s+/g, " ").trim().slice(0, MAX_BROADCAST_LENGTH) : ""
    if (!text) return { error: "EMPTY_TEXT" }
    let url: string | null = null
    if (typeof b.url === "string" && b.url.trim()) {
        try {
            const u = new URL(b.url.trim())
            if (u.protocol !== "https:") return { error: "BAD_URL" }
            url = u.toString()
        } catch {
            return { error: "BAD_URL" }
        }
    }
    const asked = Array.isArray(b.clubs) ? b.clubs.filter((c): c is string => typeof c === "string").map((c) => c.toLowerCase()) : []
    const clubs = asked.length ? known.filter((c) => asked.includes(c)) : [...known]
    if (!clubs.length) return { error: "UNKNOWN_CLUB" }
    return { clubs, text, url }
}
