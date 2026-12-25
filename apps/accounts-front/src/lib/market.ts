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

/**
 * Cómo se ordenan: lo último actualizado (`recent`: publicado, editado o renovado), lo último publicado
 * (`created`), mejor valorados (👍 − 👎), más interesados o verificados primero
 */
export type MarketSort = "recent" | "created" | "rating" | "interest" | "verified"
/** El primero es el de por defecto: verificados primero (y, entre ellos, lo más reciente) */
export const MARKET_SORTS: { value: MarketSort; label: string }[] = [
    { value: "verified", label: "Verificados primero" },
    { value: "recent", label: "Últimos actualizados" },
    { value: "created", label: "Últimos publicados" },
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
    created: (a, b) => +new Date(b.createdAt) - +new Date(a.createdAt) || recent(a, b),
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

/** «hace un momento», «hace 20 min», «hace 5 h», «ayer», «hace 3 días», «hace 2 semanas» */
export function ago(iso: string, now = Date.now()): string {
    const min = Math.floor((now - new Date(iso).getTime()) / 60_000)
    if (min < 1) return "hace un momento"
    if (min < 60) return `hace ${min} min`
    if (min < 1440) return `hace ${Math.floor(min / 60)} h`
    const d = Math.floor(min / 1440)
    if (d === 1) return "ayer"
    if (d < 14) return `hace ${d} días`
    return `hace ${Math.floor(d / 7)} semanas`
}

/** ¿Se ha editado o renovado después de publicarlo? (al publicar, las dos fechas son casi la misma; como en la tarjeta de Discord) */
export const wasUpdated = (l: Pick<MarketListing, "createdAt" | "renewedAt">) => +new Date(l.renewedAt) - +new Date(l.createdAt) > 60_000

/** Publicado hace menos de dos días */
const NEW_MS = 48 * 3_600_000
export const isNew = (l: Pick<MarketListing, "createdAt">, now = Date.now()) => now - +new Date(l.createdAt) < NEW_MS

/** Los días, en corto: «Cualquier día», «Lunes a viernes», «Fines de semana», «Lun, Mié y Vie» */
export function daysLabel(days: string[]): string {
    const on = DAYS.map((d) => days.includes(d))
    const picked = DAYS.filter((_, i) => on[i])
    if (days.includes(ANY) || !picked.length || picked.length === DAYS.length) return "Cualquier día"
    if (picked.length === 1) return picked[0]!
    const first = on.indexOf(true), last = on.lastIndexOf(true)
    if (first === 5 && last === 6) return "Fines de semana"
    if (picked.length >= 3 && last - first + 1 === picked.length) return `${DAYS[first]} a ${DAYS[last]!.toLowerCase()}`
    const short = picked.map((d) => d.slice(0, 3))
    return `${short.slice(0, -1).join(", ")} y ${short[short.length - 1]}`
}

/** Los filtros en la URL de /mercado (y el anuncio abierto, `anuncio`), sin lo que está por defecto */
export function marketQuery(f: MarketFilter, listingId: string | null = null): string {
    const q = new URLSearchParams()
    if (f.kind === "team") q.set("tipo", "equipos")
    if (f.positions.length) q.set("pos", f.positions.join(","))
    if (f.days.length) q.set("dias", f.days.join(","))
    if (f.section !== "all") q.set("liga", f.section === "competitive" ? "competi" : "nocompeti")
    if (f.verifiedOnly) q.set("verificados", "1")
    if (f.mine) q.set("mios", "1")
    if (f.sort !== MARKET_SORTS[0]!.value) q.set("orden", f.sort)
    if (f.q.trim()) q.set("q", f.q.trim())
    if (listingId) q.set("anuncio", listingId)
    const s = q.toString()
    return s ? `?${s}` : ""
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

/** Los colores del juego: portero naranja, defensa amarillo, medio verde y delantero azul */
export const LINE_DOT: Record<PositionLine, string> = {
    gk: "bg-orange-500", def: "bg-yellow-400", mid: "bg-green-500", att: "bg-blue-500",
}
export const LINE_CHIP: Record<PositionLine, string> = {
    gk: "bg-orange-500/20 text-orange-800 dark:text-orange-400",
    def: "bg-yellow-400/25 text-yellow-800 dark:bg-yellow-400/15 dark:text-yellow-300",
    mid: "bg-green-500/20 text-green-800 dark:text-green-400",
    att: "bg-blue-500/20 text-blue-800 dark:text-blue-300",
}
