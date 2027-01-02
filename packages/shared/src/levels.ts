/**
 * CasePuntos y niveles. Los CasePuntos son la suma de los logros de un jugador en todos los clubes más los
 * de su cuenta: dan estatus y no se gastan. El nivel sale solo de esa suma y trae su marco (levelArt.ts).
 */
export const LEVEL_KEYS = ["bronze", "silver", "gold", "elite", "legend", "myth"] as const
export type LevelKey = (typeof LEVEL_KEYS)[number]

/** Los marcos que no van con el nivel: se consiguen con un logro o siendo jugador del mes (ver SPECIAL_FRAMES) */
export const SPECIAL_FRAME_KEYS = ["wreath", "ice", "barbedWire", "year2026", "monthPlayer", "derbyEleven"] as const
export type SpecialFrameKey = (typeof SPECIAL_FRAME_KEYS)[number]
export type FrameKey = LevelKey | SpecialFrameKey

export interface Level {
    key: LevelKey
    name: string
    /** CasePuntos desde los que se tiene */
    min: number
    /** secreto: sin tenerlo, no se dice que existe ni cómo se llama */
    secret?: boolean
}

/** De menos a más. Los cortes salen del reparto real de diciembre de 2026 y del ritmo al que se sumaba */
export const LEVELS: readonly Level[] = [
    { key: "bronze", name: "Bronce", min: 0 },
    { key: "silver", name: "Plata", min: 100 },
    { key: "gold", name: "Oro", min: 300 },
    { key: "elite", name: "Élite", min: 750 },
    { key: "legend", name: "Leyenda", min: 1500 },
    { key: "myth", name: "Mito", min: 3000, secret: true },
]

export const levelFor = (points: number | null | undefined): Level =>
    LEVELS.reduce((best, l) => ((points ?? 0) >= l.min ? l : best), LEVELS[0])

export interface LevelProgress {
    level: Level
    /** el siguiente; null si ya no hay más o si es el secreto */
    next: Level | null
    /** CasePuntos que faltan para el siguiente */
    left: number
    /** de 0 a 1, dentro del nivel */
    ratio: number
}

export function levelProgress(points: number): LevelProgress {
    const level = levelFor(points)
    const next = LEVELS[LEVELS.indexOf(level) + 1]
    if (!next || next.secret) return { level, next: null, left: 0, ratio: 1 }
    return { level, next, left: next.min - points, ratio: Math.max(0, (points - level.min) / (next.min - level.min)) }
}

/** «1.485»: con punto de millar también en las cifras de cuatro (el español por defecto lo omite) */
export const formatPoints = (n: number): string => n.toLocaleString("es-ES", { useGrouping: "always" } as unknown as Intl.NumberFormatOptions)

/** «20 CasePuntos», «1 CasePunto» */
export const casePoints = (n: number): string => `${formatPoints(n)} ${n === 1 ? "CasePunto" : "CasePuntos"}`

/** El bigote de los CasePuntos, donde no cabe la palabra (24×24, relleno) */
export const CASE_POINTS_ICON = "M12 10.4C13.5 7.6 17 7 19 9.1c1.2 1.3 2.6 1.4 4.2.2-.2 4-3.1 6.6-6.5 6.3-2.2-.2-3.8-1.4-4.7-3-.9 1.6-2.5 2.8-4.7 3C3.9 15.9 1 13.3.8 9.3c1.6 1.2 3 1.1 4.2-.2C7 7 10.5 7.6 12 10.4Z"
