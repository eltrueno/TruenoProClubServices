import { MARKET_API_URL } from "../config/site"
import type { MarketKind, MarketListing, MarketSection } from "./market"

/**
 * Escribir en el mercado desde la web: la api del bot (ProclubsMarketBot) con la sesión de la cuenta
 * (la cookie de .casemuro.stream va con `credentials: "include"`; el bot la valida contra el auth).
 * Mismas reglas que en Discord: uno de cada tipo, editar renueva, etc. Hace falta tener el Discord
 * conectado a la cuenta y estar en el servidor.
 */

export interface MarketMe {
    discordId: string | null
    isAdmin: boolean
    /** está en el servidor de Discord (si no, no puede publicar) */
    inGuild: boolean
    discordInvite: string | null
    /** tus anuncios, con cuándo te preguntará el bot si sigues buscando */
    listings: (MarketListing & { askAt: string })[]
}

/** Lo que se manda al crear o editar (lo mismo que los formularios de Discord) */
export interface MarketInput {
    kind: MarketKind
    positions: string[]
    days: string[]
    eaId?: string
    experience?: string
    lookingFor?: string
    clubName?: string
    league?: MarketSection
    requirements?: string
}

/** Los mismos límites que en Discord */
export const MARKET_LIMITS = { eaId: 40, experience: 500, lookingFor: 500, clubName: 60, requirements: 600 } as const

export class MarketApiError extends Error {
    constructor(public code: string, message: string, public field: string | null = null, public status = 0) {
        super(message)
    }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    if (!MARKET_API_URL) throw new MarketApiError("NOT_CONFIGURED", "El mercado no está disponible.")
    let res: Response
    try {
        res = await fetch(`${MARKET_API_URL}${path}`, {
            ...init,
            credentials: "include",
            headers: init.body ? { "Content-Type": "application/json" } : undefined,
        })
    } catch {
        throw new MarketApiError("NETWORK", "No se ha podido conectar con el mercado.")
    }
    const body = (await res.json().catch(() => null)) as { status?: { message?: string }; response?: T; error?: { message?: string; field?: string | null } } | null
    if (!res.ok) throw new MarketApiError(body?.status?.message ?? `HTTP_${res.status}`, body?.error?.message ?? "Algo ha fallado, prueba otra vez.", body?.error?.field ?? null, res.status)
    return body?.response as T
}

const json = (method: string, data?: unknown): RequestInit => ({ method, body: data === undefined ? undefined : JSON.stringify(data) })

export const marketApi = {
    me: () => call<MarketMe>("/me"),
    create: (input: MarketInput) => call<MarketListing>("/listings", json("POST", input)),
    update: (id: string, input: MarketInput) => call<MarketListing>(`/listings/${encodeURIComponent(id)}`, json("PATCH", input)),
    renew: (id: string) => call<MarketListing>(`/listings/${encodeURIComponent(id)}/renew`, json("POST", {})),
    remove: (id: string) => call<{ id: string }>(`/listings/${encodeURIComponent(id)}`, { method: "DELETE" }),
    move: (id: string, section: MarketSection) => call<MarketListing>(`/listings/${encodeURIComponent(id)}/section`, json("POST", { section })),
}
