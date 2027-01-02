import type { IClub, IClubMember, IMatch, IMatchClub, IPlayerStats, ITotm, ITotmOverview } from "@trueno-proclub-services/shared"
import { CLUB } from "@/config/club"

/**
 * Datos de la api leídos al compilar, solo para el HTML estático (en el frontmatter de las páginas).
 *
 * Las partes con datos se pintan en el navegador (client:only), así que el HTML llegaba casi vacío
 * a los buscadores que no ejecutan JS. Con esto, cada una lleva al lado un resumen con los datos
 * reales del momento del build dentro de <noscript>: solo lo ve quien no ejecuta JS (esos
 * buscadores); con JS el navegador no lo pinta y la web se ve exactamente igual que siempre.
 *
 * Si la api no responde, todo devuelve null y la página sale sin esos datos: el build nunca falla por
 * esto. En GitHub Actions (CI) antes lo reintenta un rato: la api se reinicia a menudo justo al desplegar.
 */

/** La api del club con dominio: en el build no hay "/api" relativo al que llamar */
const BUILD_API = (() => {
    const url = CLUB.apiUrl
    if (/^https?:\/\//.test(url)) return url
    return `${CLUB.siteUrl || CLUB.webUrl}${url}`
})()

/** Esperas entre intentos (ms); en local, ninguna */
const RETRY_DELAYS = process.env.CI === "true" ? [5_000, 10_000, 20_000, 40_000] : []
/** Ya se ha esperado todo y no ha vuelto: lo que se pida después no espera otra vez */
let gaveUp = false

const cache = new Map<string, Promise<unknown>>()

async function fetchJson(path: string): Promise<unknown> {
    for (let attempt = 0; ; attempt++) {
        try {
            const res = await fetch(`${BUILD_API}${path}`, { signal: AbortSignal.timeout(10_000) })
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            return (await res.json())?.response ?? null
        } catch (e) {
            const wait = gaveUp ? undefined : RETRY_DELAYS[attempt]
            console.warn(`[buildData] ${BUILD_API}${path}: ${e instanceof Error ? e.message : e}${wait ? ` (otro intento en ${wait / 1000} s)` : ""}`)
            if (!wait) {
                gaveUp = true
                throw e
            }
            await new Promise((resolve) => setTimeout(resolve, wait))
        }
    }
}

/** GET a la api ({ status, response }) con tiempo máximo; null si falla. Una vez por build y ruta */
function get<T>(path: string): Promise<T | null> {
    if (!cache.has(path)) {
        cache.set(path, fetchJson(path).catch(() => null))
    }
    return cache.get(path) as Promise<T | null>
}

export const buildClub = () => get<IClub>("/club")

/** Los últimos `limit` partidos, del más nuevo al más viejo */
export const buildLatestMatches = (limit: number) => get<IMatch[]>(`/matches/ordered?limit=${limit}`)

/** El último TOTM del derbi publicado */
export const buildLatestTotm = async (): Promise<ITotm | null> => (await get<ITotmOverview>("/totm"))?.latest ?? null

export interface RosterEntry {
    playerId: string
    name: string
    /** la posición en la que más ha jugado (clave en inglés: forward, goalkeeper…) */
    position: string | null
    gamesPlayed: number
    goals: number
    assists: number
    overall?: number
}

/** La plantilla: cada jugador con su posición principal y sus totales (oficiales y amistosos), de más a menos partidos */
export async function buildRoster(): Promise<RosterEntry[] | null> {
    const [members, stats] = await Promise.all([
        get<IClubMember[]>("/members"),
        get<{ official: IPlayerStats[]; friendly: IPlayerStats[] }>("/members/stats"),
    ])
    if (!members?.length) return null

    // Las stats vienen por jugador y posición, oficiales y amistosos aparte
    const rows = new Map<string, IPlayerStats[]>()
    for (const s of [...(stats?.official ?? []), ...(stats?.friendly ?? [])]) rows.set(s.playerId, [...(rows.get(s.playerId) ?? []), s])

    return members
        .map((m) => {
            const mine = rows.get(m.playerId) ?? []
            const sum = (field: "gamesPlayed" | "goals" | "assists") => mine.reduce((total, s) => total + (s[field] ?? 0), 0)
            const games = new Map<string, number>()
            for (const s of mine) games.set(s.position, (games.get(s.position) ?? 0) + (s.gamesPlayed ?? 0))
            const byPos = [...games].sort((a, b) => b[1] - a[1])
            return {
                playerId: m.playerId,
                name: m.playerName,
                position: byPos[0]?.[0] ?? null,
                gamesPlayed: sum("gamesPlayed"),
                goals: sum("goals"),
                assists: sum("assists"),
                overall: m.proOverall,
            }
        })
        .filter((p) => p.gamesPlayed > 0)
        .sort((a, b) => b.gamesPlayed - a.gamesPlayed)
}

/** Nuestro club y el rival en un partido (igual que ClubMatchEntity.ourClub / opponentClub) */
export function matchSides(m: IMatch): { ours: IMatchClub; rival: IMatchClub } {
    return m.localTeam ? { ours: m.localClub, rival: m.awayClub } : { ours: m.awayClub, rival: m.localClub }
}

const RESULT_LABEL: Record<string, string> = { win: "Victoria", tie: "Empate", loose: "Derrota" }
export const resultLabel = (result: string) => RESULT_LABEL[result] ?? result

/** "12 nov 2026" */
export const formatDay = (seconds: number) =>
    new Date(seconds * 1000).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Madrid" })
