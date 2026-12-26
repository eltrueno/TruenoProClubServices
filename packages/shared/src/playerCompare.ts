import type { IPlayerStats } from "./types/playerStats.js"
import { shownWinner, smartDecimals } from "./statCompare.js"

/**
 * Un jugador contra otro, stat a stat: la pestaña Comparador de la ficha y su imagen para compartir
 * (api) usan estas mismas filas, así que el marcador de «ventajas» sale igual en las dos.
 */

/** Totales de un jugador: la suma de sus posiciones (y de oficiales y amistosos, si van juntos) */
export type PlayerTotals = Pick<IPlayerStats,
    "gamesPlayed" | "wins" | "goals" | "assists" | "shots" | "redCards" | "passesMade" | "passesSuccess" | "ratingSum" |
    "tacklesMade" | "tacklesSuccess" | "cleanSheets" | "manOfTheMatch" | "hattricks" | "saves">

const TOTAL_KEYS: readonly (keyof PlayerTotals)[] = [
    "gamesPlayed", "wins", "goals", "assists", "shots", "redCards", "passesMade", "passesSuccess", "ratingSum",
    "tacklesMade", "tacklesSuccess", "cleanSheets", "manOfTheMatch", "hattricks", "saves",
]

export const sumPlayerStats = (list: readonly PlayerTotals[]): PlayerTotals =>
    Object.fromEntries(TOTAL_KEYS.map((k) => [k, list.reduce((sum, s) => sum + (Number(s[k]) || 0), 0)])) as unknown as PlayerTotals

export type CompareMode = "perGame" | "total"

export interface CompareMetric {
    key: string
    label: string
    get: (s: PlayerTotals) => number
    /** decimales de partida (los números pequeños llevan más) */
    decimals?: number
    pct?: boolean
    lowerBetter?: boolean
}

const ratio = (a: number, b: number) => (b ? a / b : 0)
const perGame = (k: keyof PlayerTotals) => (s: PlayerTotals) => ratio(s[k], s.gamesPlayed)
const rate = (ok: keyof PlayerTotals, of: keyof PlayerTotals) => (s: PlayerTotals) => ratio(s[ok], s[of]) * 100
const total = (k: keyof PlayerTotals) => (s: PlayerTotals) => s[k] || 0

/** Las filas que se comparan. `goalkeeper`: alguno de los dos es portero (se añaden las paradas) */
export const compareMetrics = (mode: CompareMode, goalkeeper = false): CompareMetric[] => mode === "perGame" ? [
    { key: "rating", label: "Nota media", get: perGame("ratingSum"), decimals: 1 },
    { key: "goals", label: "Goles", get: perGame("goals"), decimals: 2 },
    { key: "assists", label: "Asistencias", get: perGame("assists"), decimals: 2 },
    { key: "goalsPlusAssists", label: "G + A", get: (s) => ratio(s.goals + s.assists, s.gamesPlayed), decimals: 2 },
    { key: "shotRate", label: "% tiros a gol", get: rate("goals", "shots"), pct: true },
    { key: "passes", label: "Pases", get: perGame("passesMade"), decimals: 1 },
    { key: "passRate", label: "% pase", get: rate("passesSuccess", "passesMade"), pct: true },
    { key: "tackles", label: "Entradas", get: perGame("tacklesMade"), decimals: 1 },
    { key: "tackleRate", label: "% entradas", get: rate("tacklesSuccess", "tacklesMade"), pct: true },
    { key: "cleanSheetRate", label: "% portería a 0", get: rate("cleanSheets", "gamesPlayed"), pct: true },
    { key: "winRate", label: "% victorias", get: rate("wins", "gamesPlayed"), pct: true },
    { key: "mvpRate", label: "% MVP", get: rate("manOfTheMatch", "gamesPlayed"), pct: true },
    ...(goalkeeper ? [{ key: "saves", label: "Paradas", get: perGame("saves"), decimals: 1 }] : []),
    { key: "redCards", label: "Rojas", get: perGame("redCards"), decimals: 2, lowerBetter: true },
] : [
    { key: "games", label: "Partidos", get: total("gamesPlayed") },
    { key: "goals", label: "Goles", get: total("goals") },
    { key: "assists", label: "Asistencias", get: total("assists") },
    { key: "goalsPlusAssists", label: "G + A", get: (s) => s.goals + s.assists },
    { key: "passes", label: "Pases buenos", get: total("passesSuccess") },
    { key: "tackles", label: "Entradas ganadas", get: total("tacklesSuccess") },
    { key: "cleanSheets", label: "Porterías a 0", get: total("cleanSheets") },
    { key: "wins", label: "Victorias", get: total("wins") },
    { key: "mvp", label: "MVP", get: total("manOfTheMatch") },
    { key: "hattricks", label: "Hat-tricks", get: total("hattricks") },
    ...(goalkeeper ? [{ key: "saves", label: "Paradas", get: total("saves") }] : []),
    { key: "redCards", label: "Rojas", get: total("redCards"), lowerBetter: true },
]

export interface CompareRow {
    key: string
    label: string
    aText: string
    bText: string
    /** largo de su barra, de 0 a 100 */
    aPct: number
    bPct: number
    win: "a" | "b" | null
}

const format = (n: number, d: number) => n.toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d })

/**
 * Una fila: los dos valores como se escriben, sus barras y quién gana. Los decimales van según el
 * tamaño (0,04 rojas por partido no se escribe «0,0») y gana quien gana con lo que se ve: si los dos se
 * escriben igual, es empate (ver statCompare).
 */
export function compareRow(m: CompareMetric, statsA: PlayerTotals, statsB: PlayerTotals): CompareRow {
    const a = m.get(statsA), b = m.get(statsB)
    const max = m.pct ? 100 : Math.max(a, b, 0.0001)
    const d = m.pct ? smartDecimals([a, b], 0, true) : m.decimals ? smartDecimals([a, b], m.decimals) : 0
    const text = (v: number) => (m.pct ? `${format(v, d)}%` : format(v, d))
    return { key: m.key, label: m.label, aText: text(a), bText: text(b), aPct: (a / max) * 100, bPct: (b / max) * 100, win: shownWinner(a, b, d, m.lowerBetter) }
}

/** En cuántas filas gana cada uno */
export const compareScore = (rows: readonly Pick<CompareRow, "win">[]) => ({
    a: rows.filter((r) => r.win === "a").length,
    b: rows.filter((r) => r.win === "b").length,
    ties: rows.filter((r) => r.win === null).length,
})
