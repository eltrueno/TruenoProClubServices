import type { AchievementMetric } from "./constants.js"
import type { IAchievementDefinition } from "./types/achievement.js"
import type { IAchievementProgressValue } from "./achievementMetrics.js"

/**
 * Cómo se cuenta en pantalla lo que falta para un logro («Le faltan 7 victorias»). Funciones puras,
 * para la web de los clubes y la de cuentas.
 */
type Def = Pick<IAchievementDefinition, "metric" | "mode" | "step">

/**
 * Métricas que solo suben: lo que falta se puede contar. Las rachas y lo de «en un mismo día» no
 * están, porque vuelven a cero: de esas se dice lo que lleva.
 */
const UNITS: Partial<Record<AchievementMetric, [one: string, many: string]>> = {
    gamesPlayed: ["partido", "partidos"],
    wins: ["victoria", "victorias"],
    losses: ["derrota", "derrotas"],
    ties: ["empate", "empates"],
    goals: ["gol", "goles"],
    assists: ["asistencia", "asistencias"],
    shots: ["tiro", "tiros"],
    redCards: ["roja", "rojas"],
    passesMade: ["pase", "pases"],
    passesSuccess: ["pase bueno", "pases buenos"],
    tacklesMade: ["entrada", "entradas"],
    tacklesSuccess: ["entrada con éxito", "entradas con éxito"],
    manOfTheMatch: ["MVP", "MVP"],
    hattricks: ["hat-trick", "hat-tricks"],
    pokers: ["póker", "pókers"],
    cleanSheets: ["portería a cero", "porterías a cero"],
    saves: ["parada", "paradas"],
    minutesPlayed: ["minuto", "minutos"],
    positionsPlayed: ["posición por jugar", "posiciones por jugar"],
    positionsScored: ["posición en la que marcar", "posiciones en las que marcar"],
    daysPlayed: ["día con partido", "días con partido"],
    accountAgeDays: ["día", "días"],
    clubsPlayed: ["club", "clubes"],
    clubsScored: ["club en el que marcar", "clubes en los que marcar"],
    minGamesPerClub: ["partido en su segundo club", "partidos en su segundo club"],
    minGoalsPerClub: ["gol en su segundo club", "goles en su segundo club"],
    totalGamesPlayed: ["partido", "partidos"],
    totalGoalsScored: ["gol", "goles"],
    totalAssists: ["asistencia", "asistencias"],
    totalWins: ["victoria", "victorias"],
    clubAchievements: ["logro", "logros"],
    clubPoints: ["CasePunto", "CasePuntos"],
}

/** Las que nadie persigue: no se anuncian como «a punto de caer» */
const UNWANTED: readonly AchievementMetric[] = ["losses", "ties", "redCards"]

const formatNumber = (n: number) => n.toLocaleString("es-ES")

/** De 0 a 1. En los hitos que se repiten, solo del escalón en curso (43 de 50, de 25 en 25 → 18 de 25) */
export function achievementRatio(def: Def, progress: IAchievementProgressValue): number {
    const from = def.mode === "infinite" && def.step ? progress.target - def.step : 0
    const total = progress.target - from
    return total > 0 ? Math.min(1, Math.max(0, (progress.current - from) / total)) : 0
}

/** «Le faltan 7 victorias»; en las rachas, «Lleva 2 de 5». `you`: en segunda persona (tus propios logros) */
export function achievementRemainingLabel(def: Def, progress: IAchievementProgressValue, you = false): string {
    const unit = UNITS[def.metric]
    if (!unit) return `${you ? "Llevas" : "Lleva"} ${formatNumber(progress.current)} de ${formatNumber(progress.target)}`
    const left = Math.max(0, progress.target - progress.current)
    const what = `${left === 1 ? "falta" : "faltan"} ${formatNumber(left)} ${left === 1 ? unit[0] : unit[1]}`
    return you ? `Te ${what.replace("su segundo", "tu segundo")}` : `Le ${what}`
}

/** A punto de caer: lleva la mitad o más, se puede contar lo que falta y es algo bueno */
export const isAchievementNear = (def: Def, progress: IAchievementProgressValue): boolean =>
    def.metric in UNITS && !UNWANTED.includes(def.metric) && achievementRatio(def, progress) >= 0.5
