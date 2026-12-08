/**
 * Rachas de un jugador o del equipo, a partir de sus partidos que cuentan (no nulos y, los de un
 * jugador, con los minutos mínimos), del más reciente hacia atrás. Las calcula el worker al procesar
 * cada partido (en orden) y salen en la campana y por push (ver apps/notifier).
 * - En marcha: incluyen el último partido.
 * - Cortadas: estaban en marcha antes del último partido y ese partido las ha cortado.
 * Del equipo solo cuentan victorias y sin perder (goles, asistencias y MVP a cero).
 * Puro: tiene tests.
 */

export type StreakKind = "wins" | "unbeaten" | "scoring" | "involved" | "mvp"

export interface StreakMatch {
    timestamp: number
    result: "win" | "tie" | "loose"
    goals: number
    assists: number
    mvp: boolean
}

export interface Streak {
    kind: StreakKind
    /** partidos seguidos */
    value: number
    /** timestamp (s) del primero y del último partido de la racha */
    since: number
    last: number
}

/** Desde cuántos partidos se enseña cada una */
export const STREAK_MIN: Record<StreakKind, number> = { wins: 3, unbeaten: 5, scoring: 2, involved: 3, mvp: 2 }

/** `matches`: los partidos que cuentan, en cualquier orden */
export function activeStreaks(matches: StreakMatch[]): Streak[] {
    const list = [...matches].sort((a, b) => b.timestamp - a.timestamp)
    if (!list.length) return []
    const run = (kind: StreakKind, pred: (m: StreakMatch) => boolean): Streak | null => {
        let n = 0
        while (n < list.length && pred(list[n])) n++
        return n >= STREAK_MIN[kind] ? { kind, value: n, since: list[n - 1].timestamp, last: list[0].timestamp } : null
    }
    const wins = run("wins", (m) => m.result === "win")
    const scoring = run("scoring", (m) => m.goals > 0)
    const out = [
        wins,
        // Sin perder solo si no es ya racha de victorias (sería repetir)
        wins ? null : run("unbeaten", (m) => m.result !== "loose"),
        scoring,
        // Metiendo o dando gol: solo si no es ya racha de goles
        scoring ? null : run("involved", (m) => m.goals > 0 || m.assists > 0),
        run("mvp", (m) => m.mvp),
    ]
    return out.filter((s): s is Streak => !!s).sort((a, b) => b.value - a.value)
}

export interface EndedStreak extends Streak {
    /** timestamp (s) del partido que la cortó */
    endedAt: number
}

/**
 * Las rachas que ha cortado el último partido: las que estaban en marcha justo antes y ya no lo
 * están. Si una cambia de forma (de victorias a sin perder, de goles a gol o asistencia), cuenta
 * como cortada la que había.
 */
export function endedStreaks(matches: StreakMatch[]): EndedStreak[] {
    const list = [...matches].sort((a, b) => b.timestamp - a.timestamp)
    if (list.length < 2) return []
    const now = new Set(activeStreaks(list).map((s) => s.kind))
    return activeStreaks(list.slice(1))
        .filter((s) => !now.has(s.kind))
        .map((s) => ({ ...s, endedAt: list[0].timestamp }))
}

/** Cómo se dice (corto, cabe en una línea del menú): «4 victorias seguidas», «Gol o asistencia en 3 seguidos»… */
export function streakText(s: Streak): string {
    switch (s.kind) {
        case "wins": return `${s.value} victorias seguidas`
        case "unbeaten": return `${s.value} partidos sin perder`
        case "scoring": return `Marcando ${s.value} partidos seguidos`
        case "involved": return `Gol o asistencia en ${s.value} seguidos`
        case "mvp": return `MVP en ${s.value} partidos seguidos`
    }
}

/** Una cortada, corto: «Fin de 7 victorias seguidas», «Fin de 2 partidos marcando»… */
export function endedText(s: Streak): string {
    switch (s.kind) {
        case "wins": return `Fin de ${s.value} victorias seguidas`
        case "unbeaten": return `Fin de ${s.value} partidos sin perder`
        case "scoring": return `Fin de ${s.value} partidos marcando`
        case "involved": return `Fin de ${s.value} con gol o asistencia`
        case "mvp": return `Fin de ${s.value} MVP seguidos`
    }
}

/** Del equipo solo cuentan estas (las otras son de un jugador) */
export const TEAM_STREAK_KINDS: readonly StreakKind[] = ["wins", "unbeaten"]
