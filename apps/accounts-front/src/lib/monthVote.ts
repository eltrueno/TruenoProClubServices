import { BRAND_CLUBS, type ClubLink } from "../config/site"
import {
    MONTH_POSITION_METRICS, monthMetric, sameClub,
    type IMonthCandidate, type IMonthDetail, type IMonthStats, type MonthMetric, type MonthMetricKey, type PlayerPosition
} from "@trueno-proclub-services/shared"

/** Un candidato listo para enseñar. `stats`, los de todo el mes */
export interface Nominee {
    c: IMonthCandidate
    /** null: el api (o el worker) de un club aún no da el detalle */
    detail: IMonthDetail | null
    stats: IMonthStats
}
export type PositionFilter = PlayerPosition | "all"
export type SortKey = MonthMetricKey | "name"

export const POSITION_NAMES: Record<PlayerPosition, { one: string; many: string; as: string; short: string }> = {
    goalkeeper: { one: "Portero", many: "Porteros", as: "de portero", short: "POR" },
    defender: { one: "Defensa", many: "Defensas", as: "de defensa", short: "DEF" },
    midfielder: { one: "Medio", many: "Medios", as: "de medio", short: "MED" },
    forward: { one: "Delantero", many: "Delanteros", as: "de delantero", short: "DEL" },
}
/** Los que ya daba la votación, por si falta el detalle */
const BASIC: readonly MonthMetricKey[] = ["games", "rating", "motm", "goals", "assists"]
export const metricsOf = (filter: PositionFilter, detailed: boolean, byGame = false): MonthMetric[] =>
    (detailed ? MONTH_POSITION_METRICS[filter] : BASIC).map((k) => monthMetric(k, byGame))

/**
 * Sus puestos: donde más ha jugado y donde haya jugado al menos uno de cada cuatro partidos. Es orientativo: casi todos
 * juegan en varios, así que se puede salir en más de uno y todos salen en alguno. Los números son siempre del mes entero
 */
export const POSITION_SHARE = 0.25
export const positionsOf = (d: IMonthDetail | null): PlayerPosition[] =>
    (d?.positions ?? []).filter((p, i) => i === 0 || p.games / d!.total.games >= POSITION_SHARE).map((p) => p.position)
/** Los candidatos con su detalle; si falta el de alguno, sin el de ninguno: no se comparan números a medias */
export function nominees(candidates: readonly IMonthCandidate[], details: readonly IMonthDetail[]): Nominee[] {
    const byId = new Map(details.map((d) => [d.playerId, d]))
    const all = candidates.every((c) => byId.has(c.playerId))
    return candidates.map((c) => {
        const detail = all ? byId.get(c.playerId)! : null
        // Sin detalle solo se enseñan los de BASIC, que los trae el propio candidato
        return { c, detail, stats: detail?.total ?? (c as unknown as IMonthStats) }
    })
}
export const countIn = (list: readonly Nominee[], p: PlayerPosition) => list.filter((n) => positionsOf(n.detail).includes(p)).length

/** Filtra por puesto y ordena. De inicio, por nombre (como vienen), para no empujar a nadie */
export function arrange(list: readonly Nominee[], filter: PositionFilter, sort: SortKey, byGame = false): Nominee[] {
    const out = filter === "all" ? [...list] : list.filter((n) => positionsOf(n.detail).includes(filter))
    if (sort === "name") return out
    const metric = monthMetric(sort, byGame)
    return out.sort((a, b) => (metric.value(b.stats) - metric.value(a.stats)) * (metric.lowFirst ? -1 : 1))
}

/** «Defensa · Medio» */
export const positionsLabel = (d: IMonthDetail) => positionsOf(d).map((p) => POSITION_NAMES[p].one).join(" · ")
export const brandOf = (clubName: string): ClubLink | null => BRAND_CLUBS.find((b) => sameClub(b.name, clubName)) ?? null
export const playerHref = (c: Pick<IMonthCandidate, "playerId" | "clubs">) => `${(brandOf(c.clubs[0]?.name ?? "") ?? BRAND_CLUBS[0]!).webUrl}/jugador?id=${encodeURIComponent(c.playerId)}`

/** Qué puede hacer quien mira con un candidato */
export type VoteState = "me" | "mine" | "change" | "vote"
