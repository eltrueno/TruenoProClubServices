/**
 * El mercado de fichajes de la comunidad (bot de Discord del repo ProclubsMarketBot). Aquí solo se
 * **lee** su api pública (`GET {PUBLIC_MARKET_API_URL}/listings`); los anuncios se publican y se
 * habla de ellos en Discord.
 *
 * El contrato se copia aquí a propósito (no se importa nada del bot): si el bot cambia, lo que no
 * conozca esta página simplemente no se pinta. Lo puro (filtros, textos) tiene tests.
 */

export type MarketKind = "player" | "team"
export type MarketSection = "competitive" | "casual"

/** Jugador verificado (su Discord está vinculado a una cuenta de la comunidad con jugador de EA) */
export interface MarketVerification {
    playerId: string
    clubs: { name: string; webUrl: string; games: number; rating: number | null }[]
}

export interface MarketListing {
    id: string
    kind: MarketKind
    /** id de Discord de quien lo publica (para «mis anuncios»; un bot antiguo no lo manda) */
    userId?: string
    section: MarketSection
    displayName: string
    avatarUrl: string
    positions: string[]
    days: string[]
    eaId?: string
    experience?: string
    lookingFor?: string
    clubName?: string
    league?: MarketSection
    requirements?: string
    createdAt: string
    renewedAt: string
    reputation: { up: number; down: number }
    interested: number
    /** jugador verificado: cuenta de la comunidad con jugador de EA */
    verified: MarketVerification | null
    /** su Discord está vinculado a una cuenta de la comunidad (con o sin jugador; un bot antiguo no lo manda) */
    linked?: boolean
    discordUrl: string | null
}

export interface MarketData {
    listings: MarketListing[]
    discordInvite: string | null
    updatedAt: string
}

/** «Sin preferencia» en posiciones o días: encaja con todo */
export const ANY = "Cualquiera"
export const POSITIONS = ["POR", "LI/CAI", "DFC", "LD/CAD", "MCD", "MC/MV", "MCO/CAM", "MI/EI", "MD/ED", "DC"] as const
export const DAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"] as const
export const DAY_SHORT: Record<string, string> = { Lunes: "L", Martes: "M", Miércoles: "X", Jueves: "J", Viernes: "V", Sábado: "S", Domingo: "D" }

export interface MarketFilter {
    kind: MarketKind
    /** alguna de estas posiciones (vacío: todas) */
    positions: string[]
    /** que pueda alguno de estos días (vacío: todos) */
    days: string[]
    section: "all" | MarketSection
    verifiedOnly: boolean
    /** solo los tuyos (los de tu Discord) */
    mine: boolean
    /** texto libre: nombre, EA ID, club o lo que pone el anuncio */
    q: string
    sort: MarketSort
}

/** Cómo se ordenan: lo último renovado, mejor valorados (👍 − 👎), más interesados o verificados primero */
export type MarketSort = "recent" | "rating" | "interest" | "verified"
/** El primero es el de por defecto: verificados primero (y, entre ellos, lo más reciente) */
export const MARKET_SORTS: { value: MarketSort; label: string }[] = [
    { value: "verified", label: "Verificados primero" },
    { value: "recent", label: "Más recientes" },
    { value: "rating", label: "Mejor valorados" },
    { value: "interest", label: "Más interesados" },
]
export const SECTION_LABEL: Record<MarketSection, string> = { competitive: "Competitivo", casual: "No competitivo" }

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()

/** ¿Comparten alguno? («Cualquiera» en el anuncio encaja con todo) */
const overlaps = (wanted: string[], have: string[]) => !wanted.length || have.includes(ANY) || have.some((v) => wanted.includes(v))

/** Verificado (2) › Discord vinculado (1) › nada (0) */
export const trust = (l: MarketListing) => (l.verified ? 2 : l.linked ? 1 : 0)
const recent = (a: MarketListing, b: MarketListing) => +new Date(b.renewedAt) - +new Date(a.renewedAt)
const SORTERS: Record<MarketSort, (a: MarketListing, b: MarketListing) => number> = {
    recent,
    rating: (a, b) => (b.reputation.up - b.reputation.down) - (a.reputation.up - a.reputation.down) || b.reputation.up - a.reputation.up || recent(a, b),
    interest: (a, b) => b.interested - a.interested || recent(a, b),
    verified: (a, b) => trust(b) - trust(a) || recent(a, b),
}

/**
 * Los anuncios que pasan el filtro, en el orden elegido. `myDiscordId`: el Discord de tu cuenta (para
 * «mis anuncios»; sin él, ese filtro no deja ninguno)
 */
export function filterListings(all: MarketListing[], f: MarketFilter, myDiscordId: string | null = null): MarketListing[] {
    const q = fold(f.q.trim())
    return all
        .filter((l) => !f.mine || (!!myDiscordId && l.userId === myDiscordId))
        .filter((l) => l.kind === f.kind)
        .filter((l) => f.section === "all" || l.section === f.section)
        .filter((l) => !f.verifiedOnly || !!l.verified)
        .filter((l) => overlaps(f.positions, l.positions))
        .filter((l) => overlaps(f.days, l.days))
        .filter((l) => !q || fold([l.displayName, l.eaId, l.clubName, l.experience, l.lookingFor, l.requirements].filter(Boolean).join(" ")).includes(q))
        .sort(SORTERS[f.sort] ?? recent)
}

/** El título de la tarjeta: el EA ID del jugador o el nombre del club */
export const listingTitle = (l: MarketListing) => (l.kind === "player" ? l.eaId : l.clubName) || l.displayName

/** «hoy», «ayer», «hace 3 días», «hace 2 semanas» */
export function ago(iso: string, now = Date.now()): string {
    const d = Math.floor((now - new Date(iso).getTime()) / 86_400_000)
    if (d < 1) return "hoy"
    if (d === 1) return "ayer"
    if (d < 14) return `hace ${d} días`
    return `hace ${Math.floor(d / 7)} semanas`
}

/** El club donde más ha jugado un verificado, con su línea: «Casemuro City · 85 PJ · 7,2» */
export function verifiedSummary(v: MarketVerification): { text: string; href: string | null } {
    const top = v.clubs[0]
    if (!top) return { text: "Jugador de la comunidad", href: null }
    const rating = top.rating !== null ? ` · ${top.rating.toFixed(1).replace(".", ",")}` : ""
    return { text: `${top.name} · ${top.games} PJ${rating}`, href: `${top.webUrl}/jugador?id=${encodeURIComponent(v.playerId)}` }
}

/** La línea de una posición, para darle color: portero, defensa, medio o delantero */
export type PositionLine = "gk" | "def" | "mid" | "att"
const LINES: Record<string, PositionLine> = {
    POR: "gk",
    "LI/CAI": "def", DFC: "def", "LD/CAD": "def",
    MCD: "mid", "MC/MV": "mid", "MCO/CAM": "mid", "MI/EI": "mid", "MD/ED": "mid",
    DC: "att",
}
export const positionLine = (p: string): PositionLine | null => LINES[p] ?? null
